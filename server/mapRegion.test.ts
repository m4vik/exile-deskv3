import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAP_ROI_PERCENT,
  roiFractionToPercent,
  roiPercentToFraction,
  validateRoiPercent,
} from '../shared/mapRegion.ts';

test('default region is valid and stored as fractions', () => {
  assert.equal(validateRoiPercent(DEFAULT_MAP_ROI_PERCENT), null);
  assert.deepEqual(roiPercentToFraction(DEFAULT_MAP_ROI_PERCENT), {left: 0.72, top: 0.1, right: 0.995, bottom: 0.42});
});

test('percent to fraction and back keeps the typed values', () => {
  const typed = {left: 60, top: 5.5, right: 99.5, bottom: 30};
  const stored = roiPercentToFraction(typed);
  assert.deepEqual(stored, {left: 0.6, top: 0.055, right: 0.995, bottom: 0.3});
  assert.deepEqual(roiFractionToPercent(stored), typed);
});

test('validation rejects inverted, out-of-range and non-numeric regions', () => {
  assert.match(validateRoiPercent({left: 80, top: 10, right: 70, bottom: 42}) ?? '', /Left/);
  assert.match(validateRoiPercent({left: 72, top: 50, right: 99, bottom: 20}) ?? '', /Top/);
  assert.match(validateRoiPercent({left: -1, top: 10, right: 99, bottom: 42}) ?? '', /between 0 and 100/);
  assert.match(validateRoiPercent({left: 72, top: 10, right: 101, bottom: 42}) ?? '', /between 0 and 100/);
  assert.match(validateRoiPercent({left: Number.NaN, top: 10, right: 99, bottom: 42}) ?? '', /every field/);
});

test('a dragged rectangle becomes stored fractions in any corner order, clamped to the window', async () => {
  const {dragToRoiFraction} = await import('../shared/mapRegion.ts');
  assert.deepEqual(dragToRoiFraction(1440, 108, 1910, 454, 1920, 1080), {left: 0.75, top: 0.1, right: 0.9948, bottom: 0.4204});
  assert.deepEqual(dragToRoiFraction(1910, 454, 1440, 108, 1920, 1080), dragToRoiFraction(1440, 108, 1910, 454, 1920, 1080));
  assert.deepEqual(dragToRoiFraction(1800, -50, 2500, 300, 1920, 1080), {left: 0.9375, top: 0, right: 1, bottom: 0.2778});
  assert.equal(dragToRoiFraction(100, 100, 120, 110, 1920, 1080), null);
  assert.equal(dragToRoiFraction(0, 0, 100, 100, 0, 0), null);
});
