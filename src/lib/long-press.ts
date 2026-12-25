/** Default hold duration (ms) before a pointer/touch press counts as a long-press. */
export const LONG_PRESS_DELAY_MS = 550;

/** Maximum pointer movement (px) tolerated before canceling a pending long-press (allows scrolling). */
export const LONG_PRESS_MOVE_THRESHOLD_PX = 10;

/** Time window (ms) after a long-press fires during which the trailing click is suppressed. */
export const LONG_PRESS_CLICK_SUPPRESS_MS = 700;

/** Returns true when pointer displacement exceeds the allowed tolerance for a long-press. */
export function shouldCancelLongPress(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx: number = LONG_PRESS_MOVE_THRESHOLD_PX,
): boolean {
  const dx = currentX - startX;
  const dy = currentY - startY;
  return dx * dx + dy * dy > thresholdPx * thresholdPx;
}

/** Returns true if a click event fired shortly after a long-press and should be ignored. */
export function shouldConsumeClickAfterLongPress(
  triggeredAtMs: number | null,
  nowMs: number,
  windowMs: number = LONG_PRESS_CLICK_SUPPRESS_MS,
): boolean {
  if (triggeredAtMs === null) return false;
  const elapsed = nowMs - triggeredAtMs;
  return elapsed >= 0 && elapsed <= windowMs;
}
