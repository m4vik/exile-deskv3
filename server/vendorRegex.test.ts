import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVendorRegex, emptyVendorState, levelRange, movePattern} from '../shared/vendorRegex.ts';
import {testStashSearch} from '../shared/searchQuery.ts';

const numbers = (pattern: string, prefix: string) => {
  const regex = new RegExp(pattern, 'i');
  return Array.from({length: 99}, (_, index) => index + 1).filter(value => regex.test(prefix + value + ','));
};

test('диапазон уровней совпадает ровно с нужными числами', () => {
  for (const [min, max] of [[12, 31], [1, 9], [5, 45], [20, 29], [60, undefined], [undefined, 15], [33, 33], [10, 99]] as const) {
    const pattern = levelRange({min, max}, 'm level: ')!;
    const expected = Array.from({length: 99}, (_, index) => index + 1).filter(value => value >= (min ?? 1) && value <= (max ?? 99));
    assert.deepEqual(numbers(pattern, 'Item Level: '), expected, pattern);
  }
  assert.equal(levelRange({}, 'm level: '), null);
  assert.equal(levelRange({min: 40, max: 20}, 'm level: '), null);
});

test('скорость бега «от N%» включает всё, что выше', () => {
  assert.equal(movePattern(25), '(25|30|35)% i.+mov');
  assert.equal(movePattern(null), null);
});

const boots = `Item Class: Boots
Rarity: Rare
Grim Track
Leatherbound Boots
--------
Evasion Rating: 40
--------
Requires: Level 22, 30 Dex
--------
Item Level: 25
--------
25% increased Movement Speed
+18% to Cold Resistance
+30 to maximum Life`;

test('фильтры обязательны, моды — любой из отмеченных', () => {
  const state = {...emptyVendorState, classes: ['boots'], rarity: ['rare' as const], move: 20, res: ['fire']};
  const query = buildVendorRegex(state);
  assert.equal(query, '"s: boo" "y: r" "re res|(20|25|30|35)% i.+mov"');
  assert.equal(testStashSearch(query, boots).matches, true);
  assert.equal(testStashSearch(buildVendorRegex({...state, classes: ['gloves']}), boots).matches, false);
});

test('режим «все сразу» требует каждый мод', () => {
  const state = {...emptyVendorState, move: 25, res: ['cold'], mods: ['life'], match: 'all' as const};
  assert.equal(testStashSearch(buildVendorRegex(state), boots).matches, true);
  assert.equal(testStashSearch(buildVendorRegex({...state, mods: ['life', 'spirit']}), boots).matches, false);
  assert.equal(testStashSearch(buildVendorRegex({...emptyVendorState, reqLevel: {max: 25}}), boots).matches, true);
  assert.equal(testStashSearch(buildVendorRegex({...emptyVendorState, reqLevel: {max: 20}}), boots).matches, false);
});
