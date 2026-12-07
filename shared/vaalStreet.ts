/**
 * Vaal Street (Currency Exchange panel) maths, modelled on Exile-UI. "Want" is what you receive,
 * "have" is what you pay, as in the game's exchange window. Pure; no market or storage here.
 */
export type VsCurrency = 'chaos' | 'divine' | 'exalted';
export const VS_CURRENCIES: readonly VsCurrency[] = ['chaos', 'divine', 'exalted'];

/** Chaos and Exalted per one Divine, from the market or typed by the player. */
export type VsRates = {chaosPerDivine: number | null; exaltedPerDivine: number | null};

export type VsTrade = {
  /** Unix ms when the order button was clicked. */
  at: number;
  want: number;
  have: number;
  /** Which side is a currency, for the balance; null for any other item. */
  wantCurrency: VsCurrency | null;
  haveCurrency: VsCurrency | null;
  note?: string;
};

export const VS_LOG_LIMIT = 500;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** "12 : 1" style ratio of the two boxes, larger side first reduced to one; null without both numbers. */
export function ratioLabel(want: number, have: number): string | null {
  if (!(want > 0 && have > 0)) return null;
  const fmt = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(value >= 100 ? 0 : 2).replace(/\.?0+$/, ''));
  return want >= have ? `${fmt(want / have)} : 1` : `1 : ${fmt(have / want)}`;
}

/** Both numbers divided by their greatest common divisor (the smallest lot the order fills in). */
export function reducedRatio(want: number, have: number): [number, number] | null {
  if (!(Number.isInteger(want) && Number.isInteger(have) && want > 0 && have > 0)) return null;
  const divisor = gcd(want, have);
  return [want / divisor, have / divisor];
}

/** With the ratio locked, the other box for a new number on one side (rounded to a whole item). */
export function counterpart(value: number, side: 'want' | 'have', locked: {want: number; have: number}): number {
  if (!(value > 0 && locked.want > 0 && locked.have > 0)) return 0;
  return Math.max(1, Math.round(side === 'want' ? value * locked.have / locked.want : value * locked.want / locked.have));
}

/** Divine value of an amount of a currency, or null when the rate is unknown. */
export function inDivine(amount: number, currency: VsCurrency, rates: VsRates): number | null {
  if (currency === 'divine') return amount;
  const per = currency === 'chaos' ? rates.chaosPerDivine : rates.exaltedPerDivine;
  return per && per > 0 ? amount / per : null;
}

/** Net Divine of the trades: what came in minus what went out, for the sides marked as currency. */
export function divineBalance(trades: readonly VsTrade[], rates: VsRates): {balance: number; counted: number; skipped: number} {
  let balance = 0;
  let counted = 0;
  let skipped = 0;
  for (const trade of trades) {
    const gained = trade.wantCurrency ? inDivine(trade.want, trade.wantCurrency, rates) : 0;
    const spent = trade.haveCurrency ? inDivine(trade.have, trade.haveCurrency, rates) : 0;
    if (gained === null || spent === null || (!trade.wantCurrency && !trade.haveCurrency)) {
      skipped++;
      continue;
    }
    balance += gained - spent;
    counted++;
  }
  return {balance: Math.round(balance * 100) / 100, counted, skipped};
}

/** Trades of the local calendar day that contains `now`. */
export function tradesOfDay(trades: readonly VsTrade[], now: number): VsTrade[] {
  const day = new Date(now);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  return trades.filter(trade => trade.at >= start && trade.at < start + 86_400_000);
}

/** New log with the trade appended, oldest dropped past the limit. */
export function appendTrade(log: readonly VsTrade[], trade: VsTrade): VsTrade[] {
  return [...log, trade].slice(-VS_LOG_LIMIT);
}

/** Rates from the ticker's Exalted values of one Chaos and one Divine. */
export function ratesFromExalted(chaosEx: number | null | undefined, divineEx: number | null | undefined): VsRates {
  const ok = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
  return {
    chaosPerDivine: ok(chaosEx) && ok(divineEx) ? Math.round(divineEx / chaosEx * 100) / 100 : null,
    exaltedPerDivine: ok(divineEx) ? Math.round(divineEx * 100) / 100 : null,
  };
}

// ---- Flips --------------------------------------------------------------------------------------

export type FlipLeg = {want: number; have: number; unitPrice: number};
export type FlipPlan = {
  profitEach: number;
  profitTotal: number;
  roiPct: number;
  /** Order to buy: want = items, have = currency to pay. */
  buy: FlipLeg;
  /** Order to sell: want = currency to receive, have = items. */
  sell: FlipLeg;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Buy `quantity` items at `buyPrice` currency each and sell them at `sellPrice`: profit and the two
 * orders to post (whole numbers, as the exchange needs). Null when a number is missing.
 */
export function flipPlan(buyPrice: number, sellPrice: number, quantity: number): FlipPlan | null {
  const qty = Math.floor(quantity);
  if (!(buyPrice > 0 && sellPrice > 0 && qty > 0)) return null;
  const pay = Math.max(1, Math.round(buyPrice * qty));
  const receive = Math.max(1, Math.round(sellPrice * qty));
  return {
    profitEach: round2((receive - pay) / qty),
    profitTotal: round2(receive - pay),
    roiPct: Math.round((receive / pay - 1) * 1000) / 10,
    buy: {want: qty, have: pay, unitPrice: pay / qty},
    sell: {want: receive, have: qty, unitPrice: receive / qty},
  };
}

export type DepthRow = {
  /** The two sides of the ratio as the game shows them ("1 : 122" → 1 and 122). */
  left: number;
  right: number;
  /** right ÷ left: currency per item when the item is on the left. */
  price: number;
  /** Stock or order count on the same line, when there is one. */
  stock: number | null;
  line: string;
};

const NUMBER = String.raw`\d[\d,]*(?:\.\d+)?`;
const RATIO_RE = new RegExp(String.raw`(${NUMBER})\s*[:：]\s*(${NUMBER})`);
const toNumber = (text: string) => Number(text.replace(/[\s,]/g, ''));

/**
 * Rows of the exchange's market list as read by OCR: every line with an "a : b" ratio, plus the last
 * other whole number on that line as the stock. The layout of the list is not assumed beyond that.
 */
export function parseDepthLines(lines: readonly string[]): DepthRow[] {
  const rows: DepthRow[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const match = line.match(RATIO_RE);
    if (!match) continue;
    const left = toNumber(match[1]);
    const right = toNumber(match[2]);
    if (!(left > 0 && right > 0)) continue;
    const rest = (line.slice(0, match.index) + ' ' + line.slice((match.index ?? 0) + match[0].length)).match(/\d[\d,]*/g);
    const stock = rest?.length ? toNumber(rest[rest.length - 1]) : null;
    rows.push({left, right, price: right / left, stock: stock && stock > 0 ? stock : null, line});
  }
  return rows;
}
