/**
 * Quick repricing of items listed for sale (Exile-UI's "async trade" repricing): the price comes from
 * the item's "Note: ~price 10 exalted" line, the suggestions step down from it, and each listing keeps
 * its price history. Pure; storage and the game are elsewhere.
 */
export type Listing = {
  /** Item name (or base for normal and magic items) and base, for telling listings apart. */
  name: string;
  base: string;
  itemLevel: number | null;
  amount: number;
  /** The currency word of the note ("exalted", "divine", "chaos", "greater-exalted" …). */
  currency: string;
  key: string;
};

/** What the game puts after "~price" / "~b/o": a number (possibly "1/2") and a currency. */
const NOTE = /^\s*Note:\s*~(?:b\/o|price)\s+([\d.,]+(?:\/\d+)?)\s+([a-z-]+(?:\s+[a-z-]+)*)\s*$/im;

/** The listing in a copied item (Ctrl+C in a merchant tab), or null without a price note. */
export function parseListing(text: string): Listing | null {
  const note = text.match(NOTE);
  if (!note) return null;
  const [whole, part] = note[1].replace(',', '.').split('/');
  const amount = part ? Number(whole) / Number(part) : Number(whole);
  if (!(amount > 0) || !Number.isFinite(amount)) return null;
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const rarity = lines.findIndex(line => /^Rarity:/i.test(line));
  const names = rarity >= 0 ? lines.slice(rarity + 1).filter(line => line && !/^-+$/.test(line)) : [];
  // Rare and unique items: name then base; normal, magic, currency: one line.
  const end = lines.findIndex((line, index) => index > rarity && /^-{4,}/.test(line));
  const head = rarity >= 0 ? lines.slice(rarity + 1, end > rarity ? end : undefined).filter(Boolean) : names;
  const name = head[0] ?? 'Item';
  const base = head[1] ?? head[0] ?? '';
  const level = text.match(/^Item Level:\s*(\d+)/im);
  const itemLevel = level ? Number(level[1]) : null;
  const currency = note[2].toLowerCase().replace(/\s+orb$/, '').replace(/\s+/g, '-');
  return {name, base, itemLevel, amount, currency, key: `${name}|${base}|${itemLevel ?? ''}`.toLowerCase()};
}

export type RepriceOption = {value: number; pct: number};

const roundFor = (value: number, reference: number) => (reference >= 10 ? Math.round(value) : Math.round(value * 10) / 10);

/**
 * Lower prices to offer: the first about `minPct` below the current one, the next ones about 5% apart,
 * `count` of them, whole numbers from 10 up (tenths below), never zero, never the same twice.
 */
export function repriceOptions(amount: number, minPct = 10, count = 5): RepriceOption[] {
  if (!(amount > 0)) return [];
  const out: RepriceOption[] = [];
  for (let step = 0; out.length < count && step < 40; step++) {
    const pct = minPct + step * 5;
    if (pct >= 95) break;
    const value = roundFor(amount * (1 - pct / 100), amount);
    if (!(value > 0) || value >= amount || out.some(option => option.value === value)) continue;
    out.push({value, pct: Math.round((1 - value / amount) * 100)});
  }
  return out;
}

/** The alternative currency for small prices: Exalted in PoE 2 (Exile-UI does the same). */
export function altCurrency(currency: string): string | null {
  return /divine|chaos/.test(currency) ? 'exalted' : null;
}

/** A small price in the alternative currency, so a 1-Divine item can still drop by 10%. */
export function altOptions(amount: number, currency: string, exaltedPer: {divine: number | null; chaos: number | null}, minPct = 10, count = 5): RepriceOption[] {
  const per = /divine/.test(currency) ? exaltedPer.divine : /chaos/.test(currency) ? exaltedPer.chaos : null;
  if (!per || !(per > 0) || amount > 3) return [];
  const value = amount * per;
  return repriceOptions(value, minPct, count).map(option => ({value: option.value, pct: Math.round((1 - option.value / value) * 100)}));
}

export type PricePoint = {at: number; amount: number; currency: string};
export type TrackedListing = {key: string; name: string; base: string; itemLevel: number | null; prices: PricePoint[]; sold?: number};

export const REPRICE_HISTORY_LIMIT = 300;

/** The tracked listing a copied item belongs to: same item and still at its last price. */
export function findListing(history: readonly TrackedListing[], listing: Listing): TrackedListing | null {
  for (let index = history.length - 1; index >= 0; index--) {
    const entry = history[index];
    const last = entry.prices.at(-1);
    if (entry.key === listing.key && !entry.sold && last && last.amount === listing.amount && last.currency === listing.currency) return entry;
  }
  return null;
}

/** History with a new price for the listing (a new entry the first time it is seen). */
export function recordPrice(history: readonly TrackedListing[], listing: Listing, price: PricePoint, now: number): TrackedListing[] {
  const found = findListing(history, listing);
  if (found) {
    return history.map(entry => (entry === found ? {...entry, prices: [...entry.prices, price]} : entry));
  }
  const entry: TrackedListing = {
    key: listing.key, name: listing.name, base: listing.base, itemLevel: listing.itemLevel,
    prices: [{at: now, amount: listing.amount, currency: listing.currency}, price],
  };
  return [...history, entry].slice(-REPRICE_HISTORY_LIMIT);
}

/** How the price moved since the first listing, when it stayed in one currency. */
export function priceChange(entry: TrackedListing): number | null {
  const first = entry.prices[0];
  const last = entry.prices.at(-1);
  if (!first || !last || first.currency !== last.currency || !(first.amount > 0)) return null;
  return Math.round((last.amount / first.amount - 1) * 1000) / 10;
}

/** "3h 12m", "2d 4h", "45s". */
export function ageText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
