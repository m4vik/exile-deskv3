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
  assert.equal(Object.values(report.totals).every(value => value === null), true);
  assert.equal(report.keyStats.length, 0);
  assert.equal(report.mods.length, 0);
  assert.equal(report.dangerCount, 0);
  assert.equal(report.valuableCount, 0);
  assert.equal(report.scaling.length, 0);
});

test('Item Rarity outranks Gold among valuable mods', () => {
  const report = analyzeMapModLines([
    '30% increased Gold found in Map',
    '15% increased Experience gain',
    '45% increased Rarity of Items found in Map',
    '20% increased Pack Size',
  ]);
  const valuable = report.mods.filter(mod => mod.kind === 'valuable').map(mod => mod.ruleId);
  assert.equal(valuable[0], 'item-rarity');
  assert.equal(valuable.at(-1), 'gold');
  assert.deepEqual(report.keyStats.map(stat => stat.id).slice(0, 2), ['rarity', 'packSize']);
  assert.equal(report.totals.gold, 30);
});

test('copied waystone: the property block gives the totals and stays out of the mod list', () => {
  const report = analyzeMapMods([
    'Item Class: Waystones',
    'Rarity: Rare',
    'Waystone (Tier 15)',
    '--------',
    'Waystone Tier: 15',
    'Revives Available: 0',
    'Monster Pack Size: +18% (augmented)',
    'Item Rarity: +64% (augmented)',
    'Rare Monsters: +30% (augmented)',
    '--------',
    'Item Level: 80',
    '--------',
    '40% increased Rarity of Items found in Map',
    '18% increased Pack Size in Map',
    '-8% maximum Player Resistances',
  ].join('\n'));
  assert.ok(report);
  assert.equal(report.totals.rarity, 64);
  assert.equal(report.totals.packSize, 18);
  assert.equal(report.totals.rareMonsters, 30);
  assert.equal(report.mods.some(mod => /Item Rarity:|Pack Size:|Revives/.test(mod.line)), false);
  assert.equal(report.keyStats[0].id, 'rarity');
  assert.equal(report.dangerCount, 1);
});

test('a russian mod with a colon is still a mod', () => {
  const report = analyzeMapModLines(['Карта имеет дополнительных случайных свойств: 2']);
  assert.equal(report.mods.length, 1);
});

test('more rarity multiplies on top of increased rarity instead of adding', () => {
  const report = analyzeMapModLines([
    '40% increased Rarity of Items found in Map',
    '15% more Rarity of Items found in this Area',
  ]);
  assert.equal(report.totals.rarity, 61);
  const rarity = report.keyStats.find(stat => stat.id === 'rarity');
  assert.ok(rarity);
  assert.equal(rarity.increased, 40);
  assert.equal(rarity.more, 15);
});

test('two more lines compound', () => {
  const report = analyzeMapModLines(['10% more Rarity of Items found in this Area', '10% more Rarity of Items found in this Area']);
  assert.equal(report.totals.rarity, 21);
});

test('monster rarity is its own stat, not the number of rare monsters', () => {
  const report = analyzeMapModLines([
    'Map has 30% increased number of Rare Monsters',
    'Map has 20% increased Monster Rarity',
    'Rare Monsters in Map have a 25% Surpassing chance to have an additional Modifier',
  ]);
  assert.equal(report.totals.rareMonsters, 30);
  assert.equal(report.totals.monsterRarity, 20);
  assert.equal(report.mods.filter(mod => mod.kind === 'valuable').length, 3);
  assert.ok(report.mods.some(mod => mod.ruleId === 'monster-rarity'));
});

test('breach and delirium pack size do not count as the map pack size', () => {
  const report = analyzeMapModLines([
    '20% increased Pack Size in Map',
    'Breaches in Map have 30% increased Pack Size',
    'Delirium Monsters in Map have 25% increased Pack Size',
    'Breaches in Map spawn 40% increased Magic Monsters',
  ]);
  assert.equal(report.totals.packSize, 20);
  assert.equal(report.totals.magicMonsters, null);
});

test('expedition monster rarity is not map monster rarity', () => {
  const report = analyzeMapModLines(['30% increased Expedition Monster Rarity in Map']);
  assert.equal(report.totals.monsterRarity, null);
});

test('header totals win and already include the hidden more bonuses', () => {
  const report = analyzeMapModLines([
    'Item Rarity: +62%',
    'Monster Rarity: +25%',
    '40% increased Rarity of Items found in Map',
    '15% more Rarity of Items found in this Area',
  ]);
  assert.equal(report.totals.rarity, 62);
  assert.equal(report.totals.monsterRarity, 25);
  assert.equal(report.keyStats[0].source, 'header');
});

test('OCR slips: broken percent, missing colon and a wrapped line are repaired', () => {
  const report = analyzeMapModLines([
    'Item Rarity +62 %',
    'Rare Monsters in Map have a 25% Surpassing chance to',
    'have an additional Modifier',
    '30 °/o increased Pack Size in Map',
  ]);
  assert.equal(report.totals.rarity, 62);
  assert.equal(report.totals.packSize, 30);
  assert.ok(report.mods.some(mod => /Surpassing chance to have an additional Modifier/.test(mod.line)));
});
