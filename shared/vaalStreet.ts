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
  /** Item names read in the exchange fields when the order was placed. */
  wantItem?: string;
  haveItem?: string;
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

// ---- The exchange's market tables (Alt+R) --------------------------------------------------------

/** An OCR word of the market tables: box in game-client heights from the exchange window's corner. */
export type MarketWord = {text: string; x: number; y: number; w: number; h: number};

export type BookRow = {
  /** The ratio as the game shows it, in the fields' order: "I want" : "I have". */
  want: number;
  have: number;
  stock: number | null;
  /** The game's last row ("< 1 : 180"): everything at that ratio or worse, summed. */
  worse: boolean;
  text: string;
};

export type MarketBook = {available: BookRow[]; competing: BookRow[]};

/** Left edge of the Stock column when its header is not read (client heights from the exchange). */
export const STOCK_COLUMN_X = 0.38;
const HEADER = /^(available|competing|trades?|ratio|stock)$/i;
const digits = (text: string) => text.replace(/[Oo]/g, '0').replace(/[lI|!]/g, '1').replace(/[Ss](?=\d|$)/g, '5').replace(/(?<=\d)[Bb]|[Bb](?=\d)/g, '8');

/**
 * "1 : 119", "<1:180", "1 119" (colon lost), "2.5 : 1", "1,250 : 3" → the two sides; null when it is not
 * a ratio. A dot is a decimal point between digits ("2.5") and a lost colon only when it stands alone.
 */
export function parseRatio(raw: string): {want: number; have: number; worse: boolean} | null {
  let text = raw.trim();
  const worse = /^[<>‹›«»≤≥]/.test(text);
  text = digits(text.replace(/^[<>‹›«»≤≥(\s]+/, '').replace(/[)\s]+$/, '')).replace(/[;：¦]/g, ':');
  if (!text.includes(':')) text = text.replace(/(\d)\s+[.,]\s*(\d)|(\d)\s*[.,]\s+(\d)/, (_, a, b, c, d) => `${a ?? c}:${b ?? d}`);
  const number = (part: string) => {
    // "1,250" is a thousands group, "2,5" a decimal comma.
    const clean = part.replace(/\s/g, '').replace(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    return /^\d{1,9}(?:\.\d{1,4})?$/.test(clean) ? Number(clean) : NaN;
  };
  let left: number;
  let right: number;
  if (text.includes(':')) {
    const [a, ...rest] = text.split(':');
    left = number(a);
    right = number(rest.join(''));
  } else {
    const parts = text.split(/\s+/).filter(Boolean);
    if (parts.length < 2) return null;
    left = number(parts[0]);
    right = number(parts.slice(1).join(''));
  }
  return left > 0 && right > 0 ? {want: left, have: right, worse} : null;
}

/**
 * Rows of "Available trades" and "Competing trades" from the words read while Alt is held. Words are
 * put into rows by height and into the Ratio or Stock column by position, so a row the OCR joined
 * across columns ("1 : 119 2") or split apart still reads right.
 */
export function parseMarketWords(words: readonly MarketWord[]): MarketBook {
  const centreY = (word: MarketWord) => word.y + word.h / 2;
  const competing = words.find(word => /^compet/i.test(word.text));
  const ratioHeaders = words.filter(word => /^ratio$/i.test(word.text)).sort((a, b) => a.y - b.y);
  const split = competing ? competing.y : ratioHeaders.length > 1 ? ratioHeaders[1].y - ratioHeaders[1].h : Infinity;
  const stockHeader = words.find(word => /^stock$/i.test(word.text));
  const column = stockHeader ? stockHeader.x - stockHeader.h * 0.4 : STOCK_COLUMN_X;
  const firstHeader = ratioHeaders[0] ?? words.find(word => /^availab/i.test(word.text));
  const data = words
    .filter(word => word.text.trim() && !HEADER.test(word.text.replace(/[^a-z]/gi, '')))
    .filter(word => !firstHeader || centreY(word) > firstHeader.y + firstHeader.h)
    .sort((a, b) => centreY(a) - centreY(b));
  const heights = data.map(word => word.h).sort((a, b) => a - b);
  const tolerance = Math.max(0.004, (heights[Math.floor(heights.length / 2)] ?? 0.012) * 0.55);
  const rows: MarketWord[][] = [];
  for (const word of data) {
    const row = rows.at(-1);
    if (row && Math.abs(centreY(word) - centreY(row[0])) <= tolerance) row.push(word);
    else rows.push([word]);
  }
  const book: MarketBook = {available: [], competing: []};
  for (const row of rows) {
    const sorted = [...row].sort((a, b) => a.x - b.x);
    const ratioText = sorted.filter(word => word.x + word.w / 2 < column).map(word => word.text).join(' ');
    const stockText = sorted.filter(word => word.x + word.w / 2 >= column).map(word => word.text).join(' ');
    const ratio = parseRatio(ratioText);
    if (!ratio) continue;
    const stock = Number(digits(stockText).replace(/[^\d]/g, '')) || null;
    const entry: BookRow = {...ratio, stock, text: `${ratioText}  ${stockText}`.trim()};
    (centreY(row[0]) > split ? book.competing : book.available).push(entry);
  }
  return book;
}

/**
 * Several OCR passes of the same tables (different contrast, a second capture): the pass with the most
 * rows wins per table, so one pass that lost a row or a column does not spoil the read.
 */
export function bestMarketBook(passes: readonly (readonly MarketWord[])[]): MarketBook {
  const books = passes.filter(words => words.length).map(parseMarketWords);
  const withStock = (list: BookRow[]) => list.filter(row => row.stock !== null).length;
  const pick = (side: keyof MarketBook) => books.reduce<BookRow[]>((best, book) => {
    const rows = book[side];
    return rows.length > best.length || (rows.length === best.length && withStock(rows) > withStock(best)) ? rows : best;
  }, []);
  return {available: pick('available'), competing: pick('competing')};
}

/** Which settlement currency an item name read on screen is, if any. */
export function currencyOfName(name: string | null | undefined): VsCurrency | null {
  const clean = (name ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/(greater|perfect|lesser)/.test(clean)) return null;
  if (/(^| )chaos orb$/.test(clean)) return 'chaos';
  if (/(^| )divine orb$/.test(clean)) return 'divine';
  if (/(^| )exalted orb$/.test(clean)) return 'exalted';
  return null;
}

/** Fallback value order when no market rates are known: one Divine > one Chaos > one Exalted. */
const CURRENCY_RANK: Record<VsCurrency, number> = {divine: 3, chaos: 2, exalted: 1};

export type MarketPricing = {
  /** The side whose price is shown: the item, or the dearer currency when both sides are currency. */
  itemSide: 'want' | 'have';
  itemName: string | null;
  /** What the price is counted in: the other side. */
  unitName: string | null;
  unitCurrency: VsCurrency | null;
};

/**
 * Which side to price and in what. One currency side → the other side is the item. Two currencies
 * (Divine ↔ Chaos) → the dearer one is priced in the cheaper one, so swapping the fields in game still
 * reads "Divine = 120 Chaos" and never "Chaos = 0.008 Divine". No currency → the "I want" item in "I have".
 */
export function marketPricing(wantName: string | null | undefined, haveName: string | null | undefined, rates?: VsRates): MarketPricing {
  const wantCur = currencyOfName(wantName);
  const haveCur = currencyOfName(haveName);
  let itemSide: 'want' | 'have';
  if (wantCur && haveCur) {
    const worth = (currency: VsCurrency) => (rates ? inDivine(1, currency, rates) : null) ?? CURRENCY_RANK[currency] / 1000;
    itemSide = worth(wantCur) >= worth(haveCur) ? 'want' : 'have';
  } else {
    itemSide = wantCur ? 'have' : 'want';
  }
  return itemSide === 'want'
    ? {itemSide, itemName: wantName ?? null, unitName: haveName ?? null, unitCurrency: haveCur}
    : {itemSide, itemName: haveName ?? null, unitName: wantName ?? null, unitCurrency: wantCur};
}

/**
 * A price as people say it: "4" when one item costs 4 or more of the unit, "25 for 1" when one unit buys
 * 25 items (instead of 0.04). `perUnit` is true in the second case.
 */
export function priceDisplay(price: number): {value: number; perUnit: boolean} {
  if (!(price > 0)) return {value: 0, perUnit: false};
  if (price >= 1) return {value: price, perUnit: false};
  const inverse = 1 / price;
  return {value: Math.round(inverse * 100) / 100, perUnit: true};
}

export type BookQuote = {price: number; stock: number | null; worse: boolean};
export type BookPrices = {
  /** Prices you can buy the item at now (people selling it), cheapest first. */
  asks: BookQuote[];
  /** Prices you can sell the item at now (people buying it), highest first. */
  bids: BookQuote[];
  bestAsk: number | null;
  bestBid: number | null;
  spreadPct: number | null;
};

/**
 * Turns the tables into item prices in the currency side. With the item in "I want", Available trades
 * are people selling it and Competing trades are other buyers; with the item in "I have" it is the
 * other way round. One read shows both sides of the market.
 */
export function bookPrices(book: MarketBook, itemSide: 'want' | 'have'): BookPrices {
  const price = (row: BookRow) => (itemSide === 'want' ? row.have / row.want : row.want / row.have);
  const quote = (row: BookRow): BookQuote => ({price: price(row), stock: row.stock, worse: row.worse});
  const sellers = itemSide === 'want' ? book.available : book.competing;
  const buyers = itemSide === 'want' ? book.competing : book.available;
  const asks = sellers.map(quote).sort((a, b) => Number(a.worse) - Number(b.worse) || a.price - b.price);
  const bids = buyers.map(quote).sort((a, b) => Number(a.worse) - Number(b.worse) || b.price - a.price);
  const bestAsk = asks.find(row => !row.worse)?.price ?? null;
  const bestBid = bids.find(row => !row.worse)?.price ?? null;
  return {asks, bids, bestAsk, bestBid, spreadPct: bestAsk && bestBid ? Math.round((bestAsk / bestBid - 1) * 1000) / 10 : null};
}

/** One price step on the exchange for an item worth `price`, for getting ahead of the best order. */
export function priceStep(price: number): number {
  return price >= 50 ? 1 : price >= 5 ? 0.1 : price >= 0.5 ? 0.01 : 0.001;
}

/**
 * The flip the book allows: a buy order one step above the best buyer and a sell order one step under
 * the cheapest seller. Null without both sides; `profitEach` ≤ 0 means the spread is too thin.
 */
export function bookFlip(prices: BookPrices): {buy: number; sell: number; profitEach: number; marginPct: number} | null {
  if (prices.bestAsk === null || prices.bestBid === null) return null;
  const step = priceStep(prices.bestBid);
  const buy = Number((Math.round((prices.bestBid + step) / step) * step).toFixed(3));
  const sell = Number((Math.round((prices.bestAsk - step) / step) * step).toFixed(3));
  return {buy, sell, profitEach: Number((sell - buy).toFixed(3)), marginPct: Math.round((sell / buy - 1) * 1000) / 10};
}
