import test from 'node:test';
import assert from 'node:assert/strict';
import {bookFlip, bookFromGrid, bookPrices, flipPlan, gridReadings, ratioOfPrice, wholeOrder, type GridRow} from '../shared/vaalStreet.ts';

const row = (y: number, table: 'available' | 'competing', ratios: string[], stock: number | null, extra: Partial<GridRow> = {}): GridRow => ({
  y0: y, y1: y + 12, kind: 'row', table, ratios, stock, worse: false, sure: true, text: '', marks: [], ...extra,
});
const title = (y: number): GridRow => ({y0: y, y1: y + 14, kind: 'title', table: null, ratios: [], stock: null, worse: false, sure: true, text: '', marks: []});
const header = (y: number, table: 'available' | 'competing'): GridRow => ({...title(y), kind: 'header', table});

// The exchange from the screenshot: I want Chaos, I have Divine.
const screenshot = {
  width: 216, height: 400, split: 93, splitFound: true, digitHeight: 12, millis: 300,
  rows: [
    title(6), header(34, 'available'),
    row(58, 'available', ['6:1'], 603),
    row(82, 'available', ['5.50:1'], 5500),
    row(104, 'available', ['510:1'], 51, {sure: false}),
    row(128, 'available', ['5:1'], 2140),
    row(150, 'available', ['4.44:1'], 200),
    row(172, 'available', ['4.44:1'], 81021, {worse: true}),
    title(202), header(228, 'competing'),
    row(252, 'competing', ['780:1', '750:1'], 445, {sure: false}),
    row(274, 'competing', ['8:1'], 2025),
    row(296, 'competing', ['9:1'], 1096),
    row(320, 'competing', ['10:1'], 5126),
    row(342, 'competing', ['11:1'], 2162),
    row(366, 'competing', ['11:1'], 2575, {worse: true}),
  ] as GridRow[],
};

test('grid rows: tables from the titles, unsure rows put right by the order of the book', () => {
  const book = bookFromGrid(screenshot);
  assert.deepEqual(book.available.map(r => r.want / r.have), [6, 5.5, 5.1, 5, 4.44, 4.44]);
  assert.deepEqual(book.competing.map(r => r.want / r.have), [7.8, 8, 9, 10, 11, 11]);
  assert.equal(book.available.at(-1)!.worse, true);
  assert.equal(book.competing.at(-1)!.worse, true);
  assert.deepEqual(book.available.map(r => r.stock), [603, 5500, 51, 2140, 200, 81021]);
  assert.equal(book.dropped, 0);
});

test('grid read → Divine priced in Chaos: sellers from 7.8, buyers from 6', () => {
  const prices = bookPrices(bookFromGrid(screenshot), 'have');
  assert.equal(prices.bestAsk, 7.8);
  assert.equal(prices.bestBid, 6);
  const flip = bookFlip(prices)!;
  assert.deepEqual([flip.buy, flip.sell], [6.1, 7.7]);
});

test('a sure grid reading costs nothing; an alternative costs more', () => {
  const readings = gridReadings(row(0, 'available', ['5.50:1', '5.30:1'], 1));
  assert.deepEqual([readings[0].want, readings[0].have, readings[0].cost], [5.5, 1, 0]);
  assert.ok(readings.some(r => r.want === 5.3 && r.cost > 0));
});

test('without titles the split is found from the order of the rows', () => {
  const rows = screenshot.rows.filter(r => r.kind === 'row').map(r => ({...r, table: null}));
  const book = bookFromGrid({...screenshot, rows});
  assert.equal(book.available.length, 6);
  assert.equal(book.competing.length, 6);
});

test('ratios as the game writes them, either way round', () => {
  // 7.8 Chaos per Divine: chaos : div = 7.8 : 1, div : chaos = 1 : 7.8
  assert.equal(ratioOfPrice(7.8, false).text, '7.8 : 1');
  assert.equal(ratioOfPrice(7.8, true).text, '1 : 7.8');
  // A cheap item, 0.04 Chaos each: 25 of them for 1 Chaos, never "0.04".
  assert.equal(ratioOfPrice(0.04, false).text, '1 : 25');
  assert.equal(ratioOfPrice(0.04, true).text, '25 : 1');
  assert.equal(ratioOfPrice(1 / 3, true).text, '3 : 1');
});

test('whole orders: the smallest lot at the price, then lots up to the quantity', () => {
  assert.deepEqual(wholeOrder(0.04, 1), {items: 25, currency: 1});
  assert.deepEqual(wholeOrder(0.04, 100), {items: 100, currency: 4});
  assert.deepEqual(wholeOrder(7.8, 1), {items: 5, currency: 39});
  assert.deepEqual(wholeOrder(122, 5), {items: 5, currency: 610});
  assert.equal(wholeOrder(0, 5), null);
});

test('flip plan for a cheap item never posts a zero or a wrong ratio', () => {
  const plan = flipPlan(1 / 25, 1 / 20, 1)!;
  assert.deepEqual([plan.buy.want, plan.buy.have], [25, 1]);
  assert.deepEqual([plan.sell.want, plan.sell.have], [1, 20]);
  assert.ok(plan.profitEach > 0);
});
