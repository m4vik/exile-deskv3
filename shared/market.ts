export type Pair = {previousBaseVolume?:number|null;previousQuoteVolume?:number|null;previousRate?:number|null;base:string;quote:string;rate:number;baseVolume:number;quoteVolume:number;hour:number};
export type Point = Pair & {received:number};
export type Market = {league:string;source:string;pairs:Pair[];points:Point[];latest:number};
export type MarketLiquidityRow = {item: string; turnover: number; activeHours: number; priorTurnover?: number; priorUnits?: number; priorHours?: number};
export type MarketLiquidity = {league: string; latest: number; snapshotHours: number; rows: MarketLiquidityRow[]};

export const marketHour = 3600;

export function marketDay(points: readonly Point[], latest: number) {
  const first = latest - 23 * marketHour;
  const byHour = new Map<number, Point>();
  for (const point of points) {
    if (point.hour < first || point.hour > latest || !Number.isFinite(point.rate) || point.rate <= 0) continue;
    const previous = byHour.get(point.hour);
    if (!previous || point.baseVolume > previous.baseVolume) byHour.set(point.hour, point);
  }
  const slots = Array.from({length: 24}, (_, index) => {
    const hour = first + index * marketHour;
    return {hour, point: byHour.get(hour)};
  });
  const groups: Point[][] = [];
  let baseVolume = 0;
  let quoteVolume = 0;
  for (let index = 0; index < slots.length; index++) {
    const point = slots[index].point;
    if (!point) continue;
    if (!slots[index - 1]?.point) groups.push([]);
    groups.at(-1)!.push(point);
    baseVolume += point.baseVolume;
    quoteVolume += point.quoteVolume;
  }
  return {slots, groups, baseVolume, average: baseVolume > 0 ? quoteVolume / baseVolume : null};
}

export type MarketTarget = {league: string; base: string; quote: string; buy?: number; sell?: number};

export const sameMarketCurrency = (left: string, right: string) => left === right || left.endsWith('/' + right) || right.endsWith('/' + left);

export function marketPairDirection(pairs: readonly Pair[], base: string, quote: string) {
  const direct = pairs.find(pair => sameMarketCurrency(pair.base, base) && sameMarketCurrency(pair.quote, quote));
  if (direct) return {base: direct.base, quote: direct.quote, reverse: false};
  const reverse = pairs.find(pair => sameMarketCurrency(pair.quote, base) && sameMarketCurrency(pair.base, quote));
  return reverse ? {base: reverse.base, quote: reverse.quote, reverse: true} : {base, quote, reverse: false};
}

export function marketTargetQuote(target: MarketTarget, market: Market) {
  if (market.league !== target.league) return null;
  for (const pair of market.pairs) {
    if (pair.hour !== market.latest || !Number.isFinite(pair.rate) || pair.rate <= 0) continue;
    const reverse = sameMarketCurrency(pair.base, target.quote) && sameMarketCurrency(pair.quote, target.base);
    if (!reverse && !(sameMarketCurrency(pair.base, target.base) && sameMarketCurrency(pair.quote, target.quote))) continue;
    const rate = reverse ? 1 / pair.rate : pair.rate;
    if (!Number.isFinite(rate)) return null;
    const reached = target.buy !== undefined && rate <= target.buy ? 'buy' :
      target.sell !== undefined && rate >= target.sell ? 'sell' : null;
    return {rate, reached, hour: pair.hour};
  }
  return null;
}

export type FlipCandidate = {
  item: string;
  pair: Pair;
  hourlyChangePct: number | null;
  volumeScore: number;
  turnover: number;
  quotePerItem: number;
  day?: MarketLiquidityRow;
};

export function marketWatchSignal(candidate: FlipCandidate, snapshotHours: number) {
  const {priorTurnover = 0, priorUnits = 0, priorHours = 0} = candidate.day ?? {};
  if (snapshotHours < 20 || priorHours < 12 || priorTurnover <= 0 || priorUnits <= 0) return null;
  const reference = priorTurnover / priorUnits;
  const changePct = 100 * (candidate.quotePerItem / reference - 1);
  const turnoverMultiple = candidate.turnover / (priorTurnover / priorHours);
  if (Math.abs(changePct) < 10 || turnoverMultiple < 1.5) return null;
  return {reference, changePct, turnoverMultiple};
}

export function convertAmount(input:string,rate:number){
  if(!/^\d+(?:[.,]\d+)?$/.test(input.trim())||!Number.isFinite(rate)||rate<=0)return null;
  const result=Number(input.trim().replace(',','.'))*rate;
  return Number.isFinite(result)?result:null;
}

export function flip(buy:number,sell:number,quantity:number,cost:number,drop:number,depth:number|null,salePerBuy=1) {
  if (![buy,sell,cost,drop,salePerBuy].every(Number.isFinite) || Math.min(buy,sell,quantity,salePerBuy)<=0 ||
      !Number.isSafeInteger(quantity) || cost<0 || drop<0 || drop>100 ||
      (depth!==null && (!Number.isSafeInteger(depth)||depth<0))) return null;
  const purchase=buy*salePerBuy;
  const expenses=cost*salePerBuy;
  const capital=buy*quantity+cost;
  const capitalInSaleCurrency=purchase*quantity+expenses;
  const breakEven=purchase+expenses/quantity;
  const net=(sell-purchase)*quantity-expenses;
  const stress=(sell*(1-drop/100)-purchase)*quantity-expenses;
  const margin=(sell-breakEven)/sell;
  const roi=net/capitalInSaleCurrency;
  const filled=depth===null?null:Math.min(quantity,depth);
  const cashAfterSale=filled===null?null:sell*filled-capitalInSaleCurrency;
  const profitOnFilled=filled===null?null:net*(filled/quantity);
  if (![net,breakEven,stress,margin,capital,roi,cashAfterSale??0].every(Number.isFinite)) return null;
  return {net,breakEven,margin,stress,capital,roi,filled,cashAfterSale,profitOnFilled,remaining:filled===null?null:quantity-filled};
}

export function affordableFlipQuantity(buy:number,cost:number,budget:number) {
  if (![buy,cost,budget].every(Number.isFinite) || buy<=0 || cost<0 || budget<0) return null;
  if (budget<=cost) return 0;
  const estimate=(budget-cost)/buy;
  if (estimate>=Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
  const quantity=Math.floor(estimate);
  // Decimal input can land just below a whole unit after division. Compare the total at that boundary.
  const total=buy*(quantity+1)+cost;
  return Number.isFinite(total)&&total-budget<=Number.EPSILON*Math.max(total,budget)?quantity+1:quantity;
}

export type FlipCurrency = 'Exalted Orb' | 'Divine Orb' | 'Chaos Orb';

/** Settlement currencies, most valuable first. GGG exchange ids are the last path segment. */
export const FLIP_CURRENCIES: readonly FlipCurrency[] = ['Divine Orb', 'Chaos Orb', 'Exalted Orb'];
export const FLIP_CURRENCY_ID: Record<FlipCurrency, string> = {
  'Exalted Orb': 'CurrencyAddModToRare',
  'Divine Orb': 'CurrencyModValues',
  'Chaos Orb': 'CurrencyRerollRare',
};
const currencyRank = (currency: FlipCurrency) => FLIP_CURRENCIES.indexOf(currency);
const isFlipCurrency = (value: string): value is FlipCurrency => Object.hasOwn(FLIP_CURRENCY_ID, value);

/** The more valuable currency of a pair comes first: rates are quoted as "cheaper per 1 pricier". */
export function orderFlipPair(a: FlipCurrency, b: FlipCurrency): [FlipCurrency, FlipCurrency] {
  return currencyRank(a) <= currencyRank(b) ? [a, b] : [b, a];
}

/** Exalted value of one unit; `rates` is Exalted per Divine (number) or Exalted per Divine / Chaos. */
export type ExaltedRates = number | {divine?: number | null; chaos?: number | null} | undefined;
function exaltedValue(currency: FlipCurrency, rates: ExaltedRates) {
  if (currency === 'Exalted Orb') return 1;
  const table = typeof rates === 'number' ? {divine: rates} : rates ?? {};
  const value = currency === 'Divine Orb' ? table.divine : table.chaos;
  return value && Number.isFinite(value) && value > 0 ? value : null;
}

export function comparableFlipAmount(value: number, from: string, to: FlipCurrency, rates: ExaltedRates) {
  if (!Number.isFinite(value)) return null;
  if (from === to) return value;
  if (!isFlipCurrency(from)) return null;
  const fromEx = exaltedValue(from, rates);
  const toEx = exaltedValue(to, rates);
  if (fromEx === null || toEx === null) return null;
  const result = value * fromEx / toEx;
  return Number.isFinite(result) ? result : null;
}

/**
 * Sale-currency units per buy-currency unit. `cheaperPerPricier` is the rate between the two currencies
 * quoted as units of the cheaper one per 1 of the pricier one (e.g. Exalted per Divine, Chaos per Divine).
 */
export function flipConversion(buy: FlipCurrency, sell: FlipCurrency, cheaperPerPricier: number) {
  if (buy === sell) return 1;
  if (!Number.isFinite(cheaperPerPricier) || cheaperPerPricier <= 0) return null;
  const rate = currencyRank(buy) < currencyRank(sell) ? cheaperPerPricier : 1 / cheaperPerPricier;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Latest executed rate between two settlement currencies, as units of `cheaper` per 1 `pricier`. */
export function currencyPairQuote(pairs: readonly Pair[], pricier: FlipCurrency, cheaper: FlipCurrency) {
  const isPricier = (id: string) => id.split('/').at(-1) === FLIP_CURRENCY_ID[pricier];
  const isCheaper = (id: string) => id.split('/').at(-1) === FLIP_CURRENCY_ID[cheaper];
  let latest: {hour: number; rate: number} | null = null;
  for (const pair of pairs) {
    if (!Number.isFinite(pair.rate) || pair.rate <= 0 || (latest && pair.hour <= latest.hour)) continue;
    if (isPricier(pair.base) && isCheaper(pair.quote)) latest = {hour: pair.hour, rate: pair.rate};
    else if (isCheaper(pair.base) && isPricier(pair.quote) && Number.isFinite(1 / pair.rate)) {
      latest = {hour: pair.hour, rate: 1 / pair.rate};
    }
  }
  return latest;
}

/**
 * Rate between two settlement currencies as units of `cheaper` per 1 `pricier`: the direct pair when it
 * traded, otherwise through Exalted (e.g. Chaos per Divine = Exalted per Divine / Exalted per Chaos).
 */
export function settlementQuote(pairs: readonly Pair[], pricier: FlipCurrency, cheaper: FlipCurrency) {
  if (pricier === 'Chaos Orb' && cheaper === 'Exalted Orb') return chaosQuote(pairs);
  const direct = currencyPairQuote(pairs, pricier, cheaper);
  if (direct || pricier === 'Exalted Orb' || cheaper === 'Exalted Orb') return direct;
  const exPer = (currency: FlipCurrency) => currency === 'Divine Orb' ? divineQuote(pairs) : chaosQuote(pairs);
  const high = exPer(pricier);
  const low = exPer(cheaper);
  if (!high || !low) return null;
  const rate = high.rate / low.rate;
  return Number.isFinite(rate) && rate > 0 ? {hour: Math.min(high.hour, low.hour), rate} : null;
}

export function divineQuote(pairs: readonly Pair[]) {
  return currencyPairQuote(pairs, 'Divine Orb', 'Exalted Orb');
}

/** Exalted per Chaos: direct Chaos/Exalted trades first, otherwise through Divine. */
export function chaosQuote(pairs: readonly Pair[]) {
  const direct = currencyPairQuote(pairs, 'Chaos Orb', 'Exalted Orb');
  const inverse = currencyPairQuote(pairs, 'Exalted Orb', 'Chaos Orb');
  const candidates = [direct, inverse && {hour: inverse.hour, rate: 1 / inverse.rate}]
    .filter((q): q is {hour: number; rate: number} => !!q && Number.isFinite(q.rate) && q.rate > 0);
  if (candidates.length) return candidates.sort((a, b) => b.hour - a.hour)[0];
  const divine = divineQuote(pairs);
  const chaosPerDivine = currencyPairQuote(pairs, 'Divine Orb', 'Chaos Orb');
  if (!divine || !chaosPerDivine) return null;
  return {hour: Math.min(divine.hour, chaosPerDivine.hour), rate: divine.rate / chaosPerDivine.rate};
}

export const MOVER_MIN_UNITS = 5;
export const MOVER_MIN_TURNOVER_EX = 20;

const flipPair = (pair: Pair): Pair => ({
  ...pair, base: pair.quote, quote: pair.base, rate: 1 / pair.rate,
  previousRate: pair.previousRate ? 1 / pair.previousRate : null,
  baseVolume: pair.quoteVolume, quoteVolume: pair.baseVolume,
  previousBaseVolume: pair.previousQuoteVolume, previousQuoteVolume: pair.previousBaseVolume,
});

/**
 * Hour-over-hour movers priced in Exalted or Divine. A single 1-unit trade per hour is not a market move:
 * both hours need at least MOVER_MIN_UNITS items and MOVER_MIN_TURNOVER_EX of turnover, and ranking weighs
 * the change by turnover so thin pairs cannot crowd out liquid ones.
 */
export function rankHourlyMovers(pairs: readonly Pair[], exaltedPerDivine: number | null, limit = 12,
  exaltedPerChaos: number | null = null) {
  const tail = (id: string) => id.split('/').at(-1);
  const isEx = (id: string) => tail(id) === 'CurrencyAddModToRare';
  const isDiv = (id: string) => tail(id) === 'CurrencyModValues';
  const isChaos = (id: string) => tail(id) === 'CurrencyRerollRare';
  const rank = (id: string) => isDiv(id) ? 0 : isChaos(id) ? 1 : isEx(id) ? 2 : -1;
  const exPer = (currency: string) => isEx(currency) ? 1 : isDiv(currency) ? exaltedPerDivine : exaltedPerChaos;
  const toEx = (amount: number, currency: string) => {
    const rate = exPer(currency);
    return rate && rate > 0 ? amount * rate : null;
  };
  const minTurnover = (currency: string) => exPer(currency) ? MOVER_MIN_TURNOVER_EX
    : MOVER_MIN_TURNOVER_EX / (isChaos(currency) ? 4 : 100);
  return pairs.flatMap(raw => {
    // Orient so the item is the base and a settlement currency is the quote; between two settlement
    // currencies the pricier one is the base (Divine priced in Chaos/Exalted, Chaos priced in Exalted).
    const quoteIsMoney = rank(raw.quote) >= 0;
    const baseIsMoney = rank(raw.base) >= 0;
    if (!quoteIsMoney && !baseIsMoney) return [];
    const pair = !quoteIsMoney || (baseIsMoney && rank(raw.base) > rank(raw.quote)) ? flipPair(raw) : raw;
    const {rate, previousRate, baseVolume, quoteVolume, previousBaseVolume, previousQuoteVolume} = pair;
    if (!previousRate || previousRate <= 0 || !Number.isFinite(rate) || rate <= 0) return [];
    if (previousBaseVolume == null || previousQuoteVolume == null) return [];
    if (Math.min(baseVolume, previousBaseVolume) < MOVER_MIN_UNITS) return [];
    const threshold = minTurnover(pair.quote);
    const now = toEx(quoteVolume, pair.quote) ?? quoteVolume;
    const before = toEx(previousQuoteVolume, pair.quote) ?? previousQuoteVolume;
    if (Math.min(now, before) < threshold) return [];
    const change = 100 * (rate / previousRate - 1);
    if (!Number.isFinite(change)) return [];
    return [{pair, change, turnover: now, score: Math.abs(change) * Math.log1p(now)}];
  }).sort((a, b) => b.score - a.score).slice(0, limit);
}

export function rankMarketPairs(pairs: Pair[], currency: FlipCurrency, limit = 8,
  day?: {rows: MarketLiquidityRow[]; minHours: number}): FlipCandidate[] {
  const currencyId = FLIP_CURRENCY_ID[currency];
  const matches = (id: string) => id.split('/').at(-1) === currencyId;
  const liquidity = new Map(day?.rows.map(row => [row.item,row]));
  const candidates = pairs.flatMap(pair => {
    const reverse = matches(pair.base);
    if (!reverse && !matches(pair.quote)) return [];
    const turnover = reverse ? pair.baseVolume : pair.quoteVolume;
    if (!Number.isFinite(turnover) || turnover <= 0 || !Number.isFinite(pair.rate) || pair.rate <= 0) return [];
    const change = pair.previousRate && pair.previousRate > 0
      ? 100 * ((reverse ? pair.previousRate / pair.rate : pair.rate / pair.previousRate) - 1) : null;
    const item = reverse ? pair.quote : pair.base;
    const history = liquidity.get(item) ?? liquidity.get(item.split('/').at(-1)!);
    if (day && (!history || history.activeHours < day.minHours)) return [];
    return [{pair, item, hourlyChangePct: change, turnover, day: history, quotePerItem: reverse ? 1 / pair.rate : pair.rate}];
  });
  const volume = (entry: typeof candidates[number]) => entry.day?.turnover ?? entry.turnover;
  candidates.sort((a, b) => volume(b) - volume(a));
  const maxTurnover = candidates.length ? volume(candidates[0]) : 1;
  return candidates.slice(0, limit).map(entry => ({...entry, volumeScore: volume(entry) / maxTurnover}));
}
