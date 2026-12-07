import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeMapMods, analyzeMapModLines} from '../shared/mapMods.ts';

const waystone = [
  'Item Class: Waystones',
  'Rarity: Rare',
  'Waystone Tier: 12',
  '--------',
  'Monsters deal 22% of Damage as Extra Fire',
  '20% increased Pack Size',
  'Monsters have 60% increased Stun Buildup',
  '-8% maximum Player Resistances',
  '--------',
  'Uses Remaining: 1',
].join('\n');

test('waystone copy: lists only modifiers, dangerous first, with counts', () => {
  const report = analyzeMapMods(waystone);
  assert.ok(report);
  assert.equal(report.item, 'waystone');
  assert.equal(report.mods.some(mod => /Waystone Tier|Uses Remaining|Rarity/.test(mod.line)), false);
  assert.equal(report.mods[0].kind, 'danger');
  assert.equal(report.dangerCount, 2);
  assert.ok(report.valuableCount >= 1);
  const kinds = report.mods.map(mod => mod.kind);
  assert.deepEqual(kinds, [...kinds].sort((a, b) => ({danger: 0, valuable: 1, neutral: 2})[a] - ({danger: 0, valuable: 1, neutral: 2})[b]));
});

test('tablet copy is recognised by its item class', () => {
  const report = analyzeMapMods('Item Class: Precursor Tablets\n--------\n20% increased Pack Size');
  assert.ok(report);
  assert.equal(report.item, 'tablet');
});

test('russian client header is recognised', () => {
  const report = analyzeMapMods('Класс предмета: Путевые камни\n--------\n-8% maximum Player Resistances');
  assert.ok(report);
  assert.equal(report.item, 'waystone');
  assert.equal(report.dangerCount, 1);
});

test('non-map items return null', () => {
  assert.equal(analyzeMapMods('Item Class: Body Armours\nRarity: Rare\n--------\n+30 to maximum Life'), null);
  assert.equal(analyzeMapMods(''), null);
});

test('OCR lines: rarity and pack size are summed across lines', () => {
  const report = analyzeMapModLines([
    '20% increased Rarity of Items found',
    '10% increased Rarity of Items found',
    '25% increased Pack Size',
  ]);
  assert.equal(report.totals.rarity, 30);
  assert.equal(report.totals.packSize, 25);
  assert.equal(report.totals.quantity, null);
  assert.equal(report.scaling.length, 3);
});

test('OCR lines: a dangerous mod is detected and listed first', () => {
  const report = analyzeMapModLines([
    '20% increased Pack Size',
    'Monsters deal 22% of Damage as Extra Fire',
  ]);
  assert.equal(report.dangerCount, 1);
  assert.equal(report.mods[0].kind, 'danger');
});

test('OCR lines: header and noise lines are ignored', () => {
  const report = analyzeMapModLines(['Map Tier: 16', 'Rarity: Rare', 'Item Level: 80', '20% increased Pack Size']);
  assert.equal(report.mods.length, 1);
  assert.equal(report.mods[0].line, '20% increased Pack Size');
});

test('OCR lines: empty input gives null totals and no mods', () => {
  const report = analyzeMapModLines([]);
  assert.deepEqual(report.totals, {rarity: null, packSize: null, quantity: null});
  assert.equal(report.mods.length, 0);
  assert.equal(report.dangerCount, 0);
  assert.equal(report.valuableCount, 0);
  assert.equal(report.scaling.length, 0);
});
