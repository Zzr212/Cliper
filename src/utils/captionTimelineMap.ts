import type { CaptionSegment, CaptionWord } from '../types/studio';

export interface CaptionTimelineClipInput {
  kind?: 'video' | 'outro';
  sourceStart: number;
  sourceEnd: number;
  speed?: number;
  muted?: boolean;
}

export interface NormalizedCaptionSpan {
  sourceStart: number;
  sourceEnd: number;
  effectiveSpeed: number;
  muted: boolean;
  timelineStart: number;
  timelineEnd: number;
  timelineDuration: number;
}

export interface NormalizedCaptionTimeline {
  spans: NormalizedCaptionSpan[];
  totalTimelineDuration: number;
  minSourceStart: number;
  maxSourceEnd: number;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampSpeed(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 1;
  return Math.max(0.25, Math.min(4, val));
}

function buildAtempoChain(speed: number): string[] {
  const filters: string[] = [];
  let rem = clampSpeed(speed);
  while (rem > 2.0) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  if (Math.abs(rem - 1) > 0.008) {
    filters.push(`atempo=${rem.toFixed(4)}`);
  }
  return filters;
}

/**
 * Normalizes edited timeline clips (excluding End Scene outros) into ordered,
 * zero-based timeline spans so AI/Local transcription processes ONLY the kept
 * video portions and produces timestamps strictly aligned to the edited timeline.
 */
export function normalizeCaptionTimelineClips(
  clips: CaptionTimelineClipInput[] | undefined | null,
  masterSpeed = 1,
  fallbackStart = 0,
  fallbackEnd = 10
): NormalizedCaptionTimeline {
  const safeMasterSpeed = clampSpeed(masterSpeed);
  const rawClips = Array.isArray(clips)
    ? clips.filter((c) => c && c.kind !== 'outro').slice(0, 40)
    : [];

  const spans: NormalizedCaptionSpan[] = [];
  let cursor = 0;

  for (const clip of rawClips) {
    const sStart = Math.max(0, Math.min(3600, Number(clip.sourceStart) || 0));
    const sEnd = Math.max(sStart, Math.min(3600, Number(clip.sourceEnd) || 0));
    const srcDur = sEnd - sStart;
    if (!Number.isFinite(srcDur) || srcDur < 0.05) continue;

    const effectiveSpeed = clampSpeed((Number(clip.speed) || 1) * safeMasterSpeed);
    const timelineDuration = round3(srcDur / effectiveSpeed);
    const timelineStart = round3(cursor);
    const timelineEnd = round3(cursor + timelineDuration);

    spans.push({
      sourceStart: round3(sStart),
      sourceEnd: round3(sEnd),
      effectiveSpeed: Math.round(effectiveSpeed * 1000) / 1000,
      muted: Boolean(clip.muted),
      timelineStart,
      timelineEnd,
      timelineDuration,
    });
    cursor = timelineEnd;
  }

  if (spans.length === 0) {
    const sStart = Math.max(0, Math.min(3600, Number(fallbackStart) || 0));
    const sEnd = Math.max(sStart + 0.5, Math.min(3600, Number(fallbackEnd) || sStart + 10));
    const timelineDuration = round3((sEnd - sStart) / safeMasterSpeed);
    spans.push({
      sourceStart: round3(sStart),
      sourceEnd: round3(sEnd),
      effectiveSpeed: Math.round(safeMasterSpeed * 1000) / 1000,
      muted: false,
      timelineStart: 0,
      timelineEnd: timelineDuration,
      timelineDuration,
    });
    cursor = timelineDuration;
  }

  let minSourceStart = spans[0].sourceStart;
  let maxSourceEnd = spans[0].sourceEnd;
  for (const sp of spans) {
    if (sp.sourceStart < minSourceStart) minSourceStart = sp.sourceStart;
    if (sp.sourceEnd > maxSourceEnd) maxSourceEnd = sp.sourceEnd;
  }

  return {
    spans,
    totalTimelineDuration: Math.max(0.25, round3(cursor)),
    minSourceStart,
    maxSourceEnd,
  };
}

/**
 * Builds a deterministic FFmpeg `-filter_complex` graph that trims, speed-adjusts,
 * mutes (if needed), and concatenates ONLY the kept timeline clips into a single
 * continuous `[aout]` stream starting at 0.000s (matching the edited player timeline).
 */
export function buildCaptionPcmFilterComplex(
  spans: NormalizedCaptionSpan[],
  extraPostFilter?: string
): string {
  const safeSpans = spans.length > 0 ? spans : [];
  if (safeSpans.length === 0) {
    return extraPostFilter ? `[0:a]${extraPostFilter}[aout]` : '[0:a]anull[aout]';
  }

  const parts: string[] = [];
  const labels: string[] = [];

  safeSpans.forEach((sp, idx) => {
    const label = `[ca${idx}]`;
    const chain: string[] = [
      `atrim=start=${sp.sourceStart.toFixed(3)}:end=${sp.sourceEnd.toFixed(3)}`,
      'asetpts=PTS-STARTPTS',
      ...buildAtempoChain(sp.effectiveSpeed),
    ];
    if (sp.muted) {
      chain.push('volume=0');
    }
    parts.push(`[0:a]${chain.join(',')}${label}`);
    labels.push(label);
  });

  const post = extraPostFilter && extraPostFilter.trim() ? extraPostFilter.trim() : '';

  if (labels.length === 1) {
    const singleChain = parts[0].replace(/^\[0:a\]/, '').replace(/\[ca0\]$/, '');
    const full = post ? `${singleChain},${post}` : singleChain;
    return `[0:a]${full}[aout]`;
  }

  const concatPart = `${labels.join('')}concat=n=${labels.length}:v=0:a=1`;
  if (post) {
    parts.push(`${concatPart}[cacat]`);
    parts.push(`[cacat]${post}[aout]`);
  } else {
    parts.push(`${concatPart}[aout]`);
  }
  return parts.join(';');
}

/**
 * Remaps source-time captions (e.g. embedded subtitle streams, YouTube transcript hints,
 * or sample scripts) onto the edited timeline spans, dropping any words/segments that
 * fall inside cut-out regions and shifting kept words cleanly into [0, totalTimelineDuration].
 */
export function remapSourceCaptionsToTimeline(
  sourceSegments: CaptionSegment[],
  spans: NormalizedCaptionSpan[]
): CaptionSegment[] {
  if (!Array.isArray(sourceSegments) || sourceSegments.length === 0 || spans.length === 0) {
    return [];
  }

  const mapped: CaptionSegment[] = [];

  for (const span of spans) {
    if (span.muted) continue;

    for (const seg of sourceSegments) {
      if (seg.end <= span.sourceStart + 0.02 || seg.start >= span.sourceEnd - 0.02) {
        continue;
      }

      const rawWords: CaptionWord[] =
        Array.isArray(seg.words) && seg.words.length > 0
          ? seg.words
          : seg.text
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .map((word, idx, arr) => {
                const dur = Math.max(0.05, seg.end - seg.start);
                const ws = seg.start + (idx / arr.length) * dur;
                const we = seg.start + ((idx + 1) / arr.length) * dur;
                return { word, start: ws, end: we };
              });

      const keptWords: CaptionWord[] = [];
      for (const w of rawWords) {
        const mid = (w.start + w.end) / 2;
        if (mid < span.sourceStart || mid > span.sourceEnd) continue;

        const clampedSrcStart = Math.max(span.sourceStart, w.start);
        const clampedSrcEnd = Math.min(span.sourceEnd, Math.max(clampedSrcStart + 0.03, w.end));
        const tlStart = span.timelineStart + (clampedSrcStart - span.sourceStart) / span.effectiveSpeed;
        const tlEnd = Math.min(
          span.timelineEnd,
          Math.max(tlStart + 0.04, span.timelineStart + (clampedSrcEnd - span.sourceStart) / span.effectiveSpeed)
        );
        keptWords.push({
          word: w.word,
          start: round2(tlStart),
          end: round2(tlEnd),
        });
      }

      if (keptWords.length === 0) continue;

      const segStart = keptWords[0].start;
      const segEnd = Math.max(segStart + 0.12, keptWords[keptWords.length - 1].end);
      mapped.push({
        id: `tl-${mapped.length + 1}-${Math.round(segStart * 100)}`,
        start: round2(segStart),
        end: round2(Math.min(span.timelineEnd, segEnd)),
        text: keptWords.map((w) => w.word).join(' '),
        words: keptWords,
      });
    }
  }

  mapped.sort((a, b) => a.start - b.start);
  for (let i = 1; i < mapped.length; i += 1) {
    if (mapped[i].start < mapped[i - 1].end) {
      mapped[i].start = mapped[i - 1].end;
      if (mapped[i].end <= mapped[i].start) {
        mapped[i].end = round2(mapped[i].start + 0.08);
      }
    }
  }
  return mapped;
}
