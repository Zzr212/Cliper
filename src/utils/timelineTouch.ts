export type TimelineGestureKind =
  | 'ignore'
  | 'scrub'
  | 'trim'
  | 'track-pending';

export type PendingTrackResolution = 'pending' | 'scrub' | 'scroll';

export interface ClassifyTimelineGestureParams {
  isRulerOrPlayhead: boolean;
  isTrimHandle: boolean;
  isInteractiveControl: boolean;
  isMultiTouch: boolean;
  /** Optional proximity to a selected clip's left/right trim edge in pixels */
  nearSelectedTrimEdge?: 'start' | 'end' | null;
}

export const TIMELINE_TAP_MAX_MOVE_PX = 8;
export const TIMELINE_DRAG_ACTIVATE_PX = 6;
export const TIMELINE_TRIM_EDGE_GUARD_PX = 16;

/**
 * TikTok / CapCut-style timeline gesture classifier:
 * - Multi-touch or buttons (delete, add, etc.) -> 'ignore'
 * - Top time ruler OR red playhead thumb cap -> immediate 'scrub' (never touches clip trim handles!)
 * - Trim handle OR touch inside the selected clip's edge-guard zone -> exclusive 'trim' (never teleports playhead!)
 * - Video track body -> 'track-pending' (resolves to horizontal 'scrub', vertical 'scroll', or 'tap-seek' on clean tap)
 */
export function classifyTimelineGestureStart(
  params: ClassifyTimelineGestureParams
): TimelineGestureKind {
  if (params.isMultiTouch || params.isInteractiveControl) {
    return 'ignore';
  }
  // Dedicated top ruler & red playhead cap always scrub immediately with zero trim conflict
  if (params.isRulerOrPlayhead) {
    return 'scrub';
  }
  // Explicit trim handle or accidental 1-16px miss right beside a selected clip's trim edge -> trim only
  if (params.isTrimHandle || params.nearSelectedTrimEdge) {
    return 'trim';
  }
  return 'track-pending';
}

/**
 * Resolves whether a touch/drag started on the video clip body intends to:
 * - 'scrub' (horizontal drag across timeline to move red playhead smoothly like TikTok)
 * - 'scroll' (vertical drag to scroll the page/inspector on mobile)
 * - 'pending' (not enough movement yet; if released now -> clean tap-to-seek!)
 */
export function resolvePendingTrackGesture(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number
): PendingTrackResolution {
  const dx = Math.abs(currentX - startX);
  const dy = Math.abs(currentY - startY);
  if (dx < TIMELINE_DRAG_ACTIVATE_PX && dy < TIMELINE_DRAG_ACTIVATE_PX) {
    return 'pending';
  }
  // Favor horizontal scrub when horizontal travel clearly dominates
  if (dx >= TIMELINE_DRAG_ACTIVATE_PX && dx >= dy * 1.15) {
    return 'scrub';
  }
  if (dy >= TIMELINE_DRAG_ACTIVATE_PX && dy > dx) {
    return 'scroll';
  }
  return 'pending';
}

/**
 * Returns true if releasing a 'track-pending' gesture qualifies as a clean tap on the video track
 * (which selects the clip AND moves the red playhead to the exact tapped timestamp, like TikTok).
 */
export function shouldTapSeekOnRelease(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  resolution: PendingTrackResolution
): boolean {
  if (resolution !== 'pending') return false;
  return Math.hypot(endX - startX, endY - startY) <= TIMELINE_TAP_MAX_MOVE_PX;
}

/**
 * Detects whether a pointer X coordinate inside a selected clip's bounding box sits in the
 * enlarged invisible edge-guard zone near its left/right trim handle (only when clip is wide enough
 * so narrow clips still remain tappable in the middle).
 */
export function detectNearTrimEdge(
  clientX: number,
  clipLeft: number,
  clipRight: number,
  guardPx = TIMELINE_TRIM_EDGE_GUARD_PX
): 'start' | 'end' | null {
  const width = clipRight - clipLeft;
  if (width < guardPx * 3) return null;
  if (clientX >= clipLeft - 6 && clientX <= clipLeft + guardPx) return 'start';
  if (clientX <= clipRight + 6 && clientX >= clipRight - guardPx) return 'end';
  return null;
}

/**
 * Converts a horizontal clientX position inside a timeline track rect into a clamped
 * timeline timestamp rounded to 0.01s.
 */
export function computeTimelineTimeFromClientX(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  totalDuration: number
): number {
  const safeWidth = Math.max(1, rectWidth);
  const safeDur = Math.max(0.25, totalDuration);
  const ratio = Math.max(0, Math.min(1, (clientX - rectLeft) / safeWidth));
  return Math.round(ratio * safeDur * 100) / 100;
}

export interface TimelineRulerTick {
  timeSec: number;
  pct: number;
  label: string;
  major: boolean;
}

/**
 * Generates clean, non-overlapping TikTok/CapCut-style time ruler ticks for any clip duration.
 */
export function buildTimelineRulerTicks(totalDuration: number): TimelineRulerTick[] {
  const safeDur = Math.max(0.5, Number.isFinite(totalDuration) ? totalDuration : 10);
  const majorStep =
    safeDur <= 6
      ? 1
      : safeDur <= 16
        ? 2
        : safeDur <= 35
          ? 5
          : safeDur <= 75
            ? 10
            : safeDur <= 140
              ? 20
              : 30;
  const minorStep = majorStep >= 10 ? majorStep / 2 : majorStep / 2;

  const formatShort = (sec: number): string => {
    const rounded = Math.round(sec);
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const ticks: TimelineRulerTick[] = [];
  const step = Math.max(0.5, minorStep);
  const count = Math.floor(safeDur / step);

  for (let i = 0; i <= count; i += 1) {
    const t = Math.round(i * step * 100) / 100;
    if (t > safeDur + 0.01) break;
    const pct = Math.max(0, Math.min(100, (t / safeDur) * 100));
    const isMajor = Math.abs(t % majorStep) < 0.05 || i === 0;
    // Avoid label collision near the very right end (95%+)
    if (isMajor && pct > 93 && pct < 100) continue;
    ticks.push({
      timeSec: t,
      pct,
      label: isMajor ? formatShort(t) : '',
      major: isMajor,
    });
  }

  return ticks;
}
