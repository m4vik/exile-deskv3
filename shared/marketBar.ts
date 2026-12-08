import type {Pair} from './market.ts';

/**
 * Endgame market ticker. Prices are kept in Exalted internally (that is how the GGG exchange archive
 * quotes most pairs) and converted to the currency the player picked on the bar (Chaos by default).
 * Items are matched by the exact GGG id (last path segment): a loose match picks up Chaos shards,
 * Greater Chaos or Corrupted Essences instead of the orb itself.
 */
export type BarCurrency = 'chaos' | 'divine' | 'exalted';
export const BAR_CURRENCIES: readonly BarCurrency[] = ['chaos', 'divine', 'exalted'];
export const BAR_CURRENCY_SHORT: Record<BarCurrency, string> = {chaos: 'c', divine: 'div', exalted: 'ex'};
export const BAR_CURRENCY_LABEL: Record<BarCurrency, string> = {chaos: 'Chaos', divine: 'Divine', exalted: 'Exalted'};

export type BarTarget = {id: string; label: string; gggId: string; desc: string};
export const BAR_TARGETS: readonly BarTarget[] = [
  {id: 'divine', label: 'Divine', gggId: 'CurrencyModValues', desc: 'Most valuable orb; big prices are quoted in Divine'},
  {id: 'chaos', label: 'Chaos', gggId: 'CurrencyRerollRare', desc: 'Main endgame currency for rerolls and trades'},
  {id: 'exalted', label: 'Exalted', gggId: 'CurrencyAddModToRare', desc: 'Base currency of the exchange; most pairs trade through it'},
  {id: 'annul', label: 'Annul', gggId: 'CurrencyRemoveMod', desc: 'Removes a modifier from a rare item'},
  {id: 'vaal', label: 'Vaal', gggId: 'CurrencyCorrupt', desc: 'Corrupts an item; the outcome is random'},
  {id: 'perfect-jeweller', label: "Perfect Jeweller's", gggId: 'CurrencyAddSkillGemSocket5', desc: 'Adds a socket to a skill gem'},
];
const EXALTED_ID = 'CurrencyAddModToRare';
const DIVINE_ID = 'CurrencyModValues';

/** `prevEx` is the Exalted value an hour earlier (GGG archive only), for the trend arrow. */
export type BarItem = {id: string; label: string; name: string; priceEx: number; prevEx?: number | null};
/** Exalted value of one Chaos and one Divine (now and an hour earlier), for converting the ticker. */
export type BarRates = {chaos: number | null; divine: number | null; prevChaos?: number | null; prevDivine?: number | null};

const lastSegment = (id: string) => id.split('/').at(-1) ?? id;
const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Units of `to` per one `from`, now and an hour ago, from the direct pair in either direction. */
function directRate(pairs: readonly Pair[], from: string, to: string): {now: number; prev: number | null} | null {
  for (const pair of pairs) {
    const base = lastSegment(pair.base);
    const quote = lastSegment(pair.quote);
    if (base === from && quote === to && positive(pair.rate)) {
      return {now: pair.rate, prev: positive(pair.previousRate) ? pair.previousRate : null};
    }
    if (base === to && quote === from && positive(pair.rate)) {
      return {now: 1 / pair.rate, prev: positive(pair.previousRate) ? 1 / pair.previousRate : null};
    }
  }
  return null;
}

/** Exalted value of one unit of `gggId`: direct Exalted pair, otherwise through Divine. */
export function exaltedValue(pairs: readonly Pair[], gggId: string): {now: number; prev: number | null} | null {
  if (gggId === EXALTED_ID) return {now: 1, prev: 1};
  const direct = directRate(pairs, gggId, EXALTED_ID);
  if (direct) return direct;
  if (gggId === DIVINE_ID) return null;
  const divine = directRate(pairs, DIVINE_ID, EXALTED_ID);
  const perDivine = directRate(pairs, gggId, DIVINE_ID);
  if (!divine || !perDivine) return null;
  const prev = divine.prev !== null && perDivine.prev !== null ? divine.prev * perDivine.prev : null;
  return {now: divine.now * perDivine.now, prev};
}

/** Ticker items and conversion rates from one hour of GGG exchange pairs. */
export function marketBarFromPairs(pairs: readonly Pair[], targets: readonly BarTarget[] = BAR_TARGETS): {items: BarItem[]; rates: BarRates} {
  const items = targets.flatMap(target => {
    const value = exaltedValue(pairs, target.gggId);
    if (!value || !positive(value.now)) return [];
    return [{id: target.id, label: target.label, name: target.label, priceEx: Number(value.now.toFixed(4)), prevEx: value.prev}];
  });
  return {items, rates: ratesFromItems(items)};
}

/** Chaos / Divine Exalted values taken from the ticker items themselves (poe2scout or archive). */
export function ratesFromItems(items: readonly BarItem[]): BarRates {
  const item = (id: string) => items.find(entry => entry.id === id);
  const keep = (value: number | null | undefined) => (positive(value) ? value : null);
  return {
    chaos: keep(item('chaos')?.priceEx), divine: keep(item('divine')?.priceEx),
    prevChaos: keep(item('chaos')?.prevEx), prevDivine: keep(item('divine')?.prevEx),
  };
}

/** Price of one item in the chosen currency, or null when that currency's rate is unknown. */
export function convertBarPrice(priceEx: number, currency: BarCurrency, rates: BarRates): number | null {
  if (!positive(priceEx)) return null;
  if (currency === 'exalted') return priceEx;
  const per = currency === 'chaos' ? rates.chaos : rates.divine;
  return positive(per) ? priceEx / per : null;
}

/** Short price text: whole numbers from 100, one decimal from 10, two below. */
export function formatBarPrice(value: number): string {
  if (value >= 100) return String(Math.round(value));
  if (value >= 10) return value.toFixed(1).replace(/\.0$/, '');
  return value.toFixed(2).replace(/\.?0+$/, '');
}

/** The currency the player picked is the unit, so its own entry would always read "1". */
export function visibleBarItems(items: readonly BarItem[], currency: BarCurrency): BarItem[] {
  return items.filter(item => item.id !== currency);
}

/**
 * Change over the last hour in the chosen currency, in percent (one decimal), or null when the archive
 * has no previous hour for the item or the currency.
 */
export function barChangePct(item: BarItem, currency: BarCurrency, rates: BarRates): number | null {
  if (!positive(item.prevEx) || !positive(item.priceEx)) return null;
  const now = convertBarPrice(item.priceEx, currency, rates);
  const prevPer = currency === 'exalted' ? 1 : currency === 'chaos' ? rates.prevChaos : rates.prevDivine;
  if (now === null || !positive(prevPer)) return null;
  const prev = item.prevEx / prevPer;
  return positive(prev) ? Math.round((now / prev - 1) * 1000) / 10 : null;
}

// ---- Pinned slots ----------------------------------------------------------------------------

/** Pinned ticker slots: GGG exchange ids as the archive stores them (e.g. "Currency/CurrencyBreachShard"). */
export const MAX_BAR_PINS = 4;
const PIN_RE = /^[A-Za-z0-9_/]{3,120}$/;

/** Keeps valid, distinct ids, at most MAX_BAR_PINS. */
export function cleanBarPins(ids: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !PIN_RE.test(id) || out.some(seen => lastSegment(seen) === lastSegment(id))) continue;
    out.push(id);
    if (out.length >= MAX_BAR_PINS) break;
  }
  return out;
}

/** Ticker entries for the pinned ids that traded this hour (directly or through Divine). */
export function pinnedBarItems(pairs: readonly Pair[], ids: readonly string[]): BarItem[] {
  return cleanBarPins(ids).flatMap(id => {
    const value = exaltedValue(pairs, lastSegment(id));
    if (!value || !positive(value.now)) return [];
    return [{id, label: lastSegment(id), name: lastSegment(id), priceEx: Number(value.now.toFixed(4)), prevEx: value.prev}];
  });
}

export type ExchangeEntry = {id: string; priceEx: number; volumeEx: number};

/**
 * Every item of this hour that has an Exalted value, most traded first: the list the player picks
 * pinned slots from. `volumeEx` is the Exalted-side volume of its pairs, a rough liquidity measure.
 */
export function exchangeCatalog(pairs: readonly Pair[]): ExchangeEntry[] {
  const ids = new Map<string, string>();
  const volume = new Map<string, number>();
  for (const pair of pairs) {
    for (const id of [pair.base, pair.quote]) {
      const key = lastSegment(id);
      if (!ids.has(key)) ids.set(key, id.replace(/^Metadata\/Items\//i, ''));
    }
    const baseEx = lastSegment(pair.base) === EXALTED_ID;
    const quoteEx = lastSegment(pair.quote) === EXALTED_ID;
    if (baseEx !== quoteEx) {
      const item = lastSegment(baseEx ? pair.quote : pair.base);
      const exSide = baseEx ? pair.baseVolume : pair.quoteVolume;
      if (Number.isFinite(exSide)) volume.set(item, (volume.get(item) ?? 0) + exSide);
    }
  }
  const out: ExchangeEntry[] = [];
  for (const [key, id] of ids) {
    if (key === EXALTED_ID) continue;
    const value = exaltedValue(pairs, key);
    if (!value || !positive(value.now)) continue;
    out.push({id, priceEx: Number(value.now.toFixed(4)), volumeEx: Math.round(volume.get(key) ?? 0)});
  }
  return out.sort((a, b) => b.volumeEx - a.volumeEx || a.id.localeCompare(b.id));
}
