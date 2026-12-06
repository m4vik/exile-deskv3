import {parseItemPreview} from './itemPreview.ts';

// Only exact single-stat templates with known PoE2 trade IDs. Tagged rune and
// implicit lines and hybrid modifiers are deliberately outside this lookup.
const tradeStats = [
  {id: 'explicit.stat_3299347043', label: 'Максимум здоровья', unit: '', pattern: /^([+-]?\d+) (?:to maximum Life|к максимуму здоровья)$/i},
  {id: 'explicit.stat_3372524247', label: 'Сопротивление огню', unit: '%', pattern: /^([+-]?\d+)% (?:to Fire Resistance|к сопротивлению огню)$/i},
  {id: 'explicit.stat_1671376347', label: 'Сопротивление молнии', unit: '%', pattern: /^([+-]?\d+)% (?:to Lightning Resistance|к сопротивлению молнии)$/i},
] as const;

export function itemTradeFilters(raw: string) {
  const item = parseItemPreview(raw);
  if (!item) return null;
  const english = /^Rarity:/im.test(item.raw) && !/[^\x20-\x7e]/.test(item.name + item.base);
  const gear = ['Обычный', 'Магический', 'Редкий', 'Уникальный'].includes(item.rarity);
  const unique = item.rarity === 'Уникальный';
  const base = gear && english
    ? item.base || (item.rarity === 'Обычный' ? item.name : '')
    : '';
  const lines = item.raw.split(/\r?\n/).map(line => line.trim());
  const stats = gear && !item.flags.includes('Не опознан') ? tradeStats.flatMap(stat => {
    const matches = lines.map(line => line.match(stat.pattern)).filter(match => match !== null);
    if (matches.length !== 1) return [];
    return [{id: stat.id, label: stat.label, unit: stat.unit, value: Number(matches[0][1])}];
  }) : [];
  return gear ? {base, unique, rare: item.rarity === 'Редкий', name: unique && english ? item.name : '', stats} : null;
}

type Bound = {id: string; min?: number; max?: number};
type Request = {base: string; name?: string; rare?: boolean; maxPrice?: number; stats?: Bound[]};

export type TradePriceCurrency = 'exalted' | 'chaos' | 'divine';
type PriceQuery = {
  filters?: Record<string, unknown> & {trade_filters?: {filters: Record<string, unknown>}};
};

export function withTradePrice<T extends object>(query: T & PriceQuery, currency: TradePriceCurrency, max?: number) {
  if (max === undefined) return query;
  if (!Number.isFinite(max) || max <= 0) throw Error('Укажи положительный предел цены.');
  const filters = query.filters;
  return {...query, filters: {...filters, trade_filters: {...filters?.trade_filters, filters: {
    ...filters?.trade_filters?.filters, price: {option: currency, max},
  }}}};
}

export function tradeQuery({base, name, rare, maxPrice, stats = []}: Request) {
  if (!base.trim()) throw Error('Укажи английское название базы в Trade.');
  if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice <= 0))
    throw Error('Укажи бюджет больше нуля в Divine.');
  const allowed = new Set<string>(tradeStats.map(stat => stat.id));
  if (stats.some(({id, min, max}) => !allowed.has(id) || (min === undefined && max === undefined) ||
      (min !== undefined && !Number.isFinite(min)) || (max !== undefined && !Number.isFinite(max)) ||
      (min !== undefined && max !== undefined && min > max))) {
    throw Error('Проверь минимумы и максимумы свойств.');
  }
  return withTradePrice({
    status: {option: 'securable'},
    ...(name?.trim() ? {name: name.trim()} : {}),
    type: base.trim(),
    stats: [{type: 'and', filters: stats.map(({id, min, max}) => ({id, value: {min, max}}))}],
    ...(rare ? {filters: {type_filters: {filters: {rarity: {option: 'rare'}}}}} : {}),
  }, 'divine', maxPrice);
}

export function tradeHome(league: string) {
  const name = league.trim();
  if (!name || name === '.' || name === '..' || /[\/\\]/.test(name)) throw Error('Проверь название лиги.');
  return 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(name);
}

export async function itemTradeUrl(league: string, request: Request) {
  return encodeTradeQuery(league, tradeQuery(request));
}

/**
 * Deep link the official trade site understands: `/trade2/search/poe2/<league>?q=<json>`, where the
 * JSON is the same body as the search API (`{query, sort}`). The 5th path segment is reserved for a
 * real search id returned by the API — the old gzip-in-path form opened an empty/invalid search.
 * Kept async so existing callers don't change.
 */
export async function encodeTradeQuery(league: string, query: object) {
  return tradeHome(league) + '?q=' + encodeURIComponent(JSON.stringify({query, sort: {price: 'asc'}}));
}

/** Reads the query back out of a deep link from `encodeTradeQuery` (used by tests and debugging). */
export function decodeTradeQuery(url: string): {query: unknown; sort?: unknown} | null {
  try {
    const q = new URL(url).searchParams.get('q');
    return q ? JSON.parse(q) : null;
  } catch {
    return null;
  }
}
