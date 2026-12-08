import test from 'node:test';
import assert from 'node:assert/strict';
import {bookFlip, bookPrices, currencyOfName, parseMarketWords, parseRatio} from '../shared/vaalStreet.ts';

// Words as Windows OCR returns them for the tables in a real exchange screenshot (client height 653 px,
// exchange window at x 345, y 69): positions in client heights from the exchange window's corner.
const word = (text: string, px: number, py: number, pw = 12) => ({text, x: (px - 345) / 653, y: (py - 69) / 653, w: pw / 653, h: 9 / 653});
const screenshotWords = [
  word('Available', 545, 104, 40), word('Trades', 588, 104, 30),
  word('Ratio', 548, 118, 22), word('Stock', 600, 118, 26),
  word('1', 549, 136, 4), word(':', 556, 136, 2), word('119', 566, 136, 16), word('2', 614, 136, 5),
  word('1:146', 549, 148, 34), word('62', 610, 148, 10),
  word('1', 549, 159, 4), word(':', 556, 159, 2), word('150', 566, 159, 16), word('1', 615, 159, 4),
  word('<1', 541, 194, 9), word(':', 556, 194, 2), word('180', 566, 194, 16), word('57', 610, 194, 10),
  word('Competing', 545, 227, 46), word('Trades', 594, 227, 30),
  word('Ratio', 548, 242, 22), word('Stock', 600, 242, 26),
  word('1', 549, 256, 4), word(':', 556, 256, 2), word('118', 566, 256, 16), word('590', 607, 256, 16),
  word('l', 549, 268, 4), word(';', 556, 268, 2), word('117', 566, 268, 16), word('468', 607, 268, 16),
  word('1', 549, 302, 4), word(':', 556, 302, 2), word('100', 566, 302, 16), word('8', 602, 302, 5), word('400', 610, 302, 16),
];

test('market tables: rows, columns and the two tables from positioned words', () => {
  const book = parseMarketWords(screenshotWords);
  assert.deepEqual(book.available.map(row => [row.want, row.have, row.stock, row.worse]),
    [[1, 119, 2, false], [1, 146, 62, false], [1, 150, 1, false], [1, 180, 57, true]]);
  assert.deepEqual(book.competing.map(row => [row.want, row.have, row.stock]), [[1, 118, 590], [1, 117, 468], [1, 100, 8400]]);
});

test('market tables without headers fall back to the default column and one table', () => {
  const book = parseMarketWords(screenshotWords.filter(w => !/^(ratio|stock|competing|available|trades)$/i.test(w.text)));
  assert.equal(book.competing.length, 0);
  assert.equal(book.available.length, 7);
  assert.equal(book.available[0].stock, 2);
});

test('ratios survive OCR slips', () => {
  assert.deepEqual(parseRatio('1 : 119'), {want: 1, have: 119, worse: false});
  assert.deepEqual(parseRatio('‹1 : 180'), {want: 1, have: 180, worse: true});
  assert.deepEqual(parseRatio('l ; 119'), {want: 1, have: 119, worse: false});
  assert.deepEqual(parseRatio('1 119'), {want: 1, have: 119, worse: false});
  assert.deepEqual(parseRatio('12 : 1'), {want: 12, have: 1, worse: false});
  assert.equal(parseRatio('Ratio'), null);
  assert.equal(parseRatio('1 : 0'), null);
});

test('book prices: one read shows both sides, whichever field holds the item', () => {
  const book = parseMarketWords(screenshotWords);
  // I want Omen of Light, I have Chaos Orb: Available = sellers, Competing = other buyers.
  const buying = bookPrices(book, 'want');
  assert.equal(buying.bestAsk, 119);
  assert.equal(buying.bestBid, 118);
  assert.equal(buying.spreadPct, 0.8);
  assert.equal(buying.asks.at(-1)!.worse, true);
  // A one-chaos spread leaves nothing once both orders step ahead.
  assert.ok(bookFlip(buying)!.profitEach <= 0);
  // The item in "I have" (ratios want : have = chaos : omen).
  const selling = bookPrices({
    available: [{want: 118, have: 1, stock: 3, worse: false, text: ''}],
    competing: [{want: 148, have: 1, stock: 9, worse: false, text: ''}],
  }, 'have');
  assert.equal(selling.bestBid, 118);
  assert.equal(selling.bestAsk, 148);
  const flip = bookFlip(selling)!;
  assert.deepEqual([flip.buy, flip.sell, flip.profitEach], [119, 147, 28]);
});

test('settlement currencies by the name read on screen', () => {
  assert.equal(currencyOfName('Chaos Orb'), 'chaos');
  assert.equal(currencyOfName('® Divine Orb'), 'divine');
  assert.equal(currencyOfName('Exalted Orb'), 'exalted');
  assert.equal(currencyOfName('Perfect Exalted Orb'), null);
  assert.equal(currencyOfName('Greater Chaos Orb'), null);
  assert.equal(currencyOfName('Omen of Light'), null);
  assert.equal(currencyOfName(''), null);
});
