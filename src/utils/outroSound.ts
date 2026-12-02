/**
 * Studio-grade deterministic PCM synthesizer for the ClipStudio 3.0s End Scene stinger (v2).
 *
 * Design philosophy: FLUID, DYNAMIC, COHESIVE, SHARP & MODERN — zero choppy gaps or stutters!
 * Every animation beat in `outroRenderer.ts` flows seamlessly into the next via pitch glides,
 * sweeping resonant filters, tight sub-bass motion, and a studio stereo diffused delay/reverb bus:
 *
 *   0.00s – 0.62s: Silky kinetic whoosh-in -> deep warm-aggressive sub impact + wide sharp brass-synth chord
 *   0.62s – 0.96s: Fluid rising pitch-glide synth sweep with synced 11Hz shake shimmer (logo vertical shake)
 *   0.96s – 1.12s: Glossy upward air-suction riser bridging cleanly into slogan (logo pop-out vanish)
 *   1.12s – 2.14s: Overlapping fluid melodic hook A4 ("All") -> C5 ("in") -> soaring D5+A5 ("one") over warm pulse
 *   2.14s – 3.00s: Heroic dynamic resolution drop (D2 sub + wide Dadd9/D5 chord + gliding E5->D5 lead) + smooth stereo tail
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
}

/**
 * Renders a smooth, wide stereo supersaw/analog synth voice with optional pitch glide,
 * shake-synced vibrato/tremolo, and smooth resonant low-pass filter sweep.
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

  let lpL = 0;
  let bpL = 0;
  let lpR = 0;
  let bpR = 0;
  const q = clamp(1 - spec.resonance, 0.22, 0.92);

  const panAngle = ((clamp(spec.pan, -1, 1) + 1) * Math.PI) / 4;
  const panL = Math.cos(panAngle) * 1.15;
  const panR = Math.sin(panAngle) * 1.15;

  const vibHz = spec.vibratoHz ?? 0;
  const vibCents = spec.vibratoDepthCents ?? 0;
  const tremHz = spec.tremoloHz ?? 0;
  const tremDepth = clamp(spec.tremoloDepth ?? 0, 0, 0.45);
  const warmMix = spec.warmSineMix ?? 0.22;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const u = i / Math.max(1, totalSamples - 1);

    // Smooth cosine-shaped attack + exponential sustain/release (never harsh click)
    const envA = i < attackSamples ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attackSamples) : 1;
    const rem = totalSamples - 1 - i;
    const envR = rem < releaseSamples ? Math.pow(rem / releaseSamples, 1.35) : 1;
    const trem =
      tremHz > 0 && tremDepth > 0
        ? 1 - tremDepth * (0.5 - 0.5 * Math.cos(2 * Math.PI * tremHz * t))
        : 1;
    const env = envA * envR * trem;

    // Smooth exponential pitch glide + optional subtle vibrato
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

    p1 = (p1 + dt1) % 1;
    p2 = (p2 + dt2) % 1;
    p3 = (p3 + dt3) % 1;

    const s1 = blepSaw(p1, dt1);
    const s2 = blepSaw(p2, dt2);
    const s3 = blepSaw(p3, dt3);
    const warmSine = Math.sin(p1 * Math.PI * 2);

    const rawL = s1 * 0.42 + s2 * 0.46 + s3 * 0.16 + warmSine * warmMix;
    const rawR = s1 * 0.42 + s3 * 0.46 + s2 * 0.16 + warmSine * warmMix;

    // Smooth curved filter sweep
    const cutoffHz = clamp(
      spec.cutoffStart + (spec.cutoffEnd - spec.cutoffStart) * Math.pow(u, 0.72),
      180,
      sampleRate * 0.42
    );
    const f = Math.min(0.84, 2 * Math.sin((Math.PI * cutoffHz) / sampleRate));

    const hpL = rawL - lpL - q * bpL;
    bpL += f * hpL;
    lpL += f * bpL;
    const outL = Math.tanh((lpL + bpL * 0.14) * 1.18) * env * spec.gain * panL;

    const hpR = rawR - lpR - q * bpR;
    bpR += f * hpR;
    lpR += f * bpR;
    const outR = Math.tanh((lpR + bpR * 0.14) * 1.18) * env * spec.gain * panR;

    const idx = startIdx + i;
    left[idx] += outL;
    right[idx] += outR;
  }
}

/** Renders a tight, punchy mono sub-bass impact/drop (kept strictly dry for clean club-ready low end) */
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

  const attackSamples = Math.max(1, (params.attackSec ?? 0.004) * sampleRate);
  const releaseSamples = Math.max(1, Math.min(total, 0.09 * sampleRate));
  let phase = 0;

  for (let i = 0; i < total; i += 1) {
    const t = i / sampleRate;
    const freq = params.endHz + (params.startHz - params.endHz) * Math.exp(-t / params.pitchTau);
    phase += (freq / sampleRate) * Math.PI * 2;

    const envA = i < attackSamples ? i / attackSamples : 1;
    const envDecay = Math.exp(-t / Math.max(0.12, params.duration * 0.58));
    const rem = total - 1 - i;
    const envR = rem < releaseSamples ? rem / releaseSamples : 1;
    const body = Math.tanh(Math.sin(phase) * params.drive) * envA * envDecay * envR;
    // Smooth subtle transient punch (low-mid thump instead of harsh metallic click)
    const thump =
      t < 0.018 ? Math.sin(t * 2 * Math.PI * 340) * Math.exp(-t / 0.005) * 0.28 : 0;

    const sample = (body + thump) * params.gain;
    left[startIdx + i] += sample;
    right[startIdx + i] += sample;
  }
}

/** Renders a silky, dynamic stereo whoosh / air sweep synced to motion transitions */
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
    peakPos: number; // 0..1 where volume peaks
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
      180,
      sampleRate * 0.4
    );
    const f = Math.min(0.82, 2 * Math.sin((Math.PI * freqHz) / sampleRate));
    const q = 0.42;

    const nL = randL();
    const hpL = nL - lpL - q * bpL;
    bpL += f * hpL;
    lpL += f * bpL;

    const nR = randR();
    const hpR = nR - lpR - q * bpR;
    bpR += f * hpR;
    lpR += f * bpR;

    left[startIdx + i] += bpL * env * params.gain;
    right[startIdx + i] += bpR * env * params.gain;
  }
}

/**
 * Adds a silky, studio-grade stereo diffused delay/reverb wash to the synth/melody bus
 * so notes flow seamlessly together without choppy dry gaps.
 */
function applyStudioStereoWash(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  wetMix = 0.24
) {
  const n = left.length;
  const wetL = new Float32Array(n);
  const wetR = new Float32Array(n);

  // Prime-ratio stereo tap delays (in seconds) with progressive high-frequency damping
  const taps: Array<{ sec: number; gainL: number; gainR: number; cross: boolean }> = [
    { sec: 0.037, gainL: 0.34, gainR: 0.28, cross: false },
    { sec: 0.068, gainL: 0.22, gainR: 0.3, cross: true },
    { sec: 0.113, gainL: 0.24, gainR: 0.18, cross: false },
    { sec: 0.173, gainL: 0.14, gainR: 0.2, cross: true },
    { sec: 0.251, gainL: 0.13, gainR: 0.11, cross: false },
    { sec: 0.347, gainL: 0.08, gainR: 0.09, cross: true },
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

  // Gentle 1-pole low-pass damping on wet tail (~4.2kHz) for lush warm studio polish
  const alpha = 0.42;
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
 * Synthesizes the complete 3.0s fluid, dynamic, sharp, pro melodic ClipStudio End Scene stereo PCM.
 */
export function synthesizeOutroStingerPcm(
  durationSec = OUTRO_DURATION_SEC,
  sampleRate = OUTRO_AUDIO_SAMPLE_RATE
): SynthesizedStereoAudio {
  const safeDur = clamp(Number.isFinite(durationSec) ? durationSec : OUTRO_DURATION_SEC, 1.0, 6.0);
  const numSamples = Math.round(safeDur * sampleRate);

  // Separate melodic/synth bus (gets studio stereo reverb wash) and tight dry sub-bass bus
  const synthL = new Float32Array(numSamples);
  const synthR = new Float32Array(numSamples);
  const subL = new Float32Array(numSamples);
  const subR = new Float32Array(numSamples);

  // =========================================================================
  // CONTINUOUS MOTION BED (0.00s – 2.95s): Subtle dynamic low-mid tension bed
  // keeps the entire 3.0s sounding like ONE cohesive, fluid cinematic track.
  // =========================================================================
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.02,
    duration: 2.86,
    freqStart: 146.83, // D3 anchor pedal
    gain: 0.14,
    attack: 0.08,
    release: 0.55,
    cutoffStart: 1100,
    cutoffEnd: 650,
    resonance: 0.35,
    detuneCents: 14,
    pan: 0,
    warmSineMix: 0.35,
  });

  // =========================================================================
  // PHASE 1 (0.00s – 0.62s): Logo Kinetic Slam-In + Recoil Settle
  // =========================================================================
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 0.0,
    duration: 0.24,
    gain: 0.26,
    freqStart: 420,
    freqEnd: 3800,
    peakPos: 0.28,
    seed: 101,
  });

  renderDynamicSubDrop(subL, subR, sampleRate, {
    start: 0.015,
    duration: 0.6,
    gain: 0.66,
    startHz: 175,
    endHz: 44,
    pitchTau: 0.042,
    drive: 1.75,
    attackSec: 0.005,
  });

  // Wide sharp D-minor opening brass-synth chord blooming smoothly across 0.02–0.68s
  const openingChord = [
    { freq: 146.83, gain: 0.28, pan: 0.0 }, // D3
    { freq: 220.0, gain: 0.22, pan: -0.4 }, // A3
    { freq: 349.23, gain: 0.21, pan: 0.4 }, // F4
    { freq: 587.33, gain: 0.18, pan: 0.0 }, // D5 crisp modern edge
  ];
  for (const voice of openingChord) {
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: 0.02,
      duration: 0.66,
      freqStart: voice.freq,
      gain: voice.gain,
      attack: 0.016,
      release: 0.34,
      cutoffStart: 7200,
      cutoffEnd: 1100,
      resonance: 0.48,
      detuneCents: 12,
      pan: voice.pan,
    });
  }

  // =========================================================================
  // PHASE 2 (0.62s – 0.96s): Logo Rapid Vertical Shake — Fluid Gliding Riser
  // Synced 11Hz stereo shimmer + smooth pitch glide D4 -> D5 (NO choppy clicks!)
  // =========================================================================
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.58,
    duration: 0.46,
    freqStart: 293.66, // D4
    freqEnd: 587.33, // glides smoothly up 1 octave to D5!
    gain: 0.34,
    attack: 0.04,
    release: 0.12,
    cutoffStart: 1600,
    cutoffEnd: 8200,
    resonance: 0.58,
    detuneCents: 11,
    pan: -0.22,
    vibratoHz: 11,
    vibratoDepthCents: 24,
    tremoloHz: 11,
    tremoloDepth: 0.28,
  });

  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 0.6,
    duration: 0.44,
    freqStart: 440.0, // A4 harmonic fifth gliding up to A5
    freqEnd: 880.0,
    gain: 0.2,
    attack: 0.05,
    release: 0.12,
    cutoffStart: 1900,
    cutoffEnd: 8800,
    resonance: 0.52,
    detuneCents: 13,
    pan: 0.25,
    vibratoHz: 11,
    vibratoDepthCents: 20,
    tremoloHz: 11,
    tremoloDepth: 0.24,
  });

  // =========================================================================
  // PHASE 3 (0.94s – 1.13s): Logo Pop-Out Vanish — Glossy Air Suction Sweep
  // =========================================================================
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 0.92,
    duration: 0.22,
    gain: 0.34,
    freqStart: 620,
    freqEnd: 6800,
    peakPos: 0.78,
    seed: 303,
  });

  // =========================================================================
  // PHASE 4 (1.12s – 2.14s): "All" (1.12) / "in" (1.34) / "one" (1.56)
  // Flowing, overlapping sharp melodic motif with dynamic forward momentum!
  // =========================================================================
  const sloganMotif = [
    { start: 1.12, dur: 0.38, freq: 440.0, bass: 110.0, pan: -0.3, gain: 0.31, kick: 0.42 }, // "All" (A4)
    { start: 1.34, dur: 0.38, freq: 523.25, bass: 130.81, pan: 0.3, gain: 0.33, kick: 0.48 }, // "in" (C5)
    { start: 1.56, dur: 0.62, freq: 587.33, bass: 146.83, pan: 0.0, gain: 0.38, kick: 0.62 }, // "one" (D5 accent)
  ];

  sloganMotif.forEach((step, idx) => {
    renderDynamicSubDrop(subL, subR, sampleRate, {
      start: step.start,
      duration: idx === 2 ? 0.52 : 0.26,
      gain: step.kick,
      startHz: 155,
      endHz: 48 + idx * 3,
      pitchTau: 0.032,
      drive: 1.75,
      attackSec: 0.004,
    });

    // Crisp flowing lead note (overlapping release into next word for fluidity!)
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: step.start,
      duration: step.dur,
      freqStart: step.freq,
      gain: step.gain,
      attack: 0.009,
      release: idx === 2 ? 0.34 : 0.2,
      cutoffStart: 8200,
      cutoffEnd: 1700,
      resonance: 0.52,
      detuneCents: 10,
      pan: step.pan,
      warmSineMix: 0.24,
    });

    // Warm growling mid-bass underneath each word
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: step.start,
      duration: step.dur,
      freqStart: step.bass,
      gain: 0.22,
      attack: 0.01,
      release: 0.18,
      cutoffStart: 2400,
      cutoffEnd: 520,
      resonance: 0.42,
      detuneCents: 8,
      pan: 0,
      warmSineMix: 0.4,
    });

    // High sparkling harmonic fifth on the blue accent word "one"
    if (idx === 2) {
      renderFluidSynthVoice(synthL, synthR, sampleRate, {
        start: step.start,
        duration: 0.58,
        freqStart: 880.0, // A5
        gain: 0.19,
        attack: 0.015,
        release: 0.36,
        cutoffStart: 8800,
        cutoffEnd: 2400,
        resonance: 0.44,
        detuneCents: 13,
        pan: 0.22,
      });
    }
  });

  // Smooth transition air bridge as slogan clears into CTA (1.96s – 2.16s)
  renderSmoothWhoosh(synthL, synthR, sampleRate, {
    start: 1.94,
    duration: 0.24,
    gain: 0.25,
    freqStart: 850,
    freqEnd: 5800,
    peakPos: 0.78,
    seed: 505,
  });

  // =========================================================================
  // PHASE 5 (2.14s – 3.00s): "Create for Free" + URL — Dynamic Pro Resolution
  // =========================================================================
  renderDynamicSubDrop(subL, subR, sampleRate, {
    start: 2.14,
    duration: 0.82,
    gain: 0.74,
    startHz: 185,
    endHz: 42,
    pitchTau: 0.045,
    drive: 1.95,
    attackSec: 0.005,
  });

  // Wide heroic modern tech-brand chord (D3 + A3 + D4 + A4) with lush decay
  const ctaChord = [
    { freq: 146.83, gain: 0.3, pan: 0.0 }, // D3
    { freq: 220.0, gain: 0.22, pan: -0.48 }, // A3
    { freq: 293.66, gain: 0.22, pan: 0.48 }, // D4
    { freq: 440.0, gain: 0.2, pan: -0.22 }, // A4
  ];
  for (const voice of ctaChord) {
    renderFluidSynthVoice(synthL, synthR, sampleRate, {
      start: 2.14,
      duration: 0.84,
      freqStart: voice.freq,
      gain: voice.gain,
      attack: 0.014,
      release: 0.56,
      cutoffStart: 7800,
      cutoffEnd: 1100,
      resonance: 0.46,
      detuneCents: 12,
      pan: voice.pan,
    });
  }

  // Smooth, iconic 2-note gliding melody resolving right as "www.clipperbalkan.com" enters (2.34s)
  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 2.14,
    duration: 0.26,
    freqStart: 659.25, // E5 gliding smoothly into D5
    freqEnd: 587.33,
    gain: 0.28,
    attack: 0.009,
    release: 0.14,
    cutoffStart: 8800,
    cutoffEnd: 2600,
    resonance: 0.5,
    detuneCents: 10,
    pan: -0.2,
  });

  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 2.34,
    duration: 0.64,
    freqStart: 587.33, // D5 heroic resolve synced to URL reveal!
    gain: 0.32,
    attack: 0.012,
    release: 0.48,
    cutoffStart: 9200,
    cutoffEnd: 1800,
    resonance: 0.48,
    detuneCents: 11,
    pan: 0.0,
    warmSineMix: 0.28,
  });

  renderFluidSynthVoice(synthL, synthR, sampleRate, {
    start: 2.34,
    duration: 0.62,
    freqStart: 1174.66, // D6 silky air shimmer
    gain: 0.11,
    attack: 0.025,
    release: 0.48,
    cutoffStart: 9500,
    cutoffEnd: 2800,
    resonance: 0.35,
    detuneCents: 14,
    pan: 0.18,
  });

  // Apply lush studio stereo delay/reverb wash ONLY to the melodic/synth bus (keep sub dry!)
  applyStudioStereoWash(synthL, synthR, sampleRate, 0.26);

  // =========================================================================
  // MASTER BUS: Combine synth + dry sub, gentle analog glue saturation,
  // normalize to -0.8 dBFS (0.91 peak), smooth click-free fades at 0s & 3.0s
  // =========================================================================
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  let peak = 0;
  for (let i = 0; i < numSamples; i += 1) {
    const l = Math.tanh((synthL[i] + subL[i]) * 1.16);
    const r = Math.tanh((synthR[i] + subR[i]) * 1.16);
    left[i] = l;
    right[i] = r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }

  const targetPeak = 0.91;
  const norm = peak > 1e-4 ? targetPeak / peak : 1;
  const fadeInSamples = Math.max(1, Math.round(sampleRate * 0.004));
  const fadeOutSamples = Math.max(1, Math.round(sampleRate * 0.085));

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
