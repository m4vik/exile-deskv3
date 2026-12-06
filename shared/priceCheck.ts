import {parseItemPreview} from './itemPreview.ts';
import statCatalog from './trade2Stats.json' with {type: 'json'};
import {encodeTradeQuery, tradeHome} from './tradeQuery.ts';

export type StatCatalogEntry = {
  id: string;
  text: string;
  ru?: string;
  priority?: number;
};

export type ModHighlightKind = 'danger' | 'valuable' | 'neutral';

export type ParsedPriceMod = {
  index: number;
  raw: string;
  statId: string | null;
  label: string;
  value: number | null;
  selected: boolean;
  priority: number;
  highlight: ModHighlightKind;
  highlightReason?: string;
};

export type PriceCheckMode = 'fast-cache' | 'exact-trade';
export type PriceTolerancePct = 0 | 10 | 20;

export type AnalyzedPriceItem = {
  raw: string;
  name: string;
  base: string;
  rarity: string;
  itemClass: string;
  category: string;
  itemLevel?: number;
  waystoneTier?: number;
  /** Quality from the `Quality: +N%` line (gear, flasks, gems). */
  quality?: number;
  /** Rune/soul-core sockets from the `Sockets: S S` line. */
  sockets?: number;
  corrupted: boolean;
  unidentified: boolean;
  isWaystone: boolean;
  isTablet: boolean;
  mode: PriceCheckMode;
  mods: ParsedPriceMod[];
  dangerCount: number;
  valuableCount: number;
};

const DANGEROUS_MOD_RULES: {pattern: RegExp; reason: string}[] = [
  {pattern: /reflect(?:s|ed)?\s+\d+%?\s+of\s+(?:elemental|physical)/i, reason: 'Отражение урона (Reflect)'},
  {pattern: /cannot regenerate (?:life|mana|energy shield)|less recovery rate of life and energy shield/i, reason: 'Режет или отключает регенерацию'},
  {pattern: /monsters penetrate \d+% elemental resistances/i, reason: 'Пробитие стихийных резистов'},
  {pattern: /-\d+% maximum player resistances/i, reason: 'Снижает максимальные резисты'},
  {pattern: /cursed with temporal chains/i, reason: 'Temporal Chains замедляет билд'},
  {pattern: /patches of (?:burning|chilled|shocked) ground/i, reason: 'Опасный урон от земли (Ground)'},
  {pattern: /monsters gain \d+% of maximum life as extra maximum energy shield/i, reason: 'Сильно раздувает EHP монстров'},
  {pattern: /monsters deal \d+% extra (?:chaos|fire|cold|lightning) damage/i, reason: 'Высокий входящий урон'},
  {pattern: /player(?:s)? have \d+% less (?:armour|evasion|block|defences)/i, reason: 'Режет защиту персонажа'},
];

const VALUABLE_MOD_RULES: {pattern: RegExp; reason: string}[] = [
  {pattern: /increased rarity of items found/i, reason: 'Повышает Rarity (ключевой мод фарма)'},
  {pattern: /increased quantity of items found/i, reason: 'Повышает Quantity (дорогой мод)'},
  {pattern: /additional (?:breach|breaches|abyss|abysses|ritual altar|shrine|strongbox)/i, reason: 'Дополнительная лига-механика'},
  {pattern: /abyss pits .* twice as likely to have rewards/i, reason: 'Топовый мод на Abyssal Chests'},
  {pattern: /increased pack size/i, reason: 'Увеличивает Pack Size'},
  {pattern: /increased number of rare monsters|additional rare monsters/i, reason: 'Больше редких монстров = больше лута'},
  {pattern: /(?:simulacrum|breach) splinter stack size/i, reason: 'Увеличивает дроп осколков'},
  {pattern: /bosses? drop additional waystone|increased waystones found/i, reason: 'Усиливает сустейн Waystones'},
  {pattern: /maps in range are irradiated|irradiated/i, reason: '+1 к уровню зоны (area level 79+)'},
  {pattern: /delirium|mirror of delirium/i, reason: 'Синергия с Delirium-фармом'},
];

const catalogEntries = (statCatalog.stats as StatCatalogEntry[]);

type CompiledTemplate = {
  entry: StatCatalogEntry;
  regex: RegExp;
};

function templateToRegex(template: string): RegExp {
  const escaped = template
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\+#/g, '([+-]?\\d+(?:\\.\\d+)?)')
    .replace(/#/g, '([+-]?\\d+(?:\\.\\d+)?)')
    .replace(/\s+/g, '\\s+');
  return new RegExp('^' + escaped + '(?:\\s*\\((?:implicit|enchant|rune|fractured)\\))?$', 'i');
}

const compiledTemplates: CompiledTemplate[] = catalogEntries.flatMap(entry => {
  const list: CompiledTemplate[] = [{entry, regex: templateToRegex(entry.text)}];
  if (entry.ru) list.push({entry, regex: templateToRegex(entry.ru)});
  return list;
});

function matchStatTemplate(line: string): {entry: StatCatalogEntry; value: number | null} | null {
  const clean = line.trim().replace(/\s*\((?:implicit|enchant|rune|fractured|desecrated)\)$/i, '').trim();
  for (const tpl of compiledTemplates) {
    const match = clean.match(tpl.regex);
    if (!match) continue;
    const nums = match.slice(1).map(Number).filter(n => Number.isFinite(n));
    const value = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null;
    return {entry: tpl.entry, value};
  }
  return null;
}

/**
 * QOL-2: Classifies Waystone & Tablet mod lines as dangerous (red), valuable (gold), or neutral.
 */
export function highlightMapOrTabletMod(line: string): {kind: ModHighlightKind; reason?: string} {
  for (const rule of DANGEROUS_MOD_RULES) {
    if (rule.pattern.test(line)) return {kind: 'danger', reason: rule.reason};
  }
  for (const rule of VALUABLE_MOD_RULES) {
    if (rule.pattern.test(line)) return {kind: 'valuable', reason: rule.reason};
  }
  return {kind: 'neutral'};
}

function extractModLines(raw: string): string[] {
  const sections = raw
    .replace(/^\uFEFF/, '')
    .split(/^[-]{4,}[ \t]*\r?$/m)
    .map(block => block.split(/\r?\n/).map(l => l.trim()).filter(Boolean))
    .filter(lines => lines.length > 0);
  if (sections.length <= 1) return [];

  const modLines: string[] = [];
  for (let i = 1; i < sections.length; i++) {
    const block = sections[i];
    if (block.every(line => /^(?:Item Level|Уровень предмета|Requirements|Требования|Level|Уровень|Str|Dex|Int|Sockets|Гнёзда|Corrupted|Оскверн|Unidentified|Неопознан|Note:|Place into|Right click|Hold|Waystone Tier|Uses Remaining|Quality|Armour|Evasion|Energy Shield|Physical Damage|Critical|Attacks per Second|Reload Time)/i.test(line))) {
      continue;
    }
    for (const line of block) {
      if (/^(?:Corrupted|Оскверн|Unidentified|Неопознан|Item Level|Уровень предмета|Waystone Tier|Uses Remaining|Sockets|Note:|Place into|Right click|Cannot be used)/i.test(line)) continue;
      if (line.startsWith('"') && line.endsWith('"')) continue; // flavour text on uniques
      if (/^[A-Za-zА-Яа-я\s]+:\s/.test(line) && !/^(?:Area|Your Maps|Monsters|Players)/i.test(line)) continue;
      modLines.push(line);
    }
  }
  return modLines;
}

export function analyzeItemForPriceCheck(raw: string): AnalyzedPriceItem | null {
  const item = parseItemPreview(raw);
  if (!item) return null;

  const isWaystone = /waystone|путев(?:ой|ые)\s+кам/i.test(item.itemClass + ' ' + item.name + ' ' + item.base);
  const isTablet = /tablet|таблич/i.test(item.itemClass + ' ' + item.name + ' ' + item.base);
  const waystoneTierMatch = raw.match(/(?:Waystone Tier|Тир путевого камня):\s*(\d+)/i)
    ?? item.name.match(/Tier\s+(\d+)/i)
    ?? item.base.match(/Tier\s+(\d+)/i);
  const waystoneTier = waystoneTierMatch ? Number(waystoneTierMatch[1]) : undefined;
  const qualityMatch = raw.match(/^(?:Quality|Качество)(?:\s*\([^)]*\))?:\s*\+?(\d+)%/im);
  const socketsMatch = raw.match(/^(?:Sockets|Гн[её]зда):\s*(.+)$/im);
  const sockets = socketsMatch ? socketsMatch[1].trim().split(/\s+/).filter(Boolean).length : undefined;
  const corrupted = item.flags.includes('Осквернён');
  const unidentified = item.flags.includes('Не опознан');

  const rawModLines = unidentified ? [] : extractModLines(item.raw);
  const mods: ParsedPriceMod[] = rawModLines.map((line, index) => {
    const matched = matchStatTemplate(line);
    const hl = isWaystone || isTablet ? highlightMapOrTabletMod(line) : {kind: 'neutral' as const};
    const priority = matched?.entry.priority ?? (hl.kind === 'valuable' ? 8 : 0);
    return {
      index,
      raw: line,
      statId: matched?.entry.id ?? null,
      label: matched?.entry.text ?? line,
      value: matched?.value ?? null,
      selected: Boolean(matched && priority >= 8),
      priority,
      highlight: hl.kind,
      highlightReason: hl.reason,
    };
  });

  // Auto-select top 3 matched mods if more than 3 were flagged, so search isn't overly restrictive.
  const selectedMatched = mods.filter(m => m.selected && m.statId).sort((a, b) => b.priority - a.priority);
  if (selectedMatched.length > 3) {
    const keep = new Set(selectedMatched.slice(0, 3).map(m => m.index));
    for (const m of mods) {
      if (m.selected && !keep.has(m.index)) m.selected = false;
    }
  }

  const isStackableOrCacheable =
    item.rarity === 'Валюта'
    || item.rarity === 'Уникальный'
    || item.rarity === 'Камень'
    || /omen|splinter|essence|rune|soul core|catalyst|distilled|liquid/i.test(item.itemClass + ' ' + item.name);
  const mode: PriceCheckMode = isStackableOrCacheable && !isTablet && !isWaystone ? 'fast-cache' : 'exact-trade';

  return {
    raw: item.raw,
    name: item.name,
    base: item.base,
    rarity: item.rarity,
    itemClass: item.itemClass,
    category: item.category,
    itemLevel: item.itemLevel ? Number(item.itemLevel) : undefined,
    waystoneTier,
    quality: qualityMatch ? Number(qualityMatch[1]) : undefined,
    sockets,
    corrupted,
    unidentified,
    isWaystone,
    isTablet,
    mode,
    mods,
    dangerCount: mods.filter(m => m.highlight === 'danger').length,
    valuableCount: mods.filter(m => m.highlight === 'valuable').length,
  };
}

export function applyTolerance(value: number, tolerancePct: PriceTolerancePct): number {
  if (tolerancePct === 0) return value;
  const factor = 1 - tolerancePct / 100;
  return value >= 0 ? Math.floor(value * factor) : Math.ceil(value * (1 + tolerancePct / 100));
}

export type PriceCheckSearchPayload = {
  query: {
    status: {option: 'securable' | 'online'};
    name?: string;
    type?: string;
    stats: [{type: 'and'; filters: {id: string; value: {min?: number; max?: number}}[]}];
    filters?: Record<string, unknown>;
  };
  sort: {price: 'asc'};
};

/**
 * Builds an official PoE 2 `/api/trade2/search/poe2/<league>` JSON payload from analyzed item + user checkboxes.
 */
/** Optional overrides from the price-check panel; omitted fields keep the old automatic behaviour. */
export type PriceCheckOptions = {
  /** Per-mod minimum typed by the user (`null` = search the stat without a minimum). */
  mins?: Readonly<Record<number, number | null>>;
  /** `securable` = instant buyout, `online` = seller online (whisper). */
  status?: 'securable' | 'online';
  itemLevelMin?: number;
  qualityMin?: number;
  socketsMin?: number;
  /** `auto` = only filter when the item itself is corrupted (old behaviour). */
  corrupted?: 'auto' | 'any' | 'yes' | 'no';
};

/** Default minimum for a mod: rolled value minus the tolerance, or null when the mod has no number. */
export function defaultModMin(mod: ParsedPriceMod, tolerancePct: PriceTolerancePct): number | null {
  return mod.value !== null ? applyTolerance(mod.value, tolerancePct) : null;
}

export function buildPriceCheckPayload(
  item: AnalyzedPriceItem,
  selectedIndices: readonly number[],
  tolerancePct: PriceTolerancePct = 10,
  options: PriceCheckOptions = {},
): PriceCheckSearchPayload {
  const chosenSet = new Set(selectedIndices);
  const statFilters = item.mods
    .filter(m => chosenSet.has(m.index) && m.statId)
    .map(m => {
      const min = options.mins && m.index in options.mins ? options.mins[m.index] : defaultModMin(m, tolerancePct);
      return {id: m.statId!, value: min !== null && Number.isFinite(min) ? {min} : {}};
    });

  const isUnique = item.rarity === 'Уникальный';
  const typeValue = item.base || (!isUnique ? item.name : '');
  const filters: Record<string, unknown> = {};
  const misc: Record<string, unknown> = {};
  const positive = (value?: number) => value !== undefined && Number.isFinite(value) && value > 0;

  if (item.rarity === 'Редкий') {
    filters.type_filters = {filters: {rarity: {option: 'rare'}}};
  }
  if (item.isWaystone && item.waystoneTier) {
    filters.map_filters = {filters: {map_tier: {min: item.waystoneTier}}};
  }
  const corrupted = options.corrupted ?? 'auto';
  if ((corrupted === 'auto' && item.corrupted) || corrupted === 'yes') misc.corrupted = {option: 'true'};
  else if (corrupted === 'no') misc.corrupted = {option: 'false'};
  if (positive(options.itemLevelMin)) misc.ilvl = {min: options.itemLevelMin};
  if (positive(options.qualityMin)) misc.quality = {min: options.qualityMin};
  if (Object.keys(misc).length) filters.misc_filters = {filters: misc};
  if (positive(options.socketsMin)) filters.equipment_filters = {filters: {rune_sockets: {min: options.socketsMin}}};

  return {
    query: {
      status: {option: options.status ?? 'securable'},
      ...(isUnique && item.name ? {name: item.name} : {}),
      ...(typeValue ? {type: typeValue} : {}),
      stats: [{type: 'and', filters: statFilters}],
      ...(Object.keys(filters).length ? {filters} : {}),
    },
    sort: {price: 'asc'},
  };
}

export async function buildPriceCheckTradeUrl(
  league: string,
  item: AnalyzedPriceItem,
  selectedIndices: readonly number[],
  tolerancePct: PriceTolerancePct = 10,
  options: PriceCheckOptions = {},
): Promise<string> {
  const payload = buildPriceCheckPayload(item, selectedIndices, tolerancePct, options);
  if (!payload.query.type && !payload.query.name) return tradeHome(league);
  return encodeTradeQuery(league, payload.query);
}
