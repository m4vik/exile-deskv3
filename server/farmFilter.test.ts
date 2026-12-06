import test from 'node:test';
import assert from 'node:assert/strict';
import strategies from '../src/farmStrategies.json' with {type: 'json'};
import {detectFarmMechanics, filterFarmStrategies, normalizeFarmBudget} from '../shared/farmFilter.ts';

test('farmStrategies.json очищен от польской записи и имеет 12 стратегий 0.5.5 с метаданными', () => {
  assert.equal(strategies.length, 12);
  assert.equal(strategies.some(s => /Farma City Biomu/i.test(s.name)), false);
  for (const s of strategies) {
    assert.equal(s.patch, '0.5.5');
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(s.verifiedAt));
    assert.ok(s.source.startsWith('https://'));
  }
});

test('filterFarmStrategies фильтрует по механике, бюджету и поиску', () => {
  const abyss = filterFarmStrategies(strategies, {mechanic: 'Abyss', budget: 'all', query: ''});
  assert.ok(abyss.length >= 1);
  assert.deepEqual(detectFarmMechanics(strategies.find(s => s.name === 'Aldurs Saga Hunting')!), ['Expedition']);
  assert.ok(abyss.some(s => s.name === 'Abyssal Boxes'));

  const low = filterFarmStrategies(strategies, {mechanic: 'All', budget: 'low', query: ''});
  assert.ok(low.length >= 2);
  assert.equal(normalizeFarmBudget('✦✦✧✧✧'), 'low');
  assert.equal(normalizeFarmBudget('Very high'), 'high');
  assert.ok(detectFarmMechanics(strategies[0]).includes('Abyss'));

  const search = filterFarmStrategies(strategies, {mechanic: 'All', budget: 'all', query: 'simulacrum'});
  assert.ok(search.some(s => /Simulacrum/i.test(s.name)));
});

import {
  farmCategory, farmDifficulty, farmOverview, farmProfit, farmTier, highlightFarmText, normalizeFarmStore,
  parseFarmContent, removeCustomFarm, removeFarmCategory, upsertCustomFarm,
} from '../shared/farmFilter.ts';

test('parseFarmContent разбирает таблицы, списки и абзацы', () => {
  const blocks = parseFarmContent('Intro line\n\n| Tablet | Mods |\n| Abyss Tablet | Rarity |\n\n- one\n- two');
  assert.deepEqual(blocks.map(b => b.kind), ['text', 'table', 'list']);
  const table = blocks[1];
  assert.ok(table.kind === 'table' && table.head[0] === 'Tablet' && table.rows[0][1] === 'Rarity');
});

test('farmOverview/tier/difficulty/profit берутся из Strategy overview', () => {
  const boxes = strategies.find(s => s.name === 'Abyssal Boxes')!;
  assert.ok(farmOverview(boxes).some(s => s.label === 'Atlas Master' && s.value === 'Jado'));
  assert.equal(farmTier(boxes), 'A');
  assert.equal(farmDifficulty(boxes), 1);
  assert.equal(farmCategory(boxes), 'Abyss');
  const ritual = strategies.find(s => /Nameless/.test(s.name))!;
  assert.match(farmProfit(ritual) ?? '', /45\+ Div\/hour/);
});

test('highlightFarmText размечает проценты, тиры и валюту', () => {
  const tones = highlightFarmText('Use T15 maps, 200% Delirium, about 5-8 Div per map. Mandatory.')
    .filter(t => t.tone).map(t => t.tone + ':' + t.text);
  assert.deepEqual(tones, ['tier:T15', 'num:200%', 'currency:5-8 Div', 'warn:Mandatory']);
});

test('свои фармы: нормализация, добавление, удаление, категории', () => {
  let store = normalizeFarmStore({farms: [{name: '  ', sections: []}, {id: 'x', name: 'Boss rush', category: 'Боссы', atlas: 'javascript:alert(1)', difficulty: 9, stats: [{label: 'Доход', value: '20 Div/hour'}], sections: [{title: '', content: 'go'}]}]});
  assert.equal(store.farms.length, 1);
  assert.equal(store.farms[0].atlas, null);
  assert.equal(store.farms[0].difficulty, undefined);
  assert.equal(store.farms[0].sections[0].title, 'Заметки');
  assert.deepEqual(store.categories, ['Боссы']);
  assert.equal(farmProfit(store.farms[0]), '20 Div/hour');
  store = upsertCustomFarm(store, {...store.farms[0], id: 'y', name: 'Abyss alt', category: 'Abyss'});
  assert.equal(store.farms.length, 2);
  assert.equal(filterFarmStrategies(store.farms, {mechanic: 'Боссы', budget: 'all', query: ''}).length, 1);
  assert.equal(filterFarmStrategies(store.farms, {mechanic: 'Abyss', budget: 'all', query: ''})[0].name, 'Abyss alt');
  store = removeFarmCategory(store, 'Боссы');
  assert.equal(store.farms.find(f => f.id === 'x')!.category, 'Мои фармы');
  assert.equal(removeCustomFarm(store, 'x').farms.length, 1);
});
