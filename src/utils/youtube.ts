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
  /** Optional bounding rect of the outer YouTube player stage; crop is strictly clamped inside it. */
  stageRect?: { left: number; top: number; width: number; height: number };
  displaySurface?: string;
  isIosSafari?: boolean;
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
 * both desktop tab capture (displaySurface='browser', zero OS chrome offset,
 * letterbox/pillarbox aware) and mobile/full-screen capture (displaySurface='monitor')
 * where OS status bar + address bar offset the viewport.
 */
export function computeCaptureCropRect(input: CaptureCropInput): CaptureCropRect {
  const vw = Math.max(2, Math.round(input.videoWidth));
  const vh = Math.max(2, Math.round(input.videoHeight));
  const vpW = Math.max(1, input.viewportWidth);
  const vpH = Math.max(1, input.viewportHeight);

  // Strictly clamp targetRect inside the outer player stageRect (when provided) so
  // rounding or CSS transforms can never leak pixels outside the YouTube player frame.
  let tLeft = input.targetRect.left;
  let tTop = input.targetRect.top;
  let tRight = input.targetRect.left + input.targetRect.width;
  let tBottom = input.targetRect.top + input.targetRect.height;

  if (input.stageRect && input.stageRect.width > 0 && input.stageRect.height > 0) {
    const sLeft = input.stageRect.left;
    const sTop = input.stageRect.top;
    const sRight = input.stageRect.left + input.stageRect.width;
    const sBottom = input.stageRect.top + input.stageRect.height;
    tLeft = Math.max(sLeft, Math.min(sRight - 2, tLeft));
    tTop = Math.max(sTop, Math.min(sBottom - 2, tTop));
    tRight = Math.max(tLeft + 2, Math.min(sRight, tRight));
    tBottom = Math.max(tTop + 2, Math.min(sBottom, tBottom));
  }

  const clampedWidth = Math.max(2, tRight - tLeft);
  const clampedHeight = Math.max(2, tBottom - tTop);

  const isBrowserTab = input.displaySurface === 'browser';
  const scaleX = vw / vpW;
  const expectedViewportHInVideo = vpH * scaleX;
  const isFullScreenSurface =
    !isBrowserTab &&
    (input.displaySurface === 'monitor' ||
      input.displaySurface === 'window' ||
      vh > expectedViewportHInVideo * 1.04);

  let effectiveScaleX = scaleX;
  let effectiveScaleY = vh / vpH;
  let offsetX = 0;
  let offsetY = 0;

  if (isBrowserTab) {
    // Tab capture contains ONLY the layout viewport (never OS browser chrome).
    // If Chrome encodes a fixed-aspect frame (letterboxed/pillarboxed), preserve square
    // pixels centered inside the video frame.
    const ratioDiff = Math.abs(vw / vh - vpW / vpH);
    if (ratioDiff > 0.02) {
      const uniform = Math.min(vw / vpW, vh / vpH);
      effectiveScaleX = uniform;
      effectiveScaleY = uniform;
      offsetX = Math.round((vw - vpW * uniform) / 2);
      offsetY = Math.round((vh - vpH * uniform) / 2);
    }
  } else if (isFullScreenSurface && vh > expectedViewportHInVideo) {
    // Mobile/monitor capture keeps square pixels (scaleY === scaleX).
    effectiveScaleY = scaleX;
    const extraHeight = vh - expectedViewportHInVideo;
    // On iOS Safari/Chrome, top status bar + URL bar can occupy ~75% of extra chrome height
    // (when URL bar is at top, or in Chrome iOS); optical calibration overrides this whenever available.
    const topRatio = input.isIosSafari ? 0.68 : vh > vw ? 0.58 : 0.72;
    offsetY = Math.round(extraHeight * topRatio);
  }

  let rawSx = Math.round(offsetX + tLeft * effectiveScaleX);
  let rawSy = Math.round(offsetY + tTop * effectiveScaleY);
  let rawSw = Math.round(clampedWidth * effectiveScaleX);
  let rawSh = Math.round(clampedHeight * effectiveScaleY);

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

export interface OpticalCalibrationResult {
  crop: CaptureCropRect;
  matchedPixels: number;
  confidence: number; // 0..1 fill ratio inside detected bounding box
}

/**
 * Pure optical frame-lock detector: scans an RGBA probe frame from a live `getDisplayMedia`
 * stream for the solid `#FF00FF` calibration target rendered inside the YouTube capture crop box
 * right before recording begins.
 *
 * Because ReplayKit (iOS Safari/Chrome) and OS screen-capture streams include unpredictable
 * top/bottom status bars, notches, Dynamic Islands, and top/bottom URL bars, optically measuring
 * the exact pixel bounds of the target box in the live stream gives pixel-accurate `(sx, sy, sw, sh)`
 * with zero guesswork.
 */
export function detectCalibrationBoxFromImageData(params: {
  rgba: Uint8ClampedArray;
  probeWidth: number;
  probeHeight: number;
  videoWidth: number;
  videoHeight: number;
  expectedAspect: number; // targetRect.width / targetRect.height
  insetVideoPx?: number;
}): OpticalCalibrationResult | null {
  const { rgba, probeWidth, probeHeight, videoWidth, videoHeight, expectedAspect } = params;
  if (
    probeWidth < 16 ||
    probeHeight < 16 ||
    videoWidth < 16 ||
    videoHeight < 16 ||
    rgba.length < probeWidth * probeHeight * 4
  ) {
    return null;
  }

  // Row and column histograms of pure-magenta calibration pixels (R high, G low, B high).
  // Tolerant of H.264/HEVC YUV 4:2:0 chroma compression while rejecting all normal UI chrome & buttons.
  const rowCounts = new Int32Array(probeHeight);
  const colCounts = new Int32Array(probeWidth);
  let totalMatched = 0;

  for (let y = 0; y < probeHeight; y += 1) {
    const rowOff = y * probeWidth * 4;
    for (let x = 0; x < probeWidth; x += 1) {
      const i = rowOff + x * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      if (r >= 175 && b >= 175 && g <= 95 && r - g >= 100 && b - g >= 100) {
        rowCounts[y] += 1;
        colCounts[x] += 1;
        totalMatched += 1;
      }
    }
  }

  // Must occupy a meaningful area (>= 0.8% of the probe frame) to rule out random stray pixels
  const minPixels = Math.max(24, Math.round(probeWidth * probeHeight * 0.008));
  if (totalMatched < minPixels) return null;

  // Find peak row/col density and threshold at 35% of peak to cleanly strip single-pixel YUV edge fringe
  let maxRow = 0;
  for (let y = 0; y < probeHeight; y += 1) {
    if (rowCounts[y] > maxRow) maxRow = rowCounts[y];
  }
  let maxCol = 0;
  for (let x = 0; x < probeWidth; x += 1) {
    if (colCounts[x] > maxCol) maxCol = colCounts[x];
  }
  if (maxRow < 6 || maxCol < 6) return null;

  const rowThresh = Math.max(3, Math.floor(maxRow * 0.35));
  const colThresh = Math.max(3, Math.floor(maxCol * 0.35));

  let minY = -1;
  let maxY = -1;
  for (let y = 0; y < probeHeight; y += 1) {
    if (rowCounts[y] >= rowThresh) {
      if (minY === -1) minY = y;
      maxY = y;
    }
  }

  let minX = -1;
  let maxX = -1;
  for (let x = 0; x < probeWidth; x += 1) {
    if (colCounts[x] >= colThresh) {
      if (minX === -1) minX = x;
      maxX = x;
    }
  }

  if (minX < 0 || maxX <= minX + 4 || minY < 0 || maxY <= minY + 4) {
    return null;
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const boxArea = boxW * boxH;
  const confidence = Math.min(1, totalMatched / Math.max(1, boxArea));

  // Solid calibration target (even with a small center text pill) fills >= 55% of its bounding box
  if (confidence < 0.55) return null;

  // Scale probe coordinates back up to native captured video pixels
  const scaleX = videoWidth / probeWidth;
  const scaleY = videoHeight / probeHeight;
  const inset = Math.max(0, Math.round(params.insetVideoPx ?? 3));

  let rawSx = Math.round(minX * scaleX) + inset;
  let rawSy = Math.round(minY * scaleY) + inset;
  let rawSw = Math.round(boxW * scaleX) - inset * 2;
  let rawSh = Math.round(boxH * scaleY) - inset * 2;

  if (rawSw < 16 || rawSh < 16) return null;

  // Sanity-check aspect ratio against expected DOM crop box aspect ratio (allow ±22% for rounding/inset)
  const detectedAspect = rawSw / rawSh;
  if (
    Number.isFinite(expectedAspect) &&
    expectedAspect > 0.2 &&
    expectedAspect < 5
  ) {
    const ratioError = Math.abs(detectedAspect - expectedAspect) / expectedAspect;
    if (ratioError > 0.22) return null;
  }

  const sx = Math.max(0, Math.min(videoWidth - 2, rawSx));
  const sy = Math.max(0, Math.min(videoHeight - 2, rawSy));
  const sw = Math.max(2, Math.min(videoWidth - sx, rawSw));
  const sh = Math.max(2, Math.min(videoHeight - sy, rawSh));

  const outWidth = Math.max(2, sw % 2 === 0 ? sw : sw - 1);
  const outHeight = Math.max(2, sh % 2 === 0 ? sh : sh - 1);

  return {
    crop: { sx, sy, sw, sh, outWidth, outHeight },
    matchedPixels: totalMatched,
    confidence: Math.round(confidence * 1000) / 1000,
  };
}

export interface YouTubeWindowRange {
  startSec: number;
  endSec: number;
  clipLenSec: number;
}

/**
 * Clamps a draggable YouTube clip selection window (start + clip length up to 3 min)
 * cleanly inside the full video's duration.
 */
export function clampYouTubeWindow(
  startSec: number,
  clipLenSec: number,
  videoDurationSec: number,
  maxClipSec = MAX_YT_CLIP_SECONDS,
  minClipSec = 5
): YouTubeWindowRange {
  const safeDur = Math.max(1, Number.isFinite(videoDurationSec) ? videoDurationSec : 180);
  const effectiveMin = Math.min(minClipSec, safeDur);
  const effectiveMax = Math.min(maxClipSec, safeDur);
  const len = Math.max(
    effectiveMin,
    Math.min(effectiveMax, Number.isFinite(clipLenSec) ? clipLenSec : effectiveMax)
  );
  const maxStart = Math.max(0, safeDur - len);
  const start = Math.max(0, Math.min(maxStart, Number.isFinite(startSec) ? startSec : 0));
  const roundedStart = Math.round(start * 10) / 10;
  const roundedLen = Math.round(len * 10) / 10;
  const roundedEnd = Math.round(Math.min(safeDur, roundedStart + roundedLen) * 10) / 10;
  return {
    startSec: roundedStart,
    endSec: roundedEnd,
    clipLenSec: Math.round(Math.max(1, roundedEnd - roundedStart) * 10) / 10,
  };
}

/**
 * Maps a normalized pointer ratio (0..1) on the full-video timeline bar to a clamped
 * clip start position (centering the selection window on the clicked point).
 */
export function computeTimelinePointerStartSec(
  pointerRatio: number,
  clipLenSec: number,
  videoDurationSec: number
): number {
  const safeDur = Math.max(1, Number.isFinite(videoDurationSec) ? videoDurationSec : 180);
  const ratio = Math.max(0, Math.min(1, Number.isFinite(pointerRatio) ? pointerRatio : 0));
  const centerSec = ratio * safeDur;
  return clampYouTubeWindow(centerSec - clipLenSec / 2, clipLenSec, safeDur).startSec;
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

export interface YouTubeRecordSegment {
  id: string;
  startSec: number;
  endSec: number;
}

export function getTotalSegmentsDuration(segments: YouTubeRecordSegment[]): number {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.endSec - s.startSec), 0);
  return Math.round(total * 10) / 10;
}

/**
 * Clamps and sorts multi-segment YouTube recording selections inside the video duration,
 * ensuring each segment is >= minSegSec and total combined duration <= maxTotalSec.
 */
export function normalizeYouTubeSegments(
  segments: YouTubeRecordSegment[],
  videoDurationSec: number,
  maxTotalSec = MAX_YT_CLIP_SECONDS,
  minSegSec = 3
): YouTubeRecordSegment[] {
  const safeDur = Math.max(1, Number.isFinite(videoDurationSec) ? videoDurationSec : 180);
  const effMin = Math.min(minSegSec, safeDur);
  const baseList =
    segments.length > 0
      ? segments
      : [{ id: 'seg-1', startSec: 0, endSec: Math.min(safeDur, 15) }];

  const clamped = baseList
    .map((seg, idx) => {
      const rawStart = Number.isFinite(seg.startSec) ? seg.startSec : 0;
      const rawEnd = Number.isFinite(seg.endSec) ? seg.endSec : rawStart + 10;
      const len = Math.max(effMin, Math.min(maxTotalSec, rawEnd - rawStart));
      const start = Math.max(0, Math.min(safeDur - effMin, rawStart));
      const end = Math.min(safeDur, Math.max(start + effMin, start + len));
      return {
        id: seg.id || `seg-${idx + 1}`,
        startSec: Math.round(start * 10) / 10,
        endSec: Math.round(end * 10) / 10,
      };
    })
    .sort((a, b) => a.startSec - b.startSec);

  // Enforce combined total <= maxTotalSec by trimming excess from the end
  let remaining = maxTotalSec;
  const bounded: YouTubeRecordSegment[] = [];
  for (const seg of clamped) {
    if (remaining < effMin && bounded.length > 0) break;
    const dur = seg.endSec - seg.startSec;
    const allowedDur = Math.min(dur, Math.max(effMin, remaining));
    bounded.push({
      id: seg.id,
      startSec: seg.startSec,
      endSec: Math.round(Math.min(safeDur, seg.startSec + allowedDur) * 10) / 10,
    });
    remaining = Math.max(0, Math.round((remaining - allowedDur) * 10) / 10);
  }
  return bounded;
}

/**
 * Adds a new segment in the next available open spot on the full-video timeline.
 * Returns null if the 3-minute combined budget is already nearly full (< 3s remaining).
 */
export function addYouTubeSegment(
  segments: YouTubeRecordSegment[],
  videoDurationSec: number,
  maxTotalSec = MAX_YT_CLIP_SECONDS,
  minSegSec = 3
): { segments: YouTubeRecordSegment[]; addedId: string } | null {
  const safeDur = Math.max(5, Number.isFinite(videoDurationSec) ? videoDurationSec : 180);
  const currentTotal = getTotalSegmentsDuration(segments);
  const remainingBudget = Math.round((maxTotalSec - currentTotal) * 10) / 10;
  if (remainingBudget < minSegSec) return null;

  const desiredLen = Math.max(minSegSec, Math.min(15, remainingBudget, Math.floor(safeDur * 0.25)));
  const sorted = [...segments].sort((a, b) => a.startSec - b.startSec);

  // Try placing right after the last segment with a clean 5s gap
  let candidateStart = 0;
  if (sorted.length > 0) {
    const lastEnd = sorted[sorted.length - 1].endSec;
    if (lastEnd + 5 + desiredLen <= safeDur) {
      candidateStart = lastEnd + 5;
    } else {
      // Find the widest gap between segments (or before the first segment)
      let bestGapStart = 0;
      let bestGapLen = sorted[0].startSec;
      for (let i = 0; i < sorted.length - 1; i++) {
        const gapStart = sorted[i].endSec + 1;
        const gapLen = sorted[i + 1].startSec - gapStart;
        if (gapLen > bestGapLen) {
          bestGapLen = gapLen;
          bestGapStart = gapStart;
        }
      }
      const tailGap = safeDur - (lastEnd + 1);
      if (tailGap > bestGapLen) {
        bestGapStart = lastEnd + 1;
        bestGapLen = tailGap;
      }
      if (bestGapLen >= minSegSec) {
        candidateStart = bestGapStart;
      } else {
        candidateStart = Math.max(0, Math.min(safeDur - desiredLen, Math.round(safeDur * 0.5)));
      }
    }
  }

  const finalLen = Math.max(minSegSec, Math.min(desiredLen, safeDur - candidateStart));
  const addedId = `seg-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const nextSeg: YouTubeRecordSegment = {
    id: addedId,
    startSec: Math.round(candidateStart * 10) / 10,
    endSec: Math.round(Math.min(safeDur, candidateStart + finalLen) * 10) / 10,
  };

  return {
    segments: normalizeYouTubeSegments([...segments, nextSeg], safeDur, maxTotalSec, minSegSec),
    addedId,
  };
}

export function removeYouTubeSegment(
  segments: YouTubeRecordSegment[],
  id: string
): YouTubeRecordSegment[] {
  if (segments.length <= 1) return segments;
  const filtered = segments.filter((s) => s.id !== id);
  return filtered.length > 0 ? filtered : segments;
}

/**
 * Computes a clean pre-roll seek point before a segment starts so YouTube's title bar,
 * channel avatar, buffering spinner, and bottom HUD completely auto-hide while recording
 * is paused, ensuring ZERO YouTube UI ever leaks into recorded frames.
 */
export function computeCleanSwitchPreRoll(
  targetStartSec: number,
  preRollSec = 3.2
): {
  seekToSec: number;
  preRollActualSec: number;
  extraHudFadeMs: number;
} {
  const safeTarget = Math.max(0, Number.isFinite(targetStartSec) ? targetStartSec : 0);
  const seekToSec = Math.max(0, Math.round((safeTarget - preRollSec) * 10) / 10);
  const preRollActualSec = Math.round((safeTarget - seekToSec) * 10) / 10;
  // If target is near 0:00 and cannot pre-roll the full 3.2s, wait slightly before resuming
  const extraHudFadeMs = preRollActualSec < 2.2 ? Math.round((2.6 - preRollActualSec) * 700) : 0;
  return { seekToSec, preRollActualSec, extraHudFadeMs };
}




