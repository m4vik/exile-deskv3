import assert from 'node:assert/strict';
import test from 'node:test';
import {decodeTradeQuery, encodeTradeQuery, itemTradeFilters, itemTradeUrl, tradeQuery, withTradePrice} from '../shared/tradeQuery.ts';

test('Лимит Trade сохраняет тир, условия ИЛИ и существующие фильтры', async () => {
  const query = {
    status: {option: 'securable'},
    type: 'Waystone (Tier 16)',
    stats: [{type: 'count', value: {min: 1}, filters: [{id: 'explicit.example'}]}],
    filters: {
      map_filters: {filters: {map_tier: {min: 16, max: 16}}},
      trade_filters: {filters: {indexed: {option: '1day'}}},
    },
  };
  const filtered = withTradePrice(query, 'exalted', 25.5);
  const url = await encodeTradeQuery('Forbidden Rites', filtered);
  assert.ok(url.startsWith('https://www.pathofexile.com/trade2/search/poe2/Forbidden%20Rites?q='), url);
  const payload = decodeTradeQuery(url)!.query;
  assert.deepEqual(payload, {...query, filters: {...query.filters,
    trade_filters: {filters: {indexed: {option: '1day'}, price: {option: 'exalted', max: 25.5}}}}});
  assert.deepEqual(withTradePrice(query, 'divine'), query);
  assert.throws(() => withTradePrice(query, 'divine', 0), /предел цены/i);
});

test('a trade deeplink contains the base, selected explicit stat and Divine limit', async () => {
  const item = itemTradeFilters('Item Class: Belts\nRarity: Rare\nNew Belt\nWide Belt\n--------\n+92 to maximum Life\n+38% to Fire Resistance (implicit)\n+35% to Lightning Resistance');
  assert.equal(item?.base, 'Wide Belt');
  assert.deepEqual(item?.stats.map(stat => stat.id), ['explicit.stat_3299347043', 'explicit.stat_1671376347']);
  const url = new URL(await itemTradeUrl('Forbidden Rites', {
    base: item!.base, rare: true, maxPrice: 3.5, stats: [{id: item!.stats[0].id, min: 95}],
  }));
  // Official deep-link form: 4 path segments + ?q=<{query, sort}> (passes trade_link validation).
  assert.equal(url.pathname, '/trade2/search/poe2/Forbidden%20Rites');
  assert.deepEqual(decodeTradeQuery(url.toString())!.sort, {price: 'asc'});
  const payload = decodeTradeQuery(url.toString())!.query;
  assert.deepEqual(payload, {
    status: {option: 'securable'},
    type: 'Wide Belt',
    stats: [{type: 'and', filters: [{id: 'explicit.stat_3299347043', value: {min: 95}}]}],
    filters: {
      type_filters: {filters: {rarity: {option: 'rare'}}},
      trade_filters: {filters: {price: {option: 'divine', max: 3.5}}},
    },
  });
});

test('unique identity, Russian stat recognition and invalid ranges are handled explicitly', () => {
  const unique = itemTradeFilters('Rarity: Unique\nTangletongue\nForked Spear\n--------\nSimple');
  assert.equal(unique?.name, 'Tangletongue');
  assert.equal(tradeQuery({base: unique!.base, name: unique!.name}).name, 'Tangletongue');
  const russian = itemTradeFilters('Редкость: Редкий\nЛесной кушак\nШирокий пояс\n--------\n+30% к сопротивлению огню');
  assert.equal(russian?.base, '');
  assert.equal(russian?.stats[0].id, 'explicit.stat_3372524247');
  assert.equal(itemTradeFilters('Rarity: Magic\nWide Belt of Flame')?.base, '');
  assert.throws(() => tradeQuery({base: 'Wide Belt', maxPrice: 0}), /бюджет/i);
  assert.throws(() => tradeQuery({base: 'Wide Belt', stats: [{id: 'explicit.stat_3299347043', min: 100, max: 90}]}), /минимумы/i);
});
