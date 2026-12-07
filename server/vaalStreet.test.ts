import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendTrade, counterpart, divineBalance, inDivine, ratesFromExalted, ratioLabel, reducedRatio, tradesOfDay,
  VS_LOG_LIMIT, type VsTrade,
} from '../shared/vaalStreet.ts';

test('ratio label puts the larger side first', () => {
  assert.equal(ratioLabel(132, 11), '12 : 1');
  assert.equal(ratioLabel(5, 17), '1 : 3.4');
  assert.equal(ratioLabel(25, 2), '12.5 : 1');
  assert.equal(ratioLabel(0, 5), null);
});

test('reduced ratio is the smallest lot', () => {
  assert.deepEqual(reducedRatio(132, 11), [12, 1]);
  assert.deepEqual(reducedRatio(100, 8), [25, 2]);
  assert.equal(reducedRatio(1.5, 2), null);
});

test('locked ratio fills the other box', () => {
  const locked = {want: 12, have: 1};
  assert.equal(counterpart(134, 'want', locked), 11);
  assert.equal(counterpart(11, 'have', locked), 132);
  assert.equal(counterpart(0, 'want', locked), 0);
});

const rates = {chaosPerDivine: 30, exaltedPerDivine: 150};

test('divine value of each currency', () => {
  assert.equal(inDivine(2, 'divine', rates), 2);
  assert.equal(inDivine(60, 'chaos', rates), 2);
  assert.equal(inDivine(300, 'exalted', rates), 2);
  assert.equal(inDivine(30, 'chaos', {chaosPerDivine: null, exaltedPerDivine: 150}), null);
});

test('balance: currency received minus currency paid; trades without a currency are skipped', () => {
  const trades: VsTrade[] = [
    {at: 1, want: 11, have: 132, wantCurrency: 'chaos', haveCurrency: null}, // sold splinters for 11 c
    {at: 2, want: 1, have: 32, wantCurrency: 'divine', haveCurrency: 'chaos'}, // bought 1 div for 32 c
    {at: 3, want: 5, have: 9, wantCurrency: null, haveCurrency: null},
  ];
  const result = divineBalance(trades, rates);
  assert.equal(result.counted, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.balance, Math.round((11 / 30 + 1 - 32 / 30) * 100) / 100);
});

test('trades of one local day', () => {
  const noon = new Date(2026, 11, 7, 12).getTime();
  const trades: VsTrade[] = [
    {at: new Date(2026, 11, 6, 23).getTime(), want: 1, have: 1, wantCurrency: null, haveCurrency: null},
    {at: new Date(2026, 11, 7, 1).getTime(), want: 1, have: 1, wantCurrency: null, haveCurrency: null},
  ];
  assert.equal(tradesOfDay(trades, noon).length, 1);
});

test('the log keeps the newest trades only', () => {
  let log: VsTrade[] = [];
  for (let i = 0; i < VS_LOG_LIMIT + 3; i++) log = appendTrade(log, {at: i, want: 1, have: 1, wantCurrency: null, haveCurrency: null});
  assert.equal(log.length, VS_LOG_LIMIT);
  assert.equal(log[0].at, 3);
});

test('rates from the ticker', () => {
  assert.deepEqual(ratesFromExalted(5, 150), {chaosPerDivine: 30, exaltedPerDivine: 150});
  assert.deepEqual(ratesFromExalted(null, 150), {chaosPerDivine: null, exaltedPerDivine: 150});
});

test('flip plan: Omen of Light bought at 122 c, sold at 148 c', async () => {
  const {flipPlan} = await import('../shared/vaalStreet.ts');
  const plan = flipPlan(122, 148, 5)!;
  assert.equal(plan.profitEach, 26);
  assert.equal(plan.profitTotal, 130);
  assert.equal(plan.roiPct, 21.3);
  assert.deepEqual([plan.buy.want, plan.buy.have], [5, 610]);
  assert.deepEqual([plan.sell.want, plan.sell.have], [740, 5]);
  assert.equal(flipPlan(0, 148, 5), null);
});

test('flip plan with cheap items rounds the orders to whole numbers', async () => {
  const {flipPlan} = await import('../shared/vaalStreet.ts');
  const plan = flipPlan(1 / 12, 1 / 10, 120)!;
  assert.deepEqual([plan.buy.want, plan.buy.have], [120, 10]);
  assert.deepEqual([plan.sell.want, plan.sell.have], [12, 120]);
  assert.equal(plan.profitTotal, 2);
});

test('market list lines: ratios, prices and stock', async () => {
  const {parseDepthLines} = await import('../shared/vaalStreet.ts');
  const rows = parseDepthLines(['Market Ratio', '1 : 122  14', '1:125 3', '12 : 1   1,250', 'noise 42', '']);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].left, rows[0].right, rows[0].price, rows[0].stock], [1, 122, 122, 14]);
  assert.equal(rows[1].stock, 3);
  assert.equal(rows[2].price, 1 / 12);
  assert.equal(rows[2].stock, 1250);
  assert.equal(parseDepthLines(['1 : 0 5']).length, 0);
});
