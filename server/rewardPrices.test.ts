import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNameIndex, editDistance, formatPrice, isChrome, matchName, namesInLine, normalizeName, parseOverview, parseQuantity, priceRewards, RUNE_NAMES,
  type PriceBook,
} from '../shared/rewardPrices.ts';

const book: PriceBook = {
  league: 'Runes of Aldur', received: 1, stale: false, exaltedPerDivine: 300,
  quotes: [
    {name: 'Greater Rune of Leadership', divine: 0.02, category: 'Runes'},
    {name: 'Rune of Fire', divine: 0.001, category: 'Runes'},
    {name: 'Ancient Rune of Shattering', divine: 2.5, category: 'Runes'},
    {name: 'Chaos Orb', divine: 0.0042, category: 'Currency'},
    {name: 'Exalted Orb', divine: 0.0033, category: 'Currency'},
    {name: 'Perfect Flux', divine: 0.4, category: 'Expedition'},
    {name: "Uhtred's Saga", divine: 0.15, category: 'Expedition'},
  ],
};

test('Stack sizes in every common position', () => {
  assert.deepEqual(parseQuantity('3x Chaos Orb'), {quantity: 3, rest: 'Chaos Orb'});
  assert.deepEqual(parseQuantity('12 x Exalted Orb'), {quantity: 12, rest: 'Exalted Orb'});
  assert.deepEqual(parseQuantity('Perfect Flux x2'), {quantity: 2, rest: 'Perfect Flux'});
  assert.deepEqual(parseQuantity('Rune of Fire (5)'), {quantity: 5, rest: 'Rune of Fire'});
  assert.deepEqual(parseQuantity('Chaos Orb'), {quantity: 1, rest: 'Chaos Orb'});
});

test('OCR noise still finds the item; short and generic text does not', () => {
  const index = buildNameIndex(book.quotes.map(q => q.name));
  assert.equal(matchName(index, 'Rune of Firc')?.name, 'Rune of Fire');
  assert.equal(matchName(index, 'Chaos 0rb')?.name, 'Chaos Orb');
  assert.equal(matchName(index, 'Greater Rune of Leadershlp')?.name, 'Greater Rune of Leadership');
  assert.equal(matchName(index, "Uhtred’s Saga")?.name, "Uhtred's Saga");
  assert.equal(matchName(index, 'Rune of Ice'), null);
  assert.equal(matchName(index, 'Orb'), null);
  assert.ok(isChrome('Inscribe') && isChrome('Requires Level 45') && isChrome('12/20') && isChrome('OK'));
  assert.equal(isChrome('Chaos Orb'), false);
  assert.equal(normalizeName('Chaos 0rb'), normalizeName('Chaos Orb'));
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('aaaa', 'bbbbbbbb', 2), 3);
});

test('Two rewards joined on one OCR line are both found, placed left and right', () => {
  const index = buildNameIndex(book.quotes.map(q => q.name));
  const found = namesInLine(index, {text: '2x Perfect Flux    Ancient Rune of Shattering', x: 100, y: 50, w: 400, h: 20});
  assert.deepEqual(found.map(f => f.name).sort(), ['Ancient Rune of Shattering', 'Perfect Flux']);
  const flux = found.find(f => f.name === 'Perfect Flux')!;
  const rune = found.find(f => f.name === 'Ancient Rune of Shattering')!;
  assert.equal(flux.quantity, 2);
  assert.ok(flux.x < rune.x);
});

test('Rewards are priced, multiplied by stack size and sorted by value; unknown items last', () => {
  const lines = [
    {text: 'Inscribe', x: 0, y: 0, w: 50, h: 10},
    {text: '20x Chaos Orb', x: 0, y: 20, w: 80, h: 10},
    {text: 'Ancient Rune of Shatterlng', x: 0, y: 40, w: 120, h: 10},
    {text: 'Runic Alloy', x: 0, y: 60, w: 60, h: 10},
    {text: 'Requires Level 45', x: 0, y: 80, w: 90, h: 10},
  ];
  const result = priceRewards(lines, book, ['Runic Alloy']);
  assert.deepEqual(result.map(r => r.name), ['Ancient Rune of Shattering', 'Chaos Orb', 'Runic Alloy']);
  assert.ok(Math.abs(result[1].total! - 0.084) < 1e-9);
  assert.equal(result[2].each, null);
});

test('poe.ninja overview parsing and price formatting', () => {
  const payload = {
    core: {primary: 'divine', rates: {exalted: 300}, items: [{id: 'divine', name: 'Divine Orb'}]},
    items: [{id: 'r1', name: 'Rune of Fire'}],
    lines: [{id: 'r1', primaryValue: 0.002}, {id: 'divine', primaryValue: 1}, {id: 'gone', primaryValue: 3}],
  };
  const parsed = parseOverview(payload, 'Runes');
  assert.deepEqual(parsed.quotes.map(q => q.name), ['Rune of Fire', 'Divine Orb']);
  assert.equal(parsed.exaltedPerDivine, 300);
  assert.deepEqual(parseOverview({lines: 'x'}, 'Runes').quotes, []);
  assert.equal(formatPrice(2.54, 300), '2.5 div');
  assert.equal(formatPrice(12.4, 300), '12 div');
  assert.equal(formatPrice(0.002, 300), '0.6 ex');
  assert.equal(formatPrice(0.1, 300), '30 ex');
  assert.equal(formatPrice(null, 300), '—');
});

test('A tier missing from the index never falls back to its base rune ("Ward Rune" for "Lesser Ward Rune")', () => {
  const index = buildNameIndex(['Ward Rune', 'Chaos Orb']);
  assert.deepEqual(namesInLine(index, {text: '2x Lesser Ward Rune', x: 0, y: 0, w: 200, h: 10}), []);
  assert.deepEqual(namesInLine(index, {text: 'Perfect Ward Rune', x: 0, y: 0, w: 200, h: 10}), []);
  assert.equal(namesInLine(index, {text: 'Ward Rune', x: 0, y: 0, w: 200, h: 10})[0]?.name, 'Ward Rune');
});

test('Every rune tier in shared/runes.json is matched to itself, and never to a shorter name', () => {
  assert.ok(RUNE_NAMES.length > 100, 'rune list loaded');
  const full = buildNameIndex(RUNE_NAMES);
  for (const name of RUNE_NAMES) {
    const exact = namesInLine(full, {text: `2x ${name}`, x: 0, y: 0, w: 300, h: 10});
    assert.deepEqual(exact.map(f => [f.name, f.quantity]), [[name, 2]], name);
    // Same line with this one name missing from the index: no shorter name may take its place.
    const without = buildNameIndex(RUNE_NAMES.filter(other => other !== name));
    for (const hit of namesInLine(without, {text: `2x ${name}`, x: 0, y: 0, w: 300, h: 10})) {
      assert.ok(!name.endsWith(hit.name) || hit.name === name, `${name} wrongly matched as ${hit.name}`);
    }
  }
});
