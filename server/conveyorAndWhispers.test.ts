import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRollerRegex, ROLL_PROFILES, scoreRolledItem} from '../shared/tabletRoller.ts';
import {
  addConveyorItem,
  applyConveyorPrice,
  buildSellStashRegex,
  CONVEYOR_DEMO_BATCH,
  createConveyorState,
  rescoreConveyor,
  summarizeConveyor,
} from '../shared/stashConveyor.ts';
import {buildWhisperReplies, DEMO_TRADE_WHISPER_LINE, parseTradeWhisper} from '../shared/tradeWhisper.ts';

test('ROLL_PROFILES имеют метаданные STANDARDS.md и строят regex <= 250 символов', () => {
  assert.ok(ROLL_PROFILES.length >= 5);
  for (const profile of ROLL_PROFILES) {
    assert.ok(profile.source.length > 0);
    assert.equal(profile.patch, '0.5.5');
    assert.match(profile.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
    const regex = buildRollerRegex(profile.id, {excludeDanger: true, minRarity: 70});
    assert.ok(regex.length > 10 && regex.length <= 250, `regex слишком длинный: ${regex.length}`);
    assert.ok(regex.includes('!reflect'));
  }
});

test('scoreRolledItem отличает ценный Waystone от опасного с Reflect', () => {
  const rich = scoreRolledItem(CONVEYOR_DEMO_BATCH[0], 'waystone-loot');
  assert.equal(rich.verdict, 'sell');
  assert.ok(rich.score >= 80);
  assert.equal(rich.matchedDanger.length, 0);

  const rip = scoreRolledItem(CONVEYOR_DEMO_BATCH[2], 'waystone-loot');
  assert.equal(rip.verdict, 'danger');
  assert.ok(rip.matchedDanger.length >= 1);
});

test('Conveyor добавляет партию без дублей, раскладывает по сетке, считает сумму и строит Sell-regex', () => {
  let state = createConveyorState('Tablets & Waystones', 12, 'waystone-loot');
  for (const raw of CONVEYOR_DEMO_BATCH) {
    const res = addConveyorItem(state, raw, {now: 1000});
    assert.ok(res.added, res.reason);
    state = res.state;
  }
  assert.equal(state.items.length, CONVEYOR_DEMO_BATCH.length);

  // Повторное добавление того же предмета отклоняется
  const dup = addConveyorItem(state, CONVEYOR_DEMO_BATCH[0]);
  assert.equal(dup.added, null);
  assert.equal(dup.state.items.length, CONVEYOR_DEMO_BATCH.length);

  // Обновление цены первого лота
  state = applyConveyorPrice(state, state.items[0].id, {
    status: 'priced',
    minEx: 38,
    medianEx: 42,
    listingsCount: 9,
    priceSource: 'trade2',
  });

  const summary = summarizeConveyor(state, 120);
  assert.equal(summary.totalItems, CONVEYOR_DEMO_BATCH.length);
  assert.equal(summary.pricedCount, 1);
  assert.equal(summary.dangerCount, 1);
  assert.ok(summary.totalEx >= 42);
  assert.ok(summary.totalDiv > 0);

  const sellRegex = buildSellStashRegex(state.items, 15);
  assert.ok(sellRegex.includes('Gilded Sanctum'));
  assert.ok(!sellRegex.includes('Blighted Route'), 'опасный Waystone не попадает в regex на продажу');
  assert.ok(sellRegex.length <= 250);

  // Смена профиля пересчитывает оценки
  const rescored = rescoreConveyor(state, 'tablet-abyss');
  assert.equal(rescored.profileId, 'tablet-abyss');
  assert.equal(rescored.items[0].medianEx, 42, 'живая цена trade2 не затирается пересчётом профиля');
});

test('parseTradeWhisper распознаёт EN и RU шёпоты и санитизирует команды ответа', () => {
  const en = parseTradeWhisper(DEMO_TRADE_WHISPER_LINE);
  assert.ok(en);
  assert.equal(en.player, 'FrostBuyer');
  assert.equal(en.item, 'Gilded Sanctum Waystone (Tier 15)');
  assert.equal(en.price, '35 exalted');
  assert.equal(en.league, 'Runes of Aldur');
  assert.equal(en.stashTab, 'Tablets & Waystones');
  assert.equal(en.left, 1);
  assert.equal(en.top, 1);

  const replies = buildWhisperReplies(en);
  assert.equal(replies.find(r => r.id === 'invite')?.command, '/invite FrostBuyer');
  assert.equal(replies.find(r => r.id === 'wait')?.command, '@FrostBuyer 1 min, in map');

  const ru = parseTradeWhisper(
    '2026/12/06 15:01:02 100 abc [INFO Client 1] @From Покупатель: Здравствуйте, хочу купить у вас Abyss Tablet за 20 exalted в лиге Runes of Aldur (секция "Sale"; позиция: 4 слева, 2 сверху)',
  );
  assert.ok(ru);
  assert.equal(ru.player, 'Покупатель');
  assert.equal(ru.stashTab, 'Sale');
  assert.equal(ru.left, 4);
  assert.equal(ru.top, 2);

  // Обычный чат и исходящий @To игнорируются
  assert.equal(parseTradeWhisper('2026/12/06 15:01:02 100 [INFO] @To Bob: hi'), null);
  assert.equal(parseTradeWhisper('2026/12/06 15:01:02 100 [INFO] : Nil (Monk) is now level 85'), null);
});

test('Build-Installer.ps1 копирует все локальные зависимости server/main.ts и server/store.ts', async () => {
  const {readFile} = await import('node:fs/promises');
  const [installer, serverMain, serverStore] = await Promise.all([
    readFile(new URL('../Build-Installer.ps1', import.meta.url), 'utf8'),
    readFile(new URL('./main.ts', import.meta.url), 'utf8'),
    readFile(new URL('./store.ts', import.meta.url), 'utf8'),
  ]);
  const imports = new Set<string>();
  for (const src of [serverMain, serverStore]) {
    for (const match of src.matchAll(/from\s+['"]\.\.\/(shared\/[^'"]+)['"]/g)) {
      imports.add(match[1]);
    }
  }
  assert.ok(imports.size >= 4, 'ожидается минимум 4 shared-импорта в сервере рынка');
  for (const dep of imports) {
    assert.ok(
      installer.includes(`'${dep}'`),
      `Build-Installer.ps1 не копирует ${dep} в market-runtime — встроенный сервер рынка упадёт на старте`,
    );
  }
});


test('Conveyor: живой Ctrl+C добавляет одинаковые предметы по отдельности с уникальными id', () => {
  let state = createConveyorState('Tablets & Waystones', 12, 'waystone-loot');
  const first = addConveyorItem(state, CONVEYOR_DEMO_BATCH[0], {now: 5000});
  assert.ok(first.added);
  state = first.state;
  const blocked = addConveyorItem(state, CONVEYOR_DEMO_BATCH[0], {now: 5000});
  assert.equal(blocked.added, null);
  const second = addConveyorItem(state, CONVEYOR_DEMO_BATCH[0], {now: 5000, allowDuplicate: true});
  assert.ok(second.added);
  assert.notEqual(second.added!.id, first.added!.id);
  assert.notDeepEqual([second.added!.col, second.added!.row], [first.added!.col, first.added!.row]);
  assert.equal(second.state.items.length, 2);
});
