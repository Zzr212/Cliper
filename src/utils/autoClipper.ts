import fs from 'fs';
import path from 'path';
import type {
  AutoClipAspect,
  AutoClipBatchJob,
  AutoClipFitMode,
  AutoClipHighlightSignal,
  AutoClipItem,
  AutoClipManualSegmentInput,
  AutoClipSelectionMode,
} from '../types/studio';

export interface YouTubeHeatmapPoint {
  start_time: number;
  end_time: number;
  value: number;
}

export interface YouTubeChapterMarker {
  start_time: number;
  end_time: number;
  title?: string;
}

export interface SimpleTranscriptLine {
  start: number;
  end: number;
  text: string;
}

export interface PickedAutoClipWindow {
  startSec: number;
  endSec: number;
  durationSec: number;
  title: string;
  signal: AutoClipHighlightSignal;
  signalLabel: string;
  score: number;
}

export interface PickAutoClipSegmentsInput {
  totalDurationSec: number;
  clipCount: number;
  targetDurationSec: number;
  selectionMode: AutoClipSelectionMode;
  manualSegments?: AutoClipManualSegmentInput[];
  heatmap?: YouTubeHeatmapPoint[];
  chapters?: YouTubeChapterMarker[];
  transcript?: SimpleTranscriptLine[];
  energyPeaksSec?: number[];
  sourceTitle?: string;
}

const MAX_BATCH_CLIPS = 10;
const MIN_CLIP_DURATION_SEC = 10;
const MAX_CLIP_DURATION_SEC = 180;
export const AUTO_CLIP_RETENTION_MS = 48 * 60 * 60 * 1000; // 48 hours

const HOOK_KEYWORDS = [
  'secret',
  'mistake',
  'never',
  'always',
  'why',
  'how',
  'truth',
  'crazy',
  'insane',
  'best',
  'worst',
  'million',
  'stop',
  'wait',
  'actually',
  'nobody',
  'biggest',
  'rule',
  'reason',
  'problem',
  'warning',
  'important',
  'kako',
  'zasto',
  'zašto',
  'nikad',
  'tajna',
  'istina',
  'greška',
  'greska',
  'nevjerovatno',
  'bitno',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Scores a short transcript window using 100% zero-cost ($0) linguistic retention heuristics:
 * questions, numbers, exclamation/contrast words, and speaking density.
 */
export function scoreTranscriptWindowZeroCost(lines: SimpleTranscriptLine[]): number {
  if (!lines.length) return 0;
  const fullText = lines.map((l) => l.text).join(' ').trim();
  if (!fullText) return 0;

  let score = 0.25;
  const lower = fullText.toLowerCase();

  // Questions & punchy exclamations pull strong short-form retention
  if (fullText.includes('?')) score += 0.22;
  if (fullText.includes('!')) score += 0.14;
  // Numbers / lists ("3 reasons", "$10,000", "100%")
  if (/\b\d+[%$€kKmM]?\b/.test(fullText)) score += 0.16;

  // High-retention hook words (capped so repetitive text doesn't dominate)
  let keywordHits = 0;
  for (const kw of HOOK_KEYWORDS) {
    if (lower.includes(kw)) keywordHits += 1;
  }
  score += Math.min(0.32, keywordHits * 0.08);

  // Healthy speech density (~1.8–3.2 words/sec is engaging, not dead silence)
  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const spanSec = Math.max(1, lines[lines.length - 1].end - lines[0].start);
  const wps = wordCount / spanSec;
  if (wps >= 1.5 && wps <= 3.8) score += 0.14;

  return Math.min(1, round1(score * 10) / 10);
}

/**
 * Snaps a raw [start, end] clip window cleanly to nearby transcript sentence boundaries
 * so clips never cut a speaker mid-word or mid-sentence.
 */
export function snapWindowToTranscriptSentences(
  rawStart: number,
  rawEnd: number,
  transcript: SimpleTranscriptLine[],
  totalDurationSec: number
): { startSec: number; endSec: number; headlineSnippet?: string } {
  if (!transcript || transcript.length === 0) {
    return {
      startSec: round1(clamp(rawStart, 0, Math.max(0, totalDurationSec - MIN_CLIP_DURATION_SEC))),
      endSec: round1(clamp(rawEnd, MIN_CLIP_DURATION_SEC, totalDurationSec)),
    };
  }

  const targetLen = Math.max(MIN_CLIP_DURATION_SEC, rawEnd - rawStart);

  // Find closest line start within +-4.5s of rawStart, preferring sentence beginnings
  let bestStart = rawStart;
  let bestStartDist = 4.6;
  for (let i = 0; i < transcript.length; i += 1) {
    const line = transcript[i];
    const dist = Math.abs(line.start - rawStart);
    const prevEndsSentence = i === 0 || /[.!?…]$/.test(transcript[i - 1].text.trim());
    const weightedDist = prevEndsSentence ? dist * 0.72 : dist;
    if (dist <= 4.5 && weightedDist < bestStartDist) {
      bestStartDist = weightedDist;
      bestStart = line.start;
    }
  }

  const idealEnd = Math.min(totalDurationSec, bestStart + targetLen);
  let bestEnd = idealEnd;
  let bestEndDist = 5.1;
  for (let i = 0; i < transcript.length; i += 1) {
    const line = transcript[i];
    if (line.end < bestStart + MIN_CLIP_DURATION_SEC) continue;
    const dist = Math.abs(line.end - idealEnd);
    const endsSentence = /[.!?…]$/.test(line.text.trim());
    const weightedDist = endsSentence ? dist * 0.65 : dist;
    if (dist <= 5.0 && weightedDist < bestEndDist) {
      bestEndDist = weightedDist;
      bestEnd = line.end;
    }
  }

  const finalStart = round1(clamp(bestStart, 0, Math.max(0, totalDurationSec - MIN_CLIP_DURATION_SEC)));
  const finalEnd = round1(
    clamp(
      Math.max(finalStart + MIN_CLIP_DURATION_SEC, bestEnd),
      Math.min(totalDurationSec, finalStart + MIN_CLIP_DURATION_SEC),
      totalDurationSec
    )
  );

  const firstInside = transcript.find((l) => l.start >= finalStart - 0.5 && l.start <= finalEnd);
  const headlineSnippet = firstInside?.text
    ? firstInside.text.replace(/\s+/g, ' ').trim().slice(0, 52)
    : undefined;

  return { startSec: finalStart, endSec: finalEnd, headlineSnippet };
}

function overlapsExisting(
  start: number,
  end: number,
  picked: Array<{ startSec: number; endSec: number }>,
  minGapSec = 3
): boolean {
  for (const item of picked) {
    if (start < item.endSec + minGapSec && end > item.startSec - minGapSec) {
      return true;
    }
  }
  return false;
}

/**
 * Zero-cost ($0) highlight picker combining:
 * 1. Manual timestamp list (when selectionMode === 'manual')
 * 2. YouTube "Most Replayed" Heatmap peaks
 * 3. Transcript hook scoring + sentence-aligned boundaries
 * 4. YouTube Chapters
 * 5. FFmpeg acoustic energy peaks
 * 6. Evenly-spaced dynamic highlight distribution fallback
 */
export function pickAutoClipSegments(input: PickAutoClipSegmentsInput): {
  segments: PickedAutoClipWindow[];
  detectionSummary: string;
} {
  const safeTotal = Math.max(MIN_CLIP_DURATION_SEC, Number.isFinite(input.totalDurationSec) ? input.totalDurationSec : 180);
  const requestedCount = Math.round(clamp(input.clipCount || 5, 1, MAX_BATCH_CLIPS));
  const targetLen = clamp(input.targetDurationSec || 35, MIN_CLIP_DURATION_SEC, Math.min(MAX_CLIP_DURATION_SEC, safeTotal));
  const transcript = input.transcript ?? [];

  // 1. Manual timestamp segments mode
  if (input.selectionMode === 'manual' && input.manualSegments && input.manualSegments.length > 0) {
    const manualPicked: PickedAutoClipWindow[] = [];
    for (let i = 0; i < Math.min(MAX_BATCH_CLIPS, input.manualSegments.length); i += 1) {
      const m = input.manualSegments[i];
      const startSec = round1(clamp(Number(m.startSec) || 0, 0, Math.max(0, safeTotal - 4)));
      const rawEnd = Number(m.endSec) > startSec + 3 ? Number(m.endSec) : startSec + targetLen;
      const endSec = round1(clamp(rawEnd, Math.min(safeTotal, startSec + 4), safeTotal));
      manualPicked.push({
        startSec,
        endSec,
        durationSec: round1(Math.max(1, endSec - startSec)),
        title: (m.label || '').trim() || `Custom Clip #${i + 1}`,
        signal: 'manual',
        signalLabel: 'Custom Range',
        score: 1,
      });
    }
    return {
      segments: manualPicked,
      detectionSummary: `Custom timestamp batch (${manualPicked.length} clip${manualPicked.length === 1 ? '' : 's'})`,
    };
  }

  // Max non-overlapping clips that can physically fit inside the video
  const maxFitting = Math.max(1, Math.min(requestedCount, Math.floor(safeTotal / Math.max(MIN_CLIP_DURATION_SEC, targetLen * 0.75))));

  interface CandidateWindow {
    centerSec: number;
    score: number;
    signal: AutoClipHighlightSignal;
    signalLabel: string;
    labelHint?: string;
  }

  const candidates: CandidateWindow[] = [];
  const usedSignals = new Set<string>();

  // Signal A: YouTube "Most Replayed" Heatmap peaks ($0!)
  if (input.heatmap && input.heatmap.length >= 3) {
    const sortedHeat = [...input.heatmap]
      .filter((h) => Number.isFinite(h.start_time) && Number.isFinite(h.value))
      .sort((a, b) => b.value - a.value);

    for (const h of sortedHeat.slice(0, requestedCount * 4)) {
      const center = (h.start_time + (h.end_time > h.start_time ? h.end_time : h.start_time + 5)) / 2;
      if (h.value >= 0.25) {
        candidates.push({
          centerSec: center,
          score: 0.72 + clamp(h.value, 0, 1) * 0.28,
          signal: 'heatmap',
          signalLabel: 'Most Replayed Peak',
        });
      }
    }
    if (candidates.length > 0) usedSignals.add('YouTube Most Replayed Heatmap');
  }

  // Signal B: Transcript Hook Scoring ($0!)
  if (transcript.length >= 4) {
    const stepSec = Math.max(12, targetLen * 0.6);
    for (let t = 4; t < safeTotal - MIN_CLIP_DURATION_SEC; t += stepSec) {
      const slice = transcript.filter((l) => l.start >= t && l.end <= t + targetLen + 4);
      if (slice.length === 0) continue;
      const hookScore = scoreTranscriptWindowZeroCost(slice);
      if (hookScore >= 0.42) {
        candidates.push({
          centerSec: t + targetLen * 0.5,
          score: 0.52 + hookScore * 0.35,
          signal: 'transcript',
          signalLabel: 'High-Retention Speech',
        });
      }
    }
    if (candidates.some((c) => c.signal === 'transcript')) {
      usedSignals.add('Speech Hook Analysis');
    }
  }

  // Signal C: YouTube Chapters ($0!)
  if (input.chapters && input.chapters.length > 0) {
    for (const ch of input.chapters) {
      if (!Number.isFinite(ch.start_time)) continue;
      const chStart = clamp(ch.start_time, 0, Math.max(0, safeTotal - MIN_CLIP_DURATION_SEC));
      candidates.push({
        centerSec: chStart + targetLen * 0.45,
        score: 0.62,
        signal: 'chapters',
        signalLabel: 'Chapter Start',
        labelHint: ch.title?.trim(),
      });
    }
    usedSignals.add('Video Chapters');
  }

  // Signal D: FFmpeg Acoustic Energy Peaks ($0!)
  if (input.energyPeaksSec && input.energyPeaksSec.length > 0) {
    for (let i = 0; i < input.energyPeaksSec.length; i += 1) {
      const peakSec = input.energyPeaksSec[i];
      if (!Number.isFinite(peakSec)) continue;
      candidates.push({
        centerSec: peakSec,
        score: Math.max(0.48, 0.78 - i * 0.025),
        signal: 'audio-energy',
        signalLabel: 'Audio Energy Peak',
      });
    }
    usedSignals.add('Audio Energy Detection');
  }

  // Sort candidates by highest score first and greedily pick non-overlapping windows
  candidates.sort((a, b) => b.score - a.score);

  const picked: PickedAutoClipWindow[] = [];
  for (const cand of candidates) {
    if (picked.length >= maxFitting) break;
    // Start slightly before a peak (~35% lead-in) so the buildup + payoff are both captured
    const rawStart = clamp(cand.centerSec - targetLen * 0.35, 0, Math.max(0, safeTotal - targetLen));
    const rawEnd = Math.min(safeTotal, rawStart + targetLen);
    const snapped = snapWindowToTranscriptSentences(rawStart, rawEnd, transcript, safeTotal);

    if (overlapsExisting(snapped.startSec, snapped.endSec, picked, 2.5)) {
      continue;
    }

    const title =
      cand.labelHint ||
      (snapped.headlineSnippet ? `"${snapped.headlineSnippet}"` : `${cand.signalLabel} #${picked.length + 1}`);

    picked.push({
      startSec: snapped.startSec,
      endSec: snapped.endSec,
      durationSec: round1(Math.max(1, snapped.endSec - snapped.startSec)),
      title,
      signal: cand.signal,
      signalLabel: cand.signalLabel,
      score: round1(cand.score * 100) / 100,
    });
  }

  // Fill any remaining slots with evenly distributed non-overlapping highlights across the video
  if (picked.length < maxFitting) {
    const leadIn = safeTotal > 90 ? 8 : 0;
    const usableSpan = Math.max(MIN_CLIP_DURATION_SEC, safeTotal - leadIn);
    const slotCount = maxFitting;
    const stride = usableSpan / slotCount;

    for (let i = 0; i < slotCount && picked.length < maxFitting; i += 1) {
      const rawStart = clamp(leadIn + i * stride, 0, Math.max(0, safeTotal - targetLen));
      const rawEnd = Math.min(safeTotal, rawStart + targetLen);
      const snapped = snapWindowToTranscriptSentences(rawStart, rawEnd, transcript, safeTotal);

      if (overlapsExisting(snapped.startSec, snapped.endSec, picked, 1.5)) {
        continue;
      }

      picked.push({
        startSec: snapped.startSec,
        endSec: snapped.endSec,
        durationSec: round1(Math.max(1, snapped.endSec - snapped.startSec)),
        title: snapped.headlineSnippet
          ? `"${snapped.headlineSnippet}"`
          : `Highlight #${picked.length + 1}`,
        signal: 'distributed',
        signalLabel: 'Auto Highlight',
        score: 0.45,
      });
    }
    if (usedSignals.size === 0) {
      usedSignals.add('Smart Timeline Distribution');
    }
  }

  // Sort final clips chronologically so reviewing #1..#10 follows the video naturally
  picked.sort((a, b) => a.startSec - b.startSec);

  // Re-index generic titles cleanly in chronological order
  const finalized = picked.map((seg, idx) => ({
    ...seg,
    title:
      seg.title.startsWith('Highlight #') ||
      seg.title.startsWith('Most Replayed Peak #') ||
      seg.title.startsWith('Audio Energy Peak #') ||
      seg.title.startsWith('High-Retention Speech #')
        ? `${seg.signalLabel} #${idx + 1}`
        : seg.title,
  }));

  const detectionSummary = `Zero-cost auto scan (${Array.from(usedSignals).join(' + ')})`;
  return { segments: finalized, detectionSummary };
}

/**
 * Computes output dimensions & FFmpeg filtergraph for VPS auto-clip rendering.
 * Uses crisp HD resolutions optimized for fast, reliable VPS processing.
 */
export function buildAutoClipFfmpegFilter(
  aspect: AutoClipAspect,
  fitMode: AutoClipFitMode
): { width: number; height: number; filterComplex: string; outputMap: string } {
  const dims: Record<AutoClipAspect, { w: number; h: number }> = {
    '9:16': { w: 720, h: 1280 },
    '4:5': { w: 720, h: 900 },
    '1:1': { w: 720, h: 720 },
    '16:9': { w: 1280, h: 720 },
  };
  const { w, h } = dims[aspect] ?? dims['9:16'];

  if (fitMode === 'blur' && aspect !== '16:9') {
    // Smooth ambient blurred backdrop behind centered full-frame foreground (zero black bars!)
    const filterComplex = [
      `[0:v]split=2[bg][fg]`,
      `[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=24,eq=brightness=-0.08:saturation=1.12[bgblur]`,
      `[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease[fgfit]`,
      `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2,setsar=1[vout]`,
    ].join(';');
    return { width: w, height: h, filterComplex, outputMap: '[vout]' };
  }

  // Clean center-crop cover fill
  const filterComplex = `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1[vout]`;
  return { width: w, height: h, filterComplex, outputMap: '[vout]' };
}

interface PersistedAutoClipDb {
  version: number;
  jobs: AutoClipBatchJob[];
}

/**
 * Persistent disk-backed store for VPS Auto-Clipper batch jobs and user "My Clips" library.
 * Automatically prunes expired files (> 48h) to protect VPS disk capacity.
 */
export class AutoClipStore {
  private readonly filePath: string;
  private jobs: AutoClipBatchJob[] = [];

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedAutoClipDb;
      if (Array.isArray(parsed?.jobs)) {
        // Recover any jobs interrupted mid-run by a server restart as partial/failed cleanly
        this.jobs = parsed.jobs.map((job) => {
          if (job.status === 'analyzing' || job.status === 'processing' || job.status === 'queued') {
            const hasReady = job.clips.some((c) => c.status === 'ready');
            return {
              ...job,
              status: hasReady ? 'partial' : 'failed',
              statusMessage: hasReady
                ? 'Server restarted while processing — ready clips were preserved.'
                : 'Interrupted by server restart — please start batch again.',
              clips: job.clips.map((c) =>
                c.status === 'queued' || c.status === 'processing'
                  ? { ...c, status: 'failed', error: 'Interrupted by server restart.' }
                  : c
              ),
            };
          }
          return job;
        });
      }
    } catch {
      this.jobs = [];
    }
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedAutoClipDb = { version: 1, jobs: this.jobs };
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.warn('[AutoClipStore] Failed to persist store:', err);
    }
  }

  createJob(job: AutoClipBatchJob): AutoClipBatchJob {
    this.jobs.unshift(job);
    if (this.jobs.length > 150) {
      this.jobs = this.jobs.slice(0, 150);
    }
    this.save();
    return job;
  }

  getJob(jobId: string): AutoClipBatchJob | null {
    return this.jobs.find((j) => j.id === jobId) ?? null;
  }

  listJobsForUser(userId: string): AutoClipBatchJob[] {
    return this.jobs.filter((j) => j.userId === userId);
  }

  listAllJobs(): AutoClipBatchJob[] {
    return [...this.jobs];
  }

  listClipsForUser(userId: string): AutoClipItem[] {
    const out: AutoClipItem[] = [];
    for (const job of this.jobs) {
      if (job.userId !== userId) continue;
      for (const clip of job.clips) {
        out.push(clip);
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt || a.index - b.index);
  }

  findClip(clipId: string): { job: AutoClipBatchJob; clip: AutoClipItem } | null {
    for (const job of this.jobs) {
      const clip = job.clips.find((c) => c.id === clipId);
      if (clip) return { job, clip };
    }
    return null;
  }

  updateJob(jobId: string, patch: Partial<AutoClipBatchJob>): AutoClipBatchJob | null {
    const idx = this.jobs.findIndex((j) => j.id === jobId);
    if (idx < 0) return null;
    this.jobs[idx] = {
      ...this.jobs[idx],
      ...patch,
      updatedAt: Date.now(),
    };
    this.save();
    return this.jobs[idx];
  }

  updateClip(clipId: string, patch: Partial<AutoClipItem>): AutoClipItem | null {
    for (const job of this.jobs) {
      const idx = job.clips.findIndex((c) => c.id === clipId);
      if (idx >= 0) {
        job.clips[idx] = { ...job.clips[idx], ...patch };
        job.updatedAt = Date.now();
        this.save();
        return job.clips[idx];
      }
    }
    return null;
  }

  deleteClip(clipId: string, userId: string, mediaDir?: string): boolean {
    for (let jIdx = 0; jIdx < this.jobs.length; jIdx += 1) {
      const job = this.jobs[jIdx];
      if (job.userId !== userId) continue;
      const cIdx = job.clips.findIndex((c) => c.id === clipId);
      if (cIdx >= 0) {
        const removed = job.clips[cIdx];
        if (mediaDir && removed.fileName) {
          try {
            const p = path.join(mediaDir, removed.fileName);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // ignore unlink error
          }
        }
        job.clips.splice(cIdx, 1);
        if (job.clips.length === 0 && job.status !== 'analyzing' && job.status !== 'processing') {
          this.jobs.splice(jIdx, 1);
        }
        this.save();
        return true;
      }
    }
    return false;
  }

  deleteJob(jobId: string, userId: string, mediaDir?: string): boolean {
    const idx = this.jobs.findIndex((j) => j.id === jobId && j.userId === userId);
    if (idx < 0) return false;
    const job = this.jobs[idx];
    if (mediaDir) {
      for (const c of job.clips) {
        if (!c.fileName) continue;
        try {
          const p = path.join(mediaDir, c.fileName);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
    }
    this.jobs.splice(idx, 1);
    this.save();
    return true;
  }

  pruneExpired(nowMs: number, mediaDir?: string): number {
    let removedFiles = 0;
    const keptJobs: AutoClipBatchJob[] = [];

    for (const job of this.jobs) {
      const keptClips: AutoClipItem[] = [];
      for (const clip of job.clips) {
        if (clip.expiresAt > 0 && nowMs > clip.expiresAt && clip.status !== 'processing') {
          if (mediaDir && clip.fileName) {
            try {
              const p = path.join(mediaDir, clip.fileName);
              if (fs.existsSync(p)) {
                fs.unlinkSync(p);
                removedFiles += 1;
              }
            } catch {
              // ignore
            }
          }
          continue;
        }
        keptClips.push(clip);
      }

      if (keptClips.length > 0 || job.status === 'queued' || job.status === 'analyzing' || job.status === 'processing') {
        job.clips = keptClips;
        keptJobs.push(job);
      }
    }

    if (keptJobs.length !== this.jobs.length || removedFiles > 0) {
      this.jobs = keptJobs;
      this.save();
    }
    return removedFiles;
  }
}
