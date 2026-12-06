import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWaystoneMod,
  DEFAULT_WAYSTONE_SETTINGS,
  extractWaystoneModLines,
  normalizeWaystoneSettings,
  parseWaystoneProperties,
} from '../shared/waystoneMods.ts';
import {scoreRolledItem} from '../shared/tabletRoller.ts';
import {
  addConveyorItem,
  createConveyorState,
  removeConveyorItems,
  restoreConveyorItems,
  setConveyorModOverride,
} from '../shared/stashConveyor.ts';

const PLAIN_WAYSTONE = `Item Class: Waystones
Rarity: Rare
Grim Crossing
Waystone (Tier 16)
--------
Waystone Tier: 16
Pack Size: +6% (augmented)
Item Rarity: +20% (augmented)
--------
Item Level: 82
--------
Map has 2 additional random Modifiers
Monsters have 60% increased Stun Buildup`;

const D = DEFAULT_WAYSTONE_SETTINGS;

test('«Map has 2 additional random Modifiers» — топ-мод, вес растёт с числом модов', () => {
  const two = classifyWaystoneMod('Map has 2 additional random Modifiers', D);
  const one = classifyWaystoneMod('Map has 1 additional random Modifier', D);
  assert.equal(two.kind, 'valuable');
  assert.equal(two.tier, 'top');
  assert.ok((two.weight ?? 0) > (one.weight ?? 0));
  assert.equal(classifyWaystoneMod('Your Maps have 1 additional random Modifier', D).tier, 'top');
});

test('Русский клиент: доп. случайные свойства карты и доп. свойства редких монстров — топ', () => {
  const ru = classifyWaystoneMod('Карта имеет дополнительных случайных свойств: 2', D);
  assert.equal(ru.kind, 'valuable');
  assert.equal(ru.tier, 'top');
  assert.equal(ru.weight, 90);
  assert.equal(classifyWaystoneMod('Дополнительных свойств у редких монстров: 1', D).tier, 'top');
  assert.equal(classifyWaystoneMod('30% увеличение количества редких монстров', D).tier, 'high');
});

test('Топ, ценные и плюсовые моды ранжируются, маленький ролл опускается на ступень', () => {
  const tier = (line: string) => classifyWaystoneMod(line, D).tier;
  assert.equal(tier('Rare Monsters have 1 additional Modifier'), 'top');
  assert.equal(tier('15% increased Quantity of Items found in Map'), 'top');
  assert.equal(tier('Area contains 3 additional Abysses'), 'top');
  assert.equal(tier('Map has 30% increased number of Rare Monsters'), 'high');
  assert.equal(tier('Map has 10% increased number of Rare Monsters'), 'medium');
  assert.equal(tier('35% increased Quantity of Waystones found in Map'), 'high');
  assert.equal(tier('Map Bosses have 1 additional Modifier'), 'high');
  assert.equal(tier('Map contains 2 additional Strongboxes'), 'medium');
  assert.equal(classifyWaystoneMod('Monsters have 60% increased Stun Buildup', D).kind, 'neutral');
});

test('Опасные моды: пробитие и −макс. резисты, мелкий доп. урон — не опасен', () => {
  assert.equal(classifyWaystoneMod('Monster Damage Penetrates 12% Elemental Resistances', D).kind, 'danger');
  assert.equal(classifyWaystoneMod('-8% maximum Player Resistances', D).kind, 'danger');
  assert.equal(classifyWaystoneMod('Monsters deal 9% of Damage as Extra Fire', D).kind, 'neutral');
  assert.equal(classifyWaystoneMod('Monsters deal 22% of Damage as Extra Fire', D).kind, 'danger');
});

test('Свойства вейстоуна читаются отдельно от модов (EN и RU)', () => {
  const props = parseWaystoneProperties(PLAIN_WAYSTONE);
  assert.equal(props.tier, 16);
  assert.equal(props.packSize, 6);
  assert.equal(props.itemRarity, 20);
  assert.deepEqual(extractWaystoneModLines(PLAIN_WAYSTONE), [
    'Map has 2 additional random Modifiers',
    'Monsters have 60% increased Stun Buildup',
  ]);
  const ru = parseWaystoneProperties('Редкость предметов: +75% (augmented)\nРазмер групп монстров: +20% (augmented)\nОсквернено');
  assert.equal(ru.itemRarity, 75);
  assert.equal(ru.packSize, 20);
  assert.equal(ru.corrupted, true);
  // A Russian mod with a colon is a mod, not a property.
  assert.deepEqual(
    extractWaystoneModLines('Класс предмета: Путевые камни\nРедкость: Редкий\nX\n--------\nКарта имеет дополнительных случайных свойств: 2'),
    ['Карта имеет дополнительных случайных свойств: 2'],
  );
});

test('Карта с 2 доп. модами идёт «Продавать» даже с бедными свойствами', () => {
  const roll = scoreRolledItem(PLAIN_WAYSTONE, 'waystone-loot', {settings: D});
  assert.equal(roll.verdict, 'sell');
  assert.ok(roll.score >= 70);
  assert.equal(roll.mods?.[0].tier, 'top');
});

test('Свои правила: выключить встроенное, сменить тир, добавить свой текст', () => {
  const settings = normalizeWaystoneSettings({
    tierOverrides: {'extra-map-mods': 'off', 'pack-size': 'top', bogus: 'top'},
    custom: [{id: 'c1', text: 'increased Stun Buildup', kind: 'valuable', tier: 'medium'}],
  });
  assert.deepEqual(Object.keys(settings.tierOverrides).sort(), ['extra-map-mods', 'pack-size']);
  assert.equal(classifyWaystoneMod('Map has 2 additional random Modifiers', settings).kind, 'neutral');
  assert.equal(classifyWaystoneMod('20% increased Pack Size', settings).tier, 'top');
  const custom = classifyWaystoneMod('Monsters have 60% increased Stun Buildup', settings);
  assert.equal(custom.kind, 'valuable');
  assert.equal(custom.tier, 'medium');
  const hash = normalizeWaystoneSettings({custom: [{id: 'c2', text: '# additional Rare Chests', kind: 'valuable', tier: 'top'}]});
  assert.equal(classifyWaystoneMod('Map contains 2 additional Rare Chests', hash).tier, 'top');
});

test('Ручная правка мода на предмете меняет скор, а повтор автоматического вида её снимает', () => {
  let state = createConveyorState('T', 12, 'waystone-loot');
  state = addConveyorItem(state, PLAIN_WAYSTONE, {now: 1}).state;
  const id = state.items[0].id;
  const before = state.items[0].roll.score;

  state = setConveyorModOverride(state, id, 1, 'valuable', D);
  assert.equal(state.items[0].roll.mods?.[1].kind, 'valuable');
  assert.equal(state.items[0].roll.mods?.[1].manual, true);
  assert.ok(state.items[0].roll.score >= before);

  state = setConveyorModOverride(state, id, 0, 'neutral', D);
  assert.equal(state.items[0].roll.mods?.[0].kind, 'neutral');
  assert.notEqual(state.items[0].roll.verdict, 'sell');

  state = setConveyorModOverride(state, id, 0, 'valuable', D);
  assert.equal(state.items[0].overrides?.[0], undefined, 'совпадает с авто — правка снята');
  assert.equal(state.items[0].roll.verdict, 'sell');
});

test('Удаление нескольких предметов и возврат (Ctrl+Z)', () => {
  let state = createConveyorState('T', 12, 'waystone-loot');
  state = addConveyorItem(state, PLAIN_WAYSTONE, {now: 1}).state;
  state = addConveyorItem(state, PLAIN_WAYSTONE, {now: 2, allowDuplicate: true}).state;
  const ids = state.items.map(item => item.id);
  const res = removeConveyorItems(state, ids);
  assert.equal(res.state.items.length, 0);
  assert.equal(res.removed.length, 2);
  const back = restoreConveyorItems(res.state, res.removed);
  assert.deepEqual(back.items.map(item => item.id), ids);
});
