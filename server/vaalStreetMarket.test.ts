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

test('market tables without headers: the default column, and the gap between the tables splits them', () => {
  const book = parseMarketWords(screenshotWords.filter(w => !/^(ratio|stock|competing|available|trades)$/i.test(w.text)));
  assert.equal(book.available.length, 4);
  assert.equal(book.competing.length, 3);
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

test('decimal ratios and thousands groups read right; a lone dot is a lost colon', async () => {
  const {parseRatio} = await import('../shared/vaalStreet.ts');
  assert.deepEqual(parseRatio('2.5 : 1'), {want: 2.5, have: 1, worse: false});
  assert.deepEqual(parseRatio('1 : 1,250'), {want: 1, have: 1250, worse: false});
  assert.deepEqual(parseRatio('1 . 119'), {want: 1, have: 119, worse: false});
  assert.deepEqual(parseRatio('≥ 1 : 180'), {want: 1, have: 180, worse: true});
});

test('two currencies: the dearer one is priced, whichever field it sits in', async () => {
  const {marketPricing} = await import('../shared/vaalStreet.ts');
  const rates = {chaosPerDivine: 120, exaltedPerDivine: 400};
  const a = marketPricing('Divine Orb', 'Chaos Orb', rates);
  const b = marketPricing('Chaos Orb', 'Divine Orb', rates);
  assert.equal(a.itemSide, 'want');
  assert.equal(a.unitCurrency, 'chaos');
  assert.equal(b.itemSide, 'have');
  assert.equal(b.unitCurrency, 'chaos');
  // Without rates the fixed order still picks Divine.
  assert.equal(marketPricing('Chaos Orb', 'Divine Orb').itemName, 'Divine Orb');
  // One currency: the other side is the item.
  assert.equal(marketPricing('Greater Rune of Leadership', 'Exalted Orb').itemSide, 'want');
  assert.equal(marketPricing('Exalted Orb', 'Greater Rune of Leadership').itemSide, 'have');
});

test('swapping the fields gives the same price for the item', async () => {
  const {bookPrices, marketPricing} = await import('../shared/vaalStreet.ts');
  // Item in "I want": the game shows want : have = 1 : 4 (one rune for four exalted).
  const bought = bookPrices({available: [{want: 1, have: 4, stock: 10, worse: false, text: ''}], competing: []}, marketPricing('Rune', 'Exalted Orb').itemSide);
  // Swapped: item in "I have", the same offer seen from the other side reads 4 : 1.
  const sold = bookPrices({available: [{want: 4, have: 1, stock: 10, worse: false, text: ''}], competing: []}, marketPricing('Exalted Orb', 'Rune').itemSide);
  assert.equal(bought.asks[0].price, 4);
  assert.equal(sold.bids[0].price, 4);
});

test('a tiny price is shown as "N for 1"', async () => {
  const {priceDisplay} = await import('../shared/vaalStreet.ts');
  assert.deepEqual(priceDisplay(0.04), {value: 25, perUnit: true});
  assert.deepEqual(priceDisplay(4), {value: 4, perUnit: false});
});

test('the OCR pass with more rows wins per table', async () => {
  const {bestMarketBook} = await import('../shared/vaalStreet.ts');
  const word = (text: string, x: number, y: number) => ({text, x, y, w: 0.03, h: 0.012});
  const header = [word('Available', 0.27, 0.04), word('Ratio', 0.27, 0.055), word('Stock', 0.4, 0.055), word('Competing', 0.27, 0.3)];
  const thin = [...header, word('1 : 119', 0.27, 0.08), word('12', 0.41, 0.08)];
  const full = [...header, word('1 : 119', 0.27, 0.08), word('12', 0.41, 0.08), word('1 : 121', 0.27, 0.1), word('3', 0.41, 0.1), word('1 : 110', 0.27, 0.32), word('7', 0.41, 0.32)];
  const book = bestMarketBook([thin, full]);
  assert.equal(book.available.length, 2);
  assert.equal(book.competing.length, 1);
});

// The Divine → Chaos read from a real report (client height 653, exchange at x 346, y 69). The game showed
// Available 6.90, 6.25, 6, 5.95, 5.30, ‹5.30 and Competing 7, 9, 9.80, 10, 12, ›12 (all ": 1"); the old
// reader turned "6:90" into 6/90 and "530" into 530, and the flip row into "buy 531, sell -1".
const at = (text: string, px: number, py: number, pw = 14) => ({text, x: (px - 346) / 653, y: (py - 69 - 4.5) / 653, w: pw / 653, h: 9 / 653});
const head = [at('AVAILABLE', 545, 105, 40), at('Ratio', 548, 120, 22), at('Stock', 600, 120, 26), at('COMPETING', 540, 228, 46), at('Ratio', 548, 238, 22), at('Stock', 600, 238, 26)];
const realPasses = [
  // Whole tables, blocky: what produced the bad panel.
  [...head, at('6:90', 545, 137), at('69', 610, 137, 10), at('5:95', 545, 178), at('312', 607, 178), at('530', 545, 192), at('1', 575, 192, 3), at('848', 607, 192),
    at('‹', 538, 206, 4), at('5:30:1', 545, 206, 30), at('63', 600, 206, 10), at('528', 612, 206),
    at('7', 557, 256, 5), at('1', 575, 256, 3), at('568', 607, 256),
    at('5', 612, 269, 5),
    at('9:80', 545, 283), at('25', 610, 283, 10), at('12', 553, 311, 10), at(':', 568, 311, 2), at('1', 575, 311, 3), at('1', 612, 311, 3),
    at('>', 540, 325, 4), at('12', 553, 325, 10), at(':', 568, 325, 2), at('1', 575, 325, 3), at('395', 607, 325)],
  // The Ratio column alone, smooth.
  [at('AVAI', 540, 105, 20), at('Rati', 548, 120, 18), at('6.90', 545, 137), at('6:25', 545, 151), at('.', 566, 151, 2), at('3.95', 545, 178), at('5.30', 545, 192), at(':', 568, 192, 2),
    at('5.30', 545, 206), at('COM', 540, 228, 20), at('980', 545, 283), at('10', 553, 297, 10), at('12', 553, 311, 10), at('>', 540, 325, 4), at('12', 553, 325, 10)],
  // The Stock column alone.
  [at('Stock', 600, 120, 26), at('69', 610, 137, 10), at('700', 607, 151), at('S', 600, 164, 5), at('940', 607, 164), at('312', 607, 178), at('63', 600, 206, 10), at('528', 612, 206),
    at('TRADES', 600, 228, 30), at('568', 607, 256), at('25', 610, 283, 10), at('405', 607, 297), at('395', 607, 325)],
];

test('a real misread book: decimals, lost points and lost colons are put right by the order of the rows', async () => {
  const {bestMarketBook, bookPrices, bookFlip, marketPricing} = await import('../shared/vaalStreet.ts');
  const book = bestMarketBook(realPasses);
  const ratio = (row: {want: number; have: number; worse: boolean; stock: number | null}) => `${row.worse ? '~' : ''}${row.want}:${row.have}×${row.stock}`;
  assert.deepEqual(book.available.map(ratio), ['6.9:1×69', '6.25:1×700', '5.95:1×312', '5.3:1×848', '~5.3:1×63528']);
  assert.deepEqual(book.competing.map(ratio), ['7:1×568', '9.8:1×25', '10:1×405', '12:1×1', '~12:1×395']);
  // "6 : 1" (stock only) and "9 : 1" (stock only) had no ratio in any pass.
  assert.equal(book.dropped, 2);
  // I want Chaos, I have Divine: the Divine is priced in Chaos.
  const prices = bookPrices(book, marketPricing('Chaos Orb', 'Divine Orb').itemSide);
  assert.equal(prices.bestBid, 6.9);
  assert.equal(prices.bestAsk, 7);
  assert.equal(prices.spreadPct, 1.4);
  // One step each way leaves nothing: no flip, and never a negative sell price.
  const flip = bookFlip(prices)!;
  assert.ok(flip.sell > 0 && flip.profitEach <= 0);
});

test('readings of OCR slips', async () => {
  const {ratioReadings} = await import('../shared/vaalStreet.ts');
  const best = (text: string) => {
    const [first] = ratioReadings(text);
    return first ? `${first.want}:${first.have}` : null;
  };
  assert.equal(best('6.90 : 1'), '6.9:1');
  assert.equal(best('6:90:1'), '6.9:1');
  assert.equal(best('6:90'), '6.9:1');
  assert.equal(best('1:146'), '1:146');
  assert.equal(best('1 : 1,250'), '1:1250');
  assert.equal(best('Ratio'), null);
  // "530" may be 530 or a lost point: both are offered.
  assert.ok(ratioReadings('530 1').some(reading => reading.want === 5.3 && reading.have === 1));
});

test('rows that break the order are left out, not shown as prices', async () => {
  const {chooseReadings} = await import('../shared/vaalStreet.ts');
  const r = (want: number, have: number, cost = 0) => ({want, have, cost});
  // Available reversed then Competing, want / have going up: 0.5 in the middle cannot be right.
  const picked = chooseReadings([[r(5, 1)], [r(6, 1)], [r(1, 2)], [r(7, 1)]]).chosen;
  assert.deepEqual(picked.map(p => (p ? p.want / p.have : null)), [5, 6, null, 7]);
});

test('the real read still splits into the two tables when the "Competing" banner is not read', async () => {
  const {bestMarketBook} = await import('../shared/vaalStreet.ts');
  const book = bestMarketBook(realPasses.map(pass => pass.filter(word => !/^(com|competing|trades)$/i.test(word.text))));
  assert.deepEqual(book.available.map(row => row.want), [6.9, 6.25, 5.95, 5.3, 5.3]);
  assert.deepEqual(book.competing.map(row => row.want), [7, 9.8, 10, 12, 12]);
});
