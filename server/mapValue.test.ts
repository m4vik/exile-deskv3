import test from 'node:test';
import assert from 'node:assert/strict';
import {mapValueIndex} from '../shared/mapValue.ts';

test('all inputs unknown: multiplier 1 and "no mod data"', () => {
  const result = mapValueIndex({rarity: null, quantity: null, packSize: null});
  assert.equal(result.multiplier, 1);
  assert.equal(result.label, 'no mod data');
  assert.deepEqual(result.basis, []);
});

test('rarity only scales by the rarity percentage', () => {
  const result = mapValueIndex({rarity: 40, quantity: null, packSize: null});
  assert.equal(result.multiplier, 1.4);
  assert.deepEqual(result.basis, ['rarity +40% (OCR)']);
});

test('rarity and quantity multiply', () => {
  const result = mapValueIndex({rarity: 40, quantity: 20, packSize: null});
  assert.equal(result.multiplier, 1.68);
  assert.deepEqual(result.basis, ['rarity +40% (OCR)', 'quantity +20% (OCR)']);
});

test('pack size is listed in basis but does not change the multiplier', () => {
  const result = mapValueIndex({rarity: 40, quantity: null, packSize: 30});
  assert.equal(result.multiplier, 1.4);
  assert.ok(result.basis.some(line => line.includes('pack size +30%') && line.includes('not in the index')));
});

test('negative values are kept and rounded to two decimals', () => {
  const result = mapValueIndex({rarity: -10, quantity: 33, packSize: null});
  // 0.9 * 1.33 = 1.197 -> 1.2
  assert.equal(result.multiplier, 1.2);
  assert.deepEqual(result.basis, ['rarity -10% (OCR)', 'quantity +33% (OCR)']);
});

test('quantity only still counts as known data', () => {
  const result = mapValueIndex({rarity: null, quantity: 50, packSize: null});
  assert.equal(result.multiplier, 1.5);
  assert.notEqual(result.label, 'no mod data');
});
