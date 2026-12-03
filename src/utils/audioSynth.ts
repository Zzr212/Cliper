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

function renderNote(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  midi: number,
  voice: 'rhodes' | 'pluck' | 'pad' | 'bell' | 'cowbell' | 'guitar' | 'synth',
  gain: number,
  pan = 0
) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freq = midiToHz(midi);
  const attackSec = voice === 'pad' ? Math.min(0.45, durSec * 0.35) : 0.008;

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
  voice: 'rhodes' | 'pluck' | 'pad' | 'bell' | 'cowbell' | 'guitar' | 'synth';
  drumStyle: 'lofi' | 'trap' | 'house' | 'minimal' | 'none';
  arp?: boolean;
  bassOctaveShift?: number;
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

    // Harmonies on bar starts & beat 2 syncopation
    if (beatInBar === 0) {
      chord.forEach((midi, idx) => {
        const pan = (idx - (chord.length - 1) / 2) * 0.28;
        renderNote(left, right, tBeat, barSec * 0.96, midi, recipe.voice, 0.14, pan);
      });
      // Bass root
      const rootHz = midiToHz(chord[0] - 24);
      if (recipe.drumStyle === 'trap') {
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

  // Smooth loop boundary fade (8ms in & out) so looping never clicks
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
  const rng = seededNoise(id.length * 919 + 42);

  if (id === 'sfx-whoosh-fast' || id === 'sfx-whoosh-deep') {
    const isDeep = id === 'sfx-whoosh-deep';
    let lp = 0;
    let lp2 = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - u * 0.2);
      const cutoff = isDeep ? 0.04 + 0.28 * Math.sin(Math.PI * u) : 0.1 + 0.5 * Math.sin(Math.PI * u);
      const n = rng();
      lp = lp + cutoff * (n - lp);
      lp2 = lp2 + cutoff * (lp - lp2);
      const pan = -0.45 + u * 0.9;
      const sub = isDeep ? Math.sin(2 * Math.PI * (75 - 30 * u) * t) * 0.35 : 0;
      addStereo(left, right, i, (lp2 * 0.95 + sub) * env * 0.72, pan);
    }
  } else if (id === 'sfx-pop-bubble') {
    let phase = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const freq = 260 + 620 * Math.pow(Math.min(1, t / 0.09), 0.55);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.exp(-t * 28) * Math.min(1, t / 0.002);
      addStereo(left, right, i, Math.sin(phase) * env * 0.85, 0);
    }
  } else if (id === 'sfx-typewriter-tick') {
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const body = Math.sin(2 * Math.PI * 1950 * t) * Math.exp(-t * 95);
      const n = rng() * Math.exp(-t * 110);
      addStereo(left, right, i, (body * 0.55 + n * 0.45) * 0.78, 0);
    }
  } else if (id === 'sfx-notify-chime' || id === 'sfx-coin-reward') {
    const notes = id === 'sfx-coin-reward' ? [83, 88, 95] : [79, 86];
    notes.forEach((midi, idx) => {
      const offset = idx * (id === 'sfx-coin-reward' ? 0.075 : 0.12);
      renderNote(left, right, offset, durationSec - offset, midi, 'bell', 0.48, idx % 2 ? 0.15 : -0.15);
    });
  } else if (id === 'sfx-bass-boom' || id === 'sfx-slam-hit') {
    const isSlam = id === 'sfx-slam-hit';
    renderKick(left, right, 0.005, 0.9, durationSec * 0.85);
    let lp = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      lp = lp * 0.82 + rng() * 0.18;
      const noiseBurst = lp * Math.exp(-t * (isSlam ? 9 : 4.5)) * (isSlam ? 0.65 : 0.35);
      const metallic = isSlam ? Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t * 14) * 0.25 : 0;
      addStereo(left, right, i, noiseBurst + metallic, 0);
    }
  } else if (id === 'sfx-riser-tension' || id === 'sfx-riser-reverse') {
    const isRev = id === 'sfx-riser-reverse';
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const u = t / durationSec;
      const env = Math.pow(u, 2.2) * (u > 0.96 ? (1 - u) / 0.04 : 1);
      const freq = isRev ? 220 : 120 + u * 640;
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      lp = lp * (0.94 - u * 0.55) + rng() * (0.06 + u * 0.55);
      const tone = isRev
        ? Math.sin(phase) * 0.5 + Math.sin(phase * 1.25) * 0.3 + Math.sin(phase * 1.5) * 0.3
        : Math.tanh(Math.sin(phase) * 1.8) * 0.5;
      addStereo(left, right, i, (tone * 0.6 + lp * 0.6) * env * 0.78, (u - 0.5) * 0.5);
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
