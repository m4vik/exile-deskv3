import {analyzeItemForPriceCheck} from './priceCheck.ts';
import {
  classifyWaystoneMod,
  extractWaystoneModLines,
  getActiveWaystoneSettings,
  parseWaystoneProperties,
  scoreWaystoneProperties,
  TIER_WEIGHT,
  type ModHighlightKind,
  type ModOverride,
  type ModValueTier,
  type WaystoneRuleSettings,
} from './waystoneMods.ts';

/** One mod line of a scored item, after rules and manual fixes. */
export interface RolledMod {
  index: number;
  raw: string;
  kind: ModHighlightKind;
  tier?: ModValueTier;
  weight: number;
  reason?: string;
  label?: string;
  /** True when the user changed this line by hand. */
  manual: boolean;
}

export interface RollProfile {
  id: string;
  title: string;
  kind: 'waystone' | 'tablet';
  description: string;
  source: string;
  patch: string;
  verifiedAt: string;
  targetTerms: {label: string; pattern: string; weight: number; regexFragment: string}[];
  avoidFragments: string[];
}

export type RollVerdict = 'sell' | 'run' | 'reroll' | 'danger';

export interface RollEvaluation {
  profileId: string;
  score: number;
  verdict: RollVerdict;
  verdictLabel: string;
  matchedTargets: string[];
  matchedDanger: string[];
  reason: string;
  estimatedEx: number;
  /** Mod lines with their highlight; older saved items may lack it until rescored. */
  mods?: RolledMod[];
}

export const ROLL_PROFILES: readonly RollProfile[] = [
  {
    id: 'waystone-loot',
    title: 'Waystones T15+ · Лутовый фарм',
    kind: 'waystone',
    description: 'Ищет высокую Rarity, Pack Size, Rare Monsters и Quantity для juiced карт T15–T16.',
    source: 'Exile Desk 0.5.5 Endgame Research (docs/team/research/endgame-0.5.5.md)',
    patch: '0.5.5',
    verifiedAt: '2026-12-06',
    targetTerms: [
      {label: 'Additional random Modifiers', pattern: 'additional random modifier', weight: 40, regexFragment: 'random mod'},
      {label: 'Increased Item Rarity', pattern: 'increased rarity of items found', weight: 32, regexFragment: 'rarity of items'},
      {label: 'Pack Size', pattern: 'increased pack size', weight: 28, regexFragment: 'pack size'},
      {label: 'Rare Monsters', pattern: 'number of rare monsters', weight: 26, regexFragment: 'rare monsters'},
      {label: 'Increased Item Quantity', pattern: 'increased quantity of items found', weight: 30, regexFragment: 'quantity of items'},
      {label: 'Waystone Drop Chance', pattern: 'waystones found in area', weight: 16, regexFragment: 'waystones found'},
    ],
    avoidFragments: ['reflect', 'cannot regenerate', 'extra critical', 'minus maximum'],
  },
  {
    id: 'tablet-abyss',
    title: 'Abyss Tablet · Abyssal Chests & Pits',
    kind: 'tablet',
    description: 'Приоритет на дополнительные Abyss, Abyssal Chests, Rarity и Pack Size.',
    source: 'Exile Desk 0.5.5 Endgame Research (docs/team/research/endgame-0.5.5.md)',
    patch: '0.5.5',
    verifiedAt: '2026-12-06',
    targetTerms: [
      {label: 'Additional Abyss', pattern: 'additional abyss', weight: 35, regexFragment: 'additional abyss'},
      {label: 'Abyssal Chests / Hoards', pattern: 'abyssal', weight: 30, regexFragment: 'abyssal'},
      {label: 'Increased Item Rarity', pattern: 'increased rarity of items found', weight: 25, regexFragment: 'rarity of items'},
      {label: 'Pack Size', pattern: 'increased pack size', weight: 22, regexFragment: 'pack size'},
      {label: 'Rare Monsters', pattern: 'rare monsters', weight: 20, regexFragment: 'rare monsters'},
    ],
    avoidFragments: ['reflect', 'cannot regenerate'],
  },
  {
    id: 'tablet-breach-delirium',
    title: 'Breach / Delirium Tablet · Density & Splinters',
    kind: 'tablet',
    description: 'Для карт с высокой плотностью: дополнительные Breach, Splinters, Delirium Mirrors и Pack Size.',
    source: 'Exile Desk 0.5.5 Endgame Research (docs/team/research/endgame-0.5.5.md)',
    patch: '0.5.5',
    verifiedAt: '2026-12-06',
    targetTerms: [
      {label: 'Additional Breach', pattern: 'additional breach', weight: 34, regexFragment: 'additional breach'},
      {label: 'Splinters / Delirium', pattern: 'splinter|delirium', weight: 30, regexFragment: 'splinter|delirium'},
      {label: 'Pack Size', pattern: 'increased pack size', weight: 25, regexFragment: 'pack size'},
      {label: 'Increased Item Quantity', pattern: 'increased quantity of items', weight: 26, regexFragment: 'quantity of items'},
      {label: 'Rare Monsters', pattern: 'rare monsters', weight: 18, regexFragment: 'rare monsters'},
    ],
    avoidFragments: ['reflect', 'cannot regenerate', 'less recovery'],
  },
  {
    id: 'tablet-expedition-ritual',
    title: 'Expedition / Ritual Tablet · Logbooks & Tribute',
    kind: 'tablet',
    description: 'Ловит Logbooks, Runic Monsters, дополнительный Ritual Tribute и рероллы алтаря.',
    source: 'Exile Desk 0.5.5 Endgame Research (docs/team/research/endgame-0.5.5.md)',
    patch: '0.5.5',
    verifiedAt: '2026-12-06',
    targetTerms: [
      {label: 'Expedition Logbooks', pattern: 'logbook', weight: 36, regexFragment: 'logbook'},
      {label: 'Runic Monsters / Remnants', pattern: 'runic|remnant', weight: 28, regexFragment: 'runic|remnant'},
      {label: 'Ritual Tribute / Reroll', pattern: 'tribute|reroll|ritual', weight: 30, regexFragment: 'tribute|ritual'},
      {label: 'Increased Item Rarity', pattern: 'increased rarity of items found', weight: 20, regexFragment: 'rarity of items'},
    ],
    avoidFragments: ['reflect', 'cannot regenerate'],
  },
  {
    id: 'waystone-safe',
    title: 'Безопасные Waystones (без Rip-модов)',
    kind: 'waystone',
    description: 'Отсекает Reflect, No Regen, −Max Res и криты монстров для спокойного кача XP и боссов.',
    source: 'Exile Desk 0.5.5 Endgame Research (docs/team/research/endgame-0.5.5.md)',
    patch: '0.5.5',
    verifiedAt: '2026-12-06',
    targetTerms: [
      {label: 'Pack Size', pattern: 'increased pack size', weight: 26, regexFragment: 'pack size'},
      {label: 'Increased Item Rarity', pattern: 'increased rarity of items found', weight: 24, regexFragment: 'rarity of items'},
      {label: 'Waystone Drop Chance', pattern: 'waystones found in area', weight: 22, regexFragment: 'waystones found'},
      {label: 'Rare Monsters', pattern: 'rare monsters', weight: 18, regexFragment: 'rare monsters'},
    ],
    avoidFragments: ['reflect', 'cannot regenerate', 'minus maximum', 'extra critical', 'less recovery', 'temporal chains'],
  },
];

export function getRollProfile(profileId?: string): RollProfile {
  return ROLL_PROFILES.find(profile => profile.id === profileId) ?? ROLL_PROFILES[0];
}

/**
 * Generates a PoE 2 stash search regex (strictly <= 250 chars) for the chosen rolling profile.
 */
export function buildRollerRegex(
  profileId: string,
  options: {excludeDanger?: boolean; minRarity?: number} = {},
): string {
  const profile = getRollProfile(profileId);
  const parts: string[] = [];

  const targetUnion = profile.targetTerms.map(term => term.regexFragment).join('|');
  if (targetUnion) {
    parts.push(`"${targetUnion}"`);
  }

  if (options.minRarity && options.minRarity >= 40) {
    const tens = Math.min(9, Math.max(4, Math.floor(options.minRarity / 10)));
    parts.push(`"([${tens}-9]\\d|\\d{3})%.*rarity"`);
  }

  if (options.excludeDanger !== false && profile.avoidFragments.length > 0) {
    parts.push(`"!${profile.avoidFragments.join('|')}"`);
  }

  let query = parts.join(' ').trim();
  if (query.length > 250) {
    // Trim least-priority fragments cleanly to respect PoE 2's 250-char search limit.
    const shortTargets = profile.targetTerms.slice(0, 3).map(t => t.regexFragment).join('|');
    const shortAvoid = profile.avoidFragments.slice(0, 3).join('|');
    query = options.excludeDanger !== false && shortAvoid
      ? `"${shortTargets}" "!${shortAvoid}"`
      : `"${shortTargets}"`;
  }
  return query.slice(0, 250);
}

export type RollScoreOptions = {
  /** User rules; defaults to the active settings from the conveyor panel. */
  settings?: WaystoneRuleSettings;
  /** Per-mod manual fixes keyed by the index in RollEvaluation.mods. */
  overrides?: Readonly<Record<number, ModOverride>>;
};

/** Weight a mod gets when the user marks it valuable but no rule knows it. */
const MANUAL_VALUABLE_WEIGHT = TIER_WEIGHT.high;
const PROFILE_TARGET_BONUS = 6;
const DANGER_PENALTY = 20;

/**
 * Scores a copied Waystone / Tablet: tiered mod rules (shared/waystoneMods.ts) + the waystone
 * property block + a small bonus for the chosen profile's targets, minus dangerous mods.
 */
export function scoreRolledItem(rawText: string, profileId?: string, options: RollScoreOptions = {}): RollEvaluation {
  const profile = getRollProfile(profileId);
  const settings = options.settings ?? getActiveWaystoneSettings();
  const overrides = options.overrides ?? {};
  const analysis = analyzeItemForPriceCheck(rawText);
  const lines = extractWaystoneModLines(rawText);
  const properties = parseWaystoneProperties(rawText);
  const joined = lines.join('\n').toLowerCase();

  const mods: RolledMod[] = lines.map((raw, index) => {
    const auto = classifyWaystoneMod(raw, settings);
    const override = overrides[index];
    if (!override || override === auto.kind) {
      return {index, raw, kind: auto.kind, tier: auto.tier, weight: auto.weight ?? 0, reason: auto.reason, label: auto.label, manual: false};
    }
    if (override === 'valuable') {
      return {index, raw, kind: 'valuable', tier: 'high', weight: MANUAL_VALUABLE_WEIGHT, reason: 'Отмечено вручную', label: raw, manual: true};
    }
    return {index, raw, kind: override, weight: 0, reason: override === 'danger' ? 'Отмечено вручную как опасное' : 'Подсветка снята вручную', label: raw, manual: true};
  });

  let rawScore = 0;
  const matchedTargets: string[] = [];
  const valuable = mods.filter(mod => mod.kind === 'valuable').sort((a, b) => b.weight - a.weight);
  for (const mod of valuable) {
    rawScore += mod.weight;
    const label = mod.label && mod.label !== mod.raw ? mod.label : mod.raw;
    if (!matchedTargets.includes(label)) matchedTargets.push(label);
  }

  for (const hit of scoreWaystoneProperties(properties)) {
    rawScore += hit.weight;
    matchedTargets.push(hit.label);
  }

  for (const target of profile.targetTerms) {
    if (new RegExp(target.pattern, 'i').test(joined)) rawScore += PROFILE_TARGET_BONUS;
  }

  const matchedDanger: string[] = [];
  for (const mod of mods) {
    if (mod.kind === 'danger') matchedDanger.push(mod.label && mod.label !== mod.raw ? mod.label : mod.raw);
  }
  for (const avoid of profile.avoidFragments) {
    const silencedByUser = mods.some(mod => mod.manual && mod.kind !== 'danger' && mod.raw.toLowerCase().includes(avoid));
    if (!silencedByUser && joined.includes(avoid) && !mods.some(mod => mod.kind === 'danger' && mod.raw.toLowerCase().includes(avoid))) {
      matchedDanger.push(avoid);
    }
  }

  const hasTop = valuable.some(mod => mod.tier === 'top');
  let score = Math.max(0, Math.min(100, rawScore - matchedDanger.length * DANGER_PENALTY));
  // A top mod (2 additional modifiers, quantity, extra abysses…) makes the map sellable on its own.
  if (hasTop) score = Math.max(score, 70);

  // Offline heuristic estimate in Exalted Orbs when live trade server is not queried yet.
  const isTablet = Boolean(analysis?.isTablet) || profile.kind === 'tablet';
  const baseTier = analysis?.waystoneTier ?? properties.tier ?? 15;
  let estimatedEx = isTablet ? 4 : baseTier >= 15 ? 3 : 1;
  if (score >= 80) estimatedEx = isTablet ? 45 : 30;
  else if (score >= 60) estimatedEx = isTablet ? 20 : 12;
  else if (score >= 35) estimatedEx = isTablet ? 8 : 5;
  if (matchedDanger.length > 0 && score < 55) estimatedEx = Math.max(1, Math.round(estimatedEx * 0.4));

  let verdict: RollVerdict;
  let verdictLabel: string;
  let reason: string;

  if (matchedDanger.length > 0 && score < 60 && !hasTop) {
    verdict = 'danger';
    verdictLabel = 'Опасно — реролл';
    reason = `Обнаружен опасный мод (${matchedDanger[0]}). Лучше перероллить или продать другому билду.`;
  } else if (score >= 70) {
    verdict = 'sell';
    verdictLabel = 'Продавать';
    reason = `Сильная комбинация (${matchedTargets.slice(0, 3).join(' + ')}). Выгодно выставить на продажу или бежать в топ-джусе.`;
  } else if (score >= 40) {
    verdict = 'run';
    verdictLabel = 'Бежать';
    reason = matchedTargets.length > 0
      ? `Хороший рабочий ролл (${matchedTargets.slice(0, 2).join(', ')}).`
      : 'Безопасный базовый ролл для закрытия Атласа.';
  } else {
    verdict = 'reroll';
    verdictLabel = 'Реролл';
    reason = 'Слабые моды под выбранный профиль — стоит перероллить или объединить 3-в-1.';
  }

  return {
    profileId: profile.id,
    score,
    verdict,
    verdictLabel,
    matchedTargets,
    matchedDanger,
    reason,
    estimatedEx,
    mods,
  };
}
