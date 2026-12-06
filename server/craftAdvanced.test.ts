import assert from 'node:assert/strict';
import test from 'node:test';
import {analyzeCraftGoal, canRollAlchemy, craftOutcomes, rollAlchemy, type CraftItem, type Entry} from '../shared/craftSimulation.ts';
import {BUILTIN_CRAFT_POOLS} from '../shared/craftPresets.ts';

const POOL: Entry[] = [
  {side: 'prefix', group: 'life', name: 'Life T1', weight: 100, minLevel: 70},
  {side: 'prefix', group: 'mana', name: 'Mana T3', weight: 300, minLevel: 15},
  {side: 'suffix', group: 'fire_res', name: 'Fire Res T1', weight: 200, minLevel: 65},
  {side: 'suffix', group: 'stun', name: 'Stun Recovery', weight: 400, minLevel: 10, weightUnknown: true},
];

test('Transmute, Alchemy и Essence соблюдают редкость и целевую группу', () => {
  const normal: CraftItem = {name: 'Expert Boots', rarity: 'normal', limit: 0, rareLimit: 3, level: 82, mods: []};
  const transmuted = craftOutcomes(normal, 'transmute', POOL);
  assert.equal(transmuted.length, 4);
  assert.equal(transmuted[0].item.rarity, 'magic');
  assert.equal(transmuted[0].item.limit, 1);

  const magic = transmuted[0].item;
  assert.ok(canRollAlchemy(normal, POOL));
  const alch = rollAlchemy({...magic, mods: [{side: 'suffix', group: 'old', name: 'Old suffix'}]}, POOL, () => 0.5);
  assert.equal(alch?.item.rarity, 'rare');
  assert.equal(alch?.item.mods.length, 4);
  assert.ok(alch?.item.mods.every(mod => mod.group !== 'old'));
  assert.equal(rollAlchemy(normal, POOL.slice(0, 3), () => 0), undefined);

  const essence = craftOutcomes(magic, 'essence', POOL, undefined, 'mana');
  assert.deepEqual(essence.map(o => o.mod.group), ['mana']);
  assert.deepEqual(craftOutcomes(normal, 'essence', POOL, undefined, 'mana'), []);
  const perfect = craftOutcomes(essence[0].item, 'perfect_essence', POOL, undefined, 'stun');
  assert.equal(perfect.length, 2);
  assert.ok(perfect.every(outcome => outcome.mod.group === 'stun' && outcome.item.mods.length === 2));
});

test('Omen of Whittling удаляет модификатор с наименьшим требуемым уровнем', () => {
  const rare: CraftItem = {
    name: 'Ring',
    rarity: 'rare',
    limit: 3,
    level: 82,
    mods: [
      {side: 'prefix', group: 'life', name: 'Life T1', minLevel: 70},
      {side: 'suffix', group: 'stun', name: 'Stun Recovery', minLevel: 10},
      {side: 'suffix', group: 'fire_res', name: 'Fire Res T1', minLevel: 65},
    ],
  };
  const outcomes = craftOutcomes(rare, 'omen_whittling', POOL);
  assert.ok(outcomes.length > 0);
  // Every outcome must remove Stun Recovery (minLevel 10), never Life (70) or Fire Res (65)
  assert.ok(outcomes.every(o => o.removed?.name === 'Stun Recovery'));
  assert.deepEqual(craftOutcomes({...rare, mods: [...rare.mods, {name: 'Unresolved', side: 'prefix', group: 'other'}]},
    'omen_whittling', POOL), []);
});

test('Sinistral/Dextral Exalt и Annul ограничивают сторону операции', () => {
  const rare: CraftItem = {
    name: 'Ring',
    rarity: 'rare',
    limit: 3,
    level: 82,
    mods: [{side: 'prefix', group: 'life', name: 'Life T1'}],
  };
  const sinExalt = craftOutcomes(rare, 'omen_sinistral_exalt', POOL);
  assert.ok(sinExalt.every(o => o.mod.side === 'prefix'));
  const dexExalt = craftOutcomes(rare, 'omen_dextral_exalt', POOL);
  assert.ok(dexExalt.every(o => o.mod.side === 'suffix'));
  const dexAnnul = craftOutcomes(rare, 'omen_dextral_annul', POOL);
  assert.equal(dexAnnul.length, 0);
  const sinAnnul = craftOutcomes(rare, 'omen_sinistral_annul', POOL);
  assert.equal(sinAnnul.length, 1);
});

test('Artificer respects the socket limit and Vaal socket recording requires a socketable base', () => {
  const rare: CraftItem = {name: 'Ring', rarity: 'rare', limit: 3, level: 82, mods: [{side: 'prefix', group: 'life', name: 'Life T1'}]};
  const vaaled = craftOutcomes(rare, 'vaal', POOL);
  assert.ok(vaaled.every(outcome => outcome.mod.group !== 'vaal_socket'));
  assert.ok(vaaled.every(o => o.item.corrupted === true));
  assert.deepEqual(craftOutcomes(vaaled[0].item, 'exalt', POOL), []);
  const bow: CraftItem = {...rare, name: 'Bow', socketLimit: 2, sockets: 1};
  const [socketed] = craftOutcomes(bow, 'artificer', []);
  assert.equal(socketed.item.sockets, 2);
  assert.deepEqual(craftOutcomes(socketed.item, 'artificer', []), []);
  const corruption = craftOutcomes(socketed.item, 'vaal', []).find(outcome => outcome.mod.group === 'vaal_socket');
  assert.equal(corruption?.item.sockets, 3);
  assert.deepEqual(craftOutcomes(corruption!.item, 'artificer', []), []);
});

test('analyzeCraftGoal считает вероятность, среднее число попыток, 90% порог и бюджет', () => {
  const rare: CraftItem = {name: 'Ring', rarity: 'rare', limit: 3, level: 82, mods: []};
  const outcomes = craftOutcomes(rare, 'exalt', POOL);
  // life weight 100 out of total 1000 => p = 0.1
  const goal = analyzeCraftGoal(outcomes, ['life'], 0.05, POOL);
  assert.ok(Math.abs(goal.probability - 0.1) < 1e-9);
  assert.ok(Math.abs((goal.expectedAttempts ?? 0) - 10) < 1e-9);
  assert.equal(goal.attemptsFor50, 7);
  assert.equal(goal.attemptsFor90, 22);
  assert.ok(Math.abs((goal.expectedCost ?? 0) - 0.5) < 1e-9);
  assert.equal(goal.hasUnknownWeights, true);
  assert.ok(BUILTIN_CRAFT_POOLS.length >= 5);
});
