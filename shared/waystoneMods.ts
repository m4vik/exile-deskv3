/**
 * Waystone / Tablet mod value rules shared by the map conveyor and the price check.
 * Owned by the conveyor work; the price check only calls classifyWaystoneMod().
 *
 * Wording (EN + RU) comes from the Exiled Exchange 2 stat database (MIT,
 * github.com/Kvan7/Exiled-Exchange-2 renderer/public/data/{en,ru}/stats.ndjson) and the
 * poe2db.tw Waystones / Precursor Tablet mod tables for patch 0.5.x. Value tiers are a
 * judgement call documented in docs/team/handoff/conveyor-mods.md; users can retune them.
 */
export type ModHighlightKind = 'danger' | 'valuable' | 'neutral';
export type ModValueTier = 'top' | 'high' | 'medium';
export type ModOverride = 'valuable' | 'neutral' | 'danger';

export type WaystoneModClassification = {
  kind: ModHighlightKind;
  reason?: string;
  tier?: ModValueTier;
  /** Score contribution of this line (0 for neutral, negative never — danger is penalised separately). */
  weight?: number;
  ruleId?: string;
  label?: string;
};

export type WaystoneRule = {
  id: string;
  /** Short Russian label shown in the conveyor and the rules panel. */
  label: string;
  kind: 'valuable' | 'danger';
  tier: ModValueTier;
  reason: string;
  patterns: RegExp[];
  /** Below this number the rule counts one tier lower (e.g. 8% pack size is not a "high" roll). */
  strongAt?: number;
  /** Weight is multiplied by the number in the line (e.g. "2 additional random Modifiers"). */
  perUnit?: boolean;
  /** Short example used in the rules panel. */
  example: string;
};

export type CustomWaystoneRule = {
  id: string;
  /** Plain text (case-insensitive substring) or /regex/. */
  text: string;
  kind: 'valuable' | 'danger';
  tier: ModValueTier;
};

export type WaystoneRuleSettings = {
  /** Per built-in rule: a different tier, or 'off' to ignore it. */
  tierOverrides: Record<string, ModValueTier | 'off'>;
  custom: CustomWaystoneRule[];
};

export const TIER_WEIGHT: Record<ModValueTier, number> = {top: 45, high: 22, medium: 10};
export const TIER_LABEL: Record<ModValueTier, string> = {top: 'Top', high: 'Valuable', medium: 'Bonus'};

const N = String.raw`(\d+(?:[.,]\d+)?)`;

export const WAYSTONE_RULES: readonly WaystoneRule[] = [
  // ---- TOP: these alone make a map worth selling or running juiced ----
  {
    id: 'extra-map-mods',
    label: 'Additional random map mods',
    kind: 'valuable',
    tier: 'top',
    perUnit: true,
    reason: 'Each extra mod = more loot bonuses; maps with 2 extra mods are the most expensive',
    example: 'Map has 2 additional random Modifiers',
    patterns: [
      new RegExp(String.raw`(?:map|area|your maps) ha(?:s|ve) ${N}(?:\s*[-—]\s*\d+)? additional random modifiers?`, 'i'),
      /additional random modifier/i,
      /дополнительн\S* случайн\S* свойств/i,
    ],
  },
  {
    id: 'rare-extra-mods',
    label: 'Rare monsters: extra mod',
    kind: 'valuable',
    tier: 'top',
    perUnit: true,
    reason: 'Rares with an extra mod drop noticeably more loot (and are harder)',
    example: 'Rare Monsters have 1 additional Modifier',
    patterns: [
      new RegExp(String.raw`rare monsters(?: in (?:map|area|your maps))? have ${N} additional modifiers?`, 'i'),
      /rare monsters(?: in (?:map|area|your maps))? have an additional modifier/i,
      /дополнительных свойств у редких монстров/i,
      /редкие монстры[^\n]*имеют[^\n]*\d*\s*дополнительн\S* свойств(?![^\n]*превосход)/i,
    ],
  },
  {
    id: 'item-quantity',
    label: 'Item Quantity',
    kind: 'valuable',
    tier: 'top',
    reason: 'Item Quantity is the rarest and most expensive map mod',
    example: '15% increased Quantity of Items found in Map',
    patterns: [
      /(?:increased|more) quantity of items found/i,
      /увеличение количества находимых (?:на карте )?предметов/i,
    ],
  },
  {
    id: 'extra-abysses',
    label: 'Many Abysses / pit rewards',
    kind: 'valuable',
    tier: 'top',
    reason: 'A pack of extra Abysses or guaranteed rewards is the main income source in 0.5',
    example: 'Area contains 3 additional Abysses',
    patterns: [
      new RegExp(String.raw`(?:map|area|maps) contains? ${N}(?:\s*[-—]\s*\d+)? additional abysses`, 'i'),
      /four additional abysses/i,
      /overrun by the abyssal/i,
      /abyss pits[^\n]*(?:always have rewards|twice as likely to have rewards)/i,
      /(?:четыре|\d+) дополнительн\S* Бездн/i,
      /дополнительных Бездн: \d+/i,
      /провалы Бездны[^\n]*всегда содержат награды/i,
      /В два раза выше шанс получ\S* наград/i,
    ],
  },
  {
    id: 'delirium-forever',
    label: 'Delirium Fog never dissipates',
    kind: 'valuable',
    tier: 'top',
    reason: 'Endless Delirium is a very expensive mod',
    example: 'Delirium Fog in your Maps never dissipates',
    patterns: [/delirium fog[^\n]*never dissipates/i, /туман делириума[^\n]*никогда не рассеивается/i],
  },

  // ---- HIGH ----
  {
    id: 'item-rarity',
    label: 'Item Rarity',
    kind: 'valuable',
    tier: 'high',
    strongAt: 30,
    reason: 'Rarity is the key mod for loot farming',
    example: '45% increased Rarity of Items found in Map',
    patterns: [
      /increased rarity of items found(?! [^\n]*bosses)/i,
      /more rarity of items found/i,
      /увеличение редкости (?:находимых|найденных) (?:на карте )?предметов/i,
    ],
  },
  {
    id: 'pack-size',
    label: 'Pack Size',
    kind: 'valuable',
    tier: 'high',
    strongAt: 10,
    reason: 'More monsters per pack = more loot and experience',
    example: '12% increased Pack Size in Map',
    patterns: [
      /increased pack size(?! for monsters around)(?! in breach)/i,
      /more pack size/i,
      /увеличение размера групп монстров/i,
    ],
  },
  {
    id: 'rare-monsters',
    label: 'More rare monsters',
    kind: 'valuable',
    tier: 'high',
    strongAt: 20,
    reason: 'Rare monsters are the main source of currency',
    example: 'Map has 30% increased number of Rare Monsters',
    patterns: [
      /(?:increased|more) (?:number of )?rare monsters/i,
      /more magic and rare monsters/i,
      /surpassing chance to have an additional modifier/i,
      /extra abyssal modifiers?/i,
      /additional rare monsters? (?:are|is) spawned/i,
      /количества редких монстров/i,
      /превосходящему шансу обладать дополнительным свойством/i,
      /дополнительн\S* свойств\S* Бездны/i,
      /дополнительных редких монстров/i,
    ],
  },
  {
    id: 'monster-rarity',
    label: 'Monster Rarity',
    kind: 'valuable',
    tier: 'high',
    strongAt: 20,
    reason: 'More magic and rare monsters overall: more currency per pack',
    example: 'Map has 30% increased Monster Rarity',
    patterns: [
      /(?<!expedition )(?:increased|more) monster rarity/i,
      /(?<!экспедиц\S* )редкости монстров/i,
    ],
  },
  {
    id: 'waystone-sustain',
    label: 'Waystones (sustain)',
    kind: 'valuable',
    tier: 'high',
    strongAt: 20,
    reason: 'More Waystones so you never run out of maps',
    example: '35% increased Quantity of Waystones found in Map',
    patterns: [
      /increased (?:quantity of )?waystones found/i,
      /more waystones found/i,
      /chance to drop a waystone of the current tier/i,
      /количества находимых (?:на карте )?путевых камней/i,
      /может выпасть путевой камень текущего уровня/i,
    ],
  },
  {
    id: 'boss-extra-mods',
    label: 'Bosses: extra mod',
    kind: 'valuable',
    tier: 'high',
    perUnit: true,
    reason: 'Bosses with extra mods drop more loot',
    example: 'Map Bosses have 1 additional Modifier',
    patterns: [
      new RegExp(String.raw`map bosses have ${N} additional modifiers?`, 'i'),
      /unique monsters have \d+ additional rare modifier/i,
      /боссы обладают \d+ дополнительн/i,
    ],
  },
  {
    id: 'abyssal-depths',
    label: 'Abyssal Depths',
    kind: 'valuable',
    tier: 'high',
    reason: 'Entrance to the Abyssal Depths: extra content with loot',
    example: 'Abysses lead to an Abyssal Depths',
    patterns: [/abyssal depths/i, /lead to an abyssal boss/i, /Глубин\S* Бездны/i],
  },
  {
    id: 'extra-league',
    label: 'Extra mechanic (Breach/Abyss/Ritual)',
    kind: 'valuable',
    tier: 'high',
    reason: 'An additional league mechanic in the map',
    example: 'Map contains an additional Abyss',
    patterns: [
      /additional (?:breach|breaches|abyss|abysses|ritual altars?)\b/i,
      /three additional breaches/i,
      /дополнительн\S* (?:Разлом|Бездн)/i,
    ],
  },

  // ---- MEDIUM ----
  {
    id: 'magic-monsters',
    label: 'More magic monsters',
    kind: 'valuable',
    tier: 'medium',
    reason: 'Magic monsters add a bit of loot',
    example: 'Map has 35% increased Magic Monsters',
    patterns: [/(?:increased|more) magic monsters/i, /increased magic pack size/i, /волшебных монстров/i, /размера волшебной группы/i],
  },
  {
    id: 'map-content',
    label: 'Extra content (strongboxes, essences, shrines…)',
    kind: 'valuable',
    tier: 'medium',
    reason: 'Strongboxes, essences, shrines, rogue exiles: a little extra loot',
    example: 'Map contains 2 additional Strongboxes',
    patterns: [
      /additional (?:strongbox(?:es)?|essences?|shrines?|rogue exiles?|azmeri spirits?|rare chests?|summoning circles?|incubator queens?)/i,
      /increased chance to contain (?:strongboxes|essences|shrines|rogue exiles|azmeri spirits|a summoning circle)/i,
      /дополнительн\S* (?:ларц|ларец|сущност|алтар|бродяч|дух\S* азмири|редк\S* (?:сундук|ларц|ларец))/i,
    ],
  },
  {
    id: 'boss-loot',
    label: 'Map boss loot',
    kind: 'valuable',
    tier: 'medium',
    reason: 'More loot from map bosses',
    example: '15% increased Quantity of Items dropped by Map Bosses',
    patterns: [/dropped by map bosses/i, /из боссов карт/i],
  },
  {
    id: 'splinters',
    label: 'Splinters (Breach/Simulacrum)',
    kind: 'valuable',
    tier: 'medium',
    reason: 'More splinters: valuable fragments',
    example: '25% increased Stack size of Simulacrum Splinters found in Map',
    patterns: [/splinters?/i, /осколк/i],
  },
  {
    id: 'desecrated',
    label: 'Desecrated currency',
    kind: 'valuable',
    tier: 'medium',
    reason: 'More Desecrated currency from Abysses',
    example: '25% increased chance for Desecrated Currency from Abysses in Map',
    patterns: [/desecrated currency/i, /очерн\S* валют/i],
  },
  {
    id: 'gold',
    label: 'Gold',
    kind: 'valuable',
    tier: 'medium',
    reason: 'More gold',
    example: '30% increased Gold found in Map',
    patterns: [/(?:increased|more) gold found/i, /количества[^\n]*золота/i],
  },
  {
    id: 'experience',
    label: 'Experience',
    kind: 'valuable',
    tier: 'medium',
    reason: 'More experience',
    example: '15% increased Experience gain in Map',
    patterns: [/(?:increased|more) experience gain/i, /\d+% (?:increased|more) experience/i, /увеличение получаемого опыта/i],
  },
  {
    id: 'irradiated',
    label: 'Irradiated (+1 area level)',
    kind: 'valuable',
    tier: 'medium',
    reason: '+1 to monster level',
    example: 'Maps in Range are Irradiated',
    patterns: [/irradiat/i, /облуч/i],
  },
  {
    id: 'delirium',
    label: 'Delirium',
    kind: 'valuable',
    tier: 'medium',
    reason: 'Synergy with Delirium farming',
    example: 'Delirium Monsters in Map have 20% increased Pack Size',
    patterns: [/delirium/i, /делириум/i],
  },

  // ---- DANGER: mods that brick many builds ----
  {
    id: 'danger-no-regen',
    label: 'Reduced recovery',
    kind: 'danger',
    tier: 'high',
    reason: 'Less or no Life and ES recovery',
    example: 'Players have 35% less Recovery Rate of Life and Energy Shield',
    patterns: [
      /cannot regenerate (?:life|mana|energy shield)/i,
      /less recovery rate of life and energy shield/i,
      /не могут восстанавлива/i,
      /меньше скорост\S* восстановления/i,
    ],
  },
  {
    id: 'danger-max-res',
    label: '−Max resistances',
    kind: 'danger',
    tier: 'high',
    reason: 'Lowers maximum resistances',
    example: '-8% maximum Player Resistances',
    patterns: [/-\d+% maximum player resistances/i, /максимальн\S* сопротивлени\S* игрок/i],
  },
  {
    id: 'danger-penetration',
    label: 'Resistance penetration',
    kind: 'danger',
    tier: 'high',
    reason: 'Monsters penetrate elemental resistances',
    example: 'Monster Damage Penetrates 12% Elemental Resistances',
    patterns: [/(?:monster damage|monsters) penetrates? \d+% elemental resistances/i, /пробива\S*[^\n]*сопротивлени/i],
  },
  {
    id: 'danger-no-damage',
    label: 'Periodic no damage',
    kind: 'danger',
    tier: 'high',
    reason: 'You deal no damage for 3 out of every 10 seconds',
    example: 'Players and their Minions deal no damage for 3 out of every 10 seconds',
    patterns: [/deal no damage for \d+ out of every/i, /не нанос\S* урон/i],
  },
  {
    id: 'danger-reflect',
    label: 'Damage reflect',
    kind: 'danger',
    tier: 'high',
    reason: 'Damage reflect',
    example: 'Monsters reflect 18% of Elemental Damage',
    patterns: [/reflect(?:s|ed)?\s+\d+%?\s+of\s+(?:elemental|physical)/i, /отража/i],
  },
  {
    id: 'danger-temporal',
    label: 'Temporal Chains',
    kind: 'danger',
    tier: 'medium',
    reason: 'Temporal Chains curse slows your build',
    example: 'Players are periodically Cursed with Temporal Chains',
    patterns: [/cursed with temporal chains/i, /оков времени|временн\S* оков/i],
  },
  {
    id: 'danger-extra-damage',
    label: 'Extra monster damage',
    kind: 'danger',
    tier: 'medium',
    strongAt: 20,
    reason: 'High incoming damage (large rolls only)',
    example: 'Monsters deal 18% of Damage as Extra Chaos',
    patterns: [
      /monsters deal \d+% (?:of damage as )?extra (?:chaos|fire|cold|lightning)/i,
      /monsters deal \d+% extra (?:chaos|fire|cold|lightning) damage/i,
    ],
  },
  {
    id: 'danger-ground',
    label: 'Hazardous ground',
    kind: 'danger',
    tier: 'medium',
    reason: 'Ground damage',
    example: 'Area has patches of Ignited Ground',
    patterns: [/patches of (?:burning|ignited|chilled|shocked|mana siphoning) ground/i],
  },
  {
    id: 'danger-es',
    label: 'Monsters gain ES',
    kind: 'danger',
    tier: 'medium',
    reason: 'Greatly inflates monster tankiness',
    example: 'Monsters gain 20% of maximum Life as Extra maximum Energy Shield',
    patterns: [/monsters gain \d+% of maximum life as extra maximum energy shield/i],
  },
  {
    id: 'danger-less-defence',
    label: 'Reduced defences',
    kind: 'danger',
    tier: 'medium',
    reason: 'Reduces your character\'s defences',
    example: 'Players have 20% less Armour',
    patterns: [/player(?:s)? have \d+% less (?:armour|evasion|block|defences)/i],
  },
];

export const DEFAULT_WAYSTONE_SETTINGS: WaystoneRuleSettings = {tierOverrides: {}, custom: []};

let activeSettings: WaystoneRuleSettings = DEFAULT_WAYSTONE_SETTINGS;

/** User rules from the conveyor panel; also used by the price check's highlighting. */
export function setActiveWaystoneSettings(settings: WaystoneRuleSettings | null | undefined): void {
  activeSettings = normalizeWaystoneSettings(settings);
}

export function getActiveWaystoneSettings(): WaystoneRuleSettings {
  return activeSettings;
}

export function normalizeWaystoneSettings(input: unknown): WaystoneRuleSettings {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<WaystoneRuleSettings>;
  const tiers = new Set(['top', 'high', 'medium', 'off']);
  const tierOverrides: Record<string, ModValueTier | 'off'> = {};
  for (const [id, tier] of Object.entries(raw.tierOverrides ?? {})) {
    if (WAYSTONE_RULES.some(rule => rule.id === id) && tiers.has(String(tier))) {
      tierOverrides[id] = tier as ModValueTier | 'off';
    }
  }
  const custom = (Array.isArray(raw.custom) ? raw.custom : [])
    .filter(rule => rule && typeof rule.text === 'string' && rule.text.trim())
    .map((rule, index) => ({
      id: typeof rule.id === 'string' && rule.id ? rule.id : `custom-${index}`,
      text: rule.text.trim().slice(0, 200),
      kind: rule.kind === 'danger' ? 'danger' as const : 'valuable' as const,
      tier: rule.tier === 'top' || rule.tier === 'medium' ? rule.tier : 'high' as const,
    }));
  return {tierOverrides, custom};
}

function lowerTier(tier: ModValueTier): ModValueTier {
  return tier === 'top' ? 'high' : 'medium';
}

function firstNumber(line: string): number | null {
  const match = line.match(/[+-]?\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : null;
}

function customMatcher(text: string): RegExp | null {
  const trimmed = text.trim();
  const slash = trimmed.match(/^\/(.+)\/([a-z]*)$/i);
  try {
    if (slash) return new RegExp(slash[1], slash[2].includes('i') ? slash[2] : slash[2] + 'i');
    return new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#/g, '\\d+'), 'i');
  } catch {
    return null;
  }
}

function cleanLine(line: string): string {
  return line.trim().replace(/\s*\((?:implicit|enchant|rune|fractured|desecrated|augmented|crafted)\)$/i, '').trim();
}

/** Classifies one Waystone / Tablet mod line as dangerous (red), valuable (gold) or neutral. */
export function classifyWaystoneMod(line: string, settings: WaystoneRuleSettings = activeSettings): WaystoneModClassification {
  const text = cleanLine(line);
  if (!text) return {kind: 'neutral'};

  for (const rule of settings.custom) {
    const regex = customMatcher(rule.text);
    if (regex && regex.test(text)) {
      return {
        kind: rule.kind,
        tier: rule.tier,
        weight: rule.kind === 'valuable' ? TIER_WEIGHT[rule.tier] : 0,
        reason: `Custom rule: ${rule.text}`,
        ruleId: rule.id,
        label: rule.text,
      };
    }
  }

  // Danger first, as before: a line that bricks a build is never shown as "valuable".
  const ordered = [...WAYSTONE_RULES.filter(r => r.kind === 'danger'), ...WAYSTONE_RULES.filter(r => r.kind === 'valuable')];
  for (const rule of ordered) {
    const override = settings.tierOverrides[rule.id];
    if (override === 'off') continue;
    if (!rule.patterns.some(pattern => pattern.test(text))) continue;
    let tier: ModValueTier = override ?? rule.tier;
    const value = firstNumber(text);
    if (rule.strongAt !== undefined && value !== null && Math.abs(value) < rule.strongAt) {
      // A small roll of a dangerous mod is ordinary waystone noise, not a warning.
      if (rule.kind === 'danger') continue;
      tier = lowerTier(tier);
    }
    let weight = rule.kind === 'valuable' ? TIER_WEIGHT[tier] : 0;
    if (rule.perUnit && rule.kind === 'valuable') {
      const units = value !== null && value >= 1 && value <= 10 ? value : 1;
      weight = Math.round(weight * units);
    }
    return {kind: rule.kind, tier, weight, reason: rule.reason, ruleId: rule.id, label: rule.label};
  }
  return {kind: 'neutral'};
}

// ---- Item text helpers -------------------------------------------------------------------

export type WaystoneProperties = {
  tier?: number;
  revives?: number;
  packSize?: number;
  magicMonsters?: number;
  rareMonsters?: number;
  waystoneDropChance?: number;
  itemRarity?: number;
  itemQuantity?: number;
  monsterRarity?: number;
  effectiveness?: number;
  corrupted: boolean;
};

const PROPERTY_KEYS: {key: keyof Omit<WaystoneProperties, 'corrupted'>; pattern: RegExp}[] = [
  {key: 'tier', pattern: /^(?:Waystone Tier|Уровень путевого камня|Тир путевого камня):\s*\+?(\d+)/i},
  {key: 'revives', pattern: /^(?:Revives Available|Доступно возрождений):\s*\+?(\d+)/i},
  {key: 'packSize', pattern: /^(?:Monster )?Pack Size:\s*\+?(\d+)%|^Размер групп монстров:\s*\+?(\d+)%/i},
  {key: 'magicMonsters', pattern: /^Magic Monsters:\s*\+?(\d+)%|^Волшебные монстры:\s*\+?(\d+)%/i},
  {key: 'rareMonsters', pattern: /^Rare Monsters:\s*\+?(\d+)%|^Редкие монстры:\s*\+?(\d+)%/i},
  {key: 'waystoneDropChance', pattern: /^Waystone Drop Chance:\s*\+?(\d+)%|^Шанс выпадения путевого камня:\s*\+?(\d+)%/i},
  {key: 'itemRarity', pattern: /^Item Rarity:\s*\+?(\d+)%|^Редкость предметов:\s*\+?(\d+)%/i},
  {key: 'itemQuantity', pattern: /^Item Quantity:\s*\+?(\d+)%|^Количество предметов:\s*\+?(\d+)%/i},
  {key: 'monsterRarity', pattern: /^Monster Rarity:\s*\+?(\d+)%|^Редкость монстров:\s*\+?(\d+)%/i},
  {key: 'effectiveness', pattern: /^Monster Effectiveness:\s*\+?(\d+)%|^Эффективность монстров:\s*\+?(\d+)%/i},
];

/** Reads the waystone property block (Item Rarity: +48% (augmented) …) that the game puts above the mods. */
export function parseWaystoneProperties(raw: string): WaystoneProperties {
  const props: WaystoneProperties = {corrupted: false};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^(?:Corrupted|Twice Corrupted|Осквернено|Дважды осквернено)\s*$/i.test(line)) props.corrupted = true;
    for (const {key, pattern} of PROPERTY_KEYS) {
      const match = line.match(pattern);
      if (match && props[key] === undefined) {
        const value = Number(match[1] ?? match[2]);
        if (Number.isFinite(value)) props[key] = value;
      }
    }
  }
  return props;
}

export type PropertyHit = {label: string; weight: number};

type PropertyKey = 'itemRarity' | 'itemQuantity' | 'packSize' | 'rareMonsters' | 'monsterRarity' | 'waystoneDropChance' | 'magicMonsters';

/** Header properties that scale loot, in farming order, with [min value, weight] steps (best first). */
const PROPERTY_SCORES: {key: PropertyKey; label: string; steps: [number, number][]}[] = [
  {key: 'itemRarity', label: 'Item Rarity', steps: [[100, 22], [60, 14], [30, 6]]},
  {key: 'itemQuantity', label: 'Item Quantity', steps: [[30, 22], [15, 14], [5, 6]]},
  {key: 'packSize', label: 'Pack Size', steps: [[30, 18], [15, 10], [8, 4]]},
  {key: 'rareMonsters', label: 'Rare Monsters', steps: [[50, 16], [25, 8]]},
  {key: 'monsterRarity', label: 'Monster Rarity', steps: [[50, 10], [25, 5]]},
  {key: 'waystoneDropChance', label: 'Waystone Drop', steps: [[200, 12], [100, 6]]},
  {key: 'magicMonsters', label: 'Magic Monsters', steps: [[50, 6], [25, 3]]},
];

/** Score for the property block; thresholds follow what juiced T15–T16 maps usually roll. */
export function scoreWaystoneProperties(props: WaystoneProperties): PropertyHit[] {
  const hits: PropertyHit[] = [];
  for (const {key, label, steps} of PROPERTY_SCORES) {
    const value = props[key];
    if (value === undefined) continue;
    const step = steps.find(([min]) => value >= min);
    if (step) hits.push({label: `${label} +${value}%`, weight: step[1]});
  }
  return hits;
}

export type WaystoneHeaderStat = {
  key: PropertyKey;
  label: string;
  value: number;
  /** 'top' = the best step, 'good' = any other scoring step, 'low' = present but below every step. */
  level: 'top' | 'good' | 'low';
};

/** Every loot property in the waystone header (Item Rarity, Rare Monsters, Monster Rarity…), graded for highlighting. */
export function waystoneHeaderStats(raw: string): WaystoneHeaderStat[] {
  const props = parseWaystoneProperties(raw);
  return PROPERTY_SCORES.flatMap(({key, label, steps}) => {
    const value = props[key];
    if (value === undefined || value === 0) return [];
    const index = steps.findIndex(([min]) => value >= min);
    const level = index === 0 ? 'top' as const : index > 0 ? 'good' as const : 'low' as const;
    return [{key, label, value, level}];
  });
}

const NOISE_LINE = /^(?:Corrupted|Twice Corrupted|Осквернено|Дважды осквернено|Unidentified|Неопознано|Item Level|Уровень предмета|Note:|Place into|Right click|Can be used|Cannot be used|Hold|Помест|ПКМ|Нажмите)/i;
const HEADER_LINE = /^(?:Item Class|Класс предмета|Rarity|Редкость):/i;

/**
 * Mod lines of a copied Waystone / Tablet (or any item): everything after the header block,
 * skipping "Key: value" property lines, flavour text and usage hints.
 */
export function extractWaystoneModLines(raw: string): string[] {
  const sections = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split(/^-{4,}[ \t]*$/m)
    .map(block => block.split('\n').map(line => line.trim()).filter(Boolean))
    .filter(lines => lines.length > 0);
  if (sections.length <= 1) return raw.split(/\r?\n/).map(l => l.trim()).filter(l => l && !HEADER_LINE.test(l));
  const lines: string[] = [];
  for (const block of sections.slice(1)) {
    for (const line of block) {
      if (NOISE_LINE.test(line) || HEADER_LINE.test(line)) continue;
      if (line.startsWith('"') && line.endsWith('"')) continue;
      if (/^\{.*\}$/.test(line)) continue; // advanced-copy modifier headers
      // "Key: value" property lines (Item Rarity: +48%) are parsed separately.
      // Russian mods can also contain a colon ("…случайных свойств: 2"), so only short keys
      // (up to three words) or known property names count as properties.
      if (PROPERTY_KEYS.some(({pattern}) => pattern.test(line))) continue;
      const key = line.match(/^([A-Za-zА-Яа-яЁё' ]{2,40}):\s*\S/);
      if (key && key[1].trim().split(/\s+/).length <= 3) continue;
      lines.push(line);
    }
  }
  return lines;
}
