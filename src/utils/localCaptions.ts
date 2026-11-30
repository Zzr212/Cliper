import type { CaptionSegment, PlayerHeightMode } from '../types/studio';
import { distributeWordTimings } from './captionTiming';

export interface SpeechInterval {
  start: number;
  end: number;
}

/**
 * Pure state machine for the side-margin drag gesture on the video player stage:
 * - Pull down (deltaY >= threshold): default (50%) -> expanded70 (70%) -> full100 (100%)
 * - Pull up (deltaY <= -threshold): single pull from 100% or 70% returns immediately to default (50%)
 */
export function nextPlayerHeightMode(
  current: PlayerHeightMode,
  deltaY: number,
  threshold = 44
): PlayerHeightMode {
  if (deltaY >= threshold) {
    if (current === 'default') return 'expanded70';
    if (current === 'expanded70') return 'full100';
    return 'full100';
  }
  if (deltaY <= -threshold) {
    return 'default';
  }
  return current;
}

function parseTimestampToken(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number.parseFloat(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return nums[0] * 60 + nums[1];
  }
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

/**
 * Parses standard .SRT and .VTT subtitle files locally in the browser (zero API required).
 */
export function parseSrtOrVtt(raw: string): CaptionSegment[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const segments: CaptionSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].toUpperCase().startsWith('WEBVTT') || lines[0].toUpperCase().startsWith('NOTE')) {
      continue;
    }

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const arrowParts = timeLine.split('-->');
    if (arrowParts.length < 2) continue;

    const start = parseTimestampToken(arrowParts[0]);
    const endToken = arrowParts[1].trim().split(/\s+/)[0];
    const end = parseTimestampToken(endToken);
    if (start === null || end === null || end <= start) continue;

    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text) continue;

    const roundedStart = Math.round(start * 100) / 100;
    const roundedEnd = Math.round(Math.max(roundedStart + 0.2, end) * 100) / 100;

    segments.push({
      id: `srt-${segments.length + 1}-${Math.round(roundedStart * 100)}`,
      start: roundedStart,
      end: roundedEnd,
      text,
      words: distributeWordTimings(text, roundedStart, roundedEnd),
    });
  }

  return segments;
}

/**
 * Converts FFmpeg `silencedetect` stderr logs into active speech intervals inside [clipStart, clipEnd].
 */
export function parseSilenceDetectOutput(
  stderr: string,
  clipStart: number,
  clipEnd: number
): SpeechInterval[] {
  const duration = Math.max(0.5, clipEnd - clipStart);
  const silences: { start: number; end: number }[] = [];
  let pendingStart: number | null = null;

  for (const line of stderr.split('\n')) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (startMatch) {
      pendingStart = Number.parseFloat(startMatch[1]);
    }
    const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
    if (endMatch) {
      const sEnd = Number.parseFloat(endMatch[1]);
      const sStart = pendingStart !== null ? pendingStart : 0;
      silences.push({ start: Math.max(0, sStart), end: Math.min(duration, sEnd) });
      pendingStart = null;
    }
  }

  if (pendingStart !== null && pendingStart < duration) {
    silences.push({ start: Math.max(0, pendingStart), end: duration });
  }

  // Invert silence ranges into speech windows
  const speech: SpeechInterval[] = [];
  let cursor = 0;
  for (const sil of silences) {
    if (sil.start - cursor >= 0.25) {
      speech.push({
        start: Math.round((clipStart + cursor) * 100) / 100,
        end: Math.round((clipStart + sil.start) * 100) / 100,
      });
    }
    cursor = Math.max(cursor, sil.end);
  }
  if (duration - cursor >= 0.25) {
    speech.push({
      start: Math.round((clipStart + cursor) * 100) / 100,
      end: Math.round((clipStart + duration) * 100) / 100,
    });
  }

  // Split overly long speech intervals (> 3.2s) into snappy short-form chunks
  const chunked: SpeechInterval[] = [];
  const maxChunk = 2.8;
  for (const win of speech) {
    const span = win.end - win.start;
    if (span <= maxChunk) {
      chunked.push(win);
    } else {
      const count = Math.ceil(span / maxChunk);
      const step = span / count;
      for (let i = 0; i < count; i++) {
        const s = Math.round((win.start + i * step) * 100) / 100;
        const e = Math.round((i === count - 1 ? win.end : win.start + (i + 1) * step) * 100) / 100;
        if (e - s >= 0.25) chunked.push({ start: s, end: e });
      }
    }
  }

  // If entire clip had no pauses or silent track, divide evenly into 2.5s caption slots
  if (chunked.length === 0) {
    const slotDur = Math.min(2.6, Math.max(1.4, duration / Math.max(1, Math.round(duration / 2.4))));
    for (let t = clipStart; t < clipEnd - 0.2; t += slotDur) {
      const s = Math.round(t * 100) / 100;
      const e = Math.round(Math.min(clipEnd, t + slotDur - 0.08) * 100) / 100;
      if (e - s >= 0.25) chunked.push({ start: s, end: e });
    }
  }

  return chunked;
}

/**
 * Splits a plain text script cleanly according to short-form pacing and aligns
 * every chunk proportionally across the given voice-activity intervals.
 */
export function alignScriptToIntervals(
  script: string,
  intervals: SpeechInterval[],
  pace: 'short' | 'medium' | 'sentence' = 'short'
): CaptionSegment[] {
  const words = script
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (words.length === 0 || intervals.length === 0) return [];

  const maxWordsPerLine = pace === 'short' ? 4 : pace === 'medium' ? 6 : 10;

  // Group words into natural lines
  const lines: string[] = [];
  let buf: string[] = [];
  for (const w of words) {
    buf.push(w);
    const endsSentence = /[.!?]$/.test(w);
    if (buf.length >= maxWordsPerLine || (endsSentence && buf.length >= 2)) {
      lines.push(buf.join(' '));
      buf = [];
    }
  }
  if (buf.length > 0) lines.push(buf.join(' '));

  // Distribute lines across available speech intervals by duration weight
  const totalSpeechDur = intervals.reduce((acc, i) => acc + Math.max(0.2, i.end - i.start), 0);
  const totalChars = lines.reduce((acc, l) => acc + Math.max(4, l.length), 0);

  // Flatten intervals into a continuous speech timeline, then map back to real video timestamps
  const segments: CaptionSegment[] = [];
  let speechCursor = 0;

  const speechOffsetToVideoTime = (offset: number): number => {
    let remaining = Math.max(0, offset);
    for (const iv of intervals) {
      const len = Math.max(0.2, iv.end - iv.start);
      if (remaining <= len) {
        return iv.start + remaining;
      }
      remaining -= len;
    }
    return intervals[intervals.length - 1].end;
  };

  lines.forEach((line, idx) => {
    const share = (Math.max(4, line.length) / totalChars) * totalSpeechDur;
    const rawStart = speechOffsetToVideoTime(speechCursor);
    speechCursor += share;
    const rawEnd =
      idx === lines.length - 1
        ? intervals[intervals.length - 1].end
        : Math.max(rawStart + 0.35, speechOffsetToVideoTime(speechCursor - 0.04));

    const start = Math.round(rawStart * 100) / 100;
    const end = Math.round(Math.max(start + 0.25, rawEnd) * 100) / 100;

    segments.push({
      id: `local-${idx + 1}-${Math.round(start * 100)}`,
      start,
      end,
      text: line,
      words: distributeWordTimings(line, start, end),
    });
  });

  return segments;
}

export function buildTimedSpeechDrafts(intervals: SpeechInterval[]): CaptionSegment[] {
  return intervals.map((iv, idx) => {
    const text = `Caption line ${idx + 1}`;
    const start = Math.round(iv.start * 100) / 100;
    const end = Math.round(Math.max(start + 0.3, iv.end) * 100) / 100;
    return {
      id: `vad-${idx + 1}-${Math.round(start * 100)}`,
      start,
      end,
      text,
      words: distributeWordTimings(text, start, end),
    };
  });
}

const WHISPER_ISO_TO_NAME: Record<string, string> = {
  en: 'english',
  bs: 'bosnian',
  hr: 'croatian',
  sr: 'serbian',
  de: 'german',
  es: 'spanish',
  fr: 'french',
  it: 'italian',
  tr: 'turkish',
  pt: 'portuguese',
  nl: 'dutch',
  pl: 'polish',
  ru: 'russian',
  sl: 'slovenian',
  sq: 'albanian',
  ar: 'arabic',
  uk: 'ukrainian',
  ro: 'romanian',
  hu: 'hungarian',
  cs: 'czech',
  sk: 'slovak',
  bg: 'bulgarian',
  mk: 'macedonian',
  el: 'greek',
  sv: 'swedish',
  no: 'norwegian',
  da: 'danish',
  fi: 'finnish',
  ja: 'japanese',
  ko: 'korean',
  zh: 'chinese',
};

const LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
  en: 'English',
  bs: 'Bosnian',
  hr: 'Croatian',
  sr: 'Serbian',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  tr: 'Turkish',
  pt: 'Portuguese',
  nl: 'Dutch',
  pl: 'Polish',
  ru: 'Russian',
  sl: 'Slovenian',
  sq: 'Albanian',
  ar: 'Arabic',
  uk: 'Ukrainian',
};

export interface NormalizedCaptionLanguage {
  isAuto: boolean;
  isoCode?: string;
  whisperName?: string;
  displayLabel: string;
}

/**
 * Normalizes a UI language code (e.g. 'auto', 'bs-BA', 'hr-HR', 'en-US')
 * into consistent parameters for Local Whisper, Groq Whisper, and Gemini.
 */
export function normalizeCaptionLanguageParam(raw?: string): NormalizedCaptionLanguage {
  if (!raw || raw.trim().toLowerCase() === 'auto') {
    return {
      isAuto: true,
      displayLabel: 'Auto-detected language',
    };
  }
  const iso = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (iso === 'bs') {
    return {
      isAuto: false,
      isoCode: 'hr', // Whisper has substantially stronger training data on 'hr' (mutually intelligible Latin script)
      whisperName: 'croatian',
      displayLabel: 'Bosnian / Croatian (Latin script)',
    };
  }
  const whisperName = WHISPER_ISO_TO_NAME[iso];
  const displayLabel = LANGUAGE_DISPLAY_NAMES[iso] ?? iso.toUpperCase();
  return {
    isAuto: false,
    isoCode: iso,
    whisperName,
    displayLabel,
  };
}

export interface WhisperLanguageDetectionResult {
  isoCode: string;
  whisperLanguage: string;
  displayLabel: string;
  score: number;
  topCandidates: Array<{ code: string; score: number }>;
}

/**
 * Pure decoder-logit classifier for Whisper ONNX models.
 * Selects the highest-scoring language token from `generation_config.lang_to_id`.
 * When Bosnian/Croatian/Serbian is detected during auto-detect, prefers Latin-script
 * Croatian if Croatian/Bosnian is within 2.5 logit points of Serbian so Balkan speech
 * renders in clean Latin script rather than Cyrillic.
 */
export function selectBestWhisperLanguageFromLogits(
  logits: ArrayLike<number>,
  langToId: Record<string, number>
): WhisperLanguageDetectionResult {
  const candidates: Array<{ code: string; score: number }> = [];

  for (const [token, tokenId] of Object.entries(langToId)) {
    if (tokenId < 0 || tokenId >= logits.length) continue;
    const score = logits[tokenId];
    if (!Number.isFinite(score)) continue;
    const code = token.replace(/^<\|/, '').replace(/\|>$/, '').toLowerCase();
    if (!code) continue;
    candidates.push({ code, score });
  }

  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return {
      isoCode: 'en',
      whisperLanguage: 'english',
      displayLabel: 'English',
      score: 0,
      topCandidates: [],
    };
  }

  let best = candidates[0];

  // For South Slavic Latin clarity: if 'sr' or 'bs' wins, prefer 'hr' when 'hr' is a close runner-up
  // because Whisper Small produces markedly cleaner Bosnian/Croatian Latin output with 'croatian'.
  if (best.code === 'sr' || best.code === 'bs') {
    const hrCand = candidates.find((c) => c.code === 'hr');
    if (hrCand && best.score - hrCand.score <= 2.5) {
      best = hrCand;
    }
  }

  const whisperLanguage = WHISPER_ISO_TO_NAME[best.code] ?? best.code;
  const displayLabel =
    best.code === 'hr' || best.code === 'bs'
      ? 'Bosnian / Croatian'
      : LANGUAGE_DISPLAY_NAMES[best.code] ?? best.code.toUpperCase();

  return {
    isoCode: best.code,
    whisperLanguage,
    displayLabel,
    score: Math.round(best.score * 100) / 100,
    topCandidates: candidates.slice(0, 5).map((c) => ({
      code: c.code,
      score: Math.round(c.score * 100) / 100,
    })),
  };
}

/**
 * Converts exact word-level timestamps (e.g. from Groq Whisper Large v3 Turbo)
 * into clean, pace-grouped CaptionSegments clamped to [clipStart, clipEnd].
 */
export function buildSegmentsFromTimedWords(
  timedWords: Array<{ word: string; start: number; end: number }>,
  clipStart: number,
  clipEnd: number,
  pace: 'short' | 'medium' | 'sentence' = 'short'
): CaptionSegment[] {
  const cleaned = timedWords
    .map((w) => ({
      word: String(w.word ?? '').trim(),
      start: Number(w.start),
      end: Number(w.end),
    }))
    .filter((w) => w.word.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end));

  if (cleaned.length === 0) return [];

  const maxWords = pace === 'short' ? 4 : pace === 'medium' ? 6 : 10;
  const maxPauseSec = pace === 'short' ? 0.55 : 0.85;
  const groups: Array<typeof cleaned> = [];
  let buf: typeof cleaned = [];

  for (let i = 0; i < cleaned.length; i++) {
    const w = cleaned[i];
    const prev = buf[buf.length - 1];
    const hasPause = prev && w.start - prev.end > maxPauseSec;
    if (hasPause && buf.length > 0) {
      groups.push(buf);
      buf = [];
    }
    buf.push(w);
    const endsSentence = /[.!?]$/.test(w.word);
    if (buf.length >= maxWords || (endsSentence && buf.length >= 2)) {
      groups.push(buf);
      buf = [];
    }
  }
  if (buf.length > 0) groups.push(buf);

  const segments: CaptionSegment[] = [];
  for (let idx = 0; idx < groups.length; idx++) {
    const grp = groups[idx];
    const segStart = Math.max(
      clipStart,
      Math.min(clipEnd - 0.15, clipStart + Math.max(0, grp[0].start))
    );
    const segEnd = Math.max(
      segStart + 0.25,
      Math.min(clipEnd, clipStart + Math.max(grp[grp.length - 1].end, grp[0].start + 0.25))
    );
    const roundedStart = Math.round(segStart * 100) / 100;
    const roundedEnd = Math.round(segEnd * 100) / 100;
    const text = grp.map((w) => w.word).join(' ');
    const words = grp.map((w) => {
      const ws = Math.max(roundedStart, Math.min(roundedEnd - 0.05, clipStart + w.start));
      const we = Math.max(ws + 0.05, Math.min(roundedEnd, clipStart + w.end));
      return {
        word: w.word,
        start: Math.round(ws * 100) / 100,
        end: Math.round(we * 100) / 100,
      };
    });

    segments.push({
      id: `asr-${idx + 1}-${Math.round(roundedStart * 100)}`,
      start: roundedStart,
      end: Math.round(roundedEnd * 100) / 100,
      text,
      words,
    });
  }

  return segments;
}

export interface SpeechChunkWindow {
  start: number;
  end: number;
  hasSpeech: boolean;
}

export interface LanguageDetectionWindow {
  startSample: number;
  endSample: number;
  startSec: number;
  endSec: number;
  score: number;
}

/**
 * Computes fixed-duration RMS energy frames (default 50ms) from mono float PCM samples.
 */
export function computeSpeechRmsFrames(
  samples: Float32Array,
  sampleRate = 16000,
  frameSec = 0.05
): number[] {
  const step = Math.max(1, Math.round(sampleRate * frameSec));
  const frames: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    const end = Math.min(samples.length, i + step);
    let sumSq = 0;
    let count = 0;
    for (let j = i; j < end; j += 2) {
      const v = samples[j];
      sumSq += v * v;
      count++;
    }
    frames.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
  }
  return frames;
}

/**
 * Picks up to `maxWindows` distinct high-speech-modulation windows across the audio
 * (skipping leading silence, car engine hum, or flat instrumental pads) for reliable
 * multi-window language auto-detection.
 */
export function selectLanguageDetectionWindows(
  samples: Float32Array,
  sampleRate = 16000,
  windowSec = 16,
  maxWindows = 3
): LanguageDetectionWindow[] {
  const totalSec = samples.length / sampleRate;
  if (samples.length === 0 || totalSec <= 0.1) return [];

  if (totalSec <= windowSec + 2) {
    return [
      {
        startSample: 0,
        endSample: samples.length,
        startSec: 0,
        endSec: Math.round(totalSec * 100) / 100,
        score: 1,
      },
    ];
  }

  const frameSec = 0.05;
  const rmsFrames = computeSpeechRmsFrames(samples, sampleRate, frameSec);
  const framesPerWin = Math.max(4, Math.round(windowSec / frameSec));
  const stepFrames = Math.max(1, Math.round(2.0 / frameSec)); // 2s stride

  const sortedAll = [...rmsFrames].sort((a, b) => a - b);
  const noiseFloor = sortedAll[Math.floor(sortedAll.length * 0.2)] ?? 0.005;

  const candidates: LanguageDetectionWindow[] = [];

  for (let f = 0; f + framesPerWin <= rmsFrames.length; f += stepFrames) {
    let sum = 0;
    let deltaSum = 0;
    let activeCount = 0;
    let prev = rmsFrames[f];

    for (let k = f; k < f + framesPerWin; k++) {
      const val = rmsFrames[k];
      sum += val;
      deltaSum += Math.abs(val - prev);
      prev = val;
      if (val > Math.max(0.012, noiseFloor * 1.35)) {
        activeCount++;
      }
    }

    const meanRms = sum / framesPerWin;
    const meanDelta = deltaSum / Math.max(1, framesPerWin - 1);
    const activeRatio = activeCount / framesPerWin;
    // Syllable-modulated speech has sharp energy transitions (meanDelta / meanRms)
    const modulation = meanRms > 0.003 ? meanDelta / (meanRms + 0.004) : 0;
    const score = modulation * Math.sqrt(meanRms) * (0.25 + activeRatio);

    const startSec = Math.round(f * frameSec * 100) / 100;
    const endSec = Math.round(Math.min(totalSec, (f + framesPerWin) * frameSec) * 100) / 100;
    candidates.push({
      startSample: Math.round(startSec * sampleRate),
      endSample: Math.min(samples.length, Math.round(endSec * sampleRate)),
      startSec,
      endSec,
      score,
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  const selected: LanguageDetectionWindow[] = [];
  const minGapSec = windowSec * 0.65;
  for (const cand of candidates) {
    if (selected.length >= maxWindows) break;
    const overlaps = selected.some(
      (s) => Math.abs(s.startSec - cand.startSec) < minGapSec
    );
    if (!overlaps && cand.score > 0) {
      selected.push(cand);
    }
  }

  if (selected.length === 0) {
    const endSample = Math.min(samples.length, Math.round(windowSec * sampleRate));
    return [
      {
        startSample: 0,
        endSample,
        startSec: 0,
        endSec: Math.round((endSample / sampleRate) * 100) / 100,
        score: 0,
      },
    ];
  }

  return selected.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Aggregates Whisper language token logits across multiple speech windows via log-softmax
 * consensus voting, preventing single-window background noise from misidentifying language.
 */
export function aggregateWhisperLanguageLogits(
  windowLogits: ArrayLike<number>[],
  langToId: Record<string, number>
): WhisperLanguageDetectionResult {
  if (windowLogits.length === 0) {
    return selectBestWhisperLanguageFromLogits([], langToId);
  }
  if (windowLogits.length === 1) {
    return selectBestWhisperLanguageFromLogits(windowLogits[0], langToId);
  }

  const totals = new Map<string, number>();

  for (const logits of windowLogits) {
    let maxVal = -Infinity;
    const validEntries: Array<{ code: string; val: number }> = [];
    for (const [token, tokenId] of Object.entries(langToId)) {
      if (tokenId < 0 || tokenId >= logits.length) continue;
      const val = logits[tokenId];
      if (!Number.isFinite(val)) continue;
      const code = token.replace(/^<\|/, '').replace(/\|>$/, '').toLowerCase();
      if (!code) continue;
      validEntries.push({ code, val });
      if (val > maxVal) maxVal = val;
    }
    if (validEntries.length === 0) continue;

    let expSum = 0;
    for (const e of validEntries) {
      expSum += Math.exp(e.val - maxVal);
    }
    const logZ = maxVal + Math.log(Math.max(1e-12, expSum));

    for (const e of validEntries) {
      const logProb = e.val - logZ;
      totals.set(e.code, (totals.get(e.code) ?? 0) + logProb);
    }
  }

  const candidates = Array.from(totals.entries())
    .map(([code, score]) => ({ code, score }))
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return selectBestWhisperLanguageFromLogits([], langToId);
  }

  let best = candidates[0];
  if (best.code === 'sr' || best.code === 'bs') {
    const hrCand = candidates.find((c) => c.code === 'hr');
    if (hrCand && best.score - hrCand.score <= 2.5) {
      best = hrCand;
    }
  }

  const whisperLanguage = WHISPER_ISO_TO_NAME[best.code] ?? best.code;
  const displayLabel =
    best.code === 'hr' || best.code === 'bs'
      ? 'Bosnian / Croatian'
      : LANGUAGE_DISPLAY_NAMES[best.code] ?? best.code.toUpperCase();

  return {
    isoCode: best.code,
    whisperLanguage,
    displayLabel,
    score: Math.round(best.score * 100) / 100,
    topCandidates: candidates.slice(0, 5).map((c) => ({
      code: c.code,
      score: Math.round(c.score * 100) / 100,
    })),
  };
}

/**
 * Splits a clip [clipStart, clipEnd] at natural low-energy pause valleys into windows of
 * ~16–22 seconds so both Whisper and LLM models stay well inside their optimal sync horizon
 * and never drop the second half of longer videos.
 */
export function splitAudioIntoSpeechWindows(
  rmsFrames: number[],
  clipStart: number,
  clipEnd: number,
  frameSec = 0.05,
  targetWindowSec = 18,
  minWindowSec = 9,
  maxWindowSec = 22
): SpeechChunkWindow[] {
  const safeDur = Math.max(0.5, clipEnd - clipStart);

  const windowHasSpeech = (wStart: number, wEnd: number): boolean => {
    if (rmsFrames.length === 0) return true;
    const f0 = Math.max(0, Math.floor((wStart - clipStart) / frameSec));
    const f1 = Math.min(rmsFrames.length, Math.ceil((wEnd - clipStart) / frameSec));
    if (f1 <= f0) return true;
    const slice = rmsFrames.slice(f0, f1).sort((a, b) => a - b);
    const maxRms = slice[slice.length - 1] ?? 0;
    const p90 = slice[Math.floor(slice.length * 0.9)] ?? 0;
    return maxRms >= 0.0055 && p90 >= 0.0028;
  };

  if (safeDur <= maxWindowSec) {
    return [
      {
        start: Math.round(clipStart * 100) / 100,
        end: Math.round(clipEnd * 100) / 100,
        hasSpeech: windowHasSpeech(clipStart, clipEnd),
      },
    ];
  }

  const windows: SpeechChunkWindow[] = [];
  let cursor = clipStart;

  while (cursor < clipEnd - 0.5) {
    const remaining = clipEnd - cursor;
    if (remaining <= maxWindowSec) {
      const s = Math.round(cursor * 100) / 100;
      const e = Math.round(clipEnd * 100) / 100;
      windows.push({ start: s, end: e, hasSpeech: windowHasSpeech(s, e) });
      break;
    }

    const searchFrom = cursor + minWindowSec;
    const searchTo = Math.min(clipEnd - 3, cursor + maxWindowSec);
    const idealTime = cursor + targetWindowSec;

    let bestSplit = Math.min(clipEnd - 2, idealTime);
    if (rmsFrames.length > 0 && searchTo > searchFrom) {
      const fFrom = Math.max(0, Math.floor((searchFrom - clipStart) / frameSec));
      const fTo = Math.min(rmsFrames.length - 4, Math.ceil((searchTo - clipStart) / frameSec));
      let bestCost = Infinity;

      for (let f = fFrom; f <= fTo; f++) {
        // Average 200ms (4 frames) so we land cleanly inside a natural word pause
        const valleyRms =
          (rmsFrames[f] +
            (rmsFrames[f + 1] ?? rmsFrames[f]) +
            (rmsFrames[f + 2] ?? rmsFrames[f]) +
            (rmsFrames[f + 3] ?? rmsFrames[f])) /
          4;
        const t = clipStart + (f + 1.5) * frameSec;
        const distPenalty = Math.abs(t - idealTime) * 0.0015;
        const cost = valleyRms + distPenalty;
        if (cost < bestCost) {
          bestCost = cost;
          bestSplit = t;
        }
      }
    }

    const s = Math.round(cursor * 100) / 100;
    const e = Math.round(Math.max(s + 2, bestSplit) * 100) / 100;
    windows.push({ start: s, end: e, hasSpeech: windowHasSpeech(s, e) });
    cursor = e;
  }

  return windows;
}

const KNOWN_HALLUCINATION_EXACT = new Set([
  'you',
  'thank you',
  'thanks for watching',
  'thanks for listening',
  'bye',
  'music',
  'foreign',
  'applause',
  'silence',
  'subtitles by',
  'amara org',
  'we ll be right back',
  'well be right back',
  'hvala što pratite kanal',
  'hvala sto pratite kanal',
  'hvala na pažnji',
  'hvala na paznji',
  'hvala na gledanju',
  'pretplatite se na kanal',
  'prijevod',
  'titlovi',
  'muzika',
]);

/**
 * Detects Whisper/LLM silence hallucinations, n-gram repetition loops, and
 * consonant-soup noise gibberish (e.g. "ZDNJK", "ZD NJK", "NJKE").
 */
export function isWhisperHallucinationText(text: string): boolean {
  const rawStripped = text
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!rawStripped) return true;
  const cleaned = rawStripped.toLowerCase();
  if (KNOWN_HALLUCINATION_EXACT.has(cleaned)) return true;

  const rawWords = rawStripped.split(' ').filter(Boolean);
  const words = cleaned.split(' ').filter(Boolean);

  // Detect 4+ identical repeated words (e.g. "tebi tebi tebi tebi")
  if (words.length >= 4 && new Set(words).size === 1) {
    return true;
  }

  // Detect consonant-soup hallucinations (tokens with zero vowels and no Croatian syllabic-r,
  // 5+ consecutive consonants, or short ALL-CAPS impossible consonant clusters like NJKE)
  const hasRealVowelOrSyllabicR = (w: string): boolean => {
    if (/[aeiouyаеиоу]/i.test(w)) return true;
    // Croatian/Bosnian syllabic r between consonants (e.g. trg, krv, prst, crn, brz, vrh)
    return /[bcdfghjklmnpqstvxzčćžšđ]r[bcdfghjklmnpqstvxzčćžšđ]/i.test(w);
  };

  if (
    words.length > 0 &&
    words.every((w) => w.length >= 2 && !hasRealVowelOrSyllabicR(w))
  ) {
    return true;
  }

  if (words.some((w) => /[bcdfghjklmnpqrstvwxz]{5,}/i.test(w))) {
    return true;
  }

  const isAllCapsNoise =
    rawWords.length <= 2 &&
    rawWords.every((w) => w.length >= 2 && w.length <= 6 && w === w.toUpperCase() && /[A-Z]/.test(w));
  if (isAllCapsNoise) {
    const letters = cleaned.replace(/\s+/g, '');
    const vowelCount = (letters.match(/[aeiouy]/g) ?? []).length;
    if (letters.length >= 4 && vowelCount / letters.length <= 0.28) {
      return true;
    }
  }

  return false;
}

/**
 * Enforces the user's caption pacing limit (short <= 4, medium <= 6, sentence <= 10 words)
 * on any merged/proofread segment while preserving existing word timestamps when available.
 */
export function splitCaptionSegmentByPace(
  seg: CaptionSegment,
  pace: 'short' | 'medium' | 'sentence' = 'short'
): CaptionSegment[] {
  const maxWords = pace === 'short' ? 4 : pace === 'medium' ? 6 : 10;
  const segWords =
    Array.isArray(seg.words) && seg.words.length > 0
      ? seg.words
      : distributeWordTimings(seg.text, seg.start, seg.end);

  const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= maxWords) {
    return [seg];
  }

  const useExistingWords = segWords.length === tokens.length;
  const out: CaptionSegment[] = [];
  const totalSpan = Math.max(0.25, seg.end - seg.start);
  let cursor = seg.start;

  for (let i = 0; i < tokens.length; i += maxWords) {
    const sliceTokens = tokens.slice(i, i + maxWords);
    const sliceText = sliceTokens.join(' ');
    if (useExistingWords) {
      const subWords = segWords.slice(i, i + maxWords);
      const s = Math.max(seg.start, subWords[0].start);
      const e = Math.max(s + 0.2, Math.min(seg.end, subWords[subWords.length - 1].end));
      out.push({
        id: `${seg.id}-${out.length + 1}`,
        start: Math.round(s * 100) / 100,
        end: Math.round(e * 100) / 100,
        text: sliceText,
        words: subWords.map((w) => ({
          word: w.word,
          start: Math.round(Math.max(s, Math.min(e - 0.04, w.start)) * 100) / 100,
          end: Math.round(Math.max(s + 0.04, Math.min(e, w.end)) * 100) / 100,
        })),
      });
    } else {
      const dur = Math.max(0.22, (sliceTokens.length / tokens.length) * totalSpan);
      const s = Math.round(cursor * 100) / 100;
      const e = Math.round(
        (i + maxWords >= tokens.length ? seg.end : Math.min(seg.end, cursor + dur)) * 100
      ) / 100;
      const safeE = Math.max(s + 0.22, e);
      out.push({
        id: `${seg.id}-${out.length + 1}`,
        start: s,
        end: safeE,
        text: sliceText,
        words: distributeWordTimings(sliceText, s, safeE),
      });
      cursor = safeE;
    }
  }

  return out;
}

/**
 * Tightens segment [start, end] against the 50ms acoustic RMS profile so captions
 * never linger over dead silence or appear before speech begins.
 */
export function snapSegmentToAcousticBounds(
  segStart: number,
  segEnd: number,
  rmsFrames: number[],
  clipStart: number,
  frameSec = 0.05
): { start: number; end: number; hasEnergy: boolean } {
  if (rmsFrames.length === 0) {
    return { start: segStart, end: segEnd, hasEnergy: true };
  }

  const fStart = Math.max(0, Math.floor((segStart - clipStart) / frameSec));
  const fEnd = Math.min(rmsFrames.length - 1, Math.floor((segEnd - clipStart) / frameSec));
  if (fEnd < fStart) {
    return { start: segStart, end: segEnd, hasEnergy: true };
  }

  let peak = 0;
  for (let f = fStart; f <= fEnd; f++) {
    if (rmsFrames[f] > peak) peak = rmsFrames[f];
  }

  if (peak < 0.0028) {
    return { start: segStart, end: segEnd, hasEnergy: false };
  }

  const activeThreshold = Math.max(0.0032, peak * 0.16);
  let firstActive = fStart;
  while (firstActive < fEnd && rmsFrames[firstActive] < activeThreshold) {
    firstActive++;
  }
  let lastActive = fEnd;
  while (lastActive > firstActive && rmsFrames[lastActive] < activeThreshold) {
    lastActive--;
  }

  const snappedStart = Math.max(segStart, clipStart + firstActive * frameSec - 0.1);
  const snappedEnd = Math.min(segEnd, clipStart + (lastActive + 1) * frameSec + 0.14);

  if (snappedEnd - snappedStart < 0.22) {
    return { start: segStart, end: Math.max(segStart + 0.25, segEnd), hasEnergy: true };
  }

  return {
    start: Math.round(snappedStart * 100) / 100,
    end: Math.round(snappedEnd * 100) / 100,
    hasEnergy: true,
  };
}

/**
 * Normalizes chunked LLM/ASR segments to global video timestamps, auto-correcting models
 * that return chunk-relative offsets (0..winDur) instead of global timestamps.
 */
export function normalizeChunkSegmentsToWindow(
  rawSegments: Array<{ start: number; end: number; text: string }>,
  winStart: number,
  winEnd: number,
  globalStart: number,
  globalEnd: number,
  rmsFrames: number[] = [],
  frameSec = 0.05
): CaptionSegment[] {
  const valid = rawSegments
    .map((s) => ({
      start: Number(s.start),
      end: Number(s.end),
      text: String(s.text ?? '').replace(/\s+/g, ' ').trim(),
    }))
    .filter(
      (s) =>
        s.text.length > 0 &&
        Number.isFinite(s.start) &&
        Number.isFinite(s.end) &&
        !isWhisperHallucinationText(s.text)
    );

  if (valid.length === 0) return [];

  const winDur = Math.max(0.5, winEnd - winStart);
  const maxReturned = Math.max(...valid.map((s) => s.end));
  const minReturned = Math.min(...valid.map((s) => s.start));
  // If chunk starts >= 2s into video and returned timestamps look relative to 0, shift by +winStart
  const looksRelative =
    winStart >= 1.5 && minReturned < winStart - 1.0 && maxReturned <= winDur + 1.5;

  const minBound = Math.max(globalStart, winStart);
  const maxBound = Math.min(globalEnd, winEnd);

  const normalized: CaptionSegment[] = [];

  for (let idx = 0; idx < valid.length; idx++) {
    const item = valid[idx];
    let s = looksRelative ? winStart + item.start : item.start;
    let e = looksRelative ? winStart + item.end : item.end;

    s = Math.max(minBound, Math.min(maxBound - 0.2, s));
    e = Math.max(s + 0.22, Math.min(maxBound, e));

    if (rmsFrames.length > 0) {
      const snapped = snapSegmentToAcousticBounds(s, e, rmsFrames, globalStart, frameSec);
      if (!snapped.hasEnergy) continue;
      s = snapped.start;
      e = Math.max(s + 0.22, snapped.end);
    }

    const rStart = Math.round(s * 100) / 100;
    const rEnd = Math.round(e * 100) / 100;

    normalized.push({
      id: `cap-${Math.round(rStart * 100)}-${idx + 1}`,
      start: rStart,
      end: rEnd,
      text: item.text,
      words: distributeWordTimings(item.text, rStart, rEnd),
    });
  }

  return normalized;
}

/**
 * Applies a constant linear gain when an audio recording is very quiet so both
 * speech-activity detection and Whisper ASR hear faint voices clearly without
 * nonlinearly pumping silence noise upward.
 */
export function normalizeAudioPeakLinear(
  samples: Float32Array,
  targetPeak = 0.72,
  maxGain = 8
): Float32Array {
  if (samples.length === 0) return samples;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  if (peak <= 0.0004 || peak >= 0.35) {
    return samples;
  }
  const gain = Math.min(maxGain, targetPeak / peak);
  if (gain <= 1.05) return samples;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const scaled = samples[i] * gain;
    out[i] = scaled > 1 ? 1 : scaled < -1 ? -1 : scaled;
  }
  return out;
}

/**
 * Sanitizes raw word-level ASR timestamps (e.g. from Groq Whisper) inside [0, maxDurationSec],
 * removing empty/hallucinated tokens and enforcing strictly monotonic, non-overlapping spans.
 */
export function sanitizeTimedWords(
  rawWords: Array<{ word?: string; start?: number; end?: number }>,
  maxDurationSec: number
): Array<{ word: string; start: number; end: number }> {
  const safeMax = Math.max(0.2, maxDurationSec);
  const out: Array<{ word: string; start: number; end: number }> = [];
  let prevStart = 0;

  for (const item of rawWords) {
    const cleanedWord = String(item.word ?? '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanedWord || isWhisperHallucinationText(cleanedWord)) continue;

    const rawS = Number(item.start);
    const rawE = Number(item.end);
    if (!Number.isFinite(rawS)) continue;

    const start = Math.max(prevStart, Math.min(safeMax - 0.04, Math.max(0, rawS)));
    const fallbackEnd = start + Math.max(0.12, Math.min(0.65, cleanedWord.length * 0.055));
    const end = Math.max(
      start + 0.04,
      Math.min(safeMax, Number.isFinite(rawE) && rawE > start ? rawE : fallbackEnd)
    );

    out.push({
      word: cleanedWord,
      start: Math.round(start * 1000) / 1000,
      end: Math.round(end * 1000) / 1000,
    });
    prevStart = start;
  }

  return out;
}

const GROQ_LANGUAGE_TO_ISO: Record<string, string> = {
  english: 'en',
  bosnian: 'hr',
  croatian: 'hr',
  serbian: 'hr',
  german: 'de',
  spanish: 'es',
  french: 'fr',
  italian: 'it',
  turkish: 'tr',
  portuguese: 'pt',
  dutch: 'nl',
  polish: 'pl',
  russian: 'ru',
  slovenian: 'sl',
  albanian: 'sq',
  arabic: 'ar',
  ukrainian: 'uk',
  romanian: 'ro',
  hungarian: 'hu',
  czech: 'cs',
  slovak: 'sk',
  bulgarian: 'bg',
  macedonian: 'mk',
  greek: 'el',
  swedish: 'sv',
  norwegian: 'no',
  danish: 'da',
  finnish: 'fi',
  japanese: 'ja',
  korean: 'ko',
  chinese: 'zh',
};

/**
 * Normalizes Groq Whisper's verbose_json `language` field to an ISO-639-1 code and UI label.
 * Bosnian/Croatian/Serbian map to Latin-script 'hr' during auto-detect for consistent output.
 */
export function normalizeGroqLanguageNameToIso(
  rawLanguage?: string
): { isoCode?: string; displayLabel?: string } {
  const key = String(rawLanguage ?? '').trim().toLowerCase();
  if (!key) return {};

  const mappedIso = GROQ_LANGUAGE_TO_ISO[key] ?? (key.length === 2 ? key : undefined);
  if (!mappedIso) {
    return {
      displayLabel: key.charAt(0).toUpperCase() + key.slice(1),
    };
  }
  if (mappedIso === 'hr' || key === 'bosnian' || key === 'croatian' || key === 'serbian') {
    return {
      isoCode: 'hr',
      displayLabel: 'Bosnian / Croatian',
    };
  }
  const norm = normalizeCaptionLanguageParam(mappedIso);
  return {
    isoCode: norm.isoCode ?? mappedIso,
    displayLabel: norm.displayLabel,
  };
}

/**
 * Encodes a slice of 16kHz mono Float32 PCM samples into a sample-accurate 16-bit PCM WAV buffer
 * (zero FFmpeg re-seek drift or MP3 encoder padding).
 */
export function encodePcm16MonoWav(
  samples: Float32Array,
  startSample: number,
  endSample: number,
  sampleRate = 16000
): Buffer {
  const sIdx = Math.max(0, Math.min(samples.length, Math.floor(startSample)));
  const eIdx = Math.max(sIdx, Math.min(samples.length, Math.ceil(endSample)));
  const numSamples = eIdx - sIdx;
  const dataByteLength = numSamples * 2;
  const buf = Buffer.allocUnsafe(44 + dataByteLength);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataByteLength, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buf.writeUInt16LE(2, 32); // BlockAlign
  buf.writeUInt16LE(16, 34); // BitsPerSample
  buf.write('data', 36);
  buf.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < numSamples; i++) {
    const v = samples[sIdx + i];
    const clamped = v > 1 ? 1 : v < -1 ? -1 : v;
    const pcm = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buf.writeInt16LE(pcm, 44 + i * 2);
  }

  return buf;
}

/**
 * Picks which speech chunk window has maximum overlap with the top-modulated speech window
 * so auto-language detection runs on real spoken dialogue instead of a quiet/noisy intro.
 */
export function pickBestLanguageWindowIndex(
  windows: SpeechChunkWindow[],
  langWindow: { startSec: number; endSec: number } | undefined,
  clipStart: number
): number {
  if (windows.length <= 1) return 0;
  if (!langWindow) {
    const firstSpeech = windows.findIndex((w) => w.hasSpeech);
    return firstSpeech >= 0 ? firstSpeech : 0;
  }

  const targetStart = clipStart + langWindow.startSec;
  const targetEnd = clipStart + langWindow.endSec;
  let bestIdx = 0;
  let bestOverlap = -1;

  for (let i = 0; i < windows.length; i++) {
    if (!windows[i].hasSpeech) continue;
    const overlap = Math.max(
      0,
      Math.min(windows[i].end, targetEnd) - Math.max(windows[i].start, targetStart)
    );
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestIdx = i;
    }
  }
  return bestIdx;
}


