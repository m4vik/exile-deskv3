import test from 'node:test';
import assert from 'node:assert/strict';
import {altOptions, findListing, parseListing, priceChange, recordPrice, repriceOptions} from '../shared/reprice.ts';
import {appendQuote, dailyBalances, dayBalanceSeries} from '../shared/vaalStreet.ts';

const item = (note: string) => `Item Class: Rings
Rarity: Rare
Doom Loop
Sapphire Ring
--------
Requires: Level 60
--------
Item Level: 81
--------
+32% to Cold Resistance
--------
${note}
`;

test('a listed item: name, base, item level and the price note', () => {
  const listing = parseListing(item('Note: ~price 12 exalted'))!;
  assert.deepEqual([listing.name, listing.base, listing.itemLevel, listing.amount, listing.currency], ['Doom Loop', 'Sapphire Ring', 81, 12, 'exalted']);
  assert.equal(parseListing(item('Note: ~b/o 1 divine'))!.currency, 'divine');
  assert.equal(parseListing(item('Note: ~price 1/2 divine'))!.amount, 0.5);
  assert.equal(parseListing(item('')), null);
});

test('suggestions: about 10% off first, then 5% steps, whole numbers, no repeats', () => {
  assert.deepEqual(repriceOptions(100).map(o => o.value), [90, 85, 80, 75, 70]);
  assert.deepEqual(repriceOptions(10).map(o => o.value), [9, 8, 7, 6, 5]);
  assert.deepEqual(repriceOptions(3).map(o => o.value), [2.7, 2.6, 2.4, 2.3, 2.1]);
  assert.deepEqual(repriceOptions(100, 20, 3).map(o => o.pct), [20, 25, 30]);
  assert.deepEqual(repriceOptions(0), []);
});

test('a 1-Divine item gets Exalted suggestions too', () => {
  const options = altOptions(1, 'divine', {divine: 400, chaos: 13});
  assert.deepEqual(options.map(o => o.value), [360, 340, 320, 300, 280]);
  assert.deepEqual(altOptions(50, 'divine', {divine: 400, chaos: null}), []);
});

test('price history: the same listing at its last price is found again and grows', () => {
  const listing = parseListing(item('Note: ~price 12 exalted'))!;
  let history = recordPrice([], listing, {at: 2000, amount: 10, currency: 'exalted'}, 1000);
  assert.equal(history.length, 1);
  assert.deepEqual(history[0].prices.map(p => p.amount), [12, 10]);
  // Copied again later, now at 10: same entry.
  const again = parseListing(item('Note: ~price 10 exalted'))!;
  assert.equal(findListing(history, again), history[0]);
  history = recordPrice(history, again, {at: 3000, amount: 9, currency: 'exalted'}, 3000);
  assert.equal(history.length, 1);
  assert.equal(priceChange(history[0]), -25);
});

test('balance charts: the running total of today and each day of the week', () => {
  const rates = {chaosPerDivine: 10, exaltedPerDivine: 100};
  const now = new Date(2026, 11, 8, 18).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
  const trades = [
    {at: at(8, 9), want: 1, have: 8, wantCurrency: 'divine' as const, haveCurrency: 'chaos' as const},
    {at: at(8, 12), want: 12, have: 1, wantCurrency: 'chaos' as const, haveCurrency: 'divine' as const},
    {at: at(6, 12), want: 2, have: 0, wantCurrency: 'divine' as const, haveCurrency: null},
  ];
  assert.deepEqual(dayBalanceSeries(trades, rates, now).map(p => p.balance), [0.2, 0.4]);
  const week = dailyBalances(trades, rates, now);
  assert.equal(week.length, 7);
  assert.equal(week.at(-1)!.balance, 0.4);
  assert.equal(week.at(-3)!.balance, 2);
});

test('quote log: a read within a minute replaces the last of the pair', () => {
  let log = appendQuote([], {at: 0, item: 'Divine Orb', unit: 'Chaos Orb', bid: 6, ask: 7.8});
  log = appendQuote(log, {at: 30_000, item: 'Divine Orb', unit: 'Chaos Orb', bid: 6.1, ask: 7.8});
  assert.equal(log.length, 1);
  log = appendQuote(log, {at: 120_000, item: 'Divine Orb', unit: 'Chaos Orb', bid: 6.2, ask: 7.7});
  assert.equal(log.length, 2);
  assert.equal(appendQuote(log, {at: 200_000, item: 'X', unit: 'Y', bid: null, ask: null}).length, 2);
});
