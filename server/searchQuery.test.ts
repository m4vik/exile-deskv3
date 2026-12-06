import assert from 'node:assert/strict';
import test from 'node:test';
import {buildAtlasSearch, buildSearchQuery, searchLimit, testStashSearch} from '../shared/searchQuery.ts';
import {ENDGAME_REGEX_PRESETS} from '../shared/poe2Reference.ts';

test('Проверка предмета ищет И по разным строкам, ИЛИ внутри строки и исключения по всему предмету', () => {
 const query = '"^abyss tablet$" "es f" "ms f|ze i" "!cursed with"';
 const item = 'Rarity: Rare\r\nAbyss Tablet\r\n--------\r\n35% increased Quantity of Waystones found in Map\r\n9% increased Rarity of Items found in Map';
 assert.equal(testStashSearch(query, item).matches, true);
 const failed = testStashSearch(query, item + '\nPlayers are periodically Cursed with Enfeeble');
 assert.equal(failed.matches, false);
 assert.equal(failed.rules[3].matchedLine, 'Players are periodically Cursed with Enfeeble');
 assert.equal(testStashSearch('"Tablet.*35%"', item).matches, false);
 assert.equal(testStashSearch('tablet|bow', item).matches, true);
});

test('Проверка помечает неверные кавычки, отрицание и синтаксис регулярки', () => {
 assert.throws(() => testStashSearch('"abc', 'abc'), /quotes/i);
 assert.throws(() => testStashSearch('"a"|"b"', 'a'), /inside the quotes/);
 assert.throws(() => testStashSearch('"!"', 'abc'), /after !/);
 assert.throws(() => testStashSearch('"abc["', 'abc'), /pattern/);
});

test('atlas adds an alternative without replacing a required or excluded mod', () => {
 const mandatory = {mode: 'required', regex: 'ze i', tradeId: 'explicit.pack_size'} as const;
 const rarity = {mode: 'any', regex: 'ms f', tradeId: 'explicit.rarity'} as const;
 const waystones = {mode: 'any', regex: 'es f', tradeId: 'explicit.waystones'} as const;
 const banned = {mode: 'exclude', regex: 'elem$', tradeId: 'explicit.elem'} as const;

 const {query, tradeReady, stats} = buildAtlasSearch([mandatory, rarity, waystones, banned], '^abyss tablet$');
 assert.equal(query, '"^abyss tablet$" "ze i" "ms f|es f" "!elem$"');
 assert.ok(query.length <= searchLimit);
 assert.equal(tradeReady, true);
 assert.deepEqual(stats, [
  {type: 'and', filters: [{id: mandatory.tradeId}]},
  {type: 'count', value: {min: 1}, filters: [{id: rarity.tradeId}, {id: waystones.tradeId}]},
  {type: 'not', filters: [{id: banned.tradeId}]},
 ]);
});

test('an unmapped modifier can be copied to game search but blocks an incomplete Trade request', () => {
 const result = buildAtlasSearch([{mode: 'any', regex: 'f k'}]);
 assert.deepEqual(result, {query: '"f k"', tradeReady: false, stats: []});
});

test('custom searches retain literal phrases, alternative grouping and independent exclusions', () => {
 const result = buildSearchQuery('cold resistance\n+10 to life', 'corrupted', 'any');
 assert.equal(result.output, '"cold resistance|\\+10 to life" "!corrupted"');
 assert.equal(result.matches('+10 to Life\nUnidentified'), true);
 assert.equal(result.matches('10% Cold Resistance\nCorrupted'), false);
 assert.equal(result.matches('10% Fire Resistance'), false);
});

test('built-in endgame presets fit the stash and keep alternation within a single term', () => {
 for (const {id, query} of ENDGAME_REGEX_PRESETS) {
  assert.ok(query.length <= searchLimit, id);
  assert.match(query, /^"[^"]+"(?: "[^"]+")*$/, id);
 }
});
