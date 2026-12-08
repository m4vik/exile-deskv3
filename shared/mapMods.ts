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

/**
 * Effective bonus per stat in percent. "increased" lines add up, "more" lines multiply on top:
 * 40% increased + 15% more Rarity = 1.40 × 1.15 → +61%.
 */
export type MapModTotals = {
  rarity: number | null;
  packSize: number | null;
  quantity: number | null;
  rareMonsters: number | null;
  monsterRarity: number | null;
  magicMonsters: number | null;
  waystones: number | null;
  experience: number | null;
  gold: number | null;
};

export type KeyStatId = keyof MapModTotals;
export type KeyStat = {
  id: KeyStatId;
  label: string;
  /** Effective total in percent (increased and more combined). */
  value: number;
  /** Sum of the "increased"/"reduced" lines (or the game's header value). */
  increased: number;
  /** Combined "more"/"less" multiplier in percent (two lines of 10% more → 21). 0 when none. */
  more: number;
  /** Where the number came from: the game's own header total or the mod lines added up. */
  source: 'header' | 'mods';
};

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
  {id: 'monsterRarity', label: 'Monster rarity', ruleId: 'monster-rarity'},
  {id: 'waystones', label: 'Waystones', ruleId: 'waystone-sustain'},
  {id: 'magicMonsters', label: 'Magic mobs', ruleId: 'magic-monsters'},
  {id: 'experience', label: 'Experience', ruleId: 'experience'},
  {id: 'gold', label: 'Gold', ruleId: 'gold'},
];

/**
 * Which lines feed a total. Narrower than the highlight rules: "Rare Monsters have a 30% Surpassing chance…"
 * is valuable but is not a number of rare monsters, and Breach-only pack size is not the map's pack size.
 */
const TOTAL_PATTERNS: Record<KeyStatId, RegExp> = {
  rarity: /(?:increased|reduced|more|less) rarity of items found|редкости (?:находимых|найденных) (?:на карте )?предметов/i,
  quantity: /(?:increased|reduced|more|less) quantity of items found|количества находимых (?:на карте )?предметов/i,
  packSize: /(?:increased|reduced|more|less) (?:monster )?pack size|размера групп монстров/i,
  rareMonsters: /(?:increased|reduced|more|less) (?:number of )?rare monsters|количества редких монстров/i,
  monsterRarity: /(?:increased|reduced|more|less) monster rarity|редкости монстров/i,
  magicMonsters: /(?:increased|reduced|more|less) (?:number of )?magic monsters|волшебных монстров/i,
  waystones: /(?:increased|reduced|more|less) (?:quantity of )?waystones (?:found|dropped)|путевых камней/i,
  experience: /(?:increased|reduced|more|less) experience|получаемого опыта/i,
  gold: /(?:increased|reduced|more|less) gold found|золота/i,
};

/** Lines about one mechanic or one monster group, not the whole map; they never feed the map totals. */
const SCOPED_RE = /^(?:breach|delirium|expedition|abyss|ritual|unstable|natural|rogue|strongbox|essence|unique|map boss|разлом|делириум|экспедиц|бездн|ритуал)|for monsters around|in breach|by map bosses|from abysses|surpassing|expedition|из боссов|превосход/i;

/** Order of valuable mods on the bar: loot scaling first, comfort bonuses (gold, experience) last. */
const VALUE_ORDER = [
  'item-rarity', 'item-quantity', 'extra-map-mods', 'pack-size', 'rare-monsters', 'monster-rarity', 'delirium-forever', 'extra-abysses',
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
  rarity: null, packSize: null, quantity: null, rareMonsters: null, monsterRarity: null, magicMonsters: null, waystones: null, experience: null, gold: null,
});

const round1 = (value: number) => Math.round(value * 10) / 10;

type Parts = {increased: number; moreFactor: number; source: 'header' | 'mods'};

/** The map-wide key stat a line feeds, with its signed number and whether it is "more" (multiplies) or "increased" (adds). */
export function mapStatTerm(line: string): {id: KeyStatId; value: number; more: boolean} | null {
  if (SCOPED_RE.test(line)) return null;
  const match = line.match(FIRST_NUMBER_RE);
  if (!match) return null;
  const id = KEY_STATS.find(stat => TOTAL_PATTERNS[stat.id].test(line))?.id;
  if (!id) return null;
  const number = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(number)) return null;
  const negative = /\b(?:reduced|less)\b|уменьшение|меньше/i.test(line);
  const more = /\b(?:more|less)\b|больше|меньше/i.test(line);
  return {id, value: negative ? -number : number, more};
}

/** Adds increased lines, multiplies more lines; the game's header totals (when present) replace the increased sum. */
function buildReport(modLines: string[], propertyText: string): ReportBody {
  const mods = modLines.map(classify).sort(compareMapMods);
  const parts = new Map<KeyStatId, Parts>();
  const scaling: string[] = [];
  const partOf = (id: KeyStatId) => {
    let part = parts.get(id);
    if (!part) parts.set(id, part = {increased: 0, moreFactor: 1, source: 'mods'});
    return part;
  };

  for (const mod of mods) {
    const term = mapStatTerm(mod.line);
    if (!term) continue;
    const part = partOf(term.id);
    if (term.more) part.moreFactor *= 1 + term.value / 100;
    else part.increased += term.value;
    scaling.push(mod.line);
  }

  // The game's header ("Item Rarity: +62%") is the final number: it already holds every mod line and the
  // hidden "N% more Rarity" bonus each waystone mod grants, so it replaces the lines instead of stacking.
  const props = parseWaystoneProperties(propertyText);
  const header: [KeyStatId, number | undefined][] = [
    ['rarity', props.itemRarity], ['quantity', props.itemQuantity], ['packSize', props.packSize],
    ['rareMonsters', props.rareMonsters], ['monsterRarity', props.monsterRarity],
    ['magicMonsters', props.magicMonsters], ['waystones', props.waystoneDropChance],
  ];
  for (const [id, value] of header) {
    if (value === undefined) continue;
    const part = partOf(id);
    part.increased = value;
    part.moreFactor = 1;
    part.source = 'header';
  }

  const totals = emptyTotals();
  const keyStats: KeyStat[] = [];
  for (const {id, label} of KEY_STATS) {
    const part = parts.get(id);
    if (!part) continue;
    const value = round1(((1 + part.increased / 100) * part.moreFactor - 1) * 100);
    totals[id] = value;
    if (value !== 0) keyStats.push({id, label, value, increased: round1(part.increased), more: round1((part.moreFactor - 1) * 100), source: part.source});
  }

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
  const cleaned = normalizeOcrLines(lines);
  return buildReport(cleaned.filter(isModLine), cleaned.join('\n'));
}

const HEADER_NAMES = String.raw`Item Rarity|Item Quantity|Monster Rarity|(?:Monster )?Pack Size|Rare Monsters|Magic Monsters|Waystone Drop Chance|Редкость предметов|Количество предметов|Редкость монстров|Размер групп монстров|Редкие монстры|Волшебные монстры`;
const OCR_HEADER_RE = new RegExp(String.raw`^(${HEADER_NAMES})\s*[:;.,]?\s*([+-]?)\s*(\d+(?:[.,]\d+)?)\s*%`, 'i');

/**
 * Repairs common Windows OCR slips on the map panel: "%" read as "°/o" or split from its number, a header
 * that lost its colon, and one mod wrapped over two lines (the second half starts in lower case).
 */
export function normalizeOcrLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    let line = raw.trim()
      .replace(/(\d)\s*(?:°\/o|o\/o|0\/0|%o|°\/°)/g, '$1%')
      .replace(/(\d)\s+%/g, '$1%')
      .replace(/\s{2,}/g, ' ');
    if (!line) continue;
    const header = line.match(OCR_HEADER_RE);
    if (header) line = `${header[1]}: ${header[2] || '+'}${header[3]}%`;
    const previous = out.at(-1);
    if (previous && /^[a-zа-яё]/.test(line) && !OCR_HEADER_RE.test(previous) && !/[.:]$/.test(previous)) {
      out[out.length - 1] = `${previous} ${line}`;
      continue;
    }
    out.push(line);
  }
  return out;
}
