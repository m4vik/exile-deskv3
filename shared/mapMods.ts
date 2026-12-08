import {
  classifyWaystoneMod,
  extractWaystoneModLines,
  parseWaystoneProperties,
  type ModHighlightKind,
  type ModValueTier,
} from './waystoneMods.ts';

/**
 * Mod report for a Waystone or Precursor Tablet. Two sources feed it: a Waystone/Tablet copied in
 * game (Ctrl+C, `item-copied`) and the mod panel read by OCR on a hotkey (`map-mods-ocr`). Pure.
 * Classification reuses the same rules as the price check (classifyWaystoneMod); the order on the
 * bar follows what matters for farming, Item Rarity first and Gold last.
 */
export type MapModLine = {
  line: string;
  kind: ModHighlightKind;
  reason?: string;
  tier?: ModValueTier;
  weight?: number;
  ruleId?: string;
  label?: string;
};

export type MapModTotals = {
  rarity: number | null;
  packSize: number | null;
  quantity: number | null;
  rareMonsters: number | null;
  magicMonsters: number | null;
  waystones: number | null;
  experience: number | null;
  gold: number | null;
};

export type KeyStatId = keyof MapModTotals;
export type KeyStat = {id: KeyStatId; label: string; value: number};

type ReportBody = {
  mods: MapModLine[];
  dangerCount: number;
  valuableCount: number;
  totals: MapModTotals;
  /** Non-empty totals in farming order, for the stat chips. */
  keyStats: KeyStat[];
  /** Lines that carried a recognised scaling stat. */
  scaling: string[];
};

export type MapModReport = ReportBody & {item: 'waystone' | 'tablet'};
export type OcrMapModReport = ReportBody;

/** Farming order of the key stats on the bar. */
export const KEY_STATS: readonly {id: KeyStatId; label: string; ruleId: string}[] = [
  {id: 'rarity', label: 'Rarity', ruleId: 'item-rarity'},
  {id: 'quantity', label: 'Quantity', ruleId: 'item-quantity'},
  {id: 'packSize', label: 'Pack size', ruleId: 'pack-size'},
  {id: 'rareMonsters', label: 'Rare mobs', ruleId: 'rare-monsters'},
  {id: 'waystones', label: 'Waystones', ruleId: 'waystone-sustain'},
  {id: 'magicMonsters', label: 'Magic mobs', ruleId: 'magic-monsters'},
  {id: 'experience', label: 'Experience', ruleId: 'experience'},
  {id: 'gold', label: 'Gold', ruleId: 'gold'},
];

/** Order of valuable mods on the bar: loot scaling first, comfort bonuses (gold, experience) last. */
const VALUE_ORDER = [
  'item-rarity', 'item-quantity', 'extra-map-mods', 'pack-size', 'rare-monsters', 'delirium-forever', 'extra-abysses',
  'boss-extra-mods', 'extra-league', 'abyssal-depths', 'waystone-sustain', 'magic-monsters', 'map-content', 'boss-loot',
  'splinters', 'desecrated', 'experience', 'gold',
];

// Header and property lines that are not modifiers (EN + RU).
const NOT_MOD_RE = /^(?:Item Class|Класс предмета|Rarity|Редкость|Waystone Tier|Тир путевого|Уровень путевого|Tier|Тир|Item Level|Уровень предмета|Uses Remaining|Использований|Revives Available|Доступно возрождений|Requirements|Требования|Level|Уровень|Sockets|Гнёзда|Corrupted|Оскверн|Unidentified|Неопознан|Place into|Right click|Cannot be used|Note:|Примечание|Stack Size|Размер стопки|--|Map Tier)/i;
// "Item Rarity: +48% (augmented)" style property lines: totals, not mods.
// Needs a percent sign so a mod such as "…свойств: 2" stays a mod.
const PROPERTY_RE = /^[^:\d%]{3,40}:\s*[+-]?\d+(?:[.,]\d+)?%(?:\s*\([^)]*\))?\s*$/;

const FIRST_NUMBER_RE = /(\d+(?:[.,]\d+)?)\s*%/;

const KIND_ORDER: Record<ModHighlightKind, number> = {danger: 0, valuable: 1, neutral: 2};
const valueRank = (mod: MapModLine) => {
  const index = mod.ruleId ? VALUE_ORDER.indexOf(mod.ruleId) : -1;
  return index < 0 ? VALUE_ORDER.length : index;
};

/** Danger first, then valuable mods in farming order (heavier rolls first on ties), then the rest. */
export function compareMapMods(a: MapModLine, b: MapModLine): number {
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (a.kind === 'valuable') return valueRank(a) - valueRank(b) || (b.weight ?? 0) - (a.weight ?? 0);
  return 0;
}

function classify(line: string): MapModLine {
  const verdict = classifyWaystoneMod(line);
  return {line, kind: verdict.kind, reason: verdict.reason, tier: verdict.tier, weight: verdict.weight, ruleId: verdict.ruleId, label: verdict.label};
}

const emptyTotals = (): MapModTotals => ({
  rarity: null, packSize: null, quantity: null, rareMonsters: null, magicMonsters: null, waystones: null, experience: null, gold: null,
});

/** Sums the number of every mod that belongs to a key stat; the property block (when present) wins. */
function buildReport(modLines: string[], propertyText: string): ReportBody {
  const mods = modLines.map(classify).sort(compareMapMods);
  const totals = emptyTotals();
  const scaling: string[] = [];
  const add = (id: KeyStatId, value: number) => {totals[id] = (totals[id] ?? 0) + value;};

  for (const mod of mods) {
    const stat = KEY_STATS.find(item => item.ruleId === mod.ruleId);
    if (!stat) continue;
    const number = Number(mod.line.match(FIRST_NUMBER_RE)?.[1]?.replace(',', '.'));
    if (!Number.isFinite(number)) continue;
    add(stat.id, number);
    scaling.push(mod.line);
  }

  // The game already sums the waystone properties; prefer them over adding mods up.
  const props = parseWaystoneProperties(propertyText);
  if (props.itemRarity !== undefined) totals.rarity = props.itemRarity;
  if (props.packSize !== undefined) totals.packSize = props.packSize;
  if (props.rareMonsters !== undefined) totals.rareMonsters = props.rareMonsters;
  if (props.magicMonsters !== undefined) totals.magicMonsters = props.magicMonsters;
  if (props.waystoneDropChance !== undefined) totals.waystones = props.waystoneDropChance;

  const keyStats = KEY_STATS.flatMap(({id, label}) => {
    const value = totals[id];
    return value !== null && value !== 0 ? [{id, label, value: Math.round(value * 10) / 10}] : [];
  });

  return {
    mods,
    dangerCount: mods.filter(mod => mod.kind === 'danger').length,
    valuableCount: mods.filter(mod => mod.kind === 'valuable').length,
    totals,
    keyStats,
    scaling,
  };
}

const isModLine = (line: string) => !!line && !NOT_MOD_RE.test(line) && !PROPERTY_RE.test(line);

/** Returns a report for a Waystone or Tablet copy, or null for any other item. */
export function analyzeMapMods(text: string): MapModReport | null {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const classLine = lines.find(line => /^(?:Item Class|Класс предмета)\s*:/i.test(line)) ?? '';
  const itemClass = classLine.replace(/^[^:]*:\s*/, '');
  const item: MapModReport['item'] | null = /waystone|путев/i.test(itemClass)
    ? 'waystone'
    : /tablet|таблич/i.test(itemClass)
      ? 'tablet'
      : null;
  if (!item) return null;

  const modLines = extractWaystoneModLines(text).map(line => line.trim()).filter(isModLine);
  return {item, ...buildReport(modLines, text)};
}

/**
 * Report for the mod panel read by OCR when a map opens. Lines are whatever the OCR returned; header,
 * property and noise lines are dropped from the mod list (properties still feed the totals).
 */
export function analyzeMapModLines(lines: string[]): OcrMapModReport {
  const cleaned = lines.map(line => line.trim()).filter(Boolean);
  return buildReport(cleaned.filter(isModLine), cleaned.join('\n'));
}
