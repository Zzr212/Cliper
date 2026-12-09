/**
 * Studio-grade deterministic PCM synthesizer for the ClipStudio 3.0s End Scene stinger (v3 — Warm Cinema Redesign).
 *
 * Design philosophy: VELVETY, WARM, DEEP, ATTRACTIVE & POWERFUL — zero harsh treble or piercing sawtooth bite,
 * while preserving the exact rhythm and frame-accurate sync with every animation beat in `outroRenderer.ts`:
 *
 *   0.00s – 0.62s: Silky warm air swell -> deep authoritative sub-bass impact + warm analog cinema brass chord
 *   0.62s – 0.96s: Velvety rising pitch-glide synth sweep with synced 11Hz pulse (logo vertical shake)
 *   0.96s – 1.12s: Smooth warm air-suction transition bridging cleanly into slogan (logo pop-out vanish)
 *   1.12s – 2.14s: Overlapping warm, magnetic melodic hook A4 ("All") -> C5 ("in") -> rich D5+A4 ("one") over deep pulse
 *   2.14s – 3.00s: Heroic warm cinema resolution drop (D2 sub + lush Dadd9 analog chord + warm E5->D5 lead) + stereo tail
 */

import { OUTRO_DURATION_SEC } from './outroRenderer';

export const OUTRO_AUDIO_SAMPLE_RATE = 44100;
export const OUTRO_AUDIO_CHANNELS = 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

function blepSaw(phase: number, dt: number): number {
  const p = phase - Math.floor(phase);
  return 2 * p - 1 - polyBlep(p, dt);
}

/** Deterministic PRNG (Mulberry32) for consistent, repeatable stereo noise sweeps */
function createSeededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

interface FluidSynthSpec {
  start: number;
  duration: number;
  freqStart: number;
  freqEnd?: number;
  gain: number;
  attack: number;
  release: number;
  cutoffStart: number;
  cutoffEnd: number;
  resonance: number;
  detuneCents: number;
  pan: number; // -1..1
  vibratoHz?: number;
  vibratoDepthCents?: number;
  tremoloHz?: number;
  tremoloDepth?: number; // 0..0.45
  warmSineMix?: number;
  subOctaveMix?: number;
}

/**
 * Renders a warm, velvety stereo analog cinema synth voice with rich fundamental & sub-octave body,
 * smooth low-pass filter contouring, and a post-filter silk-warming stage (zero harshness).
 */
function renderFluidSynthVoice(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  spec: FluidSynthSpec
) {
  const startIdx = Math.max(0, Math.floor(spec.start * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((spec.start + spec.duration) * sampleRate));
  const totalSamples = endIdx - startIdx;
  if (totalSamples <= 0) return;

  const freqEnd = spec.freqEnd ?? spec.freqStart;
  const detuneRatio = Math.pow(2, spec.detuneCents / 1200);
  const attackSamples = Math.max(1, spec.attack * sampleRate);
  const releaseSamples = Math.max(1, Math.min(totalSamples, spec.release * sampleRate));

  let p1 = 0.0;
  let p2 = 0.29;
  let p3 = 0.67;
  let pSub = 0.0;

  let lpL = 0;
  let bpL = 0;
  let lpR = 0;
  let bpR = 0;
  let silkL = 0;
  let silkR = 0;
  const q = clamp(1 - spec.resonance, 0.45, 0.94);

  const panAngle = ((clamp(spec.pan, -1, 1) + 1) * Math.PI) / 4;
  const panL = Math.cos(panAngle) * 1.12;
  const panR = Math.sin(panAngle) * 1.12;

  const vibHz = spec.vibratoHz ?? 0;
  const vibCents = spec.vibratoDepthCents ?? 0;
  const tremHz = spec.tremoloHz ?? 0;
  const tremDepth = clamp(spec.tremoloDepth ?? 0, 0, 0.45);
  const warmMix = spec.warmSineMix ?? 0.62;
  const subMix = spec.subOctaveMix ?? 0.28;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const u = i / Math.max(1, totalSamples - 1);

    // Rounded cosine attack + smooth exponential release
    const envA = i < attackSamples ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attackSamples) : 1;
    const rem = totalSamples - 1 - i;
    const envR = rem < releaseSamples ? Math.pow(rem / releaseSamples, 1.45) : 1;
    const trem =
      tremHz > 0 && tremDepth > 0
        ? 1 - tremDepth * (0.5 - 0.5 * Math.cos(2 * Math.PI * tremHz * t))
        : 1;
    const env = envA * envR * trem;

    const baseFreq =
      freqEnd === spec.freqStart
        ? spec.freqStart
        : spec.freqStart * Math.pow(freqEnd / spec.freqStart, u * u * (3 - 2 * u));
    const vibMult =
      vibHz > 0 && vibCents > 0
        ? Math.pow(2, (Math.sin(2 * Math.PI * vibHz * t) * vibCents) / 1200)
        : 1;
    const f1 = baseFreq * vibMult;
    const dt1 = f1 / sampleRate;
    const dt2 = (f1 * detuneRatio) / sampleRate;
    const dt3 = (f1 / detuneRatio) / sampleRate;
    const dtSub = (f1 * 0.5) / sampleRate;

    p1 = (p1 + dt1) % 1;
    p2 = (p2 + dt2) % 1;
    p3 = (p3 + dt3) % 1;
    pSub = (pSub + dtSub) % 1;

    // Warm analog blend: soft sawtooth + rich fundamental sine + warm triangle + sub-octave body
    const s1 = blepSaw(p1, dt1);
    const s2 = blepSaw(p2, dt2);
    const s3 = blepSaw(p3, dt3);
    const warmSine = Math.sin(p1 * Math.PI * 2);
    const warmTri = 1 - 4 * Math.abs(Math.round(p1 - 0.25) - (p1 - 0.25));
    const subSine = Math.sin(pSub * Math.PI * 2);

    const rawL =
      s1 * 0.24 +
      s2 * 0.26 +
      s3 * 0.1 +
      warmSine * warmMix +
      warmTri * 0.28 +
      subSine * subMix;
    const rawR =
      s1 * 0.24 +
      s3 * 0.26 +
      s2 * 0.1 +
      warmSine * warmMix +
      warmTri * 0.28 +
      subSine * subMix;

    // Velvety low-pass filter sweep capped in the warm cinema range (never piercing)
    const cutoffHz = clamp(
      spec.cutoffStart + (spec.cutoffEnd - spec.cutoffStart) * Math.pow(u, 0.72),
      160,
      3400
    );
    const f = Math.min(0.68, 2 * Math.sin((Math.PI * cutoffHz) / sampleRate));

    const hpL = rawL - lpL - q * bpL;
    bpL += f * hpL;
    lpL += f * bpL;

    const hpR = rawR - lpR - q * bpR;
    bpR += f * hpR;
    lpR += f * bpR;

    // Post-filter silk-warming smoothing (~2.5kHz warm analog roll-off)
    silkL += 0.34 * (lpL - silkL);
    silkR += 0.34 * (lpR - silkR);

    const outL = Math.tanh(silkL * 1.08) * env * spec.gain * panL;
    const outR = Math.tanh(silkR * 1.08) * env * spec.gain * panR;

    const idx = startIdx + i;
    left[idx] += outL;
    right[idx] += outR;
  }
}

/** Renders a deep, warm, authoritative sub-bass drop with smooth chest thump (zero metallic click) */
function renderDynamicSubDrop(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  params: {
    start: number;
    duration: number;
    gain: number;
    startHz: number;
    endHz: number;
    pitchTau: number;
    drive: number;
    attackSec?: number;
  }
) {
  const startIdx = Math.max(0, Math.floor(params.start * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((params.start + params.duration) * sampleRate));
  const total = endIdx - startIdx;
  if (total <= 0) return;

  const attackSamples = Math.max(1, (params.attackSec ?? 0.009) * sampleRate);
  const releaseSamples = Math.max(1, Math.min(total, 0.11 * sampleRate));
  let phase = 0;

  for (let i = 0; i < total; i += 1) {
    const t = i / sampleRate;
    const freq = params.endHz + (params.startHz - params.endHz) * Math.exp(-t / params.pitchTau);
    phase += (freq / sampleRate) * Math.PI * 2;

    const envA =
      i < attackSamples ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attackSamples) : 1;
    const envDecay = Math.exp(-t / Math.max(0.14, params.duration * 0.62));
    const rem = total - 1 - i;
    const envR = rem < releaseSamples ? rem / releaseSamples : 1;
    const body = Math.tanh(Math.sin(phase) * params.drive) * envA * envDecay * envR;
    // Deep warm 95Hz chest punch instead of sharp 340Hz click
    const warmPunch =
      t < 0.032 ? Math.sin(t * 2 * Math.PI * 95) * Math.exp(-t / 0.012) * 0.24 : 0;

    const sample = (body + warmPunch) * params.gain;
    left[startIdx + i] += sample;
    right[startIdx + i] += sample;
  }
}

/** Renders a velvety, warm low-mid air whoosh synced to motion transitions */
function renderSmoothWhoosh(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  params: {
    start: number;
    duration: number;
    gain: number;
    freqStart: number;
    freqEnd: number;
    peakPos: number;
    seed: number;
  }
) {
  const startIdx = Math.max(0, Math.floor(params.start * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((params.start + params.duration) * sampleRate));
  const total = endIdx - startIdx;
  if (total <= 0) return;

  const randL = createSeededNoise(params.seed);
  const randR = createSeededNoise(params.seed + 7919);
  const peak = clamp(params.peakPos, 0.08, 0.92);

  let lpL = 0;
  let bpL = 0;
  let lpR = 0;
  let bpR = 0;

  for (let i = 0; i < total; i += 1) {
    const u = i / Math.max(1, total - 1);
    const env =
      u < peak
        ? Math.pow(Math.sin((u / peak) * (Math.PI / 2)), 1.5)
        : Math.pow(Math.cos(((u - peak) / (1 - peak)) * (Math.PI / 2)), 1.6);

    const freqHz = clamp(
      params.freqStart * Math.pow(params.freqEnd / Math.max(60, params.freqStart), u),
      140,
      2300
    );
    const f = Math.min(0.58, 2 * Math.sin((Math.PI * freqHz) / sampleRate));
    const q = 0.55;

    const nL = randL();
    const hpL = nL - lpL - q * bpL;
    bpL += f * hpL;
    lpL += f * bpL;

    const nR = randR();
    const hpR = nR - lpR - q * bpR;
    bpR += f * hpR;
    lpR += f * bpR;

    // Mix mostly warm low-passed air with gentle band-pass contour
    left[startIdx + i] += (lpL * 0.65 + bpL * 0.35) * env * params.gain;
    right[startIdx + i] += (lpR * 0.65 + bpR * 0.35) * env * params.gain;
  }
}

/**
 * Adds a lush, warm studio stereo diffused delay/reverb wash to the synth/melody bus
 * so notes bloom seamlessly together.
 */
function applyStudioStereoWash(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  wetMix = 0.3
) {
  const n = left.length;
  const wetL = new Float32Array(n);
  const wetR = new Float32Array(n);

  const taps: Array<{ sec: number; gainL: number; gainR: number; cross: boolean }> = [
    { sec: 0.037, gainL: 0.36, gainR: 0.3, cross: false },
    { sec: 0.068, gainL: 0.24, gainR: 0.32, cross: true },
    { sec: 0.113, gainL: 0.25, gainR: 0.2, cross: false },
    { sec: 0.173, gainL: 0.16, gainR: 0.22, cross: true },
    { sec: 0.251, gainL: 0.14, gainR: 0.12, cross: false },
    { sec: 0.347, gainL: 0.09, gainR: 0.1, cross: true },
  ];

  for (const tap of taps) {
    const d = Math.round(tap.sec * sampleRate);
    for (let i = d; i < n; i += 1) {
      const srcL = tap.cross ? right[i - d] : left[i - d];
      const srcR = tap.cross ? left[i - d] : right[i - d];
      wetL[i] += srcL * tap.gainL;
      wetR[i] += srcR * tap.gainR;
    }
  }

  // Warm 1-pole low-pass damping on wet tail (~2.4kHz) for velvety cinema space
  const alpha = 0.28;
  let prevL = 0;
  let prevR = 0;
  for (let i = 0; i < n; i += 1) {
    prevL += alpha * (wetL[i] - prevL);
    prevR += alpha * (wetR[i] - prevR);
    left[i] += prevL * wetMix;
    right[i] += prevR * wetMix;
  }
}

export interface SynthesizedStereoAudio {
  sampleRate: number;
  durationSec: number;
  left: Float32Array;
  right: Float32Array;
}

/**
 * Synthesizes the complete 3.0s warm, attractive, powerful & rhythm-synced ClipStudio End Scene stereo PCM.
 */
export function synthesizeOutroStingerPcm(
  durationSec = OUTRO_DURATION_SEC,
  sampleRate = OUTRO_AUDIO_SAMPLE_RATE
): SynthesizedStereoAudio {
  const safeDur = clamp(Number.isFinite(durationSec) ? durationSec : OUTRO_DURATION_SEC, 1.0, 6.0);
  const numSamples = Math.round(safeDur * sampleRate);

  const synthL = new Float32Array(numSamples);
  const synthR = new Float32Array(numSamples);
  const subL = new Float32Array(numSamples);
  const subR = new Float32Array(numSamples);

  // =========================================================================
  // CONTINUOUS WARM ANALOG BED (0.00s – 2.95s): Deep D2/D3 cinema pad
  // =========================================================================
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.02,
    duration: 2.86,
    freqStart: 146.83, // D3 warm pedal
    gain: 0.17,
    attack: 0.09,
    release: 0.6,
    cutoffStart: 950,
    cutoffEnd: 560,
    resonance: 0.22,
    detuneCents: 10,
    pan: 0,
    warmSineMix: 0.68,
    subOctaveMix: 0.4,
  });

  // =========================================================================
  // PHASE 1 (0.00s – 0.62s): Logo Kinetic Slam-In + Recoil Settle
  // =========================================================================
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 0.0,
    duration: 0.25,
    gain: 0.22,
    freqStart: 260,
    freqEnd: 1750,
    peakPos: 0.3,
    seed: 101,
  });

  renderDynamicSubDrop(subL, subR, sampleRate, {
    start: 0.015,
    duration: 0.62,
    gain: 0.72,
    startHz: 145,
    endHz: 42,
    pitchTau: 0.048,
    drive: 1.55,
    attackSec: 0.009,
  });

  // Warm, powerful D-minor cinema brass-pad chord (rich low-mids, velvety top)
  const openingChord = [
    { freq: 146.83, gain: 0.32, pan: 0.0 }, // D3
    { freq: 220.0, gain: 0.25, pan: -0.38 }, // A3
    { freq: 349.23, gain: 0.22, pan: 0.38 }, // F4
    { freq: 440.0, gain: 0.18, pan: 0.0 }, // A4 warm fifth
  ];
  for (const voice of openingChord) {
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: 0.02,
      duration: 0.66,
      freqStart: voice.freq,
      gain: voice.gain,
      attack: 0.024,
      release: 0.38,
      cutoffStart: 2200,
      cutoffEnd: 780,
      resonance: 0.24,
      detuneCents: 9,
      pan: voice.pan,
      warmSineMix: 0.64,
      subOctaveMix: 0.32,
    });
  }

  // =========================================================================
  // PHASE 2 (0.62s – 0.96s): Logo Rapid Vertical Shake — Warm Gliding Swell
  // Synced 11Hz stereo pulse + smooth pitch glide D3 -> D4 / A3 -> A4
  // =========================================================================
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.58,
    duration: 0.46,
    freqStart: 196.0, // G3/D4 warm register glide
    freqEnd: 392.0,
    gain: 0.34,
    attack: 0.045,
    release: 0.14,
    cutoffStart: 950,
    cutoffEnd: 2400,
    resonance: 0.28,
    detuneCents: 9,
    pan: -0.22,
    vibratoHz: 11,
    vibratoDepthCents: 18,
    tremoloHz: 11,
    tremoloDepth: 0.24,
    warmSineMix: 0.62,
    subOctaveMix: 0.3,
  });

  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.6,
    duration: 0.44,
    freqStart: 293.66, // D4 gliding warmly to A4
    freqEnd: 587.33,
    gain: 0.22,
    attack: 0.05,
    release: 0.14,
    cutoffStart: 1100,
    cutoffEnd: 2600,
    resonance: 0.26,
    detuneCents: 10,
    pan: 0.24,
    vibratoHz: 11,
    vibratoDepthCents: 15,
    tremoloHz: 11,
    tremoloDepth: 0.22,
    warmSineMix: 0.65,
    subOctaveMix: 0.28,
  });

  // =========================================================================
  // PHASE 3 (0.94s – 1.13s): Logo Pop-Out Vanish — Velvety Air Sweep
  // =========================================================================
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 0.92,
    duration: 0.22,
    gain: 0.26,
    freqStart: 380,
    freqEnd: 2100,
    peakPos: 0.76,
    seed: 303,
  });

  // =========================================================================
  // PHASE 4 (1.12s – 2.14s): "All" (1.12) / "in" (1.34) / "one" (1.56)
  // Warm, magnetic, powerful rhythmic motif synced to each word pop!
  // =========================================================================
  const sloganMotif = [
    { start: 1.12, dur: 0.4, freq: 293.66, lead: 440.0, bass: 110.0, pan: -0.28, gain: 0.32, kick: 0.48 }, // "All"
    { start: 1.34, dur: 0.4, freq: 349.23, lead: 523.25, bass: 130.81, pan: 0.28, gain: 0.34, kick: 0.54 }, // "in"
    { start: 1.56, dur: 0.64, freq: 440.0, lead: 587.33, bass: 146.83, pan: 0.0, gain: 0.39, kick: 0.68 }, // "one"
  ];

  sloganMotif.forEach((step, idx) => {
    renderDynamicSubDrop(subL, subR, sampleRate, {
      start: step.start,
      duration: idx === 2 ? 0.54 : 0.28,
      gain: step.kick,
      startHz: 135,
      endHz: 45 + idx * 3,
      pitchTau: 0.038,
      drive: 1.55,
      attackSec: 0.008,
    });

    // Warm velvety melodic voice
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: step.start,
      duration: step.dur,
      freqStart: step.lead,
      gain: step.gain,
      attack: 0.018,
      release: idx === 2 ? 0.36 : 0.22,
      cutoffStart: 2500,
      cutoffEnd: 1100,
      resonance: 0.25,
      detuneCents: 8,
      pan: step.pan,
      warmSineMix: 0.66,
      subOctaveMix: 0.35,
    });

    // Deep analog mid-bass body underneath each word
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: step.start,
      duration: step.dur,
      freqStart: step.bass,
      gain: 0.27,
      attack: 0.016,
      release: 0.2,
      cutoffStart: 1450,
      cutoffEnd: 460,
      resonance: 0.24,
      detuneCents: 7,
      pan: 0,
      warmSineMix: 0.7,
      subOctaveMix: 0.42,
    });

    // Warm harmonic fifth bloom on the blue accent word "one"
    if (idx === 2) {
      renderFluidSynthVoice(synthL, synthR, sampleRate, {
        start: step.start,
        duration: 0.58,
        freqStart: step.freq,
        gain: 0.23,
        attack: 0.022,
        release: 0.38,
        cutoffStart: 2300,
        cutoffEnd: 1050,
        resonance: 0.22,
        detuneCents: 10,
        pan: 0.2,
        warmSineMix: 0.68,
      });
    }
  });

  // Smooth warm air bridge as slogan clears into CTA (1.94s – 2.16s)
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 1.94,
    duration: 0.24,
    gain: 0.21,
    freqStart: 420,
    freqEnd: 1950,
    peakPos: 0.76,
    seed: 505,
  });

  // =========================================================================
  // PHASE 5 (2.14s – 3.00s): "Create for Free" + URL — Deep Warm Cinema Finale
  // =========================================================================
  renderDynamicSubDrop(subL, subR, sampleRate, {
    start: 2.14,
    duration: 0.84,
    gain: 0.78,
    startHz: 150,
    endHz: 40,
    pitchTau: 0.052,
    drive: 1.65,
    attackSec: 0.009,
  });

  // Wide heroic warm analog chord (D3 + A3 + D4 + F4/A4)
  const ctaChord = [
    { freq: 146.83, gain: 0.34, pan: 0.0 }, // D3
    { freq: 220.0, gain: 0.25, pan: -0.45 }, // A3
    { freq: 293.66, gain: 0.25, pan: 0.45 }, // D4
    { freq: 440.0, gain: 0.21, pan: -0.2 }, // A4
  ];
  for (const voice of ctaChord) {
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: 2.14,
      duration: 0.84,
      freqStart: voice.freq,
      gain: voice.gain,
      attack: 0.022,
      release: 0.58,
      cutoffStart: 2300,
      cutoffEnd: 820,
      resonance: 0.24,
      detuneCents: 10,
      pan: voice.pan,
      warmSineMix: 0.66,
      subOctaveMix: 0.36,
    });
  }

  // Warm gliding signature resolve right as "www.clipperbalkan.com" enters (2.34s)
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 2.14,
    duration: 0.26,
    freqStart: 659.25, // E5 gliding smoothly into D5
    freqEnd: 587.33,
    gain: 0.25,
    attack: 0.018,
    release: 0.16,
    cutoffStart: 2400,
    cutoffEnd: 1350,
    resonance: 0.24,
    detuneCents: 8,
    pan: -0.18,
    warmSineMix: 0.7,
    subOctaveMix: 0.35,
  });

  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 2.34,
    duration: 0.64,
    freqStart: 587.33, // D5 warm resolve synced to URL reveal
    gain: 0.3,
    attack: 0.02,
    release: 0.5,
    cutoffStart: 2500,
    cutoffEnd: 1150,
    resonance: 0.23,
    detuneCents: 9,
    pan: 0.0,
    warmSineMix: 0.72,
    subOctaveMix: 0.4,
  });

  // Apply lush warm stereo delay/reverb wash to the melodic/synth bus
  applyStudioStereoWash(synthL, synthR, sampleRate, 0.3);

  // =========================================================================
  // MASTER BUS: Combine warm synth + authoritative dry sub, smooth tape glue,
  // normalize to -0.8 dBFS (0.91 peak), click-free fades at 0s & 3.0s
  // =========================================================================
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  let peak = 0;
  for (let i = 0; i < numSamples; i += 1) {
    const l = Math.tanh((synthL[i] + subL[i]) * 1.12);
    const r = Math.tanh((synthR[i] + subR[i]) * 1.12);
    left[i] = l;
    right[i] = r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }

  const targetPeak = 0.91;
  const norm = peak > 1e-4 ? targetPeak / peak : 1;
  const fadeInSamples = Math.max(1, Math.round(sampleRate * 0.005));
  const fadeOutSamples = Math.max(1, Math.round(sampleRate * 0.095));

  for (let i = 0; i < numSamples; i += 1) {
    let env = norm;
    if (i < fadeInSamples) {
      env *= i / fadeInSamples;
    } else if (i >= numSamples - fadeOutSamples) {
      const rem = numSamples - 1 - i;
      env *= Math.max(0, rem / fadeOutSamples);
    }
    left[i] = clamp(left[i] * env, -1, 1);
    right[i] = clamp(right[i] * env, -1, 1);
  }

  return {
    sampleRate,
    durationSec: safeDur,
    left,
    right,
  };
}

/**
 * Encodes stereo Float32 PCM arrays into a standard 16-bit PCM WAV byte buffer
 * usable both in Node.js (FFmpeg server mux) and in browsers (Blob / WebAudio).
 */
export function encodeStereoWavBytes(audio: SynthesizedStereoAudio): Uint8Array {
  const numSamples = audio.left.length;
  const numChannels = OUTRO_AUDIO_CHANNELS;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = audio.sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const totalSize = 44 + dataSize;

  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const l = clamp(audio.left[i], -1, 1);
    const r = clamp(audio.right[i], -1, 1);
    view.setInt16(offset, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(offset + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}

let cachedOutroPcm: SynthesizedStereoAudio | null = null;
let cachedOutroWav: Uint8Array | null = null;

export function getOutroStingerPcm(): SynthesizedStereoAudio {
  if (!cachedOutroPcm) {
    cachedOutroPcm = synthesizeOutroStingerPcm(OUTRO_DURATION_SEC, OUTRO_AUDIO_SAMPLE_RATE);
  }
  return cachedOutroPcm;
}

export function getOutroStingerWavBytes(): Uint8Array {
  if (!cachedOutroWav) {
    cachedOutroWav = encodeStereoWavBytes(getOutroStingerPcm());
  }
  return cachedOutroWav;
}

/** Creates a browser WebAudio AudioBuffer directly from the synthesized stereo PCM (zero decode lag). */
export function createOutroAudioBuffer(audioCtx: AudioContext): AudioBuffer {
  const pcm = getOutroStingerPcm();
  const buf = audioCtx.createBuffer(OUTRO_AUDIO_CHANNELS, pcm.left.length, pcm.sampleRate);
  buf.getChannelData(0).set(pcm.left);
  buf.getChannelData(1).set(pcm.right);
  return buf;
}

let cachedPreviewWavUrl: string | null = null;

/** Returns a cached object URL for an HTMLAudioElement fallback. */
export function getOutroPreviewWavUrl(): string | null {
  if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
  if (!cachedPreviewWavUrl) {
    const bytes = getOutroStingerWavBytes();
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
    cachedPreviewWavUrl = URL.createObjectURL(blob);
  }
  return cachedPreviewWavUrl;
}
