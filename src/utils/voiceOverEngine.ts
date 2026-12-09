import type { CaptionSegment, CaptionWord, VoiceOverPreset } from '../types/studio';
import { encodeStereoWavBytes } from './outroSound';

export const VOICE_OVER_SAMPLE_RATE = 44100;

export const VOICE_OVER_PRESETS: VoiceOverPreset[] = [
  // ================= MALE VOICES (12) =================
  {
    id: 'vo-marko-deep',
    name: 'Marko — Deep Narrator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Studio Baritone',
    styleTag: 'Documentary & Story',
    description: 'Dubok, autoritativan muški glas za priče, dokumentarce i ozbiljne short klipove.',
    f0Hz: 104,
    formants: [480, 1380, 2420],
    warmth: 0.85,
    breathiness: 0.14,
    defaultSpeed: 1.0,
    speechLangCode: 'hr-HR',
  },
  {
    id: 'vo-matej-hype',
    name: 'Matej — Viral Shorts Creator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Modern Dynamic',
    styleTag: 'TikTok & Reels Hype',
    description: 'Brz, energičan i jasan muški glas idealan za TikTok, Reels i YouTube Shorts.',
    f0Hz: 128,
    formants: [540, 1580, 2650],
    warmth: 0.65,
    breathiness: 0.12,
    defaultSpeed: 1.12,
    speechLangCode: 'sr-RS',
  },
  {
    id: 'vo-nikola-cinema',
    name: 'Nikola — Cinema Trailer',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Epic Bass',
    styleTag: 'Movie Trailer',
    description: 'Filmski duboki bas sa bogatom rezonancom za dramatične najave i motivaciju.',
    f0Hz: 92,
    formants: [440, 1260, 2320],
    warmth: 0.92,
    breathiness: 0.18,
    defaultSpeed: 0.94,
    speechLangCode: 'bs-BA',
  },
  {
    id: 'vo-luka-podcast',
    name: 'Luka — Podcast Host',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Warm Conversational',
    styleTag: 'Podcast & Vlog',
    description: 'Topao, prirodan studijski glas kao sa profesionalnog podkasta (Shure SM7B ton).',
    f0Hz: 116,
    formants: [510, 1460, 2500],
    warmth: 0.82,
    breathiness: 0.15,
    defaultSpeed: 1.02,
    speechLangCode: 'hr-HR',
  },
  {
    id: 'vo-stefan-tech',
    name: 'Stefan — Tech & Finance',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Crisp Baritone',
    styleTag: 'Explainer & Biz',
    description: 'Precizan, čist i uvjerljiv muški glas za biznis, kripto, AI i edukativne klipove.',
    f0Hz: 121,
    formants: [525, 1520, 2580],
    warmth: 0.72,
    breathiness: 0.1,
    defaultSpeed: 1.06,
    speechLangCode: 'sr-RS',
  },
  {
    id: 'vo-davor-sport',
    name: 'Davor — Arena Comentator',
    gender: 'male',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'High Energy',
    styleTag: 'Gaming & Sports',
    description: 'Moćan komentatorski glas sa visokom dinamikom za gejming i sportske highlightse.',
    f0Hz: 134,
    formants: [565, 1640, 2720],
    warmth: 0.62,
    breathiness: 0.11,
    defaultSpeed: 1.15,
    speechLangCode: 'bs-BA',
  },
  {
    id: 'vo-adam-us',
    name: 'Adam — Viral Narrator (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'American Deep',
    styleTag: 'Viral Storytelling',
    description: 'Iconic deep American narrator voice used in top viral shorts and documentaries.',
    f0Hz: 102,
    formants: [475, 1360, 2410],
    warmth: 0.88,
    breathiness: 0.14,
    defaultSpeed: 1.04,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-marcus-motivational',
    name: 'Marcus — Stoic Motivation (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'Gravel Baritone',
    styleTag: 'Mindset & Gym',
    description: 'Commanding, resonant baritone tailored for gym, discipline, and stoic edits.',
    f0Hz: 96,
    formants: [455, 1310, 2360],
    warmth: 0.9,
    breathiness: 0.2,
    defaultSpeed: 0.95,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-oliver-uk',
    name: 'Oliver — BBC Documentary (UK)',
    gender: 'male',
    language: 'English (UK)',
    accentLabel: 'British RP',
    styleTag: 'Luxury & History',
    description: 'Refined British studio narrator with velvet warmth and crystal articulation.',
    f0Hz: 112,
    formants: [495, 1440, 2510],
    warmth: 0.8,
    breathiness: 0.13,
    defaultSpeed: 1.0,
    speechLangCode: 'en-GB',
  },
  {
    id: 'vo-ethan-hype',
    name: 'Ethan — Fast Creator (US)',
    gender: 'male',
    language: 'English (US)',
    accentLabel: 'Gen-Z Creator',
    styleTag: 'MrBeast / Fast Pace',
    description: 'Punchy, fast-paced creator voice designed for high-retention first 3-second hooks.',
    f0Hz: 132,
    formants: [555, 1620, 2690],
    warmth: 0.64,
    breathiness: 0.1,
    defaultSpeed: 1.16,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-lukas-de',
    name: 'Lukas — Studio Pro (DE)',
    gender: 'male',
    language: 'Deutsch (DE)',
    accentLabel: 'Hochdeutsch',
    styleTag: 'Business & Reels',
    description: 'Professionelle, tiefe männliche Stimme für DACH-Markt Shorts und Erklärvideos.',
    f0Hz: 110,
    formants: [490, 1410, 2480],
    warmth: 0.81,
    breathiness: 0.12,
    defaultSpeed: 1.02,
    speechLangCode: 'de-DE',
  },
  {
    id: 'vo-carlos-es',
    name: 'Carlos — Locutor Pro (ES)',
    gender: 'male',
    language: 'Español',
    accentLabel: 'Neutral Studio',
    styleTag: 'Viral & Cine',
    description: 'Voz masculina cálida y potente para narraciones virales y contenido global.',
    f0Hz: 114,
    formants: [505, 1450, 2520],
    warmth: 0.83,
    breathiness: 0.14,
    defaultSpeed: 1.04,
    speechLangCode: 'es-ES',
  },

  // ================= FEMALE VOICES (12) =================
  {
    id: 'vo-ana-warm',
    name: 'Ana — Warm Storyteller',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Velvet Alto',
    styleTag: 'Story & Lifestyle',
    description: 'Topao, prijatan i prirodan ženski glas za priče, lifestyle, putovanja i vlogove.',
    f0Hz: 196,
    formants: [660, 1880, 2920],
    warmth: 0.86,
    breathiness: 0.18,
    defaultSpeed: 1.0,
    speechLangCode: 'hr-HR',
  },
  {
    id: 'vo-maja-tiktok',
    name: 'Maja — Viral TikTok & Reels',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Upbeat Creator',
    styleTag: 'Viral Hook',
    description: 'Moderan, vedar i prepoznatljiv ženski glas za viralne TikTok i Instagram Reels klipove.',
    f0Hz: 224,
    formants: [720, 2060, 3120],
    warmth: 0.68,
    breathiness: 0.14,
    defaultSpeed: 1.12,
    speechLangCode: 'sr-RS',
  },
  {
    id: 'vo-elena-studio',
    name: 'Elena — Crisp Studio Anchor',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Broadcast Pro',
    styleTag: 'News & Explainer',
    description: 'Kristalno jasan televizijski i studijski glas za vijesti, tutorijale i recenzije.',
    f0Hz: 204,
    formants: [680, 1940, 2980],
    warmth: 0.76,
    breathiness: 0.11,
    defaultSpeed: 1.05,
    speechLangCode: 'bs-BA',
  },
  {
    id: 'vo-sara-aesthetic',
    name: 'Sara — Soft Aesthetic & ASMR',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Soft Intimate',
    styleTag: 'Aesthetic & Beauty',
    description: 'Nježan, smirujući glas sa blagim dahom za estetske klipove, beauty i motivaciju.',
    f0Hz: 212,
    formants: [695, 1980, 3040],
    warmth: 0.9,
    breathiness: 0.28,
    defaultSpeed: 0.94,
    speechLangCode: 'hr-HR',
  },
  {
    id: 'vo-klara-promo',
    name: 'Klara — Commercial & Brand',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Agency Voice',
    styleTag: 'Ads & E-Commerce',
    description: 'Uvjerljiv reklamni ženski glas za prezentaciju proizvoda, brendova i UGC oglasa.',
    f0Hz: 218,
    formants: [705, 2010, 3070],
    warmth: 0.78,
    breathiness: 0.13,
    defaultSpeed: 1.08,
    speechLangCode: 'sr-RS',
  },
  {
    id: 'vo-nina-podcast',
    name: 'Nina — Deep Podcast Alto',
    gender: 'female',
    language: 'Balkan (BS/HR/SR)',
    accentLabel: 'Rich Alto',
    styleTag: 'Psychology & Docs',
    description: 'Dublji, baršunasti ženski alto glas koji ulijeva povjerenje u edukativnim temama.',
    f0Hz: 182,
    formants: [635, 1810, 2850],
    warmth: 0.88,
    breathiness: 0.16,
    defaultSpeed: 0.98,
    speechLangCode: 'bs-BA',
  },
  {
    id: 'vo-chloe-us',
    name: 'Chloe — Viral Creator (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'California Bright',
    styleTag: 'TikTok & UGC',
    description: 'Bright, expressive American female voice loved by UGC creators and viral shorts.',
    f0Hz: 226,
    formants: [730, 2080, 3150],
    warmth: 0.72,
    breathiness: 0.15,
    defaultSpeed: 1.12,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-sophia-cinema',
    name: 'Sophia — Velvet Narrator (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'Warm Cinema Alto',
    styleTag: 'Story & Essay',
    description: 'Warm, cinematic female alto ideal for video essays, luxury brands, and storytelling.',
    f0Hz: 188,
    formants: [648, 1840, 2890],
    warmth: 0.89,
    breathiness: 0.19,
    defaultSpeed: 0.98,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-amelia-uk',
    name: 'Amelia — London Studio (UK)',
    gender: 'female',
    language: 'English (UK)',
    accentLabel: 'Modern British',
    styleTag: 'Editorial & Luxury',
    description: 'Sophisticated British female voice with poised cadence and studio clarity.',
    f0Hz: 206,
    formants: [685, 1950, 3010],
    warmth: 0.82,
    breathiness: 0.14,
    defaultSpeed: 1.02,
    speechLangCode: 'en-GB',
  },
  {
    id: 'vo-mila-soft',
    name: 'Mila — Whisper Aesthetic (US)',
    gender: 'female',
    language: 'English (US)',
    accentLabel: 'Soft Airy',
    styleTag: 'Aesthetic & Calm',
    description: 'Gentle, intimate airy female voice for calming reels, wellness, and poetry.',
    f0Hz: 214,
    formants: [700, 1990, 3060],
    warmth: 0.91,
    breathiness: 0.3,
    defaultSpeed: 0.92,
    speechLangCode: 'en-US',
  },
  {
    id: 'vo-hanna-de',
    name: 'Hanna — Creator Pro (DE)',
    gender: 'female',
    language: 'Deutsch (DE)',
    accentLabel: 'Modern Deutsch',
    styleTag: 'Reels & Marketing',
    description: 'Klare, sympathische weibliche Stimme für Social-Media-Clips und Produktvideos.',
    f0Hz: 208,
    formants: [690, 1960, 3020],
    warmth: 0.8,
    breathiness: 0.14,
    defaultSpeed: 1.04,
    speechLangCode: 'de-DE',
  },
  {
    id: 'vo-valeria-es',
    name: 'Valeria — Voz Viral (ES)',
    gender: 'female',
    language: 'Español',
    accentLabel: 'Latam / España',
    styleTag: 'TikTok & Shorts',
    description: 'Voz femenina expresiva y natural para shorts, tutoriales y narraciones.',
    f0Hz: 216,
    formants: [705, 2005, 3080],
    warmth: 0.81,
    breathiness: 0.15,
    defaultSpeed: 1.06,
    speechLangCode: 'es-ES',
  },
];

export function getVoiceOverPresetById(voiceId: string): VoiceOverPreset {
  return VOICE_OVER_PRESETS.find((v) => v.id === voiceId) ?? VOICE_OVER_PRESETS[0];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface VoiceOverWordTiming {
  word: string;
  startSec: number;
  endSec: number;
  pauseAfterSec: number;
}

/**
 * Computes natural speech cadence word timings for a script based on syllable length,
 * punctuation pauses (commas, periods, questions), and speech speed multiplier.
 */
export function computeVoiceOverWordTimings(
  scriptText: string,
  speed = 1.0
): { words: VoiceOverWordTiming[]; totalDurationSec: number } {
  const safeSpeed = clamp(Number.isFinite(speed) ? speed : 1.0, 0.6, 1.8);
  const tokens = (scriptText || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { words: [], totalDurationSec: 0 };
  }

  const words: VoiceOverWordTiming[] = [];
  let cursor = 0.08; // gentle breath lead-in

  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i];
    const cleanLen = raw.replace(/[^a-zA-Z0-9čćžšđČĆŽŠĐäöüßÄÖÜáéíóúñ]/g, '').length;
    // Estimate syllable count from vowel clusters or character length
    const vowelMatches = raw.match(/[aeiouyAEIOUYäöüáéíóú]+/g);
    const syllables = Math.max(1, vowelMatches ? vowelMatches.length : Math.ceil(cleanLen / 3));

    const baseWordDur = (0.14 + syllables * 0.085 + Math.min(4, cleanLen * 0.012)) / safeSpeed;
    const hasPeriod = /[.!?…]$/.test(raw);
    const hasComma = /[,;:—–-]$/.test(raw);
    const pauseAfterSec = (hasPeriod ? 0.26 : hasComma ? 0.13 : 0.032) / safeSpeed;

    const startSec = round2(cursor);
    const endSec = round2(cursor + Math.max(0.11, baseWordDur));
    words.push({
      word: raw,
      startSec,
      endSec,
      pauseAfterSec: round2(pauseAfterSec),
    });

    cursor = endSec + pauseAfterSec;
  }

  const totalDurationSec = round2(Math.max(0.6, cursor + 0.12));
  return { words, totalDurationSec };
}

/**
 * Generates word-synced CaptionSegment[] from the Voice Over script so that titles/captions
 * automatically align to the spoken Voice Over word-by-word!
 */
export function buildSyncedCaptionsFromVoiceOver(
  scriptText: string,
  startOffsetSec = 0,
  speed = 1.0,
  maxWordsPerSegment = 5
): { segments: CaptionSegment[]; durationSec: number } {
  const { words, totalDurationSec } = computeVoiceOverWordTimings(scriptText, speed);
  if (words.length === 0) {
    return { segments: [], durationSec: 0 };
  }

  const safeOffset = Math.max(0, Number.isFinite(startOffsetSec) ? startOffsetSec : 0);
  const segments: CaptionSegment[] = [];
  let chunk: CaptionWord[] = [];
  let segIndex = 1;

  const flushChunk = () => {
    if (chunk.length === 0) return;
    segments.push({
      id: `vo-seg-${segIndex++}`,
      start: chunk[0].start,
      end: chunk[chunk.length - 1].end,
      text: chunk.map((w) => w.word).join(' '),
      words: chunk,
    });
    chunk = [];
  };

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    chunk.push({
      word: w.word,
      start: round2(safeOffset + w.startSec),
      end: round2(safeOffset + w.endSec),
    });

    const endsSentence = /[.!?…]$/.test(w.word);
    const endsClause = /[,;:]$/.test(w.word) && chunk.length >= 3;
    if (chunk.length >= maxWordsPerSegment || endsSentence || endsClause) {
      flushChunk();
    }
  }
  flushChunk();

  return {
    segments,
    durationSec: totalDurationSec,
  };
}

/**
 * Maps a word token into a sequence of vowel/consonant formant targets for realistic vocal-tract articulation
 * when using the deterministic offline formant speech synthesizer fallback.
 */
function extractWordFormantTrajectory(
  word: string,
  baseFormants: [number, number, number]
): Array<{ f1: number; f2: number; f3: number; nasal: number; sibilant: number }> {
  const lower = word.toLowerCase();
  const frames: Array<{ f1: number; f2: number; f3: number; nasal: number; sibilant: number }> = [];
  const scale1 = baseFormants[0] / 520;
  const scale2 = baseFormants[1] / 1500;
  const scale3 = baseFormants[2] / 2550;

  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i];
    if ('aáä'.includes(ch)) {
      frames.push({ f1: 730 * scale1, f2: 1150 * scale2, f3: 2450 * scale3, nasal: 0, sibilant: 0 });
    } else if ('eéě'.includes(ch)) {
      frames.push({ f1: 530 * scale1, f2: 1840 * scale2, f3: 2520 * scale3, nasal: 0, sibilant: 0 });
    } else if ('iíy'.includes(ch)) {
      frames.push({ f1: 310 * scale1, f2: 2220 * scale2, f3: 2850 * scale3, nasal: 0, sibilant: 0 });
    } else if ('oóö'.includes(ch)) {
      frames.push({ f1: 560 * scale1, f2: 920 * scale2, f3: 2410 * scale3, nasal: 0, sibilant: 0 });
    } else if ('uúü'.includes(ch)) {
      frames.push({ f1: 340 * scale1, f2: 880 * scale2, f3: 2280 * scale3, nasal: 0, sibilant: 0 });
    } else if ('mnnj'.includes(ch)) {
      frames.push({ f1: 300 * scale1, f2: 1250 * scale2, f3: 2150 * scale3, nasal: 0.45, sibilant: 0 });
    } else if ('szšžcčćf'.includes(ch)) {
      frames.push({ f1: 420 * scale1, f2: 1680 * scale2, f3: 2780 * scale3, nasal: 0, sibilant: 0.32 });
    } else if ('rlv'.includes(ch)) {
      frames.push({ f1: 440 * scale1, f2: 1320 * scale2, f3: 1950 * scale3, nasal: 0.1, sibilant: 0 });
    }
  }

  if (frames.length === 0) {
    frames.push({
      f1: baseFormants[0],
      f2: baseFormants[1],
      f3: baseFormants[2],
      nasal: 0,
      sibilant: 0,
    });
  }
  return frames;
}

/**
 * Deterministic multi-formant vocal tract speech cadence synthesizer fallback.
 * Produces a clean, natural-prosody 16-bit stereo WAV buffer synchronized to the exact
 * word timings of `scriptText`, used when neural cloud TTS is offline or unreachable.
 */
export function synthesizeFormantVoiceOverWav(params: {
  scriptText: string;
  voiceId: string;
  speed?: number;
  pitchShiftPct?: number; // -20..+20
  sampleRate?: number;
}): { wavBytes: Uint8Array; durationSec: number } {
  const sampleRate = params.sampleRate ?? VOICE_OVER_SAMPLE_RATE;
  const preset = getVoiceOverPresetById(params.voiceId);
  const speed = clamp(params.speed ?? preset.defaultSpeed ?? 1.0, 0.7, 1.6);
  const pitchMult = clamp(1 + (params.pitchShiftPct ?? 0) / 100, 0.75, 1.3);

  const { words, totalDurationSec } = computeVoiceOverWordTimings(params.scriptText, speed);
  const safeDur = Math.max(0.8, Math.min(90, totalDurationSec));
  const numSamples = Math.round(safeDur * sampleRate);

  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  const baseF0 = preset.f0Hz * pitchMult;
  let glottalPhase = 0;

  for (let wIdx = 0; wIdx < words.length; wIdx += 1) {
    const w = words[wIdx];
    const startSample = Math.max(0, Math.floor(w.startSec * sampleRate));
    const endSample = Math.min(numSamples, Math.floor(w.endSec * sampleRate));
    const wordSamples = endSample - startSample;
    if (wordSamples <= 0) continue;

    const trajectory = extractWordFormantTrajectory(w.word, preset.formants);
    const isQuestion = /\?$/.test(w.word);
    const isSentenceEnd = /[.!…]$/.test(w.word);
    const phrasePos = wIdx / Math.max(1, words.length - 1);

    // Filter state for 3 vocal tract formants
    let bp1 = 0,
      lp1 = 0;
    let bp2 = 0,
      lp2 = 0;
    let bp3 = 0,
      lp3 = 0;

    const attackSamples = Math.max(1, Math.min(wordSamples * 0.22, 0.024 * sampleRate));
    const releaseSamples = Math.max(1, Math.min(wordSamples * 0.28, 0.038 * sampleRate));

    for (let i = 0; i < wordSamples; i += 1) {
      const u = i / Math.max(1, wordSamples - 1);
      const tPos = u * (trajectory.length - 1);
      const idx0 = Math.floor(tPos);
      const idx1 = Math.min(trajectory.length - 1, idx0 + 1);
      const frac = tPos - idx0;

      const f1Hz = trajectory[idx0].f1 + (trajectory[idx1].f1 - trajectory[idx0].f1) * frac;
      const f2Hz = trajectory[idx0].f2 + (trajectory[idx1].f2 - trajectory[idx0].f2) * frac;
      const f3Hz = trajectory[idx0].f3 + (trajectory[idx1].f3 - trajectory[idx0].f3) * frac;
      const sibilant =
        trajectory[idx0].sibilant + (trajectory[idx1].sibilant - trajectory[idx0].sibilant) * frac;

      // Natural human intonation contour across word & sentence
      const stressContour = 1 + 0.06 * Math.sin(u * Math.PI) - 0.07 * phrasePos;
      const endInflection = isQuestion
        ? 1 + 0.14 * Math.pow(u, 2)
        : isSentenceEnd
          ? 1 - 0.09 * Math.pow(u, 1.5)
          : 1;
      const microJitter = 1 + 0.006 * Math.sin((startSample + i) * 0.0011);
      const f0 = baseF0 * stressContour * endInflection * microJitter;

      glottalPhase = (glottalPhase + f0 / sampleRate) % 1;

      // Rosenberg-style soft glottal pulse (rich warm vocal harmonics without buzz)
      const gp = glottalPhase;
      const glottal =
        gp < 0.42
          ? 0.5 * (1 - Math.cos((Math.PI * gp) / 0.42))
          : gp < 0.62
            ? Math.cos(((gp - 0.42) / 0.2) * (Math.PI / 2))
            : 0;
      const centeredGlottal = (glottal - 0.28) * 1.6 + Math.sin(gp * Math.PI * 2) * preset.warmth * 0.55;

      // Subtle breath / sibilance excitation
      const noise = Math.sin((startSample + i) * 12.9898) * 43758.5453;
      const white = (noise - Math.floor(noise)) * 2 - 1;
      const excitation = centeredGlottal + white * (preset.breathiness * 0.14 + sibilant * 0.25);

      // 3 parallel vocal-tract formant resonators
      const k1 = Math.min(0.65, 2 * Math.sin((Math.PI * f1Hz) / sampleRate));
      const hp1 = excitation - lp1 - 0.18 * bp1;
      bp1 += k1 * hp1;
      lp1 += k1 * bp1;

      const k2 = Math.min(0.75, 2 * Math.sin((Math.PI * f2Hz) / sampleRate));
      const hp2 = excitation - lp2 - 0.14 * bp2;
      bp2 += k2 * hp2;
      lp2 += k2 * bp2;

      const k3 = Math.min(0.82, 2 * Math.sin((Math.PI * f3Hz) / sampleRate));
      const hp3 = excitation - lp3 - 0.12 * bp3;
      bp3 += k3 * hp3;
      lp3 += k3 * bp3;

      const syllablePulse = 0.78 + 0.22 * Math.sin(u * Math.PI * Math.max(1, trajectory.length * 0.6));
      const envA =
        i < attackSamples ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attackSamples) : 1;
      const rem = wordSamples - 1 - i;
      const envR =
        rem < releaseSamples ? 0.5 - 0.5 * Math.cos((Math.PI * rem) / releaseSamples) : 1;
      const env = envA * envR * syllablePulse;

      const vocalSample =
        Math.tanh((lp1 * 0.52 + bp1 * 0.65 + bp2 * 0.38 + bp3 * 0.18) * 0.85) * env * 0.78;

      left[startSample + i] = vocalSample;
      right[startSample + i] = vocalSample;
    }
  }

  const wavBytes = encodeStereoWavBytes({
    sampleRate,
    durationSec: safeDur,
    left,
    right,
  });

  return { wavBytes, durationSec: safeDur };
}
