import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRateLimitDelayMs,
  pickActiveLeague,
  summarizeTradeListings,
} from '../shared/tradeRateLimit.ts';
import {
  analyzeItemForPriceCheck,
  applyTolerance,
  buildPriceCheckPayload,
  estimatePrice,
  highlightMapOrTabletMod,
  matchStatLine,
} from '../shared/priceCheck.ts';
import statCatalog from '../shared/trade2Stats.json' with {type: 'json'};
import leagueCatalog from '../shared/trade2Leagues.json' with {type: 'json'};

test('pickActiveLeague автоматически выбирает живую торговую лигу вместо Standard / HC / SSF', () => {
  assert.equal(pickActiveLeague(['Standard', 'Hardcore', 'SSF Runes of Aldur', 'Runes of Aldur']), 'Runes of Aldur');
  assert.equal(pickActiveLeague(['Standard', 'HC 1.0 League', 'PoE 2 1.0']), 'PoE 2 1.0');
  assert.equal(pickActiveLeague(['Standard', 'Hardcore']), 'Standard');
});

test('computeRateLimitDelayMs учитывает заголовки X-Rate-Limit-* и Retry-After', () => {
  const nearLimit = new Map([
    ['x-rate-limit-rules', 'Ip'],
    ['x-rate-limit-ip', '5:10:60'],
    ['x-rate-limit-ip-state', '4:10:0'],
  ]);
  assert.ok(computeRateLimitDelayMs({get: k => nearLimit.get(k)}) >= 2000);

  const penalized = new Map([
    ['x-rate-limit-rules', 'Ip'],
    ['x-rate-limit-ip', '5:10:60'],
    ['x-rate-limit-ip-state', '6:10:30'],
  ]);
  assert.ok(computeRateLimitDelayMs({get: k => penalized.get(k)}) >= 30_000);
});

test('summarizeTradeListings вычисляет медиану и помечает демпинг прайс-фиксеров', () => {
  const summary = summarizeTradeListings([
    {id: '1', priceAmount: 5, priceCurrency: 'divine'},
    {id: '2', priceAmount: 10, priceCurrency: 'divine'},
    {id: '3', priceAmount: 10, priceCurrency: 'divine'},
    {id: '4', priceAmount: 11, priceCurrency: 'divine'},
    {id: '5', priceAmount: 12, priceCurrency: 'divine'},
  ]);
  assert.ok(summary);
  assert.equal(summary.currency, 'divine');
  assert.equal(summary.min, 5);
  assert.equal(summary.median, 10);
  assert.equal(summary.priceFixerWarning, true);
});

test('analyzeItemForPriceCheck разбирает Waystone, подсвечивает опасные и ценные моды (QOL-2) и строит trade2 payload', () => {
  const sampleWaystone = [
    'Item Class: Waystones',
    'Rarity: Rare',
    'Dread Path',
    'Waystone (Tier 15)',
    '--------',
    'Waystone Tier: 15',
    '--------',
    'Item Level: 80',
    '--------',
    'Monsters reflect 18% of Elemental Damage',
    '85% increased Rarity of Items found in your Maps',
    '28% increased Pack Size',
    'Players cannot Regenerate Life, Mana or Energy Shield',
    '--------',
    'Corrupted',
  ].join('\n');

  const analyzed = analyzeItemForPriceCheck(sampleWaystone);
  assert.ok(analyzed);
  assert.equal(analyzed.isWaystone, true);
  assert.equal(analyzed.waystoneTier, 15);
  assert.equal(analyzed.corrupted, true);
  assert.equal(analyzed.mode, 'exact-trade');
  assert.equal(analyzed.dangerCount, 2);
  assert.equal(analyzed.valuableCount, 2);

  const selected = analyzed.mods.filter(m => m.selected).map(m => m.index);
  assert.ok(selected.length >= 2);
  const payload = buildPriceCheckPayload(analyzed, selected, 10);
  assert.equal(payload.query.type, 'Waystone (Tier 15)');
  assert.deepEqual((payload.query.filters as Record<string, unknown>).map_filters, {filters: {map_tier: {min: 15}}});
  assert.deepEqual((payload.query.filters as Record<string, unknown>).misc_filters, {filters: {corrupted: {option: 'true'}}});
  assert.equal(applyTolerance(85, 10), 76);
});

test('analyzeItemForPriceCheck классифицирует валюту и уники в fast-cache, а Abyss Tablet в exact-trade', () => {
  const divine = analyzeItemForPriceCheck('Item Class: Stackable Currency\nRarity: Currency\nDivine Orb');
  assert.ok(divine);
  assert.equal(divine.mode, 'fast-cache');

  const tablet = analyzeItemForPriceCheck([
    'Item Class: Precursor Tablets',
    'Rarity: Magic',
    'Abyss Precursor Tablet',
    '--------',
    'Abyss pits in your Maps are twice as likely to have Rewards',
    'Your Maps have +24% chance to contain an additional Abyss',
  ].join('\n'));
  assert.ok(tablet);
  assert.equal(tablet.isTablet, true);
  assert.equal(tablet.mode, 'exact-trade');
  assert.equal(tablet.valuableCount, 2);
  assert.equal(highlightMapOrTabletMod('Abyss pits in your Maps are twice as likely to have Rewards').kind, 'valuable');
});

test('trade2Stats.json и trade2Leagues.json содержат обязательные метаданные STANDARDS.md', () => {
  assert.ok(statCatalog.source.startsWith('https://'));
  assert.equal(statCatalog.patch, '0.5.5');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(statCatalog.verifiedAt));
  assert.ok(statCatalog.stats.length >= 40);

  assert.ok(leagueCatalog.source.startsWith('https://'));
  assert.ok(leagueCatalog.leagues.length >= 3);
});

test('прайс-чек: свои минимумы, онлайн, ilvl, качество, гнёзда и порча попадают в запрос Trade 2', async () => {
  const raw = [
    'Item Class: Body Armours', 'Rarity: Rare', 'Doom Shell', 'Vile Robe', '--------',
    'Quality: +20% (augmented)', 'Energy Shield: 300 (augmented)', '--------',
    'Sockets: S S', '--------', 'Item Level: 81', '--------',
    '+86 to maximum Life', '+42% to Fire Resistance', '--------', 'Corrupted',
  ].join('\n');
  const item = analyzeItemForPriceCheck(raw)!;
  assert.equal(item.quality, 20);
  assert.equal(item.sockets, 2);
  assert.equal(item.itemLevel, 81);
  const life = item.mods.find(mod => /maximum Life/.test(mod.raw))!;
  const fire = item.mods.find(mod => /Fire Resistance/.test(mod.raw))!;
  assert.ok(life.statId && fire.statId);

  const payload = buildPriceCheckPayload(item, [life.index, fire.index], 10, {
    mins: {[life.index]: 80, [fire.index]: null},
    status: 'online', itemLevelMin: 80, qualityMin: 15, socketsMin: 2, corrupted: 'no',
  });
  assert.equal(payload.query.status.option, 'online');
  assert.deepEqual(payload.query.stats[0].filters, [
    {id: life.statId, value: {min: 80}},
    {id: fire.statId, value: {}},
  ]);
  assert.deepEqual(payload.query.filters?.misc_filters, {filters: {corrupted: {option: 'false'}, ilvl: {min: 80}, quality: {min: 15}}});
  assert.deepEqual(payload.query.filters?.equipment_filters, {filters: {rune_sockets: {min: 2}}});

  // Without options the old behaviour stays: rolled value −10%, instant buyout, corrupted copied from the item.
  const legacy = buildPriceCheckPayload(item, [life.index], 10);
  assert.equal(legacy.query.status.option, 'securable');
  assert.deepEqual(legacy.query.stats[0].filters, [{id: life.statId, value: {min: 77}}]);
  assert.deepEqual(legacy.query.filters?.misc_filters, {filters: {corrupted: {option: 'true'}}});
});

test('полная база статов: редкий предмет получает верные id, включая имплисит, руну, «reduced» и итоги', () => {
  const raw = [
    'Item Class: Rings', 'Rarity: Rare', 'Storm Coil', 'Gold Ring', '--------', 'Item Level: 82', '--------',
    '+12% to all Elemental Resistances (implicit)', '--------',
    '+86 to maximum Life', '+42% to Fire Resistance', '+38% to Lightning Resistance', '-9% to Chaos Resistance',
    '12% reduced Attribute Requirements', 'Adds 4 to 9 Physical Damage to Attacks', '+15 to Strength', '+12 to Dexterity',
    '+31 to maximum Energy Shield',
  ].join('\n');
  const item = analyzeItemForPriceCheck(raw)!;
  const by = (text: RegExp) => item.mods.find(mod => text.test(mod.raw))!;
  assert.equal(by(/all Elemental/).modType, 'implicit');
  assert.equal(by(/all Elemental/).statId, 'implicit.stat_2901986750');
  assert.equal(by(/maximum Life/).statId, 'explicit.stat_3299347043');
  assert.equal(by(/Chaos Resistance/).value, -9);
  // "reduced" is a negated matcher; lower requirements are better, so the bound is a maximum.
  const req = by(/Attribute Requirements/);
  assert.equal(req.value, -12);
  assert.equal(req.better, -1);
  assert.equal(by(/Physical Damage/).value, 6.5);
  assert.ok(item.mods.every(mod => mod.statId), 'every line is searchable');

  const total = item.pseudoMods.find(mod => mod.statId === 'pseudo.pseudo_total_elemental_resistance')!;
  assert.equal(total.value, 12 * 3 + 42 + 38);
  assert.equal(total.selected, true, 'total resistance replaces the single resistance lines');
  assert.equal(by(/Fire Resistance/).selected, false);
  assert.ok(item.pseudoMods.some(mod => mod.statId === 'pseudo.pseudo_total_attributes' && mod.value === 27));

  const payload = buildPriceCheckPayload(item, [total.index, req.index, by(/Energy Shield/).index], 10, {
    maxs: {[req.index]: -5}, mins: {[total.index]: 100},
  });
  assert.deepEqual(payload.query.stats[0].filters, [
    {id: 'explicit.stat_3639275092', value: {max: -5}},
    {id: 'pseudo.pseudo_total_elemental_resistance', value: {min: 100}},
  ]);
  // Local and global versions of the same stat are searched as "any of".
  assert.equal(payload.query.stats[1]?.type, 'count');
  assert.equal(payload.query.stats[1]?.filters.length, 2);
});

test('русский текст предмета распознаётся, а поиск идёт по категории вместо русской базы', () => {
  const item = analyzeItemForPriceCheck([
    'Класс предмета: Кольца', 'Редкость: Редкий', 'Вихрь бури', 'Золотое кольцо', '--------', 'Уровень предмета: 82', '--------',
    '+86 к максимуму здоровья', '+42% к сопротивлению огню', '+38% к сопротивлению молнии',
  ].join('\n'))!;
  assert.deepEqual(item.mods.map(mod => mod.statId), ['explicit.stat_3299347043', 'explicit.stat_3372524247', 'explicit.stat_1671376347']);
  assert.equal(item.localizedBase, true);
  assert.equal(item.tradeCategory, 'accessory.ring');
  const payload = buildPriceCheckPayload(item, [0], 0);
  assert.equal(payload.query.type, undefined);
  assert.deepEqual((payload.query.filters as {type_filters: unknown}).type_filters, {filters: {rarity: {option: 'rare'}, category: {option: 'accessory.ring'}}});
  assert.equal(matchStatLine('Карта имеет дополнительных случайных свойств: 2')?.tradeIds[0], 'explicit.stat_588512487');
});

test('запрос Trade 2: тип лотов, валюта и предел цены, один лот на продавца, мин и макс, тир карты', () => {
  const item = analyzeItemForPriceCheck([
    'Item Class: Waystones', 'Rarity: Rare', 'Blighted Route', 'Waystone (Tier 15)', '--------', 'Waystone Tier: 15', '--------',
    'Item Level: 80', '--------', 'Map has 2 additional random Modifiers', '26% increased Pack Size',
  ].join('\n'))!;
  const extra = item.mods.find(mod => /additional random/.test(mod.raw))!;
  assert.equal(extra.statId, 'explicit.stat_588512487');
  assert.equal(extra.value, 2);
  assert.equal(extra.selected, true, 'the top waystone mod is in the first search');
  assert.deepEqual(buildPriceCheckPayload(item, [extra.index], 10).query.stats[0].filters, [{id: 'explicit.stat_588512487', value: {min: 2}}]);
  const payload = buildPriceCheckPayload(item, [extra.index], 0, {
    status: 'available', currency: 'divine', priceMax: 5, collapse: true,
    mins: {[extra.index]: 1}, maxs: {[extra.index]: 2}, mapTierMin: 14,
  });
  assert.equal(payload.query.status.option, 'available');
  assert.deepEqual(payload.query.stats[0].filters, [{id: 'explicit.stat_588512487', value: {min: 1, max: 2}}]);
  const filters = payload.query.filters as Record<string, {filters: Record<string, unknown>}>;
  assert.deepEqual(filters.trade_filters.filters, {price: {option: 'divine', max: 5}, collapse: {option: 'true'}});
  assert.deepEqual(filters.map_filters.filters, {map_tier: {min: 14}});
  assert.equal(payload.query.type, 'Waystone (Tier 15)');
  // Any currency leaves the price filter out.
  const any = buildPriceCheckPayload(item, [], 0, {currency: 'any'});
  assert.equal((any.query.filters as Record<string, unknown>).trade_filters, undefined);
  assert.equal(applyTolerance(-9, 10), -10);
});

test('русский мод с двоеточием «…свойств: 2» не теряется и ищется по stat id', () => {
  const item = analyzeItemForPriceCheck(`Класс предмета: Путевые камни
Редкость: Редкий
Тёмный путь
Путевой камень (уровень 15)
--------
Уровень путевого камня: 15
--------
Уровень предмета: 79
--------
Карта имеет дополнительных случайных свойств: 2
--------
Осквернено`);
  const mod = item?.mods.find(m => m.statId === 'explicit.stat_588512487');
  assert.ok(mod, 'mod line kept');
  assert.equal(mod.value, 2);
  assert.equal(mod.highlight, 'valuable');
  assert.equal(mod.selected, true);
});

test('key stats are searched by default: boots movement speed and weapon physical damage', () => {
  const boots = analyzeItemForPriceCheck([
    'Item Class: Boots', 'Rarity: Rare', 'Gale Stride', 'Lattice Sandals', '--------', 'Item Level: 80', '--------',
    '30% increased Movement Speed', '+14 to Strength', '+20 to maximum Mana',
  ].join('\n'))!;
  assert.equal(boots.mods.find(m => /Movement Speed/.test(m.raw))?.selected, true);
  assert.equal(boots.mods.find(m => /Strength/.test(m.raw))?.selected, false);

  const weapon = analyzeItemForPriceCheck([
    'Item Class: Two Hand Maces', 'Rarity: Rare', 'Doom Crusher', 'Forge Maul', '--------', 'Item Level: 82', '--------',
    '160% increased Physical Damage', '+12 to Dexterity',
  ].join('\n'))!;
  assert.equal(weapon.mods.find(m => /Physical Damage/.test(m.raw))?.selected, true);
});

test('estimatePrice ignores bait listings and reads the next cheapest ones', () => {
  const listings = [0.5, 10, 11, 12, 12, 13, 20].map(priceAmount => ({priceAmount, priceCurrency: 'exalted'}));
  const estimate = estimatePrice(listings, 40)!;
  assert.equal(estimate.skipped, 1);
  assert.equal(estimate.low, 10);
  assert.equal(estimate.value, 12);
  assert.equal(estimate.confidence, 'high');
  assert.equal(estimatePrice([], 0), null);
  assert.equal(estimatePrice([{priceAmount: 5, priceCurrency: 'divine'}], 1)?.confidence, 'low');
});

test('waystone price check lists the header totals, monster rarity included', async () => {
  const {analyzeItemForPriceCheck} = await import('../shared/priceCheck.ts');
  const item = analyzeItemForPriceCheck([
    'Item Class: Waystones', 'Rarity: Rare', 'Grim Crossing', 'Waystone (Tier 16)', '--------',
    'Waystone Tier: 16', 'Revives Available: 0', 'Pack Size: +18% (augmented)', 'Magic Monsters: +23% (augmented)',
    'Rare Monsters: +44% (augmented)', 'Monster Rarity: +55% (augmented)', 'Item Rarity: +62% (augmented)',
    'Waystone Drop Chance: +185% (augmented)', '--------', 'Item Level: 82', '--------', 'Map has 2 additional random Modifiers',
  ].join('\n'));
  assert.ok(item);
  const keys = item.mapHeader.map(stat => stat.key);
  for (const key of ['itemRarity', 'packSize', 'rareMonsters', 'monsterRarity', 'waystoneDropChance', 'magicMonsters']) assert.ok(keys.includes(key as never), key);
  assert.equal(item.mapHeader.find(stat => stat.key === 'monsterRarity')?.level, 'top');
});
