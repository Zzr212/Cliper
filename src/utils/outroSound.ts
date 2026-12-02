/**
 * Studio-grade deterministic PCM synthesizer for the ClipStudio 3.0s End Scene stinger.
 *
 * Style: Modern aggressive, sharp, punchy melodic brand stinger (D minor / D5 power signature)
 * tightly synced to `outroRenderer.ts` visual cues:
 *   0.00s – 0.62s: Sub-kick slam + sharp stereo supersaw-brass stab (logo slam-in)
 *   0.62s – 0.96s: Rapid 16th-note razor synth arp stutter + mechanical ticks (logo vertical shake)
 *   0.96s – 1.12s: Snappy upward whoosh riser + pitch chirp into tight gap (logo vanish)
 *   1.12s / 1.34s / 1.56s: Three sharp melodic staccato stabs A4 -> C5 -> D5 ("All" / "in" / "one")
 *   2.14s – 3.00s: Aggressive 808 bass drop + razor lead melody F5->E5->D5 + crisp stereo tail ("Create for Free")
 */

import { OUTRO_DURATION_SEC } from './outroRenderer';

export const OUTRO_AUDIO_SAMPLE_RATE = 44100;
export const OUTRO_AUDIO_CHANNELS = 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** PolyBLEP anti-aliased sawtooth oscillator for razor-sharp, clean highs */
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

/** Deterministic PRNG (Mulberry32) so synthesized PCM is 100% repeatable across browser & server */
function createSeededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

interface SynthNoteSpec {
  start: number;
  duration: number;
  freq: number;
  gain: number;
  attack: number;
  decay: number;
  cutoffStart: number;
  cutoffEnd: number;
  resonance: number;
  detuneCents: number;
  subMix: number;
  pan: number; // -1..1
}

/** Renders a razor-sharp stereo supersaw/bass note through a resonant low-pass filter into stereo buffers */
function renderSharpSynthNote(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  spec: SynthNoteSpec
) {
  const startIdx = Math.max(0, Math.floor(spec.start * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((spec.start + spec.duration) * sampleRate));
  if (endIdx <= startIdx) return;

  const detuneRatio = Math.pow(2, spec.detuneCents / 1200);
  const f1 = spec.freq;
  const f2 = spec.freq * detuneRatio;
  const f3 = spec.freq / detuneRatio;
  const fSub = spec.freq * 0.5;

  const dt1 = f1 / sampleRate;
  const dt2 = f2 / sampleRate;
  const dt3 = f3 / sampleRate;
  const dtSub = fSub / sampleRate;

  let p1 = 0.0;
  let p2 = 0.27;
  let p3 = 0.61;
  let pSub = 0.0;

  // Dual-channel State Variable Filter (SVF) for sharp resonant bite
  let lpL = 0;
  let bpL = 0;
  let lpR = 0;
  let bpR = 0;
  const q = clamp(1 - spec.resonance, 0.14, 0.95);

  const panAngle = ((clamp(spec.pan, -1, 1) + 1) * Math.PI) / 4;
  const panL = Math.cos(panAngle) * 1.18;
  const panR = Math.sin(panAngle) * 1.18;

  const attackSamples = Math.max(1, spec.attack * sampleRate);
  const totalSamples = endIdx - startIdx;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    // Snappy percussive-melodic envelope
    const envAttack = i < attackSamples ? i / attackSamples : 1;
    const envDecay = Math.exp(-t / Math.max(0.025, spec.decay));
    const tailFade =
      totalSamples - i < sampleRate * 0.02 ? (totalSamples - i) / (sampleRate * 0.02) : 1;
    const env = envAttack * envDecay * tailFade;

    p1 = (p1 + dt1) % 1;
    p2 = (p2 + dt2) % 1;
    p3 = (p3 + dt3) % 1;
    pSub = (pSub + dtSub) % 1;

    const s1 = blepSaw(p1, dt1);
    const s2 = blepSaw(p2, dt2);
    const s3 = blepSaw(p3, dt3);
    // Slight pulse-bite harmonic + sub sine
    const squareBite = p1 < 0.35 ? 0.35 : -0.35;
    const subSine = Math.sin(pSub * Math.PI * 2) * spec.subMix;

    const rawL = (s1 * 0.45 + s2 * 0.48 + s3 * 0.18 + squareBite * 0.24) + subSine;
    const rawR = (s1 * 0.45 + s3 * 0.48 + s2 * 0.18 + squareBite * 0.24) + subSine;

    // Filter cutoff envelope: blazing bright transient -> tight aggressive body
    const filterEnv = Math.exp(-t / Math.max(0.02, spec.decay * 0.42));
    const cutoffHz = clamp(
      spec.cutoffEnd + (spec.cutoffStart - spec.cutoffEnd) * filterEnv,
      140,
      sampleRate * 0.42
    );
    const f = Math.min(0.85, 2 * Math.sin((Math.PI * cutoffHz) / sampleRate));

    // SVF L
    const hpL = rawL - lpL - q * bpL;
    bpL += f * hpL;
    lpL += f * bpL;
    // Mix a tiny amount of bandpass resonance for sharp metallic presence
    const outL = Math.tanh((lpL + bpL * 0.22) * 1.35) * env * spec.gain * panL;

    // SVF R
    const hpR = rawR - lpR - q * bpR;
    bpR += f * hpR;
    lpR += f * bpR;
    const outR = Math.tanh((lpR + bpR * 0.22) * 1.35) * env * spec.gain * panR;

    const idx = startIdx + i;
    left[idx] += outL;
    right[idx] += outR;
  }
}

/** Renders an aggressive modern trap/cinematic sub-kick impact with transient click */
function renderSubKick(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durationSec: number,
  gain: number,
  baseHz = 46,
  drive = 1.85
) {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((startSec + durationSec) * sampleRate));
  let phase = 0;

  for (let idx = startIdx; idx < endIdx; idx += 1) {
    const t = (idx - startIdx) / sampleRate;
    const freq = baseHz + 155 * Math.exp(-t / 0.032);
    phase += (freq / sampleRate) * Math.PI * 2;
    const bodyEnv = Math.min(1, t / 0.0025) * Math.exp(-t / Math.max(0.08, durationSec * 0.42));
    const click = t < 0.009 ? Math.sin(t * 2 * Math.PI * 2400) * Math.exp(-t / 0.0028) * 0.65 : 0;
    const body = Math.tanh(Math.sin(phase) * drive) * bodyEnv;
    const sample = (body + click) * gain;
    left[idx] += sample;
    right[idx] += sample;
  }
}

/** Renders a tight filtered noise burst (riser whoosh, shake ratchet, or crisp hi-hat snap) */
function renderNoiseBurst(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  params: {
    start: number;
    duration: number;
    gain: number;
    hpStartHz: number;
    hpEndHz: number;
    shape: 'rise' | 'decay';
    seed: number;
    pan?: number;
  }
) {
  const startIdx = Math.max(0, Math.floor(params.start * sampleRate));
  const endIdx = Math.min(left.length, Math.floor((params.start + params.duration) * sampleRate));
  const total = endIdx - startIdx;
  if (total <= 0) return;

  const rand = createSeededNoise(params.seed);
  const panAngle = ((clamp(params.pan ?? 0, -1, 1) + 1) * Math.PI) / 4;
  const panL = Math.cos(panAngle) * 1.2;
  const panR = Math.sin(panAngle) * 1.2;

  let lp = 0;
  let bp = 0;
  for (let i = 0; i < total; i += 1) {
    const p = i / total;
    const n = rand();
    const freqHz = clamp(
      params.hpStartHz + (params.hpEndHz - params.hpStartHz) * p,
      200,
      sampleRate * 0.42
    );
    const f = Math.min(0.85, 2 * Math.sin((Math.PI * freqHz) / sampleRate));
    const hp = n - lp - 0.35 * bp;
    bp += f * hp;
    lp += f * bp;

    const env =
      params.shape === 'rise'
        ? Math.pow(p, 1.9) * (p > 0.92 ? (1 - p) / 0.08 : 1)
        : Math.min(1, i / (sampleRate * 0.002)) * Math.exp(-p * 5.2);

    const out = (bp * 0.72 + hp * 0.28) * env * params.gain;
    left[startIdx + i] += out * panL;
    right[startIdx + i] += out * panR;
  }
}

export interface SynthesizedStereoAudio {
  sampleRate: number;
  durationSec: number;
  left: Float32Array;
  right: Float32Array;
}

/**
 * Synthesizes the complete 3.0s aggressive, sharp, pro melodic ClipStudio End Scene stereo PCM audio.
 */
export function synthesizeOutroStingerPcm(
  durationSec = OUTRO_DURATION_SEC,
  sampleRate = OUTRO_AUDIO_SAMPLE_RATE
): SynthesizedStereoAudio {
  const safeDur = clamp(Number.isFinite(durationSec) ? durationSec : OUTRO_DURATION_SEC, 1.0, 6.0);
  const numSamples = Math.round(safeDur * sampleRate);
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  // =========================================================================
  // PHASE 1 (0.00s – 0.62s): Logo Aggressive Slam-In — Impact + Dark Brass Stab
  // =========================================================================
  renderSubKick(left, right, sampleRate, 0.0, 0.56, 0.72, 44, 2.1);
  renderNoiseBurst(left, right, sampleRate, {
    start: 0.0,
    duration: 0.14,
    gain: 0.26,
    hpStartHz: 1800,
    hpEndHz: 6200,
    shape: 'decay',
    seed: 101,
  });

  // Sharp D-minor power-fifth brass/saw stab (D3 + A3 + F4 + D5)
  const slamChord: Array<{ freq: number; gain: number; pan: number; subMix: number }> = [
    { freq: 146.83, gain: 0.34, pan: 0.0, subMix: 0.55 }, // D3
    { freq: 220.0, gain: 0.26, pan: -0.35, subMix: 0.0 }, // A3
    { freq: 349.23, gain: 0.24, pan: 0.35, subMix: 0.0 }, // F4
    { freq: 587.33, gain: 0.2, pan: 0.0, subMix: 0.0 }, // D5 razor top edge
  ];
  for (const n of slamChord) {
    renderSharpSynthNote(left, right, sampleRate, {
      start: 0.008,
      duration: 0.54,
      freq: n.freq,
      gain: n.gain,
      attack: 0.006,
      decay: 0.24,
      cutoffStart: 7800,
      cutoffEnd: 920,
      resonance: 0.56,
      detuneCents: 11,
      subMix: n.subMix,
      pan: n.pan,
    });
  }

  // Secondary micro-recoil snap at 0.42s when logo settles
  renderSharpSynthNote(left, right, sampleRate, {
    start: 0.42,
    duration: 0.16,
    freq: 440.0, // A4
    gain: 0.22,
    attack: 0.004,
    decay: 0.075,
    cutoffStart: 6400,
    cutoffEnd: 1100,
    resonance: 0.62,
    detuneCents: 9,
    subMix: 0,
    pan: -0.25,
  });

  // =========================================================================
  // PHASE 2 (0.62s – 0.96s): Logo Rapid Vertical Shake — Razor Stutter Arp
  // =========================================================================
  renderSubKick(left, right, sampleRate, 0.62, 0.16, 0.44, 52, 1.9);
  renderSubKick(left, right, sampleRate, 0.78, 0.16, 0.48, 56, 2.0);
  const shakeArp = [
    { start: 0.62, freq: 293.66, pan: -0.55 }, // D4
    { start: 0.69, freq: 349.23, pan: 0.55 }, // F4
    { start: 0.76, freq: 440.0, pan: -0.45 }, // A4
    { start: 0.83, freq: 523.25, pan: 0.45 }, // C5
    { start: 0.9, freq: 587.33, pan: 0.0 }, // D5
  ];
  shakeArp.forEach((step, idx) => {
    renderSharpSynthNote(left, right, sampleRate, {
      start: step.start,
      duration: 0.11,
      freq: step.freq,
      gain: 0.44 + idx * 0.03,
      attack: 0.003,
      decay: 0.078,
      cutoffStart: 7800 + idx * 450,
      cutoffEnd: 1700,
      resonance: 0.68,
      detuneCents: 10,
      subMix: 0.28,
      pan: step.pan,
    });
    renderNoiseBurst(left, right, sampleRate, {
      start: step.start,
      duration: 0.055,
      gain: 0.2,
      hpStartHz: 3500 + idx * 600,
      hpEndHz: 7800,
      shape: 'decay',
      seed: 200 + idx,
      pan: step.pan,
    });
  });

  // =========================================================================
  // PHASE 3 (0.96s – 1.12s): Logo Pop-Out Vanish — Tight Suction Whoosh Riser
  // =========================================================================
  renderNoiseBurst(left, right, sampleRate, {
    start: 0.94,
    duration: 0.17,
    gain: 0.34,
    hpStartHz: 600,
    hpEndHz: 7600,
    shape: 'rise',
    seed: 303,
  });

  // =========================================================================
  // PHASE 4 (1.12s – 2.14s): "All" (1.12) / "in" (1.34) / "one" (1.56) Stabs
  // =========================================================================
  const sloganStabs = [
    { start: 1.12, leadHz: 440.0, bassHz: 110.0, dur: 0.22, kickGain: 0.42, pan: -0.35 }, // A4 ("All")
    { start: 1.34, leadHz: 523.25, bassHz: 130.81, dur: 0.22, kickGain: 0.48, pan: 0.35 }, // C5 ("in")
    { start: 1.56, leadHz: 587.33, bassHz: 146.83, dur: 0.44, kickGain: 0.64, pan: 0.0 }, // D5 ("one" - accent!)
  ];

  sloganStabs.forEach((stab, idx) => {
    renderSubKick(left, right, sampleRate, stab.start, 0.24, stab.kickGain, 48 + idx * 3, 1.95);
    // Razor lead melody hit
    renderSharpSynthNote(left, right, sampleRate, {
      start: stab.start,
      duration: stab.dur,
      freq: stab.leadHz,
      gain: 0.34 + idx * 0.03,
      attack: 0.004,
      decay: idx === 2 ? 0.21 : 0.11,
      cutoffStart: 8800,
      cutoffEnd: 1400,
      resonance: 0.64,
      detuneCents: 10,
      subMix: 0,
      pan: stab.pan,
    });
    // Aggressive bass anchor underneath each word
    renderSharpSynthNote(left, right, sampleRate, {
      start: stab.start,
      duration: stab.dur,
      freq: stab.bassHz,
      gain: 0.3,
      attack: 0.004,
      decay: idx === 2 ? 0.24 : 0.12,
      cutoffStart: 3200,
      cutoffEnd: 460,
      resonance: 0.48,
      detuneCents: 7,
      subMix: 0.5,
      pan: 0,
    });
    // Extra bright fifth shimmer on accent word "one"
    if (idx === 2) {
      renderSharpSynthNote(left, right, sampleRate, {
        start: stab.start,
        duration: 0.42,
        freq: 880.0, // A5 crisp harmonic edge
        gain: 0.19,
        attack: 0.005,
        decay: 0.2,
        cutoffStart: 9500,
        cutoffEnd: 2200,
        resonance: 0.52,
        detuneCents: 13,
        subMix: 0,
        pan: 0.2,
      });
    }
    renderNoiseBurst(left, right, sampleRate, {
      start: stab.start,
      duration: 0.065,
      gain: 0.17,
      hpStartHz: 4200,
      hpEndHz: 8500,
      shape: 'decay',
      seed: 400 + idx,
      pan: stab.pan,
    });
  });

  // Crisp transition flick as slogan clears into CTA (1.98s)
  renderNoiseBurst(left, right, sampleRate, {
    start: 1.98,
    duration: 0.15,
    gain: 0.24,
    hpStartHz: 1100,
    hpEndHz: 6800,
    shape: 'rise',
    seed: 505,
  });

  // =========================================================================
  // PHASE 5 (2.14s – 3.00s): "Create for Free" + URL — Pro Heroic Resolution
  // =========================================================================
  renderSubKick(left, right, sampleRate, 2.14, 0.78, 0.78, 42, 2.25);

  // Power chord bed (D3 + A3 + D4 + A4) with wide stereo bite & clean tail
  const ctaChord: Array<{ freq: number; gain: number; pan: number; subMix: number }> = [
    { freq: 146.83, gain: 0.34, pan: 0.0, subMix: 0.6 }, // D3 + D2 sub
    { freq: 220.0, gain: 0.24, pan: -0.5, subMix: 0 }, // A3
    { freq: 293.66, gain: 0.23, pan: 0.5, subMix: 0 }, // D4
    { freq: 440.0, gain: 0.2, pan: -0.25, subMix: 0 }, // A4
  ];
  for (const n of ctaChord) {
    renderSharpSynthNote(left, right, sampleRate, {
      start: 2.14,
      duration: 0.82,
      freq: n.freq,
      gain: n.gain,
      attack: 0.005,
      decay: 0.38,
      cutoffStart: 8600,
      cutoffEnd: 950,
      resonance: 0.54,
      detuneCents: 12,
      subMix: n.subMix,
      pan: n.pan,
    });
  }

  // Signature sharp 3-note hook melody resolving cleanly on the URL reveal: F5 -> E5 -> D5
  const finalMelody = [
    { start: 2.14, dur: 0.15, freq: 698.46, gain: 0.25, pan: -0.3 }, // F5
    { start: 2.25, dur: 0.15, freq: 659.25, gain: 0.24, pan: 0.3 }, // E5
    { start: 2.36, dur: 0.6, freq: 587.33, gain: 0.31, pan: 0.0 }, // D5 (heroic resolve on URL!)
    { start: 2.36, dur: 0.58, freq: 1174.66, gain: 0.12, pan: 0.15 }, // D6 high sheen
  ];
  for (const note of finalMelody) {
    renderSharpSynthNote(left, right, sampleRate, {
      start: note.start,
      duration: note.dur,
      freq: note.freq,
      gain: note.gain,
      attack: 0.004,
      decay: note.dur * 0.58,
      cutoffStart: 9600,
      cutoffEnd: 1800,
      resonance: 0.58,
      detuneCents: 10,
      subMix: 0,
      pan: note.pan,
    });
  }

  // Crisp bright air impact on CTA drop
  renderNoiseBurst(left, right, sampleRate, {
    start: 2.14,
    duration: 0.28,
    gain: 0.22,
    hpStartHz: 3200,
    hpEndHz: 7800,
    shape: 'decay',
    seed: 606,
  });

  // =========================================================================
  // MASTER BUS: Warm analog-style soft-clipper, peak normalize to -0.8 dBFS,
  // and click-free fade-in (3ms) / fade-out (65ms)
  // =========================================================================
  let peak = 0;
  for (let i = 0; i < numSamples; i += 1) {
    const l = Math.tanh(left[i] * 1.28);
    const r = Math.tanh(right[i] * 1.28);
    left[i] = l;
    right[i] = r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }

  const targetPeak = 0.91; // -0.8 dBFS punchy commercial loudness without clipping
  const norm = peak > 1e-4 ? targetPeak / peak : 1;
  const fadeInSamples = Math.max(1, Math.round(sampleRate * 0.003));
  const fadeOutSamples = Math.max(1, Math.round(sampleRate * 0.065));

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
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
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

/** Returns a cached object URL for an HTMLAudioElement fallback / reliable mobile audio playback. */
export function getOutroPreviewWavUrl(): string | null {
  if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
  if (!cachedPreviewWavUrl) {
    const bytes = getOutroStingerWavBytes();
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
    cachedPreviewWavUrl = URL.createObjectURL(blob);
  }
  return cachedPreviewWavUrl;
}
