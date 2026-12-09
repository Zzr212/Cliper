import type { CaptionSegment, CaptionWord, VideoTimelineClip } from '../types/studio';
import { getClipTimelineSpans, isOutroClip } from './timelineEngine';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Projects source-video-time caption segments onto the active timeline clips.
 *
 * - Words/segments that fall inside trimmed-out or deleted sections of the video are automatically excluded.
 * - Words/segments inside active video clips are shifted and speed-scaled to match their exact post-cut
 *   timeline position so captions never lag behind the edited video action or speech.
 * - `clipStartOffset`: optional server clip offset (when a YouTube clip was downloaded starting at `clipStartOffset`,
 *   local video `sourceStart/sourceEnd` are `0..clipDur` while `transcriptHint` may be in `clipStartOffset..clipEndOffset`
 *   OR already normalized to `0..clipDur`; we auto-detect and normalize).
 */
export function projectSourceCaptionsToTimeline(
  sourceSegments: CaptionSegment[],
  clips: VideoTimelineClip[],
  clipStartOffset = 0
): CaptionSegment[] {
  if (!Array.isArray(sourceSegments) || sourceSegments.length === 0) return [];
  const videoSpans = getClipTimelineSpans(clips).filter((s) => !isOutroClip(s.clip));
  if (videoSpans.length === 0) return [];

  // Determine whether sourceSegments are offset by clipStartOffset (e.g., YouTube original timestamps)
  // vs already 0-based local stream coordinates.
  const maxClipSourceEnd = Math.max(...videoSpans.map((s) => s.clip.sourceEnd), 0);
  const minSegStart = Math.min(...sourceSegments.map((s) => s.start));
  const useOffset =
    clipStartOffset > 0.5 &&
    minSegStart >= clipStartOffset - 0.5 &&
    minSegStart > maxClipSourceEnd * 0.6;
  const offsetToSubtract = useOffset ? clipStartOffset : 0;

  const projected: CaptionSegment[] = [];
  let segCounter = 1;

  for (const span of videoSpans) {
    const clipStart = span.clip.sourceStart;
    const clipEnd = span.clip.sourceEnd;
    const spd = Math.max(0.25, Math.min(4, span.clip.speed || 1));

    for (const rawSeg of sourceSegments) {
      const segSrcStart = rawSeg.start - offsetToSubtract;
      const segSrcEnd = rawSeg.end - offsetToSubtract;

      // Check overlap with this clip's [clipStart, clipEnd]
      const overlapStart = Math.max(clipStart, segSrcStart);
      const overlapEnd = Math.min(clipEnd, segSrcEnd);
      if (overlapEnd - overlapStart < 0.08) {
        continue;
      }

      // Filter and map words that fall within this clip's source range
      const rawWords = Array.isArray(rawSeg.words) ? rawSeg.words : [];
      const mappedWords: CaptionWord[] = [];

      if (rawWords.length > 0) {
        for (const w of rawWords) {
          const wStart = w.start - offsetToSubtract;
          const wEnd = w.end - offsetToSubtract;
          const wMid = (wStart + wEnd) * 0.5;
          // Word belongs to this clip if its midpoint is inside [clipStart, clipEnd]
          // or if it significantly overlaps
          if (wMid < clipStart - 0.04 || wMid > clipEnd + 0.04) {
            continue;
          }
          const clampedWStart = Math.max(clipStart, Math.min(clipEnd, wStart));
          const clampedWEnd = Math.max(clampedWStart + 0.04, Math.min(clipEnd, wEnd));
          const tlWStart = round2(span.timelineStart + (clampedWStart - clipStart) / spd);
          const tlWEnd = round2(
            Math.min(span.timelineEnd, Math.max(tlWStart + 0.04, span.timelineStart + (clampedWEnd - clipStart) / spd))
          );
          if (w.word && w.word.trim()) {
            mappedWords.push({
              word: w.word.trim(),
              start: tlWStart,
              end: tlWEnd,
            });
          }
        }
      }

      // If segment had words but all of its words fell inside a cut-out section, skip!
      if (rawWords.length > 0 && mappedWords.length === 0) {
        continue;
      }

      const tlStart =
        mappedWords.length > 0
          ? mappedWords[0].start
          : round2(span.timelineStart + (overlapStart - clipStart) / spd);
      const tlEnd =
        mappedWords.length > 0
          ? mappedWords[mappedWords.length - 1].end
          : round2(
              Math.min(
                span.timelineEnd,
                Math.max(tlStart + 0.12, span.timelineStart + (overlapEnd - clipStart) / spd)
              )
            );

      const text =
        mappedWords.length > 0
          ? mappedWords.map((w) => w.word).join(' ')
          : (rawSeg.text || '').trim();

      if (!text || tlEnd - tlStart < 0.06) continue;

      // Ensure synthesized word timings if original segment had no word array
      const finalWords: CaptionWord[] =
        mappedWords.length > 0
          ? mappedWords
          : text
              .split(/\s+/)
              .filter(Boolean)
              .map((token, idx, arr) => {
                const step = (tlEnd - tlStart) / Math.max(1, arr.length);
                return {
                  word: token,
                  start: round2(tlStart + idx * step),
                  end: round2(tlStart + (idx + 1) * step),
                };
              });

      projected.push({
        id: `seg-${segCounter++}`,
        start: tlStart,
        end: tlEnd,
        text,
        words: finalWords,
      });
    }
  }

  return projected.sort((a, b) => a.start - b.start);
}

/**
 * Inverse mapping: converts timeline-space CaptionSegments back into source-video-time CaptionSegments
 * using the `clips` layout that was active when those timeline segments were created/edited.
 */
export function unprojectTimelineCaptionsToSource(
  timelineSegments: CaptionSegment[],
  clips: VideoTimelineClip[]
): CaptionSegment[] {
  if (!Array.isArray(timelineSegments) || timelineSegments.length === 0) return [];
  const videoSpans = getClipTimelineSpans(clips).filter((s) => !isOutroClip(s.clip));
  if (videoSpans.length === 0) return timelineSegments;

  const sourceSegments: CaptionSegment[] = [];
  let counter = 1;

  for (const seg of timelineSegments) {
    const segMid = (seg.start + seg.end) * 0.5;
    // Find which clip span contains this segment
    let span = videoSpans.find((s) => segMid >= s.timelineStart - 0.05 && segMid <= s.timelineEnd + 0.05);
    if (!span) {
      span = videoSpans.find((s) => seg.end > s.timelineStart && seg.start < s.timelineEnd);
    }
    if (!span) continue;

    const spd = Math.max(0.25, Math.min(4, span.clip.speed || 1));
    const mapTimeToSource = (tlTime: number): number => {
      const local = Math.max(0, Math.min(span!.duration, tlTime - span!.timelineStart));
      return round2(
        Math.min(span!.clip.sourceEnd, Math.max(span!.clip.sourceStart, span!.clip.sourceStart + local * spd))
      );
    };

    const srcWords: CaptionWord[] = (seg.words || []).map((w) => {
      const wStart = mapTimeToSource(w.start);
      const wEnd = Math.max(wStart + 0.04, mapTimeToSource(w.end));
      return {
        word: w.word,
        start: wStart,
        end: round2(wEnd),
      };
    });

    const srcStart = srcWords.length > 0 ? srcWords[0].start : mapTimeToSource(seg.start);
    const srcEnd =
      srcWords.length > 0
        ? srcWords[srcWords.length - 1].end
        : Math.max(srcStart + 0.08, mapTimeToSource(seg.end));

    sourceSegments.push({
      id: `src-seg-${counter++}`,
      start: srcStart,
      end: round2(srcEnd),
      text: seg.text,
      words: srcWords,
    });
  }

  return sourceSegments;
}

/**
 * Automatically re-titles and re-synchronizes captions whenever the user trims, cuts, splits,
 * deletes, or reorders clips on the timeline.
 *
 * If `canonicalSourceSegments` is available, projects directly from canonical source segments;
 * otherwise unprojects `currentTimelineSegments` through `prevClips` and re-projects onto `nextClips`.
 */
export function remapCaptionsAcrossTimelineEdit(
  currentTimelineSegments: CaptionSegment[],
  prevClips: VideoTimelineClip[],
  nextClips: VideoTimelineClip[],
  canonicalSourceSegments?: CaptionSegment[] | null,
  clipStartOffset = 0
): { timelineSegments: CaptionSegment[]; updatedSourceSegments: CaptionSegment[] } {
  const baseSource =
    canonicalSourceSegments && canonicalSourceSegments.length > 0
      ? canonicalSourceSegments
      : unprojectTimelineCaptionsToSource(currentTimelineSegments, prevClips);

  if (baseSource.length === 0) {
    return { timelineSegments: currentTimelineSegments, updatedSourceSegments: [] };
  }

  const timelineSegments = projectSourceCaptionsToTimeline(
    baseSource,
    nextClips,
    canonicalSourceSegments && canonicalSourceSegments.length > 0 ? clipStartOffset : 0
  );

  return {
    timelineSegments,
    updatedSourceSegments: baseSource,
  };
}
