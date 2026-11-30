export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Allow bare 11-character video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
        return v;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v')
      ) {
        const candidate = parts[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function formatTimecode(seconds: number, showTenths = true): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10 + 1e-6) % 10;

  const pad = (n: number) => String(n).padStart(2, '0');
  const base = hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  return showTenths ? `${base}.${tenths}` : base;
}

export function parseTimecode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number.parseFloat(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) return null;
    return m * 60 + s;
  }

  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

export function clampTimeRange(
  start: number,
  end: number,
  duration: number,
  minGap = 1
): { start: number; end: number } {
  const safeDuration = Math.max(minGap, Number.isFinite(duration) ? duration : minGap);
  const safeGap = Math.min(minGap, safeDuration);

  let s = Number.isFinite(start) ? Math.max(0, start) : 0;
  let e = Number.isFinite(end) ? Math.min(safeDuration, end) : safeDuration;

  if (s > safeDuration - safeGap) {
    s = Math.max(0, safeDuration - safeGap);
  }
  if (e < s + safeGap) {
    e = Math.min(safeDuration, s + safeGap);
  }
  if (e - s < safeGap) {
    s = Math.max(0, e - safeGap);
  }

  return {
    start: Math.round(s * 10) / 10,
    end: Math.round(e * 10) / 10,
  };
}

export const MAX_YT_CLIP_SECONDS = 180;

export type YouTubeClipValidation =
  | {
      ok: true;
      videoId: string;
      startSec: number;
      endSec: number;
      durationSec: number;
    }
  | {
      ok: false;
      error: string;
    };

export function validateYouTubeClipRange(
  urlInput: string,
  startInput: string,
  endInput: string,
  maxSeconds = MAX_YT_CLIP_SECONDS
): YouTubeClipValidation {
  const videoId = extractYouTubeId(urlInput);
  if (!videoId) {
    return {
      ok: false,
      error: 'Enter a valid YouTube link (youtube.com or youtu.be).',
    };
  }

  const startSec = parseTimecode(startInput);
  const endSec = parseTimecode(endInput);
  if (startSec === null || endSec === null || endSec <= startSec) {
    return {
      ok: false,
      error: 'Enter valid From and To times (e.g. 00:30 to 02:00).',
    };
  }

  const durationSec = Math.round((endSec - startSec) * 10) / 10;
  if (durationSec < 1) {
    return {
      ok: false,
      error: 'Minimum clip length is 1 second.',
    };
  }

  if (durationSec > maxSeconds) {
    return {
      ok: false,
      error: 'Maximum YouTube clip length is 3 minutes (03:00).',
    };
  }

  return {
    ok: true,
    videoId,
    startSec,
    endSec,
    durationSec,
  };
}

export type DisplayCaptureErrorKind = 'iframe-blocked' | 'unsupported' | 'cancelled' | 'other';

export interface DisplayCaptureErrorInfo {
  kind: DisplayCaptureErrorKind;
  message: string;
}

export function classifyDisplayCaptureError(
  errName: string,
  errMessage: string,
  elapsedMs: number,
  inIframe: boolean
): DisplayCaptureErrorInfo {
  const msg = (errMessage || '').toLowerCase();
  const isPolicyBlock =
    msg.includes('permissions policy') ||
    msg.includes('disallowed') ||
    msg.includes('feature is not allowed') ||
    msg.includes('display-capture');

  // Inside an embedded iframe without allow="display-capture", Chromium rejects
  // immediately (<700ms) with NotAllowedError ("Permission denied") without showing a picker.
  if (isPolicyBlock || (inIframe && errName === 'NotAllowedError' && elapsedMs < 700)) {
    return {
      kind: 'iframe-blocked',
      message:
        'Your browser blocks tab capture inside an embedded preview frame. Open the app in a standalone tab (your video & range are preserved) and tap Take clip.',
    };
  }

  if (errName === 'NotSupportedError' || msg.includes('not supported')) {
    return {
      kind: 'unsupported',
      message:
        'Local frame recording is not supported in this browser. Use desktop Chrome/Edge or Upload video.',
    };
  }

  if (errName === 'NotAllowedError' || errName === 'AbortError') {
    return {
      kind: 'cancelled',
      message:
        'Recording was cancelled. Click Take clip again and confirm sharing the current tab with audio.',
    };
  }

  return {
    kind: 'other',
    message:
      'Could not start local tab capture. Check screen recording permissions in your browser or use Upload video.',
  };
}

export type CaptureFrameMode = '16:9' | '9:16' | '4:5' | '1:1';

export interface CaptureCropInput {
  videoWidth: number;
  videoHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  targetRect: { left: number; top: number; width: number; height: number };
  displaySurface?: string;
}

export interface CaptureCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outWidth: number;
  outHeight: number;
}

/**
 * Computes exact pixel source & even-dimension output coordinates to crop a
 * getDisplayMedia stream strictly to the selected player frame box — supporting
 * both desktop tab capture (displaySurface='browser') and mobile/full-screen
 * capture (displaySurface='monitor') where OS status bar + address bar offset the viewport.
 */
export function computeCaptureCropRect(input: CaptureCropInput): CaptureCropRect {
  const vw = Math.max(2, Math.round(input.videoWidth));
  const vh = Math.max(2, Math.round(input.videoHeight));
  const vpW = Math.max(1, input.viewportWidth);
  const vpH = Math.max(1, input.viewportHeight);

  const scaleX = vw / vpW;
  const expectedViewportHInVideo = vpH * scaleX;
  const isFullScreenSurface =
    input.displaySurface === 'monitor' ||
    input.displaySurface === 'window' ||
    vh > expectedViewportHInVideo * 1.04;

  let scaleY = vh / vpH;
  let chromeTopOffset = 0;

  if (isFullScreenSurface && vh > expectedViewportHInVideo) {
    // Mobile/monitor capture keeps square pixels (scaleY === scaleX).
    // Portrait mobile browsers (iOS Chrome/Safari, Android Chrome) have both top status/URL bar
    // AND bottom toolbar + home indicator (~55% top / ~45% bottom of extra height).
    scaleY = scaleX;
    const extraHeight = vh - expectedViewportHInVideo;
    const topRatio = vh > vw ? 0.55 : 0.72;
    chromeTopOffset = Math.round(extraHeight * topRatio);
  }

  let rawSx = Math.round(input.targetRect.left * scaleX);
  let rawSy = Math.round(chromeTopOffset + input.targetRect.top * scaleY);
  let rawSw = Math.round(input.targetRect.width * scaleX);
  let rawSh = Math.round(input.targetRect.height * scaleY);

  if (isFullScreenSurface && rawSh > 80) {
    // Subtle 1.5% vertical safe trim keeps rounded player borders & below-player text out of frame
    const trimY = Math.round(rawSh * 0.015);
    rawSy += trimY;
    rawSh -= trimY * 2;
  }

  const sx = Math.max(0, Math.min(vw - 2, rawSx));
  const sy = Math.max(0, Math.min(vh - 2, rawSy));
  const sw = Math.max(2, Math.min(vw - sx, rawSw));
  const sh = Math.max(2, Math.min(vh - sy, rawSh));

  const outWidth = Math.max(2, sw % 2 === 0 ? sw : sw - 1);
  const outHeight = Math.max(2, sh % 2 === 0 ? sh : sh - 1);

  return { sx, sy, sw, sh, outWidth, outHeight };
}

export function buildStandaloneCaptureUrl(
  origin: string,
  pathname: string,
  videoId: string,
  startSec: number,
  endSec: number,
  opts?: { auto?: boolean; frame?: CaptureFrameMode }
): string {
  const url = new URL(pathname || '/', origin);
  url.searchParams.set('yt', videoId);
  url.searchParams.set('start', String(Math.max(0, Math.round(startSec * 10) / 10)));
  url.searchParams.set('end', String(Math.max(1, Math.round(endSec * 10) / 10)));
  if (opts?.auto) {
    url.searchParams.set('auto', '1');
  }
  if (opts?.frame && opts.frame !== '16:9') {
    url.searchParams.set('frame', opts.frame);
  }
  return url.toString();
}

export interface DisplayCaptureMediaOptions {
  video: {
    displaySurface: string;
    frameRate: { ideal: number; max: number };
  };
  audio: {
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
    suppressLocalAudioPlayback: boolean;
  };
  preferCurrentTab: boolean;
  selfBrowserSurface: string;
  surfaceSwitching: string;
  systemAudio: string;
  windowAudio: string;
}

/**
 * Builds getDisplayMedia options that request direct internal tab/system audio
 * while keeping local speaker playback audible (suppressLocalAudioPlayback: false)
 * and never opening the phone microphone.
 */
export function buildDisplayMediaOptions(): DisplayCaptureMediaOptions {
  return {
    video: {
      displaySurface: 'browser',
      frameRate: { ideal: 30, max: 60 },
    },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      suppressLocalAudioPlayback: false,
    },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'include',
    windowAudio: 'system',
  };
}

/**
 * Computes the exact timestamp in the original YouTube video corresponding to
 * a clip's local source time when syncing pure YouTube audio playback.
 */
export function resolveYouTubeAudioSyncTime(
  sourceTime: number,
  clipStartOffset = 0,
  clipEndOffset?: number
): number {
  const base = Math.max(0, Number.isFinite(clipStartOffset) ? clipStartOffset : 0);
  const local = Math.max(0, Number.isFinite(sourceTime) ? sourceTime : 0);
  const target = base + local;
  if (typeof clipEndOffset === 'number' && Number.isFinite(clipEndOffset) && clipEndOffset > base) {
    return Math.round(Math.min(clipEndOffset, target) * 100) / 100;
  }
  return Math.round(target * 100) / 100;
}

export interface YouTubeAudioSyncInput {
  playerState: number | undefined; // YT.PlayerState: 1=PLAYING, 2=PAUSED, 3=BUFFERING
  currentYtTime: number | undefined;
  targetYtTime: number;
  nowMs: number;
  lastSeekWallMs: number;
  lastPlayWallMs: number;
  clipChangedOrLooped: boolean;
}

export interface YouTubeAudioSyncDecision {
  shouldSeek: boolean;
  shouldPlay: boolean;
}

/**
 * Pure decision function for syncing a companion YouTube IFrame audio player
 * during 60fps playback without ever triggering seek/re-buffer loops.
 *
 * Rules:
 * - Never seek or call playVideo while the YouTube player is BUFFERING (state === 3).
 * - Immediately seek on clip-seam jump or loop wrap-around (subject to a 350ms guard).
 * - Otherwise only correct drift when PLAYING (state === 1), drift > 1.25s, and >= 2000ms since last seek.
 * - Only retry playVideo when not PLAYING (1) and not BUFFERING (3), at most once every 2500ms.
 */
export function evaluateYouTubeAudioSyncAction(
  input: YouTubeAudioSyncInput
): YouTubeAudioSyncDecision {
  const {
    playerState,
    currentYtTime,
    targetYtTime,
    nowMs,
    lastSeekWallMs,
    lastPlayWallMs,
    clipChangedOrLooped,
  } = input;

  const isPlaying = playerState === 1;
  const isBuffering = playerState === 3;
  const msSinceSeek = nowMs - lastSeekWallMs;
  const msSincePlay = nowMs - lastPlayWallMs;

  if (clipChangedOrLooped && msSinceSeek >= 350) {
    return {
      shouldSeek: true,
      shouldPlay: !isPlaying && !isBuffering && msSincePlay >= 600,
    };
  }

  // While YouTube is buffering or settling right after a seek, NEVER interrupt it!
  if (isBuffering || msSinceSeek < 2000) {
    return { shouldSeek: false, shouldPlay: false };
  }

  const drift =
    typeof currentYtTime === 'number' && Number.isFinite(currentYtTime)
      ? Math.abs(currentYtTime - targetYtTime)
      : 0;

  const shouldSeek = isPlaying && drift > 1.25;
  const shouldPlay = !isPlaying && msSincePlay >= 2500;

  return { shouldSeek, shouldPlay };
}

/**
 * Detects iOS / iPadOS devices (where ReplayKit getDisplayMedia never includes tab audio).
 */
export function isIosPlatform(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = (userAgent || '').trim();
  if (!ua) return false;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS Safari/Chrome often reports Macintosh with multi-touch support
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return true;
  return false;
}



