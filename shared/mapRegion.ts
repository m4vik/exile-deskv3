/**
 * Map-mod OCR region, as the user types it: percentages of the game window.
 * Stored as fractions (0..1) under the key `map-mods-roi`, which the Rust side reads.
 */
export type RoiPercent = {left: number; top: number; right: number; bottom: number};
export type RoiFraction = RoiPercent;

export const DEFAULT_MAP_ROI_PERCENT: RoiPercent = {left: 72, top: 10, right: 99.5, bottom: 42};

/** Returns an error message for an invalid region, or null when it is valid. */
export function validateRoiPercent(p: RoiPercent): string | null {
  const values = [p.left, p.top, p.right, p.bottom];
  if (values.some(v => typeof v !== 'number' || !Number.isFinite(v))) return 'Enter a number in every field.';
  if (values.some(v => v < 0 || v > 100)) return 'Values must be between 0 and 100.';
  if (!(p.left < p.right)) return 'Left must be smaller than right.';
  if (!(p.top < p.bottom)) return 'Top must be smaller than bottom.';
  return null;
}

/** Percent to fraction for storage; rounded to 4 decimals to avoid float noise. */
export function roiPercentToFraction(p: RoiPercent): RoiFraction {
  const f = (v: number) => Math.round(v * 100) / 10000;
  return {left: f(p.left), top: f(p.top), right: f(p.right), bottom: f(p.bottom)};
}

/** Fraction from storage back to percent for the form. */
export function roiFractionToPercent(f: RoiFraction): RoiPercent {
  const p = (v: number) => Math.round(v * 10000) / 100;
  return {left: p(f.left), top: p(f.top), right: p(f.right), bottom: p(f.bottom)};
}

/** Smallest rectangle the mouse picker accepts, in window pixels (a stray click is not a region). */
export const MIN_PICK_PX = {width: 40, height: 20};

/**
 * A rectangle dragged in a window of `width` × `height` pixels (any corner order) as stored fractions,
 * clamped to the window. Null when it is smaller than MIN_PICK_PX.
 */
export function dragToRoiFraction(x1: number, y1: number, x2: number, y2: number, width: number, height: number): RoiFraction | null {
  if (!(width > 0 && height > 0) || ![x1, y1, x2, y2].every(Number.isFinite)) return null;
  const clampX = (v: number) => Math.min(width, Math.max(0, v));
  const clampY = (v: number) => Math.min(height, Math.max(0, v));
  const left = Math.min(clampX(x1), clampX(x2));
  const right = Math.max(clampX(x1), clampX(x2));
  const top = Math.min(clampY(y1), clampY(y2));
  const bottom = Math.max(clampY(y1), clampY(y2));
  if (right - left < MIN_PICK_PX.width || bottom - top < MIN_PICK_PX.height) return null;
  const f = (v: number, size: number) => Math.round(v / size * 10000) / 10000;
  return {left: f(left, width), top: f(top, height), right: f(right, width), bottom: f(bottom, height)};
}
