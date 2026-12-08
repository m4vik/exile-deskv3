/**
 * Flip ideas from the GGG exchange archive: hourly volumes of one item against one settlement currency.
 * The archive has no order book, only what traded each hour, so ideas are of two kinds:
 * - short (today): the hourly price swings between a low and a high band with enough trades every
 *   hour, so a buy order near the low and a sell order near the high both fill within a day;
 * - long (days): a steady move over the week (rising: buy and hold; falling: sell, don't hold), or a
 *   dip below a rising week's average.
 * Pure; the server feeds it rows from SQLite and the panel renders the result.
 */
export type HourPoint = {hour: number; units: number; amount: number};
export type ItemSeries = {item: string; points: HourPoint[]};

export type ShortIdea = {
  item: string;
  buyAt: number;
  sellAt: number;
  now: number;
  marginPct: number;
  profitEach: number;
  unitsPerDay: number;
  turnoverPerDay: number;
  activeHours: number;
  signal: 'buy' | 'sell' | 'wait';
};

export type LongIdea = {
  item: string;
  now: number;
  weekAvg: number;
  changePct: number;
  /** How straight the move is, 0..1 (R² of log price over the days). */
  steadiness: number;
  low: number;
  high: number;
  unitsPerDay: number;
  days: number;
  kind: 'rising' | 'dip' | 'falling';
};

export type FlipIdeas = {league: string; quote: string; latest: number; short: ShortIdea[]; long: LongIdea[]; /** Days of the last week with any trades in the archive. */ days: number};

/** Days of the last week that have trades in the archive. */
export function archiveDays(series: readonly ItemSeries[], latest: number): number {
  const days = new Set<number>();
  for (const {points} of series) for (const point of points) if (point.hour > latest - 7 * DAY) days.add(Math.floor((latest - point.hour) / DAY));
  return days.size;
}

const DAY = 86_400;
const round = (value: number) => (value >= 100 ? Math.round(value * 10) / 10 : value >= 1 ? Math.round(value * 100) / 100 : Math.round(value * 10_000) / 10_000);

/** Price below which `share` of the units traded (prices weighted by units). */
export function weightedPercentile(prices: readonly {price: number; units: number}[], share: number): number {
  const sorted = [...prices].sort((a, b) => a.price - b.price);
  const total = sorted.reduce((sum, row) => sum + row.units, 0);
  let seen = 0;
  for (const row of sorted) {
    seen += row.units;
    if (seen >= total * share) return row.price;
  }
  return sorted.at(-1)?.price ?? 0;
}

const clean = (points: readonly HourPoint[]) =>
  points.filter(point => point.units > 0 && point.amount > 0 && Number.isFinite(point.units) && Number.isFinite(point.amount));

/** Swing trades inside the last 24 hours, best first. */
export function rankShortIdeas(series: readonly ItemSeries[], latest: number, options: {minUnits?: number; minHours?: number; minMarginPct?: number; maxMarginPct?: number; minCrossings?: number; limit?: number} = {}): ShortIdea[] {
  const {minUnits = 10, minHours = 10, minMarginPct = 3, maxMarginPct = 80, minCrossings = 4, limit = 15} = options;
  const ideas: (ShortIdea & {score: number})[] = [];
  for (const {item, points} of series) {
    const day = clean(points).filter(point => point.hour > latest - DAY && point.hour <= latest).sort((a, b) => a.hour - b.hour);
    const units = day.reduce((sum, point) => sum + point.units, 0);
    const turnover = day.reduce((sum, point) => sum + point.amount, 0);
    if (day.length < minHours || units < minUnits) continue;
    const prices = day.map(point => ({price: point.amount / point.units, units: point.units}));
    const low = weightedPercentile(prices, 0.2);
    const high = weightedPercentile(prices, 0.8);
    const marginPct = (high / low - 1) * 100;
    if (!(low > 0) || marginPct < minMarginPct || marginPct > maxMarginPct) continue;
    // A swing goes back and forth: the price crosses its middle several times. A jump from one level to
    // another (a repricing) also has a wide band, but buying "low" there means buying before the jump.
    const middle = (low + high) / 2;
    let crossings = 0;
    let side = 0;
    for (const {price} of prices) {
      const now = price > middle * 1.01 ? 1 : price < middle * 0.99 ? -1 : 0;
      if (now && side && now !== side) crossings++;
      if (now) side = now;
    }
    const vwap = (list: HourPoint[]) => list.reduce((sum, point) => sum + point.amount, 0) / list.reduce((sum, point) => sum + point.units, 0);
    const third = Math.max(1, Math.floor(day.length / 3));
    const driftPct = Math.abs(vwap(day.slice(-third)) / vwap(day.slice(0, third)) - 1) * 100;
    if (crossings < minCrossings || driftPct > marginPct / 2) continue;
    const last = day.at(-1)!;
    const now = last.amount / last.units;
    const signal = now <= low * 1.03 ? 'buy' : now >= high * 0.97 ? 'sell' : 'wait';
    ideas.push({
      item, buyAt: round(low), sellAt: round(high), now: round(now), marginPct: Math.round(marginPct * 10) / 10,
      profitEach: round(high - low), unitsPerDay: Math.round(units), turnoverPerDay: round(turnover), activeHours: day.length, signal,
      // A wide band is worth little if it barely trades: weigh by turnover and by how many hours it traded.
      score: marginPct * Math.log1p(turnover) * Math.min(1, day.length / 20),
    });
  }
  return ideas.sort((a, b) => b.score - a.score).slice(0, limit).map(({score: _, ...idea}) => idea);
}

/** R² of a least-squares line through the points. */
function steadiness(xs: readonly number[], ys: readonly number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
}

/** Week-long moves and dips, best first. */
export function rankLongIdeas(series: readonly ItemSeries[], latest: number, options: {minDays?: number; minUnitsPerDay?: number; minChangePct?: number; limit?: number} = {}): LongIdea[] {
  const {minDays = 5, minUnitsPerDay = 5, minChangePct = 8, limit = 15} = options;
  const ideas: (LongIdea & {score: number})[] = [];
  for (const {item, points} of series) {
    const week = clean(points).filter(point => point.hour > latest - 7 * DAY && point.hour <= latest);
    // Day 0 is the latest 24 hours, day 6 the oldest.
    const days = new Map<number, {units: number; amount: number}>();
    for (const point of week) {
      const index = Math.floor((latest - point.hour) / DAY);
      const slot = days.get(index) ?? {units: 0, amount: 0};
      slot.units += point.units;
      slot.amount += point.amount;
      days.set(index, slot);
    }
    if (days.size < minDays) continue;
    const units = [...days.values()].reduce((sum, day) => sum + day.units, 0);
    if (units / days.size < minUnitsPerDay) continue;
    const ordered = [...days.entries()].sort((a, b) => b[0] - a[0]);
    const prices = ordered.map(([, day]) => day.amount / day.units);
    const first = prices.slice(0, 2);
    const lastTwo = prices.slice(-2);
    const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    const changePct = (avg(lastTwo) / avg(first) - 1) * 100;
    const fit = steadiness(ordered.map(([index]) => -index), prices.map(Math.log));
    const weekAvg = [...days.values()].reduce((sum, day) => sum + day.amount, 0) / units;
    const recent = week.filter(point => point.hour > latest - 6 * 3600);
    const recentUnits = recent.reduce((sum, point) => sum + point.units, 0);
    const now = recentUnits > 0 ? recent.reduce((sum, point) => sum + point.amount, 0) / recentUnits : prices.at(-1)!;
    let kind: LongIdea['kind'] | null = null;
    if (changePct >= minChangePct && fit >= 0.5) kind = now <= weekAvg * 0.95 ? 'dip' : 'rising';
    else if (changePct <= -minChangePct && fit >= 0.5) kind = 'falling';
    else if (changePct > 0 && now <= weekAvg * 0.9) kind = 'dip';
    if (!kind) continue;
    ideas.push({
      item, now: round(now), weekAvg: round(weekAvg), changePct: Math.round(changePct * 10) / 10, steadiness: Math.round(fit * 100) / 100,
      low: round(Math.min(...prices)), high: round(Math.max(...prices)), unitsPerDay: Math.round(units / days.size), days: days.size, kind,
      score: Math.abs(changePct) * Math.max(fit, 0.3) * Math.log1p(units / days.size),
    });
  }
  return ideas.sort((a, b) => b.score - a.score).slice(0, limit).map(({score: _, ...idea}) => idea);
}
