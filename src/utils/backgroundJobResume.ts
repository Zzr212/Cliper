import type { BackgroundJobClientView } from './backgroundJobStore';
import type {
  CaptionSegment,
  ExportFormat,
  ExportPlatform,
  ExportQuality,
  VideoFitMode,
  WatermarkSettings,
} from '../types/studio';

export interface CompactHandoffSegment {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface CompactExportHandoffRecipe {
  handoffId: string;
  videoId: string;
  videoTitle: string;
  youtubeId?: string;
  clipStartOffset: number;
  startTime: number;
  endTime: number;
  timelineClips: Array<{
    sourceStart: number;
    sourceEnd: number;
    speed: number;
    volume: number;
    muted: boolean;
  }>;
  outroSoundDurationSec: number;
  masterSpeed: number;
  masterVolume: number;
  platform: ExportPlatform;
  quality: ExportQuality;
  format: ExportFormat;
  fitMode: VideoFitMode;
  fps: 30 | 60;
  burnSubtitles: boolean;
  segments: CompactHandoffSegment[];
  textColor: string;
  highlightColor: string;
  bgColor: string;
  bgOpacity: number;
  positionOffsetY: number;
  watermark?: WatermarkSettings;
}

/**
 * Strip heavy word-level timing arrays from caption segments so navigator.sendBeacon
 * payloads always stay tiny (well under Chromium/Safari's 64 KB beacon cap).
 */
export function compactSegmentsForHandoff(
  segments: CaptionSegment[],
  maxSegments = 220
): CompactHandoffSegment[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];
  return segments
    .slice(0, maxSegments)
    .filter((s) => s && typeof s.text === 'string' && s.text.trim().length > 0)
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id ? s.id : `seg-${idx}`,
      start: Math.round(Math.max(0, Number(s.start) || 0) * 100) / 100,
      end: Math.round(Math.max(0, Number(s.end) || 0) * 100) / 100,
      text: s.text.trim().slice(0, 200),
    }));
}

/**
 * Resolve the exact backend polling endpoint for any persisted background upload job.
 * YouTube clip jobs are persisted with a `ytclip-` prefix in BackgroundUserJobStore,
 * while `/api/youtube/vps-clip/:jobId` uses the raw ID without the prefix.
 */
export function resolveUploadJobStatusUrl(jobId: string): string {
  if (jobId.startsWith('ytclip-')) {
    const rawId = jobId.slice('ytclip-'.length);
    return `/api/youtube/vps-clip/${encodeURIComponent(rawId)}`;
  }
  return `/api/upload/status/${encodeURIComponent(jobId)}`;
}

/**
 * Decide whether leaving the page during an upload should keep running on the server
 * or cancel partial client-to-server chunks.
 *
 * Rule:
 * - While file bytes are still transferring from the user's device to the server
 *   (`uploadedToServer === false` and no `jobId` yet), leaving MUST cancel partial chunks.
 * - Once the file has finished uploading to the server (`uploadedToServer === true` or `jobId` exists)
 *   for a signed-in user, leaving does NOT cancel — server processing finishes in the background!
 */
export function shouldPreserveUploadOnPageLeave(params: {
  isSignedIn: boolean;
  uploadedToServer: boolean;
  jobId?: string | null;
}): boolean {
  if (!params.isSignedIn) return false;
  return Boolean(params.uploadedToServer || params.jobId);
}

/**
 * Pick the highest-priority unacknowledged background job to auto-open when a user returns.
 * Prioritizes finished (`ready`) jobs over in-progress (`queued`/`processing`) jobs,
 * and breaks ties by most recently updated timestamp.
 */
export function selectPrimaryPendingJob(
  jobs: BackgroundJobClientView[]
): BackgroundJobClientView | null {
  if (!Array.isArray(jobs) || jobs.length === 0) return null;
  const actionable = jobs.filter(
    (j) =>
      !j.acknowledged &&
      (j.status === 'ready' || j.status === 'queued' || j.status === 'processing')
  );
  if (actionable.length === 0) return null;

  const sorted = [...actionable].sort((a, b) => {
    const aReady = a.status === 'ready' ? 1 : 0;
    const bReady = b.status === 'ready' ? 1 : 0;
    if (aReady !== bReady) return bReady - aReady;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  return sorted[0] ?? null;
}
