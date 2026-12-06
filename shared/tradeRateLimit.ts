export type RateWindow = {max: number; windowSec: number; penaltySec: number};
export type RateState = {current: number; windowSec: number; activePenaltySec: number};

export type TradeListing = {
  id: string;
  priceAmount: number;
  priceCurrency: string;
  indexed?: string;
  account?: string;
  whisper?: string;
};

export type TradeSummary = {
  count: number;
  currency: string;
  min: number;
  median: number;
  max: number;
  priceFixerWarning: boolean;
  outlierRatio: number;
};

const PERMANENT_OR_SPECIAL = /(?:^|\b)(?:standard|hardcore|ssf|solo self-found|ruthless|hc)(?:\b|$)/i;

/**
 * Picks the current active trading league automatically (e.g. 0.5.5 league or future 1.0 league)
 * by preferring non-Standard, non-Hardcore, non-SSF leagues returned by poe2scout / GGG.
 */
export function pickActiveLeague(leagues: readonly string[], fallback = 'Standard'): string {
  const clean = [...new Set(leagues.map(item => item.trim()).filter(Boolean))];
  if (!clean.length) return fallback;
  const liveSoftcore = clean.find(name => !PERMANENT_OR_SPECIAL.test(name) && !/\((?:демо|demo)\)/i.test(name));
  if (liveSoftcore) return liveSoftcore;
  const nonPermanent = clean.find(name => !PERMANENT_OR_SPECIAL.test(name));
  if (nonPermanent) return nonPermanent;
  const standard = clean.find(name => /^standard$/i.test(name));
  return standard ?? clean[0];
}

export function parseRateTuples(header: string | null | undefined): [number, number, number][] {
  if (!header) return [];
  const tuples: [number, number, number][] = [];
  for (const part of header.split(',')) {
    const nums = part.trim().split(':').map(Number);
    if (nums.length === 3 && nums.every(n => Number.isFinite(n) && n >= 0)) {
      tuples.push([nums[0], nums[1], nums[2]]);
    }
  }
  return tuples;
}

/**
 * Computes conservative wait time (ms) from GGG X-Rate-Limit-* headers.
 * Always leaves a 1-request safety margin when approaching a window cap.
 */
export function computeRateLimitDelayMs(headers: {
  get(name: string): string | null | undefined;
}): number {
  let waitMs = 0;
  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    const sec = Number(retryAfter);
    if (Number.isFinite(sec) && sec > 0) waitMs = Math.max(waitMs, sec * 1000);
  }

  const rulesRaw = headers.get('x-rate-limit-rules') ?? '';
  const rules = rulesRaw.split(',').map(r => r.trim().toLowerCase()).filter(Boolean);
  for (const rule of rules) {
    const limits = parseRateTuples(headers.get(`x-rate-limit-${rule}`));
    const states = parseRateTuples(headers.get(`x-rate-limit-${rule}-state`));
    for (let i = 0; i < Math.min(limits.length, states.length); i++) {
      const [maxHits, windowSec] = limits[i];
      const [currentHits, , activePenaltySec] = states[i];
      if (activePenaltySec > 0) {
        waitMs = Math.max(waitMs, activePenaltySec * 1000 + 250);
      } else if (maxHits > 0 && currentHits >= Math.max(1, maxHits - 1)) {
        // Spread delay conservatively across remaining window so we never trigger a ban.
        const stepMs = Math.min(windowSec * 1000, Math.max(1200, Math.ceil((windowSec * 1000) / maxHits)));
        waitMs = Math.max(waitMs, stepMs);
      }
    }
  }
  return waitMs;
}

/**
 * Single-lane queue ensuring respectful spacing for pathofexile.com/api/trade2 requests.
 */
export class TradeRateLimiter {
  private nextAllowedAt = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly minSpacingMs: number;

  constructor(minSpacingMs = 900) {
    this.minSpacingMs = minSpacingMs;
  }

  blockedMs(now = Date.now()): number {
    return Math.max(0, this.nextAllowedAt - now);
  }

  recordResponse(headers: {get(name: string): string | null | undefined}, now = Date.now()): number {
    const delay = Math.max(this.minSpacingMs, computeRateLimitDelayMs(headers));
    this.nextAllowedAt = Math.max(this.nextAllowedAt, now + delay);
    return delay;
  }

  schedule<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      const wait = this.blockedMs();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      this.nextAllowedAt = Math.max(this.nextAllowedAt, Date.now() + this.minSpacingMs);
      return task();
    });
    this.chain = run.catch(() => {});
    return run;
  }
}

/**
 * Summarizes live Trade 2 listings with median and price-fixer outlier detection.
 * Groups by the dominant currency (divine / exalted / chaos) so mixed currencies never skew numbers.
 */
export function summarizeTradeListings(listings: readonly TradeListing[]): TradeSummary | null {
  const valid = listings.filter(item => Number.isFinite(item.priceAmount) && item.priceAmount > 0 && item.priceCurrency);
  if (!valid.length) return null;

  const counts = new Map<string, number>();
  for (const item of valid) {
    const key = item.priceCurrency.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const currency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const prices = valid
    .filter(item => item.priceCurrency.toLowerCase() === currency)
    .map(item => item.priceAmount)
    .sort((a, b) => a - b);

  if (!prices.length) return null;
  const mid = Math.floor(prices.length / 2);
  const median = prices.length % 2 === 1 ? prices[mid] : Number(((prices[mid - 1] + prices[mid]) / 2).toFixed(2));
  const min = prices[0];
  const max = prices[prices.length - 1];
  const outlierRatio = median > 0 ? Number((min / median).toFixed(2)) : 1;
  const priceFixerWarning = prices.length >= 4 && outlierRatio < 0.65;

  return {
    count: prices.length,
    currency,
    min,
    median,
    max,
    priceFixerWarning,
    outlierRatio,
  };
}
