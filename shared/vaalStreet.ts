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
 * The smallest whole-number lot (items, currency) whose ratio is the price within half a percent (the
 * closest one when none is), repeated to about `quantity` items: the exchange only takes whole numbers,
 * so 25 items for 1 Chaos is a price of 0.04 that a single item can never have.
 */
export function wholeOrder(price: number, quantity: number): {items: number; currency: number} | null {
  if (!(price > 0 && quantity > 0) || !Number.isFinite(price)) return null;
  let best: {items: number; currency: number; miss: number} | null = null;
  for (let items = 1; items <= 5000; items++) {
    const currency = Math.round(price * items);
    if (currency < 1) continue;
    const miss = Math.abs(currency / items - price) / price;
    if (!best || miss < best.miss - 1e-12) best = {items, currency, miss};
    if (miss <= 0.005) break;
  }
  if (!best) return null;
  const lots = Math.max(1, Math.round(quantity / best.items));
  return {items: best.items * lots, currency: best.currency * lots};
}

/**
 * Buy about `quantity` items at `buyPrice` currency each and sell them at `sellPrice`: profit and the two
 * orders to post, in whole lots (see `wholeOrder`). Null when a number is missing.
 */
export function flipPlan(buyPrice: number, sellPrice: number, quantity: number): FlipPlan | null {
  const qty = Math.floor(quantity);
  if (!(buyPrice > 0 && sellPrice > 0 && qty > 0)) return null;
  const buy = wholeOrder(buyPrice, qty);
  if (!buy) return null;
  const sell = wholeOrder(sellPrice, buy.items);
  if (!sell) return null;
  const paid = buy.currency / buy.items;
  const got = sell.currency / sell.items;
  const items = Math.min(buy.items, sell.items);
  return {
    profitEach: Number((got - paid).toFixed(4)),
    profitTotal: round2((got - paid) * items),
    roiPct: Math.round((got / paid - 1) * 1000) / 10,
    buy: {want: buy.items, have: buy.currency, unitPrice: paid},
    sell: {want: sell.currency, have: sell.items, unitPrice: got},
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

/** One way to read a row's ratio, with how far it strays from what the OCR saw (0 = read as is). */
export type RatioReading = {
  want: number;
  have: number;
  cost: number;
  /** The side taken as the game's 1 because the OCR lost it. */
  assumed?: 'want' | 'have';
};

const WORSE_MARK = /^\s*[<>‹›«»≤≥]/;

/**
 * Every plausible reading of a ratio cell as OCR returned it. Windows OCR mixes up the game's decimal
 * point and the colon ("6.25" → "6:25"), drops the point ("5.30" → "530"), drops the colon or the thin
 * "1" after it ("6.90 : 1" → "6.90"). The game always shows one side as 1 and decimals with two
 * places, so readings that fit that cost less; the order of the rows picks among the rest.
 */
export function ratioReadings(raw: string): RatioReading[] {
  const text = digits(raw.replace(/^[\s<>‹›«»≤≥(]+/, '').replace(/[)\s]+$/, ''));
  // Digit groups and what stands between them: a colon, a dot or comma, or only spaces.
  type Sep = {kind: ':' | '.' | ',' | ' '; spaced: boolean};
  const groups: string[] = [];
  const seps: Sep[] = [];
  let sep: Sep | null = null;
  for (const token of text.match(/\d+|[:;：¦.,·]|\s+|[^\d\s]/g) ?? []) {
    if (/^\d/.test(token)) {
      if (groups.length) seps.push(sep ?? {kind: ' ', spaced: false});
      groups.push(token);
      sep = null;
    } else if (groups.length) {
      const kind = /[:;：¦]/.test(token) ? ':' : token === '.' || token === '·' ? '.' : token === ',' ? ',' : ' ';
      if (!sep) sep = {kind, spaced: kind === ' '};
      else if (kind === ' ') sep.spaced = true;
      else if (sep.kind === ' ' || kind === ':') sep.kind = kind;
    }
  }
  if (!groups.length || groups.length > 4 || groups.some(group => group.length > 7)) return [];
  // The numbers groups[a..b) can make, each with its cost.
  const side = (a: number, b: number): {value: number; cost: number}[] => {
    if (b - a === 1) {
      const group = groups[a];
      const out = [{value: Number(group), cost: 0}];
      // A point the OCR lost: "530" → 5.30, "690" → 6.90.
      if (group.length >= 3 && !/^0/.test(group)) out.push({value: Number(group) / 100, cost: 1});
      return out.filter(option => option.value > 0);
    }
    if (b - a === 2) {
      const [whole, part] = [groups[a], groups[a + 1]];
      const {kind, spaced} = seps[a];
      if (kind === ',' && part.length === 3 && !spaced) return [{value: Number(whole + part), cost: 0}];
      if (part.length > 2 || /^0\d/.test(whole)) return [];
      const joint = kind === '.' ? 0 : kind === ',' ? 0.2 : kind === ':' ? 0.5 : 0.9;
      const value = Number(`${whole}.${part}`);
      return value > 0 ? [{value, cost: joint + (spaced ? 0.6 : 0) + (part.length === 1 ? 0.5 : 0)}] : [];
    }
    return [];
  };
  const out: RatioReading[] = [];
  const add = (want: number, have: number, cost: number, assumed?: 'want' | 'have') => {
    if (!(want > 0 && have > 0)) return;
    out.push({want, have, cost: cost + (want === 1 || have === 1 ? 0 : 1.2), ...(assumed ? {assumed} : {})});
  };
  // The colon between two of the groups.
  for (let k = 0; k < seps.length; k++) {
    const {kind, spaced} = seps[k];
    const colon = kind === ':' ? (spaced ? 0 : 0.3) : kind === ' ' ? 0.5 : spaced ? 0.6 : 1.5;
    for (const left of side(0, k + 1)) for (const right of side(k + 1, groups.length)) add(left.value, right.value, colon + left.cost + right.cost);
  }
  // The colon and one side lost: the missing side is the game's 1.
  for (const only of side(0, groups.length)) {
    add(only.value, 1, 0.8 + only.cost, 'have');
    add(1, only.value, 0.85 + only.cost, 'want');
  }
  const best = new Map<string, RatioReading>();
  for (const reading of out) {
    const key = `${reading.want}:${reading.have}`;
    if (!best.has(key) || best.get(key)!.cost > reading.cost) best.set(key, reading);
  }
  return [...best.values()].sort((a, b) => a.cost - b.cost);
}

/** Cost of leaving a row out of the book: a row no reading fits between its neighbours. */
const DROP_COST = 2.5;

/**
 * One reading per row (or none: the row is left out) at the least total cost, with want / have never
 * going down along the rows.
 */
export function chooseReadings(rows: readonly (readonly RatioReading[])[]): {chosen: (RatioReading | null)[]; cost: number} {
  const n = rows.length;
  const drop: number[] = rows.map(readings => (readings.length ? DROP_COST : 0));
  const dropBetween = (from: number, to: number) => drop.slice(from, to).reduce((sum, cost) => sum + cost, 0);
  const value = (reading: RatioReading) => reading.want / reading.have;
  // best[i][j]: least cost with row i on reading j as the last row kept so far.
  const best: {cost: number; from: [number, number] | null}[][] = rows.map(readings => readings.map(() => ({cost: Infinity, from: null})));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < rows[i].length; j++) {
      const reading = rows[i][j];
      let cost = dropBetween(0, i);
      let from: [number, number] | null = null;
      for (let p = 0; p < i; p++) {
        for (let q = 0; q < rows[p].length; q++) {
          if (value(rows[p][q]) > value(reading) * (1 + 1e-9)) continue;
          const total = best[p][q].cost + dropBetween(p + 1, i);
          if (total < cost) {
            cost = total;
            from = [p, q];
          }
        }
      }
      best[i][j] = {cost: cost + reading.cost, from};
    }
  }
  let end: [number, number] | null = null;
  let least = dropBetween(0, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < rows[i].length; j++) {
      const total = best[i][j].cost + dropBetween(i + 1, n);
      if (total < least) {
        least = total;
        end = [i, j];
      }
    }
  }
  const chosen: (RatioReading | null)[] = new Array(n).fill(null);
  for (let at: [number, number] | null = end; at; at = best[at[0]][at[1]].from) chosen[at[0]] = rows[at[0]][at[1]];
  return {chosen, cost: least};
}

type RowRead = {y: number; texts: string[]; readings: RatioReading[]; stock: number | null; marked: boolean};

/** A line of the tables as the grid reader (Rust) found it: see `src-tauri/src/market_grid.rs`. */
export type GridRow = {
  y0: number;
  y1: number;
  kind: 'title' | 'header' | 'row';
  table: 'available' | 'competing' | null;
  /** "6.90:1", surest first; without a colon only one side was seen. */
  ratios: string[];
  stock: number | null;
  worse: boolean;
  /** Colon seen as two dots and every digit group read with the right number of digits. */
  sure: boolean;
  text: string;
  marks: {kind: string; x0: number; y0: number; x1: number; y1: number}[];
};
export type GridRead = {
  width: number;
  height: number;
  /** The line between the Ratio and Stock columns, in capture pixels. */
  split: number;
  splitFound: boolean;
  digitHeight: number;
  rows: GridRow[];
  /** The capture as a PNG data URL (for drawing the grid over it). */
  image?: string | null;
  millis: number;
};

/** A grid row's readings: the reader's own (a sure one costs nothing), then what the OCR slips allow. */
export function gridReadings(row: GridRow): RatioReading[] {
  const best = new Map<string, RatioReading>();
  row.ratios.forEach((text, index) => {
    for (const reading of ratioReadings(text)) {
      const cost = Math.max(0, reading.cost + index * 0.4 + (row.sure && index === 0 ? -0.3 : 0.3));
      const key = `${reading.want}:${reading.have}`;
      if (!best.has(key) || best.get(key)!.cost > cost) best.set(key, {...reading, cost});
    }
  });
  return [...best.values()].sort((a, b) => a.cost - b.cost);
}

/**
 * The order book from the grid reader. The tables come from the titles it found; the order of the rows
 * still picks among the readings of an unsure row, and a row no reading fits is left out (`dropped`).
 */
export function bookFromGrid(grid: GridRead): MarketBook & {dropped: number} {
  const lines = grid.rows.filter(row => row.kind === 'row');
  const rows: RowRead[] = lines.map(row => ({y: row.y0, texts: [`${row.ratios[0] ?? ''} | ${row.stock ?? ''}`], readings: gridReadings(row), stock: row.stock, marked: row.worse}));
  const known = lines.length > 0 && lines.every(row => row.table);
  const count = known ? lines.filter(row => row.table === 'available').length : null;
  return bookOfRows(rows, count);
}

/**
 * Rows of "Available trades" and "Competing trades" from one or more OCR passes of the tables (Alt
 * held): the whole tables at a few contrasts, and the Ratio and Stock columns on their own. Words of all
 * passes are put into rows by height and into the Ratio or Stock column by position. Each row keeps
 * every reading its passes allow; then one reading per row is chosen so the book makes sense: Available
 * trades run from the best ratio down, Competing trades up from there, and the two never cross. A row
 * that no reading fits is left out (`dropped`).
 */
export function readMarketBook(passes: readonly (readonly MarketWord[])[]): MarketBook & {dropped: number} {
  const all = passes.flat();
  const centreY = (word: MarketWord) => word.y + word.h / 2;
  const letters = (word: MarketWord) => word.text.replace(/[^a-z]/gi, '');
  const stockHeader = all.find(word => /^stock$/i.test(letters(word)));
  const column = stockHeader ? stockHeader.x - stockHeader.h * 0.4 : STOCK_COLUMN_X;
  const ratioHeader = all.filter(word => /^ra?ti?o$/i.test(letters(word)) && !/\d/.test(word.text)).sort((a, b) => a.y - b.y)[0];
  const data = all.filter(word => word.text.trim() && !(HEADER.test(letters(word)) && !/\d/.test(word.text)));
  const heights = data.map(word => word.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] ?? 0.012;
  const tolerance = Math.max(0.004, median * 0.55);
  // Rows: words of every pass by height (a running centre, so passes a pixel apart still meet).
  const clusters: {y: number; words: MarketWord[][]}[] = [];
  passes.forEach((words, pass) => {
    for (const word of words) {
      if (!data.includes(word)) continue;
      const y = centreY(word);
      if (ratioHeader && y < ratioHeader.y + ratioHeader.h) continue;
      let row = clusters.find(cluster => Math.abs(cluster.y - y) <= tolerance);
      if (!row) clusters.push(row = {y, words: passes.map(() => [])});
      row.words[pass].push(word);
      const count = row.words.flat().length;
      row.y += (y - row.y) / count;
    }
  });
  clusters.sort((a, b) => a.y - b.y);
  const rows: RowRead[] = [];
  for (const cluster of clusters) {
    if (!cluster.words.flat().some(word => /\d/.test(digits(word.text)))) continue;
    const votes = new Map<string, {reading: RatioReading; passes: number}>();
    const stocks = new Map<string, number>();
    const texts: string[] = [];
    let marked = false;
    for (const words of cluster.words) {
      if (!words.length) continue;
      const sorted = [...words].sort((a, b) => a.x - b.x);
      const ratioText = sorted.filter(word => word.x + word.w / 2 < column).map(word => word.text).join(' ');
      const stockText = sorted.filter(word => word.x + word.w / 2 >= column).map(word => word.text).join(' ');
      texts.push(`${ratioText} | ${stockText}`.trim());
      if (WORSE_MARK.test(ratioText)) marked = true;
      for (const reading of ratioReadings(ratioText)) {
        const key = `${reading.want}:${reading.have}`;
        const seen = votes.get(key);
        if (!seen) votes.set(key, {reading, passes: 1});
        else votes.set(key, {reading: reading.cost < seen.reading.cost ? reading : seen.reading, passes: seen.passes + 1});
      }
      const stock = digits(stockText).replace(/[^\d]/g, '');
      if (stock && stock.length <= 9) stocks.set(stock, (stocks.get(stock) ?? 0) + 1);
    }
    // Passes that agree make a reading surer.
    const readings = [...votes.values()].map(({reading, passes: agree}) => ({...reading, cost: reading.cost - Math.min(1.2, 0.4 * (agree - 1))}));
    const stock = [...stocks.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0];
    rows.push({y: cluster.y, texts, readings, stock: stock ? Number(stock) : null, marked});
  }
  const banner = all.filter(word => /^c\W*o\W*m/i.test(word.text) && !/\d/.test(word.text)).map(centreY).sort((a, b) => a - b)[0];
  return bookOfRows(rows, banner !== undefined ? rows.filter(row => row.y < banner).length : null);
}

/**
 * Rows top to bottom → the two tables: one reading per row so the book makes sense. `availableCount` is
 * how many of the first rows are Available trades when that is known (the Competing title was seen);
 * otherwise the split that makes the best book wins, with a small lean towards the widest gap.
 */
function bookOfRows(rows: RowRead[], availableCount: number | null): MarketBook & {dropped: number} {
  // A row read without its "1": put the 1 on the side the other rows have it.
  const sides = rows.flatMap(row => row.readings.filter(reading => !reading.assumed && reading.cost <= 0.5).slice(0, 1))
    .map(reading => (reading.have === 1 ? 'have' : reading.want === 1 ? 'want' : null));
  const oneOn = sides.filter(side => side === 'want').length > sides.filter(side => side === 'have').length ? 'want' : 'have';
  for (const row of rows) row.readings = row.readings.map(reading => (reading.assumed && reading.assumed !== oneOn ? {...reading, cost: reading.cost + 0.4} : reading));
  // want / have runs up through Available reversed, then Competing: pick readings along that order.
  const solve = (count: number) => {
    const sequence = [...rows.slice(0, count)].reverse().concat(rows.slice(count));
    return {count, sequence, ...chooseReadings(sequence.map(row => row.readings))};
  };
  let solved: ReturnType<typeof solve>;
  if (availableCount !== null) solved = solve(Math.min(availableCount, rows.length));
  else {
    const gaps = rows.slice(1).map((row, i) => row.y - rows[i].y);
    const widest = gaps.length ? gaps.indexOf(Math.max(...gaps)) + 1 : -1;
    solved = solve(rows.length);
    let least = solved.cost + 0.5;
    for (let count = 0; count < rows.length; count++) {
      const option = solve(count);
      const cost = option.cost + (count === widest ? 0 : 0.5);
      if (cost < least) {
        least = cost;
        solved = option;
      }
    }
  }
  const available = rows.slice(0, solved.count);
  const competing = rows.slice(solved.count);
  const {sequence, chosen} = solved;
  const pickOf = new Map(sequence.map((row, i) => [row, chosen[i]]));
  let dropped = 0;
  const build = (list: RowRead[]): BookRow[] => {
    const kept = list.flatMap(row => {
      const reading = pickOf.get(row);
      if (!reading) {
        if (row.readings.length || row.stock !== null) dropped++;
        return [];
      }
      return [{row, reading}];
    });
    return kept.map(({row, reading}, index) => {
      const last = index === kept.length - 1;
      const previous = kept[index - 1]?.reading;
      // The game's last row sums everything at that ratio or worse; it repeats the row above's ratio.
      const same = !!previous && Math.abs(previous.want / previous.have - reading.want / reading.have) < 1e-9;
      return {want: reading.want, have: reading.have, stock: row.stock, worse: last && (row.marked || same), text: row.texts[0] ?? ''};
    });
  };
  return {available: build(available), competing: build(competing), dropped};
}

/** Rows of the two tables from the words of one OCR pass. */
export function parseMarketWords(words: readonly MarketWord[]): MarketBook {
  const {available, competing} = readMarketBook([words]);
  return {available, competing};
}

/**
 * Several OCR passes of the same tables (contrasts, the columns on their own, a second capture), read
 * together row by row: see `readMarketBook`.
 */
export function bestMarketBook(passes: readonly (readonly MarketWord[])[]): MarketBook & {dropped: number} {
  return readMarketBook(passes.filter(words => words.length));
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

/** A number as the game writes ratios: whole, or two decimals at most. */
export function ratioNumber(value: number): string {
  if (!(value > 0) || !Number.isFinite(value)) return '—';
  if (value >= 1000) return String(Math.round(value));
  const fixed = value >= 100 ? value.toFixed(1) : value.toFixed(2);
  return fixed.replace(/\.?0+$/, '');
}

/**
 * A price (`unit` per item) as the game writes a ratio, the smaller side as 1: "7.8 : 1" or "1 : 25".
 * `itemFirst` puts the item on the left (item : unit), as the game does with the item in "I want".
 */
export function ratioOfPrice(price: number, itemFirst: boolean): {left: string; right: string; text: string} {
  if (!(price > 0) || !Number.isFinite(price)) return {left: '—', right: '—', text: '—'};
  // unit : item = price : 1
  let [left, right] = itemFirst ? [1, price] : [price, 1];
  if (left < right && left !== 1) [left, right] = [1, right / left];
  else if (right < left && right !== 1) [left, right] = [left / right, 1];
  const text = `${ratioNumber(left)} : ${ratioNumber(right)}`;
  return {left: ratioNumber(left), right: ratioNumber(right), text};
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
  if (prices.bestAsk === null || prices.bestBid === null || !(prices.bestAsk > 0 && prices.bestBid > 0)) return null;
  // Each side steps by its own price's increment, and a sell order never drops to or below zero.
  const up = priceStep(prices.bestBid);
  const down = priceStep(prices.bestAsk);
  const buy = Number((Math.round((prices.bestBid + up) / up) * up).toFixed(4));
  const sell = Number((Math.round((prices.bestAsk - down) / down) * down).toFixed(4));
  if (!(sell > 0)) return null;
  return {buy, sell, profitEach: Number((sell - buy).toFixed(4)), marginPct: Math.round((sell / buy - 1) * 1000) / 10};
}

// ---- Charts ---------------------------------------------------------------------------------------

/** Running Divine balance through the local day of `now`: one point per counted trade, from 0. */
export function dayBalanceSeries(trades: readonly VsTrade[], rates: VsRates, now: number): {at: number; balance: number}[] {
  const day = tradesOfDay(trades, now).sort((a, b) => a.at - b.at);
  const points: {at: number; balance: number}[] = [];
  let balance = 0;
  for (const trade of day) {
    const {balance: delta, counted} = divineBalance([trade], rates);
    if (!counted) continue;
    balance = Math.round((balance + delta) * 100) / 100;
    points.push({at: trade.at, balance});
  }
  return points;
}

/** Divine balance of each of the last `days` local days, oldest first. */
export function dailyBalances(trades: readonly VsTrade[], rates: VsRates, now: number, days = 7): {day: number; balance: number; trades: number}[] {
  const out: {day: number; balance: number; trades: number}[] = [];
  const today = new Date(now);
  for (let back = days - 1; back >= 0; back--) {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back).getTime();
    const list = tradesOfDay(trades, start);
    out.push({day: start, balance: divineBalance(list, rates).balance, trades: list.length});
  }
  return out;
}

/** One Alt+R read of a pair, for its price chart. */
export type QuotePoint = {at: number; item: string; unit: string; bid: number | null; ask: number | null};
export const QUOTE_LIMIT = 2000;

/** The quote log with a new read (a read within a minute of the last one of the pair replaces it). */
export function appendQuote(log: readonly QuotePoint[], point: QuotePoint): QuotePoint[] {
  if (point.bid === null && point.ask === null) return [...log];
  const last = [...log].reverse().find(entry => entry.item === point.item && entry.unit === point.unit);
  const kept = last && point.at - last.at < 60_000 ? log.filter(entry => entry !== last) : log;
  return [...kept, point].slice(-QUOTE_LIMIT);
}
