/**
 * Pure utilities for parsing live FFmpeg stderr progress, computing smooth
 * monotonically increasing resume percentages, and creating/verifying
 * short-lived HMAC signatures for direct browser export downloads.
 */

export function parseFfmpegTimeSeconds(stderrChunk: string): number | null {
  if (!stderrChunk) return null;
  let lastSec: number | null = null;

  // Standard FFmpeg status line: "frame=  120 fps= 30 ... time=00:01:04.25 bitrate=..."
  const timeRegex = /time=(\d{1,3}):(\d{2}):(\d{2}(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = timeRegex.exec(stderrChunk)) !== null) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s)) {
      const total = h * 3600 + m * 60 + s;
      if (total >= 0) lastSec = total;
    }
  }
  if (lastSec !== null) return lastSec;

  // Fallback for -progress pipe lines: "out_time_us=12500000" or "out_time_ms=12500000"
  const usRegex = /out_time_(?:us|ms)=(\d+)/g;
  while ((match = usRegex.exec(stderrChunk)) !== null) {
    const us = Number(match[1]);
    if (Number.isFinite(us) && us >= 0) {
      lastSec = us / 1_000_000;
    }
  }
  return lastSec;
}

export function computeFfmpegProgressPct(params: {
  encodedSec: number | null;
  durationSec: number | null;
  elapsedWallMs: number;
  minPct: number;
  maxPct: number;
  estimatedWallMs?: number;
}): number {
  const minPct = Math.max(0, Math.min(99, Math.round(params.minPct)));
  const maxPct = Math.max(minPct, Math.min(99, Math.round(params.maxPct)));
  const span = maxPct - minPct;
  if (span <= 0) return minPct;

  let ratio = 0;
  if (
    typeof params.encodedSec === 'number' &&
    Number.isFinite(params.encodedSec) &&
    params.encodedSec >= 0 &&
    typeof params.durationSec === 'number' &&
    Number.isFinite(params.durationSec) &&
    params.durationSec > 0.1
  ) {
    ratio = Math.max(0, Math.min(1, params.encodedSec / params.durationSec));
  } else {
    // Asymptotic fallback when duration or time= is unavailable (never freezes at a flat value)
    const estMs = Math.max(4000, params.estimatedWallMs ?? 25_000);
    const elapsed = Math.max(0, params.elapsedWallMs);
    ratio = 1 - Math.exp(-elapsed / estMs);
  }

  return Math.min(maxPct, Math.max(minPct, Math.round(minPct + ratio * span)));
}

/**
 * Advances client-side progress smoothly during resumed polling:
 * - Never moves backwards
 * - Immediately jumps forward when server reports higher real FFmpeg progress
 * - Gently nudges +1% when server is still crunching the same frame/moov atom (up to 97%)
 */
export function advanceResumedProgressPct(params: {
  currentPct: number;
  serverPct?: number | null;
  isQueued?: boolean;
  minPct?: number;
  maxPct?: number;
}): number {
  const minPct = params.minPct ?? 12;
  const maxPct = params.maxPct ?? 97;
  const safeCurrent = Number.isFinite(params.currentPct)
    ? Math.max(minPct, Math.min(maxPct, Math.round(params.currentPct)))
    : minPct;
  const serverVal =
    typeof params.serverPct === 'number' && Number.isFinite(params.serverPct)
      ? Math.max(minPct, Math.min(maxPct, Math.round(params.serverPct)))
      : null;

  if (params.isQueued) {
    return serverVal !== null ? Math.min(safeCurrent, serverVal) : safeCurrent;
  }

  if (serverVal !== null && serverVal > safeCurrent) {
    return serverVal;
  }

  // Gentle 1% heartbeat nudge while waiting for the next server FFmpeg checkpoint so UI never feels dead
  if (safeCurrent < maxPct) {
    return Math.min(maxPct, safeCurrent + 1);
  }
  return safeCurrent;
}
