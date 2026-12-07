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
