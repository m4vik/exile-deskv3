export const investmentDay = 86400;
export const investmentDays = [1, 2, 3, 4, 5, 6, 7, 14, 30, 45] as const;
export type InvestmentDay = typeof investmentDays[number];
export const investmentQuotes = {exalted: 'CurrencyAddModToRare', chaos: 'CurrencyRerollRare', divine: 'CurrencyModValues'} as const;
export type InvestmentQuote = keyof typeof investmentQuotes;
/** Minimum turnover in the quote currency for a pick to count as liquid (~100 Exalted). */
export const investmentMinTurnover: Record<InvestmentQuote, number> = {exalted: 100, chaos: 25, divine: 1};

// Confirmed launch times from GGG announcements, expressed in UTC.
const leagueLaunches: Readonly<Record<string, string>> = {
  'Forbidden Rites': '2026-09-04T20:00:00Z',
  'Runes of Aldur': '2026-05-29T20:00:00Z',
};
export function leagueLaunch(league: string) {
  const utc = leagueLaunches[league.replace(/^HC /, '')];
  return utc ? Date.parse(utc) / 1000 : undefined;
}

export const historicalStarts = Object.values(leagueLaunches).map(value => Date.parse(value) / 1000);
export function investmentHistoryHours(start: number) {
  return investmentDays.flatMap(day => [3, 7, 11, 15, 19, 23].map(hour => start + (day - 1) * investmentDay + hour * 3600));
}

/**
 * Download order for the launch checkpoints: newest league first, and three samples for every
 * day before the second three. Ranking needs ≥3 hours per day, so after the first pass every day
 * of every league is usable instead of day 1 being complete and days 2–45 empty.
 */
export function investmentHistoryQueue(starts: readonly number[] = historicalStarts) {
  const newestFirst = [...starts].sort((a, b) => b - a);
  const queue = [[7, 15, 23], [3, 11, 19]].flatMap(hours => newestFirst.flatMap(start =>
    investmentDays.flatMap(day => hours.map(hour => start + (day - 1) * investmentDay + hour * 3600))));
  return [...new Set(queue)];
}

export type MarketServerStatus = {
  latest: number;
  history: {total: number; saved: number; running: boolean; error?: string};
};

export type InvestmentPoint = {day: number; price: number; units: number; turnover: number; hours: number};
export type InvestmentRow = {item: string; points: InvestmentPoint[]};
export type InvestmentTimeline = {
  league: string;
  start: number | null;
  anchor: 'launch' | 'archive';
  days: {day: number; hours: number}[];
  rows: InvestmentRow[];
};

export function projectInvestment(buy: InvestmentPoint, sell: InvestmentPoint, budget: number, maxShare = 1) {
  if (![buy.price, sell.price, buy.units, sell.units, budget, maxShare].every(value => Number.isFinite(value) && value > 0) || maxShare > 1) return null;
  const affordable = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(budget / buy.price));
  const successorCost = (affordable + 1) * buy.price;
  const byBudget = affordable < Number.MAX_SAFE_INTEGER && Number.isFinite(successorCost) && successorCost - budget <= Number.EPSILON * budget
    ? affordable + 1 : affordable;
  const volumeLimit = Math.floor(Math.min(buy.units, sell.units) * maxShare);
  const quantity = Math.min(byBudget, volumeLimit);
  const spent = quantity * buy.price;
  const proceeds = quantity * sell.price;
  if (!Number.isFinite(proceeds)) return null;
  return {
    quantity, spent, proceeds, profit: proceeds - spent,
    buyShare: quantity / buy.units, sellShare: quantity / sell.units,
    limitedByVolume: quantity < byBudget,
  };
}

export function rankInvestments(rows: InvestmentRow[], buyDay: number, sellDay: number, quote: InvestmentQuote) {
  const minTurnover = investmentMinTurnover[quote];
  return rows.flatMap(row => {
    const buy = row.points.find(point => point.day === buyDay);
    const sell = row.points.find(point => point.day === sellDay);
    if (!buy || !sell || Math.min(buy.hours, sell.hours) < 3) return [];
    const gain = sell.price / buy.price - 1;
    const liquidity = Math.min(buy.turnover, sell.turnover);
    const score = Math.log1p(Math.max(0, gain)) * Math.log1p(liquidity);
    return [{...row, buy, sell, gain, liquidity, score, liquid: liquidity >= minTurnover}];
  }).sort((a, b) => Number(b.liquid) - Number(a.liquid) || b.score - a.score || b.gain - a.gain);
}

/** Select after day one closes, then evaluate entry on day two and exit on day seven. */
export function openingLiquidityTrial(report: InvestmentTimeline) {
  if (report.anchor !== "launch") return null;
  const candidates = report.rows.flatMap(row => {
    const first = row.points.find(p => p.day === 1);
    return first && first.hours >= 3 ? [{row,first}] : [];
  });
  candidates.sort((a,b) => b.first.turnover-a.first.turnover || a.row.item.localeCompare(b.row.item));
  const pick = candidates[0];
  if (!pick) return null;
  const buy=pick.row.points.find(p=>p.day===2 && p.hours>=3);
  const sell=pick.row.points.find(p=>p.day===7 && p.hours>=3);
  return {item:pick.row.item,first:pick.first,buy,sell,gain:buy && sell ? sell.price/buy.price-1 : null};
}
