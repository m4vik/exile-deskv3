import test from 'node:test';
import assert from 'node:assert/strict';
import type {Pair} from '../shared/market.ts';
import {
  barChangePct,
  convertBarPrice,
  formatBarPrice,
  marketBarFromPairs,
  visibleBarItems,
} from '../shared/marketBar.ts';

const C = 'Metadata/Items/Currency/';
// rate = units of quote per one base (as the GGG archive stores it).
const pair = (base: string, quote: string, rate: number, previousRate: number | null = null): Pair => ({
  base: C + base, quote: C + quote, rate, previousRate, baseVolume: 100, quoteVolume: 100 * rate, hour: 1000,
});

const pairs: Pair[] = [
  // Look-alikes listed first: a loose match would take them instead of the real orbs.
  pair('CurrencyRerollRareShard', 'CurrencyAddModToRare', 0.02),
  pair('CurrencyRerollRare2', 'CurrencyAddModToRare', 40),
  pair('CurrencyCorruptedEssenceHysteria', 'CurrencyAddModToRare', 300),
  pair('CurrencyModValues', 'CurrencyAddModToRare', 150, 140),
  pair('CurrencyAddModToRare', 'CurrencyRerollRare', 0.2, 0.25), // 5 ex per chaos now, 4 an hour ago
  pair('CurrencyCorrupt', 'CurrencyAddModToRare', 3, 3),
  // Annul only trades against Divine: priced through it.
  pair('CurrencyRemoveMod', 'CurrencyModValues', 0.25),
];

test('exact ids: shards, Greater Chaos and essences never stand in for the orbs', () => {
  const {items, rates} = marketBarFromPairs(pairs);
  const price = (id: string) => items.find(item => item.id === id)?.priceEx;
  assert.equal(price('chaos'), 5);
  assert.equal(price('divine'), 150);
  assert.equal(price('vaal'), 3);
  assert.equal(rates.chaos, 5);
  assert.equal(rates.divine, 150);
});

test('an item without an Exalted pair is priced through Divine', () => {
  const {items} = marketBarFromPairs(pairs);
  assert.equal(items.find(item => item.id === 'annul')?.priceEx, 37.5);
});

test('prices convert to Chaos and Divine; the chosen currency is hidden from the ticker', () => {
  const {items, rates} = marketBarFromPairs(pairs);
  assert.equal(convertBarPrice(150, 'chaos', rates), 30);
  assert.equal(convertBarPrice(37.5, 'divine', rates), 0.25);
  assert.equal(convertBarPrice(3, 'exalted', rates), 3);
  assert.equal(convertBarPrice(3, 'chaos', {chaos: null, divine: 150}), null);
  assert.equal(visibleBarItems(items, 'chaos').some(item => item.id === 'chaos'), false);
});

test('trend is measured in the chosen currency', () => {
  const {items, rates} = marketBarFromPairs(pairs);
  const divine = items.find(item => item.id === 'divine')!;
  // Divine 140 → 150 ex is +7.1 % in Exalted, but Chaos rose 4 → 5 ex, so in Chaos it fell 35 → 30.
  assert.equal(barChangePct(divine, 'exalted', rates), 7.1);
  assert.equal(barChangePct(divine, 'chaos', rates), -14.3);
  const annul = items.find(item => item.id === 'annul')!;
  assert.equal(barChangePct(annul, 'chaos', rates), null);
});

test('price text stays short', () => {
  assert.equal(formatBarPrice(148.6), '149');
  assert.equal(formatBarPrice(30), '30');
  assert.equal(formatBarPrice(12.34), '12.3');
  assert.equal(formatBarPrice(0.25), '0.25');
  assert.equal(formatBarPrice(2.5), '2.5');
});

test('pinned slots: priced by exact id, junk ids dropped, at most four', async () => {
  const {pinnedBarItems, cleanBarPins} = await import('../shared/marketBar.ts');
  const extra: Pair[] = [...pairs, pair('CurrencyBreachShard', 'CurrencyAddModToRare', 0.5, 0.4)];
  const items = pinnedBarItems(extra, ['Currency/CurrencyBreachShard', 'Currency/CurrencyNotTraded']);
  assert.deepEqual(items.map(item => [item.id, item.priceEx]), [['Currency/CurrencyBreachShard', 0.5]]);
  assert.deepEqual(cleanBarPins(['a/b c', 'Currency/X1', 'Other/X1', 'Currency/X2', 'Currency/X3', 'Currency/X4', 'Currency/X5', 7]),
    ['Currency/X1', 'Currency/X2', 'Currency/X3', 'Currency/X4']);
});

test('exchange catalog: every priced item, most traded first, Exalted itself left out', async () => {
  const {exchangeCatalog} = await import('../shared/marketBar.ts');
  const list = exchangeCatalog(pairs);
  assert.equal(list.some(entry => entry.id.endsWith('/CurrencyAddModToRare')), false);
  assert.equal(list.every(entry => !entry.id.startsWith('Metadata/')), true);
  assert.ok(list.find(entry => entry.id === 'Currency/CurrencyRemoveMod'), 'priced through Divine');
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].volumeEx >= list[i].volumeEx);
});
