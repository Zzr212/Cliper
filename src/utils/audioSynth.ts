import { AUDIO_LIBRARY_CATALOG, getAudioCatalogEntry } from './audioCatalog';

const SAMPLE_RATE = 44100;

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const numSamples = left.length;
  const numChannels = 2;
  const dataBytes = numSamples * numChannels * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < numSamples; i += 1) {
    // Soft tanh limiter preserves punch without digital clipping
    const sl = Math.tanh(left[i] * 0.92);
    const sr = Math.tanh(right[i] * 0.92);
    view.setInt16(pos, Math.round(Math.max(-1, Math.min(1, sl)) * 32767), true);
    view.setInt16(pos + 2, Math.round(Math.max(-1, Math.min(1, sr)) * 32767), true);
    pos += 4;
  }
  return new Uint8Array(buf);
}

function seededNoise(seed: number): () => number {
  let s = seed | 0 || 1234567;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function addStereo(
  left: Float32Array,
  right: Float32Array,
  idx: number,
  sample: number,
  pan = 0 // -1..1
) {
  if (idx < 0 || idx >= left.length) return;
  const clampedPan = Math.max(-1, Math.min(1, pan));
  const lGain = Math.cos(((clampedPan + 1) * Math.PI) / 4);
  const rGain = Math.sin(((clampedPan + 1) * Math.PI) / 4);
  left[idx] += sample * lGain;
  right[idx] += sample * rGain;
}

function renderKick(left: Float32Array, right: Float32Array, startSec: number, punch = 0.55, decaySec = 0.24) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(decaySec * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const freq = 46 + 130 * Math.exp(-t * 36);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * (6.2 / decaySec)) * Math.min(1, t / 0.003);
    const click = Math.exp(-t * 160) * 0.28;
    const val = (Math.sin(phase) + click) * env * punch;
    addStereo(left, right, startIdx + i, val, 0);
  }
}

function render808(left: Float32Array, right: Float32Array, startSec: number, rootHz: number, durSec = 0.45, gain = 0.48) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const freq = rootHz + 95 * Math.exp(-t * 44);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.exp(-t * 4.5) * Math.min(1, t / 0.004);
    const val = Math.tanh(Math.sin(phase) * 1.6) * env * gain;
    addStereo(left, right, startIdx + i, val, 0);
  }
}

function renderSnare(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  rng: () => number,
  gain = 0.28,
  clap = false
) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor((clap ? 0.22 : 0.17) * SAMPLE_RATE);
  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const n = rng();
    lp = lp * 0.65 + n * 0.35;
    const hp = n - lp;
    const env = clap
      ? Math.exp(-t * 18) * (t < 0.025 ? 0.65 + 0.35 * Math.sin(t * 700) : 1)
      : Math.exp(-t * 22);
    const body = clap ? 0 : Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 36) * 0.45;
    addStereo(left, right, startIdx + i, (hp * 0.72 + body) * env * gain, clap ? 0.08 : -0.05);
  }
}

function renderHat(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  rng: () => number,
  gain = 0.11,
  open = false,
  pan = 0.15
) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor((open ? 0.18 : 0.055) * SAMPLE_RATE);
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const n = rng();
    const hp = n - prev * 0.88;
    prev = n;
    const env = Math.exp(-t * (open ? 18 : 65));
    addStereo(left, right, startIdx + i, hp * env * gain, pan);
  }
}

type SynthVoice =
  | 'rhodes'
  | 'pluck'
  | 'pad'
  | 'bell'
  | 'cowbell'
  | 'guitar'
  | 'synth'
  | 'brass'
  | 'violin'
  | 'oriental';

function renderNote(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  midi: number,
  voice: SynthVoice,
  gain: number,
  pan = 0
) {
  if (durSec <= 0.01) return;
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freq = midiToHz(midi);
  const attackSec =
    voice === 'pad'
      ? Math.min(0.45, durSec * 0.35)
      : voice === 'violin' || voice === 'brass'
      ? Math.min(0.08, durSec * 0.2)
      : 0.008;

  let phase = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    const atk = Math.min(1, t / attackSec);
    const rel = t > durSec - 0.06 ? Math.max(0, (durSec - t) / 0.06) : 1;
    let sig = 0;

    if (voice === 'rhodes') {
      const env = Math.exp(-t * 2.2) * atk * rel;
      const bell = Math.exp(-t * 14) * 0.35 * Math.sin(2 * Math.PI * freq * 3 * t);
      sig = (Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(2 * Math.PI * freq * 2 * t) + bell) * env;
    } else if (voice === 'pluck') {
      const env = Math.exp(-t * 7.2) * atk * rel;
      const bright = Math.exp(-t * 18) * 0.55;
      sig =
        (Math.sin(2 * Math.PI * freq * t) +
          bright * Math.sin(2 * Math.PI * freq * 2 * t) +
          bright * 0.45 * Math.sin(2 * Math.PI * freq * 3 * t)) *
        env;
    } else if (voice === 'pad') {
      const env = atk * rel;
      const det = 1.003;
      sig =
        (Math.sin(2 * Math.PI * freq * t) * 0.55 +
          Math.sin(2 * Math.PI * freq * det * t) * 0.28 +
          Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.25) *
        env;
    } else if (voice === 'bell') {
      const env = Math.exp(-t * 3.8) * atk * rel;
      sig =
        (Math.sin(2 * Math.PI * freq * t) * 0.65 +
          Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.25 +
          Math.sin(2 * Math.PI * freq * 4.0 * t) * Math.exp(-t * 10) * 0.22) *
        env;
    } else if (voice === 'cowbell') {
      const env = Math.exp(-t * 9.5) * Math.min(1, t / 0.002);
      const s1 = Math.sin(2 * Math.PI * freq * t);
      const s2 = Math.sin(2 * Math.PI * freq * 1.48 * t);
      sig = Math.tanh((s1 + s2) * 1.7) * env;
    } else if (voice === 'guitar') {
      const env = Math.exp(-t * 3.4) * atk * rel;
      sig =
        (Math.sin(2 * Math.PI * freq * t) * 0.55 +
          Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 5) * 0.35 +
          Math.sin(2 * Math.PI * freq * 3 * t) * Math.exp(-t * 9) * 0.2) *
        env;
    } else if (voice === 'brass') {
      const env = Math.exp(-t * 1.4) * atk * rel;
      const raw =
        Math.sin(2 * Math.PI * freq * t) +
        0.55 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.35 * Math.sin(2 * Math.PI * freq * 3 * t) +
        0.2 * Math.sin(2 * Math.PI * freq * 4 * t);
      sig = Math.tanh(raw * 1.1) * env;
    } else if (voice === 'violin') {
      const vib = 1 + 0.007 * Math.sin(2 * Math.PI * 5.6 * t);
      phase += (2 * Math.PI * freq * vib) / SAMPLE_RATE;
      const env = atk * rel * Math.exp(-t * 0.5);
      const bowed =
        Math.sin(phase) * 0.6 +
        Math.sin(phase * 2) * 0.28 +
        Math.sin(phase * 3) * 0.16 +
        Math.sin(phase * 4) * 0.08;
      sig = bowed * env;
    } else if (voice === 'oriental') {
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 6.5 * t);
      phase += (2 * Math.PI * freq * vib) / SAMPLE_RATE;
      const env = Math.exp(-t * 4.8) * atk * rel;
      const reed =
        Math.sin(phase) * 0.55 +
        Math.sin(phase * 2) * 0.35 +
        Math.sin(phase * 3) * 0.25;
      sig = Math.tanh(reed * 1.25) * env;
    } else {
      // warm synth lead/arp
      const env = Math.exp(-t * 4.2) * atk * rel;
      const sawApprox =
        Math.sin(2 * Math.PI * freq * t) +
        0.45 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.22 * Math.sin(2 * Math.PI * freq * 3 * t);
      sig = Math.tanh(sawApprox * 0.75) * env;
    }

    addStereo(left, right, startIdx + i, sig * gain, pan);
  }
}

interface MusicRecipe {
  bpm: number;
  chords: number[][];
  voice: SynthVoice;
  drumStyle: 'lofi' | 'trap' | 'house' | 'balkan' | 'dnb' | 'minimal' | 'none';
  arp?: boolean;
}

const MUSIC_RECIPES: Record<string, MusicRecipe> = {
  'music-lofi-midnight': {
    bpm: 84,
    chords: [
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [62, 65, 69, 72],
      [55, 59, 62, 65],
    ],
    voice: 'rhodes',
    drumStyle: 'lofi',
  },
  'music-lofi-rain': {
    bpm: 78,
    chords: [
      [58, 62, 65, 69],
      [55, 58, 62, 65],
      [53, 57, 60, 64],
      [55, 58, 62, 67],
    ],
    voice: 'rhodes',
    drumStyle: 'lofi',
    arp: true,
  },
  'music-lofi-vinyl': {
    bpm: 82,
    chords: [
      [63, 67, 70, 74],
      [60, 63, 67, 70],
      [56, 60, 63, 67],
      [58, 62, 65, 68],
    ],
    voice: 'rhodes',
    drumStyle: 'lofi',
  },
  'music-lofi-study': {
    bpm: 76,
    chords: [
      [60, 64, 69, 71],
      [57, 62, 65, 69],
      [55, 59, 64, 67],
      [53, 57, 60, 64],
    ],
    voice: 'bell',
    drumStyle: 'lofi',
    arp: true,
  },
  'music-trap-hype': {
    bpm: 132,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [52, 55, 59],
    ],
    voice: 'bell',
    drumStyle: 'trap',
    arp: true,
  },
  'music-phonk-drift': {
    bpm: 126,
    chords: [
      [55, 58, 62],
      [55, 58, 63],
      [53, 56, 60],
      [50, 55, 58],
    ],
    voice: 'cowbell',
    drumStyle: 'trap',
    arp: true,
  },
  'music-phonk-tokyo': {
    bpm: 136,
    chords: [
      [58, 61, 65],
      [56, 60, 63],
      [54, 58, 61],
      [53, 56, 60],
    ],
    voice: 'cowbell',
    drumStyle: 'trap',
    arp: true,
  },
  'music-trap-drill': {
    bpm: 140,
    chords: [
      [60, 63, 67],
      [59, 63, 68],
      [56, 60, 63],
      [55, 59, 62],
    ],
    voice: 'bell',
    drumStyle: 'trap',
    arp: true,
  },
  'music-balkan-club': {
    bpm: 124,
    chords: [
      [57, 60, 64],
      [58, 62, 65],
      [56, 59, 64],
      [57, 60, 64],
    ],
    voice: 'oriental',
    drumStyle: 'balkan',
    arp: true,
  },
  'music-balkan-summer': {
    bpm: 118,
    chords: [
      [59, 62, 66],
      [55, 59, 62],
      [57, 61, 64],
      [54, 58, 61],
    ],
    voice: 'guitar',
    drumStyle: 'balkan',
    arp: true,
  },
  'music-balkan-melody': {
    bpm: 128,
    chords: [
      [62, 65, 69],
      [63, 67, 70],
      [61, 64, 69],
      [62, 65, 69],
    ],
    voice: 'oriental',
    drumStyle: 'balkan',
    arp: true,
  },
  'music-balkan-bass': {
    bpm: 126,
    chords: [
      [55, 58, 62],
      [56, 60, 63],
      [54, 57, 62],
      [55, 58, 62],
    ],
    voice: 'synth',
    drumStyle: 'balkan',
    arp: true,
  },
  'music-podcast-pulse': {
    bpm: 100,
    chords: [
      [60, 64, 67],
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
    ],
    voice: 'pluck',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-podcast-focus': {
    bpm: 96,
    chords: [
      [62, 65, 69],
      [57, 60, 64],
      [58, 62, 65],
      [55, 58, 62],
    ],
    voice: 'pluck',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-podcast-crime': {
    bpm: 94,
    chords: [
      [53, 56, 60],
      [51, 55, 58],
      [49, 53, 56],
      [48, 52, 55],
    ],
    voice: 'bell',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-podcast-tech': {
    bpm: 104,
    chords: [
      [64, 68, 71],
      [61, 64, 68],
      [57, 61, 64],
      [59, 63, 66],
    ],
    voice: 'pluck',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-cinema-horizon': {
    bpm: 90,
    chords: [
      [57, 64, 69, 72],
      [53, 60, 65, 69],
      [60, 67, 72, 76],
      [55, 62, 67, 71],
    ],
    voice: 'pad',
    drumStyle: 'none',
    arp: true,
  },
  'music-cinema-tension': {
    bpm: 105,
    chords: [
      [50, 57, 62],
      [48, 55, 60],
      [46, 53, 58],
      [45, 52, 57],
    ],
    voice: 'bell',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-cinema-epic': {
    bpm: 110,
    chords: [
      [50, 57, 62, 65],
      [46, 53, 58, 62],
      [48, 55, 60, 64],
      [45, 52, 57, 61],
    ],
    voice: 'brass',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-cinema-victory': {
    bpm: 96,
    chords: [
      [60, 64, 67, 72],
      [65, 69, 72, 77],
      [69, 72, 76, 81],
      [67, 71, 74, 79],
    ],
    voice: 'brass',
    drumStyle: 'minimal',
  },
  'music-house-sunset': {
    bpm: 122,
    chords: [
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
    ],
    voice: 'synth',
    drumStyle: 'house',
  },
  'music-pop-spark': {
    bpm: 118,
    chords: [
      [62, 66, 69],
      [57, 61, 64],
      [59, 62, 66],
      [55, 59, 62],
    ],
    voice: 'pluck',
    drumStyle: 'house',
    arp: true,
  },
  'music-pop-tropical': {
    bpm: 115,
    chords: [
      [65, 69, 72],
      [60, 64, 67],
      [62, 65, 69],
      [58, 62, 65],
    ],
    voice: 'pluck',
    drumStyle: 'balkan',
    arp: true,
  },
  'music-pop-fashion': {
    bpm: 124,
    chords: [
      [54, 57, 61],
      [50, 54, 57],
      [52, 56, 59],
      [49, 53, 56],
    ],
    voice: 'synth',
    drumStyle: 'house',
    arp: true,
  },
  'music-synthwave-neon': {
    bpm: 114,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [60, 64, 67],
      [55, 59, 62],
    ],
    voice: 'synth',
    drumStyle: 'house',
    arp: true,
  },
  'music-tech-minimal': {
    bpm: 112,
    chords: [
      [64, 67, 71],
      [62, 66, 69],
      [60, 64, 67],
      [59, 62, 66],
    ],
    voice: 'bell',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-cyber-industrial': {
    bpm: 120,
    chords: [
      [48, 55, 60],
      [46, 53, 58],
      [44, 51, 56],
      [43, 50, 55],
    ],
    voice: 'synth',
    drumStyle: 'house',
    arp: true,
  },
  'music-dnb-liquid': {
    bpm: 156,
    chords: [
      [60, 63, 67, 70],
      [56, 60, 63, 67],
      [58, 62, 65, 69],
      [55, 58, 62, 65],
    ],
    voice: 'pad',
    drumStyle: 'dnb',
    arp: true,
  },
  'music-acoustic-warm': {
    bpm: 98,
    chords: [
      [55, 59, 62, 67],
      [60, 64, 67, 72],
      [57, 60, 64, 69],
      [50, 57, 62, 66],
    ],
    voice: 'guitar',
    drumStyle: 'minimal',
    arp: true,
  },
  'music-jazz-cafe': {
    bpm: 88,
    chords: [
      [62, 65, 69, 72],
      [55, 59, 62, 65],
      [60, 64, 67, 71],
      [57, 60, 64, 67],
    ],
    voice: 'rhodes',
    drumStyle: 'lofi',
  },
  'music-ambient-cloud': {
    bpm: 72,
    chords: [
      [60, 67, 71, 76],
      [57, 64, 69, 72],
      [53, 60, 65, 69],
      [55, 62, 67, 71],
    ],
    voice: 'pad',
    drumStyle: 'none',
  },
  'music-luxury-groove': {
    bpm: 92,
    chords: [
      [55, 58, 62, 65],
      [51, 55, 58, 62],
      [53, 56, 60, 63],
      [50, 55, 58, 62],
    ],
    voice: 'rhodes',
    drumStyle: 'trap',
  },
};

function synthesizeMusicTrack(id: string, durationSec: number): Uint8Array {
  const recipe = MUSIC_RECIPES[id] ?? MUSIC_RECIPES['music-lofi-midnight'];
  const totalSamples = Math.max(SAMPLE_RATE, Math.round(durationSec * SAMPLE_RATE));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = seededNoise(id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));

  const beatSec = 60 / recipe.bpm;
  const barSec = beatSec * 4;
  const totalBeats = Math.floor(durationSec / beatSec);

  for (let b = 0; b < totalBeats; b += 1) {
    const tBeat = b * beatSec;
    const barIdx = Math.floor(b / 4) % recipe.chords.length;
    const beatInBar = b % 4;
    const chord = recipe.chords[barIdx];

    // Harmonies on bar starts
    if (beatInBar === 0) {
      chord.forEach((midi, idx) => {
        const pan = (idx - (chord.length - 1) / 2) * 0.28;
        renderNote(left, right, tBeat, barSec * 0.96, midi, recipe.voice, 0.14, pan);
      });
      // Bass root
      const rootHz = midiToHz(chord[0] - 24);
      if (recipe.drumStyle === 'trap' || recipe.drumStyle === 'balkan') {
        render808(left, right, tBeat, rootHz, beatSec * 1.4, 0.42);
      } else {
        renderNote(left, right, tBeat, beatSec * 1.8, chord[0] - 24, 'pad', 0.22, 0);
      }
    }

    if (recipe.arp) {
      const steps = 2;
      for (let s = 0; s < steps; s += 1) {
        const note = chord[(b * 2 + s) % chord.length] + (s % 2 === 1 ? 12 : 0);
        const tStep = tBeat + s * (beatSec / 2);
        if (tStep < durationSec - 0.1) {
          renderNote(
            left,
            right,
            tStep,
            beatSec * 0.65,
            note,
            recipe.voice === 'pad' ? 'bell' : recipe.voice,
            0.12,
            s % 2 === 0 ? -0.25 : 0.25
          );
        }
      }
    }

    // Drums
    if (recipe.drumStyle === 'lofi') {
      if (beatInBar === 0 || (beatInBar === 2 && barIdx % 2 === 1)) {
        renderKick(left, right, tBeat, 0.48, 0.26);
      }
      if (beatInBar === 1 || beatInBar === 3) {
        renderSnare(left, right, tBeat, rng, 0.22, false);
      }
      renderHat(left, right, tBeat, rng, 0.06, false, 0.2);
      renderHat(left, right, tBeat + beatSec * 0.54, rng, 0.045, false, -0.2);
    } else if (recipe.drumStyle === 'trap') {
      if (beatInBar === 0 || beatInBar === 2) {
        renderKick(left, right, tBeat, 0.56, 0.2);
      }
      if (beatInBar === 2) {
        renderSnare(left, right, tBeat, rng, 0.3, true);
      }
      const subCount = beatInBar === 3 ? 4 : 2;
      for (let h = 0; h < subCount; h += 1) {
        renderHat(left, right, tBeat + (h * beatSec) / subCount, rng, 0.08, h === 0, h % 2 ? 0.25 : -0.25);
      }
    } else if (recipe.drumStyle === 'balkan') {
      // Reggaeton / Balkan dembow club groove
      renderKick(left, right, tBeat, 0.56, 0.21);
      if (beatInBar === 0 || beatInBar === 2) {
        renderSnare(left, right, tBeat + beatSec * 0.75, rng, 0.26, true);
      }
      if (beatInBar === 1 || beatInBar === 3) {
        renderSnare(left, right, tBeat + beatSec * 0.5, rng, 0.28, true);
      }
      renderHat(left, right, tBeat + beatSec * 0.5, rng, 0.085, true, 0.2);
    } else if (recipe.drumStyle === 'dnb') {
      if (beatInBar === 0 || (beatInBar === 2 && barIdx % 2 === 0)) {
        renderKick(left, right, tBeat, 0.5, 0.18);
      }
      if (beatInBar === 2) {
        renderKick(left, right, tBeat + beatSec * 0.5, 0.46, 0.18);
      }
      if (beatInBar === 1 || beatInBar === 3) {
        renderSnare(left, right, tBeat, rng, 0.28, false);
      }
      renderHat(left, right, tBeat, rng, 0.07, false, -0.18);
      renderHat(left, right, tBeat + beatSec * 0.5, rng, 0.07, false, 0.18);
    } else if (recipe.drumStyle === 'house') {
      renderKick(left, right, tBeat, 0.54, 0.22);
      if (beatInBar === 1 || beatInBar === 3) {
        renderSnare(left, right, tBeat, rng, 0.24, true);
      }
      renderHat(left, right, tBeat + beatSec * 0.5, rng, 0.09, true, 0.22);
    } else if (recipe.drumStyle === 'minimal') {
      if (beatInBar === 0) renderKick(left, right, tBeat, 0.3, 0.2);
      renderHat(left, right, tBeat + beatSec * 0.5, rng, 0.045, false, 0.18);
    }
  }

  // Smooth loop boundary fade (12ms in & out) so looping never clicks
  const loopFadeSamples = Math.floor(0.012 * SAMPLE_RATE);
  for (let i = 0; i < loopFadeSamples && i < totalSamples; i += 1) {
    const f = i / loopFadeSamples;
    left[i] *= f;
    right[i] *= f;
    left[totalSamples - 1 - i] *= f;
    right[totalSamples - 1 - i] *= f;
  }

  return encodeStereoWav(left, right);
}

function synthesizeSfx(id: string, durationSec: number): Uint8Array {
  const totalSamples = Math.max(Math.floor(0.25 * SAMPLE_RATE), Math.round(durationSec * SAMPLE_RATE));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = seededNoise(id.split('').reduce((acc, ch) => acc * 37 + ch.charCodeAt(0), 42));

  if (id === 'sfx-whoosh-fast' || id === 'sfx-whoosh-deep' || id === 'sfx-whoosh-whip' || id === 'sfx-whoosh-flame') {
    const isDeep = id === 'sfx-whoosh-deep' || id === 'sfx-whoosh-flame';
    const isWhip = id === 'sfx-whoosh-whip';
    const isFlame = id === 'sfx-whoosh-flame';
    let lp = 0;
    let lp2 = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.sin(Math.PI * Math.pow(u, isWhip ? 0.55 : 0.75)) * (1 - u * 0.2);
      const cutoff = isDeep
        ? 0.04 + 0.28 * Math.sin(Math.PI * u)
        : isWhip
        ? 0.15 + 0.65 * Math.pow(u, 1.4)
        : 0.1 + 0.5 * Math.sin(Math.PI * u);
      const n = rng();
      lp = lp + cutoff * (n - lp);
      lp2 = lp2 + cutoff * (lp - lp2);
      const pan = -0.5 + u * 1.0;
      const sub = isDeep ? Math.sin(2 * Math.PI * (80 - 34 * u) * t) * (isFlame ? 0.48 : 0.35) : 0;
      const crack = isWhip && u > 0.55 && u < 0.72 ? rng() * Math.exp(-(u - 0.55) * 40) * 0.75 : 0;
      addStereo(left, right, i, (lp2 * 0.95 + sub + crack) * env * 0.76, pan);
    }
  } else if (id === 'sfx-pop-bubble' || id === 'sfx-pop-double') {
    const offsets = id === 'sfx-pop-double' ? [0, 0.16] : [0];
    offsets.forEach((off, idx) => {
      const s0 = Math.floor(off * SAMPLE_RATE);
      const popLen = Math.min(totalSamples - s0, Math.floor(0.32 * SAMPLE_RATE));
      let phase = 0;
      const baseF = idx === 1 ? 330 : 260;
      for (let i = 0; i < popLen; i += 1) {
        const t = i / SAMPLE_RATE;
        const freq = baseF + 640 * Math.pow(Math.min(1, t / 0.085), 0.55);
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.exp(-t * 28) * Math.min(1, t / 0.002);
        addStereo(left, right, s0 + i, Math.sin(phase) * env * 0.85, idx === 1 ? 0.15 : -0.1);
      }
    });
  } else if (id === 'sfx-typewriter-tick' || id === 'sfx-mouse-doubleclick') {
    const clicks = id === 'sfx-mouse-doubleclick' ? [0.01, 0.13] : [0.005];
    clicks.forEach((off, idx) => {
      const s0 = Math.floor(off * SAMPLE_RATE);
      const cLen = Math.min(totalSamples - s0, Math.floor(0.22 * SAMPLE_RATE));
      const pitch = idx === 1 ? 2350 : 1950;
      for (let i = 0; i < cLen; i += 1) {
        const t = i / SAMPLE_RATE;
        const body = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 95);
        const n = rng() * Math.exp(-t * 115);
        addStereo(left, right, s0 + i, (body * 0.55 + n * 0.45) * 0.8, 0);
      }
    });
  } else if (id === 'sfx-keyboard-burst') {
    const keyTimes = [0.02, 0.11, 0.19, 0.29, 0.37, 0.48, 0.56, 0.66, 0.77, 0.86, 0.96];
    keyTimes.forEach((off, idx) => {
      const s0 = Math.floor(off * SAMPLE_RATE);
      const cLen = Math.min(totalSamples - s0, Math.floor(0.08 * SAMPLE_RATE));
      const pitch = 1750 + ((idx * 173) % 550);
      const pan = ((idx % 5) - 2) * 0.14;
      for (let i = 0; i < cLen; i += 1) {
        const t = i / SAMPLE_RATE;
        const body = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * 105);
        const n = rng() * Math.exp(-t * 120);
        addStereo(left, right, s0 + i, (body * 0.5 + n * 0.5) * 0.72, pan);
      }
    });
  } else if (id === 'sfx-notify-chime' || id === 'sfx-coin-reward' || id === 'sfx-correct-ding') {
    const notes =
      id === 'sfx-coin-reward'
        ? [83, 88, 95]
        : id === 'sfx-correct-ding'
        ? [84, 91, 96]
        : [79, 86];
    notes.forEach((midi, idx) => {
      const offset = idx * (id === 'sfx-coin-reward' ? 0.075 : 0.1);
      renderNote(left, right, offset, durationSec - offset, midi, 'bell', 0.48, idx % 2 ? 0.15 : -0.15);
    });
  } else if (id === 'sfx-anime-sparkle') {
    const harpNotes = [72, 76, 79, 83, 84, 88, 91, 95, 96, 100];
    harpNotes.forEach((midi, idx) => {
      const offset = idx * 0.065;
      renderNote(
        left,
        right,
        offset,
        Math.max(0.2, durationSec - offset),
        midi,
        'bell',
        0.34,
        -0.4 + (idx / harpNotes.length) * 0.8
      );
    });
  } else if (id === 'sfx-bass-boom' || id === 'sfx-slam-hit' || id === 'sfx-vine-boom' || id === 'sfx-taiko-drum') {
    const isSlam = id === 'sfx-slam-hit';
    const isVine = id === 'sfx-vine-boom';
    const isTaiko = id === 'sfx-taiko-drum';
    renderKick(left, right, 0.005, 0.92, durationSec * 0.88);
    if (isVine) {
      // Viral Vine Boom signature saturated low-mid 808 thud
      render808(left, right, 0.005, 48, durationSec * 0.9, 0.78);
    }
    let lp = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      lp = lp * 0.82 + rng() * 0.18;
      const decay = isSlam ? 9 : isTaiko ? 6.5 : 4.5;
      const noiseBurst = lp * Math.exp(-t * decay) * (isSlam ? 0.65 : isTaiko ? 0.48 : 0.32);
      const bodyTone = isTaiko
        ? Math.sin(2 * Math.PI * (115 - 35 * Math.min(1, t)) * t) * Math.exp(-t * 5.2) * 0.55
        : isSlam
        ? Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t * 14) * 0.25
        : 0;
      addStereo(left, right, i, noiseBurst + bodyTone, 0);
    }
  } else if (id === 'sfx-braaam-horn') {
    // Inception-style massive low cinematic brass horn
    const hornNotes = [36, 43, 48, 55];
    hornNotes.forEach((midi, idx) => {
      renderNote(left, right, 0.01, durationSec * 0.95, midi, 'brass', 0.36, (idx - 1.5) * 0.22);
    });
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, t / 0.09) * Math.exp(-t * 1.15);
      const sub = Math.tanh(Math.sin(2 * Math.PI * 65.4 * t) * 2.2) * 0.38 * env;
      addStereo(left, right, i, sub, 0);
    }
  } else if (id === 'sfx-glass-shatter') {
    renderSnare(left, right, 0.005, rng, 0.65, true);
    const shards = [92, 95, 98, 101, 103, 106, 108];
    shards.forEach((midi, idx) => {
      const off = 0.01 + idx * 0.045;
      renderNote(
        left,
        right,
        off,
        0.35 + (idx % 3) * 0.15,
        midi,
        'bell',
        0.28,
        ((idx % 4) - 1.5) * 0.3
      );
    });
  } else if (id === 'sfx-riser-tension' || id === 'sfx-riser-reverse' || id === 'sfx-riser-cyber') {
    const isRev = id === 'sfx-riser-reverse';
    const isCyber = id === 'sfx-riser-cyber';
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.pow(u, 2.1) * (u > 0.96 ? (1 - u) / 0.04 : 1);
      const freq = isRev ? 220 : isCyber ? 95 + Math.pow(u, 1.8) * 920 : 120 + u * 640;
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      lp = lp * (0.94 - u * 0.55) + rng() * (0.06 + u * 0.55);
      const gate = isCyber ? 0.55 + 0.45 * Math.sin(2 * Math.PI * (4 + u * 18) * t) : 1;
      const tone = isRev
        ? Math.sin(phase) * 0.5 + Math.sin(phase * 1.25) * 0.3 + Math.sin(phase * 1.5) * 0.3
        : Math.tanh(Math.sin(phase) * 1.8) * 0.5;
      addStereo(left, right, i, (tone * 0.6 + lp * 0.6) * env * gate * 0.78, (u - 0.5) * 0.5);
    }
  } else if (id === 'sfx-heartbeat-sub') {
    // Double lub-dub chest heartbeat x2
    for (const [beatTime, strength] of [
      [0.08, 0.85],
      [0.34, 0.62],
      [1.02, 0.9],
      [1.28, 0.68],
    ]) {
      renderKick(left, right, beatTime, strength, 0.22);
    }
  } else if (id === 'sfx-shutter-snap') {
    renderSnare(left, right, 0.005, rng, 0.55, false);
    renderSnare(left, right, 0.075, rng, 0.45, true);
  } else if (id === 'sfx-record-scratch') {
    let phase = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      const freq = 420 * Math.pow(1 - u * 0.92, 1.5) + 45 * Math.sin(2 * Math.PI * 14 * t);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.min(1, t / 0.005) * Math.max(0, 1 - u);
      const grit = Math.tanh(Math.sin(phase) * 2.4 + rng() * 0.14);
      addStereo(left, right, i, grit * env * 0.65, 0);
    }
  } else if (id === 'sfx-cash-register') {
    renderSnare(left, right, 0.01, rng, 0.32, false);
    renderNote(left, right, 0.08, 0.7, 91, 'bell', 0.46, -0.2);
    renderNote(left, right, 0.19, 0.8, 96, 'bell', 0.5, 0.2);
  } else if (id === 'sfx-censor-beep') {
    // Broadcast 1000 Hz sine censor tone with crisp 4ms edge ramps
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const edge = Math.min(1, t / 0.004) * Math.min(1, (durationSec - t) / 0.004);
      const sig = Math.sin(2 * Math.PI * 1000 * t) * 0.68 * Math.max(0, edge);
      addStereo(left, right, i, sig, 0);
    }
  } else if (id === 'sfx-dun-dun-dun') {
    // Classic 3-hit dramatic suspense stinger
    const hits: Array<{ time: number; dur: number; chord: number[] }> = [
      { time: 0.02, dur: 0.32, chord: [50, 57, 62] },
      { time: 0.36, dur: 0.32, chord: [49, 56, 61] },
      { time: 0.72, dur: 1.08, chord: [48, 54, 60, 63] },
    ];
    hits.forEach((h) => {
      renderKick(left, right, h.time, 0.55, 0.22);
      h.chord.forEach((midi, idx) => {
        renderNote(left, right, h.time, h.dur, midi, 'brass', 0.34, (idx - 1) * 0.2);
      });
    });
  } else if (id === 'sfx-sad-violin') {
    // Expressive sad violin phrase
    const phrase: Array<{ time: number; dur: number; midi: number }> = [
      { time: 0.02, dur: 0.55, midi: 76 },
      { time: 0.58, dur: 0.55, midi: 74 },
      { time: 1.14, dur: 0.5, midi: 72 },
      { time: 1.65, dur: 0.72, midi: 71 },
    ];
    phrase.forEach((p) => {
      renderNote(left, right, p.time, p.dur, p.midi, 'violin', 0.52, 0.05);
      renderNote(left, right, p.time, p.dur, p.midi - 12, 'pad', 0.2, -0.1);
    });
  } else if (id === 'sfx-glitch-zap') {
    let hold = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      if (i % 18 === 0) hold = rng();
      const mod = Math.sin(2 * Math.PI * (140 + u * 720) * t + 3.2 * Math.sin(2 * Math.PI * 48 * t));
      const env = Math.exp(-t * 4.5) * (u > 0.92 ? (1 - u) / 0.08 : 1);
      addStereo(left, right, i, (mod * 0.55 + hold * 0.35) * env * 0.72, Math.sin(u * 18) * 0.4);
    }
  } else if (id === 'sfx-wrong-buzzer') {
    for (const [offset, dur] of [
      [0.01, 0.22],
      [0.28, 0.4],
    ]) {
      const s0 = Math.floor(offset * SAMPLE_RATE);
      const nLen = Math.floor(dur * SAMPLE_RATE);
      for (let i = 0; i < nLen; i += 1) {
        const t = i / SAMPLE_RATE;
        const env = Math.min(1, t / 0.01) * Math.max(0, 1 - t / dur);
        const s =
          Math.tanh(Math.sin(2 * Math.PI * 138 * t) * 2 + Math.sin(2 * Math.PI * 145 * t) * 2) * 0.35;
        addStereo(left, right, s0 + i, s * env, 0);
      }
    }
  } else {
    // sfx-applause-stinger / uplifting finale chord
    [60, 64, 67, 71, 72, 76].forEach((midi, idx) => {
      renderNote(left, right, idx * 0.035, durationSec - idx * 0.035, midi, 'pad', 0.22, (idx - 2.5) * 0.2);
      renderNote(left, right, idx * 0.035, durationSec * 0.85, midi + 12, 'bell', 0.11, (idx - 2.5) * 0.22);
    });
  }

  return encodeStereoWav(left, right);
}

export function synthesizeAudioLibraryTrack(id: string): Uint8Array | null {
  const entry = getAudioCatalogEntry(id);
  if (!entry) return null;
  if (entry.kind === 'music') {
    return synthesizeMusicTrack(entry.id, entry.durationSec);
  }
  return synthesizeSfx(entry.id, entry.durationSec);
}

export { AUDIO_LIBRARY_CATALOG };
