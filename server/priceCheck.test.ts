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
  highlightMapOrTabletMod,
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
