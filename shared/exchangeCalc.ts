/**
 * Currency Exchange listing helper (like Exile-UI's Vaal Street). The exchange takes a ratio of whole
 * numbers ("12 items : 1 Divine") and fills in multiples of it, so a price such as 12.5 per Divine has
 * to become 25 : 2, and the stack is cut to a multiple of the ratio. Pure; no market data here.
 */
export type ExchangeListing = {
  /** One lot: this many items for `lotPrice` currency. */
  lotItems: number;
  lotPrice: number;
  /** Whole order: items to list and currency received. */
  items: number;
  price: number;
  /** Items that do not fit a whole lot. */
  left: number;
  /** Currency per item of this listing and its difference from the asked price, in percent. */
  unitPrice: number;
  deviationPct: number;
};

/** Largest lot the search tries; the exchange accepts bigger ones but they fill less often. */
export const MAX_LOT = 200;

/**
 * Best listing for `quantity` items at `pricePerItem` currency each. The listing never asks less than
 * the price minus `undercutPct`, and never more than 1 % above it (it would not fill). Among the lots
 * that fit, the one that lists the most items wins; ties go to the smaller lot.
 */
export function exchangeListing(quantity: number, pricePerItem: number, undercutPct = 0): ExchangeListing | null {
  const stack = Math.floor(quantity);
  if (!Number.isFinite(pricePerItem) || pricePerItem <= 0 || !Number.isFinite(stack) || stack < 1) return null;
  const floor = pricePerItem * (1 - Math.max(0, undercutPct) / 100) * (1 - 1e-9);
  const ceiling = pricePerItem * 1.01;
  let best: ExchangeListing | null = null;
  for (let lotItems = 1; lotItems <= Math.min(stack, MAX_LOT); lotItems++) {
    const lotPrice = Math.max(1, Math.round(pricePerItem * lotItems));
    const unit = lotPrice / lotItems;
    if (unit < floor || unit > ceiling) continue;
    const lots = Math.floor(stack / lotItems);
    const items = lots * lotItems;
    if (!best || items > best.items) {
      best = {
        lotItems, lotPrice, items, price: lots * lotPrice, left: stack - items,
        unitPrice: unit, deviationPct: Math.round((unit / pricePerItem - 1) * 1000) / 10,
      };
    }
  }
  return best;
}
