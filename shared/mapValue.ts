/**
 * Per-map value INDEX from the rarity and quantity totals read off a map's entry mods.
 *
 * This is not a predicted price. It only says how much more loot the mods add compared with the
 * base map, multiplicatively: rarity and quantity both scale drops. Turning it into currency needs
 * the market prices of the items it is applied to, which this module never reads.
 *
 * Pack size is accepted so callers can pass it through, but it is not part of the multiplier:
 * it changes monster count, not the drop rate per monster.
 */
export type MapValueInput = {
  rarity: number | null;
  quantity: number | null;
  packSize: number | null;
};

export type MapValueIndex = {
  multiplier: number;
  label: string;
  basis: string[];
};

const signed = (value: number): string => (value >= 0 ? `+${value}` : `${value}`);

/** Returns the loot index for a map, plus which inputs were known and used. */
export function mapValueIndex({rarity, quantity, packSize}: MapValueInput): MapValueIndex {
  const basis: string[] = [];
  if (rarity !== null) basis.push(`rarity ${signed(rarity)}% (OCR)`);
  if (quantity !== null) basis.push(`quantity ${signed(quantity)}% (OCR)`);
  if (packSize !== null) basis.push(`pack size ${signed(packSize)}% (not in the index)`);

  if (rarity === null && quantity === null) {
    return {multiplier: 1, label: 'no mod data', basis};
  }

  const multiplier = Math.round((1 + (rarity ?? 0) / 100) * (1 + (quantity ?? 0) / 100) * 100) / 100;
  return {multiplier, label: `×${multiplier.toFixed(2)} loot vs base map`, basis};
}
