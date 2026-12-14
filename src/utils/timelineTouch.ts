export type TimelinePointerAction =
  | 'ignore'
  | 'scrub-immediate'
  | 'hold-to-scrub';

export interface EvaluateTimelinePointerParams {
  pointerType: string;
  isPlayheadHandle: boolean;
  isTrimHandle: boolean;
  isInteractiveControl: boolean;
  isMultiTouch: boolean;
}

export const PLAYHEAD_HOLD_DELAY_MS = 220;
export const PLAYHEAD_HOLD_MOVE_TOLERANCE_PX = 10;

/**
 * Determines how a pointerdown event on the timeline track should affect the red playhead.
 * - Never teleports playhead when grabbing a trim handle, clip control button, or pinching.
 * - Direct grab on the red playhead handle or top cap immediately scrubs on both touch and desktop.
 * - Touching anywhere else on the track requires a deliberate press-and-hold (220ms without
 *   dragging/scrolling) before engaging playhead scrubbing, so tapping clips or trimming edges
 *   never accidentally teleports the playhead.
 */
export function evaluateTimelinePointerDown(
  params: EvaluateTimelinePointerParams
): TimelinePointerAction {
  if (params.isMultiTouch || params.isTrimHandle || params.isInteractiveControl) {
    return 'ignore';
  }
  if (params.isPlayheadHandle) {
    return 'scrub-immediate';
  }
  // On touch, pen, OR desktop track body, require holding the playhead handle OR long-pressing
  // the track so clicking a clip to select/trim it never teleports the red vertical playhead.
  return 'hold-to-scrub';
}

/**
 * Checks whether pointer movement during a pending playhead long-press exceeds drift tolerance
 * (meaning the user intended to scroll or swipe instead of holding to scrub).
 */
export function exceededHoldDriftTolerance(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  tolerancePx = PLAYHEAD_HOLD_MOVE_TOLERANCE_PX
): boolean {
  return Math.hypot(currentX - startX, currentY - startY) > tolerancePx;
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
