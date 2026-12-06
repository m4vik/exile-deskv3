import type {Market, Pair, Point} from '../shared/market';

const nowHour = Math.floor(Date.now() / 3600000) * 3600 - 3600;

function makeSeries(
  base: string,
  quote: string,
  baseRate: number,
  volBase: number,
  drift: number,
  phase: number,
  lastHourDelta: number,
): Point[] {
  const points: Point[] = [];
  for (let i = 23; i >= 0; i--) {
    const hour = nowHour - i * 3600;
    const wave = Math.sin((23 - i) * 0.45 + phase) * 0.035 + ((23 - i) / 23) * drift;
    const spike = i === 0 ? lastHourDelta : 0;
    const rate = Number((baseRate * (1 + wave + spike)).toFixed(4));
    const baseVolume = Math.round(volBase * (0.68 + Math.abs(Math.cos(i * 0.6 + phase)) * 0.62));
    const quoteVolume = Math.round(baseVolume * rate);
    points.push({
      base,
      quote,
      rate,
      previousRate: points.at(-1)?.rate ?? null,
      baseVolume,
      quoteVolume,
      hour,
      received: Date.now(),
    });
  }
  return points;
}

const DEMO_SERIES: Record<string, Point[]> = {
  'CurrencyModValues|CurrencyAddModToRare': makeSeries('CurrencyModValues', 'CurrencyAddModToRare', 118.5, 4200, 0.065, 0.4, 0.048),
  'CurrencyRerollRare|CurrencyAddModToRare': makeSeries('CurrencyRerollRare', 'CurrencyAddModToRare', 4.35, 19500, 0.042, 1.3, 0.024),
  'CurrencyRemoveMod|CurrencyAddModToRare': makeSeries('CurrencyRemoveMod', 'CurrencyAddModToRare', 34.8, 3850, 0.072, 0.8, 0.056),
  'CurrencyUpgradeMagicToRare|CurrencyAddModToRare': makeSeries('CurrencyUpgradeMagicToRare', 'CurrencyAddModToRare', 0.42, 42000, -0.028, 1.7, -0.019),
  'CurrencyCorrupt|CurrencyAddModToRare': makeSeries('CurrencyCorrupt', 'CurrencyAddModToRare', 2.8, 14800, -0.055, 2.1, -0.041),
  'CurrencyUpgradeRandomly|CurrencyAddModToRare': makeSeries('CurrencyUpgradeRandomly', 'CurrencyAddModToRare', 18.2, 3100, 0.095, 0.9, 0.062),
  'CurrencyUpgradeToRare|CurrencyAddModToRare': makeSeries('CurrencyUpgradeToRare', 'CurrencyAddModToRare', 0.68, 28500, 0.018, 2.5, 0.014),
  'CurrencyAddEquipmentSocket|CurrencyAddModToRare': makeSeries('CurrencyAddEquipmentSocket', 'CurrencyAddModToRare', 1.95, 16200, 0.031, 0.6, 0.029),
  'CurrencyAddSkillGemSocket4|CurrencyAddModToRare': makeSeries('CurrencyAddSkillGemSocket4', 'CurrencyAddModToRare', 14.6, 5400, -0.038, 1.8, -0.032),
  'CurrencyAddSkillGemSocket5|CurrencyModValues': makeSeries('CurrencyAddSkillGemSocket5', 'CurrencyModValues', 3.45, 780, 0.082, 0.2, 0.074),
  'OmenOnChaosLowestLevelMod|CurrencyModValues': makeSeries('OmenOnChaosLowestLevelMod', 'CurrencyModValues', 4.8, 420, 0.11, 3.0, 0.088),
  'CurrencyDuplicate|CurrencyModValues': makeSeries('CurrencyDuplicate', 'CurrencyModValues', 485, 28, 0.034, 1.1, 0.021),
};

export const DEMO_LEAGUES = ['Dawn of the Hunt (Demo)', 'Standard (Demo)'];

export function getDemoSparkline(base: string, quote: string): number[] | null {
  const direct = DEMO_SERIES[`${base}|${quote}`];
  if (direct) return direct.map(pt => pt.rate);
  const reversed = DEMO_SERIES[`${quote}|${base}`];
  if (reversed) return reversed.map(pt => Number((1 / pt.rate).toFixed(6)));
  return null;
}

export function getDemoMarket(league: string, base?: string, quote?: string): Market {
  const pairs: Pair[] = Object.values(DEMO_SERIES).map(series => {
    const last = series.at(-1)!;
    const prev = series.at(-2);
    return {
      base: last.base,
      quote: last.quote,
      rate: last.rate,
      previousRate: prev?.rate ?? null,
      baseVolume: last.baseVolume,
      quoteVolume: last.quoteVolume,
      hour: last.hour,
    };
  });

  let points: Point[] = [];
  if (base && quote) {
    const direct = DEMO_SERIES[`${base}|${quote}`];
    if (direct) {
      points = direct;
    } else {
      const reversed = DEMO_SERIES[`${quote}|${base}`];
      if (reversed) {
        points = reversed.map(pt => ({
          ...pt,
          base,
          quote,
          rate: Number((1 / pt.rate).toFixed(6)),
          previousRate: pt.previousRate ? Number((1 / pt.previousRate).toFixed(6)) : null,
          baseVolume: pt.quoteVolume,
          quoteVolume: pt.baseVolume,
        }));
      }
    }
  } else {
    points = DEMO_SERIES['CurrencyModValues|CurrencyAddModToRare'];
  }

  return {
    league,
    source: 'Demo snapshot (local server 127.0.0.1:4178 is not running)',
    pairs,
    points,
    latest: nowHour,
  };
}
