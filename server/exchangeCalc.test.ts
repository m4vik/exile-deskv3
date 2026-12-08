import test from 'node:test';
import assert from 'node:assert/strict';
import {exchangeListing} from '../shared/exchangeCalc.ts';

test('134 items at 12 per Divine: list 132 for 11, 2 left', () => {
  const listing = exchangeListing(134, 1 / 12);
  assert.ok(listing);
  assert.equal(listing.lotItems, 12);
  assert.equal(listing.lotPrice, 1);
  assert.equal(listing.items, 132);
  assert.equal(listing.price, 11);
  assert.equal(listing.left, 2);
  assert.equal(listing.deviationPct, 0);
});

test('a fractional rate becomes a whole-number ratio (12.5 per Divine → 25 : 2)', () => {
  const listing = exchangeListing(100, 1 / 12.5);
  assert.ok(listing);
  assert.deepEqual([listing.lotItems, listing.lotPrice], [25, 2]);
  assert.equal(listing.items, 100);
  assert.equal(listing.price, 8);
});

test('never lists below the price unless an undercut is asked for', () => {
  // 133 for 11 would give an item away; the honest answer stays 132 for 11.
  const fair = exchangeListing(133, 1 / 12)!;
  assert.equal(fair.items, 132);
  assert.ok(fair.unitPrice >= 1 / 12 - 1e-12);
  const undercut = exchangeListing(133, 1 / 12, 1)!;
  assert.ok(undercut.unitPrice >= (1 / 12) * 0.99 - 1e-12);
});

test('items worth more than one unit of currency', () => {
  // 3.4 Chaos each: all 7 for 24 is only 0.8 % above, so it beats 5 for 17 with 2 left over.
  const listing = exchangeListing(7, 3.4);
  assert.ok(listing);
  assert.equal(listing.items, 7);
  assert.equal(listing.price, 24);
  assert.equal(listing.left, 0);
  assert.equal(listing.deviationPct, 0.8);
  // With 6 items the exact 5 : 17 ratio is the best that stays within 1 %.
  const six = exchangeListing(6, 3.4)!;
  assert.deepEqual([six.items, six.price, six.left], [5, 17, 1]);
});

test('bad input gives null', () => {
  assert.equal(exchangeListing(0, 1), null);
  assert.equal(exchangeListing(10, 0), null);
  assert.equal(exchangeListing(10, Number.NaN), null);
});
