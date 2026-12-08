import {parseItemPreview} from './itemPreview.ts';
import statCatalog from './trade2Stats.json' with {type: 'json'};
import priceStats from './tradeData/priceStats.json' with {type: 'json'};
import {encodeTradeQuery, tradeHome} from './tradeQuery.ts';
import {classifyWaystoneMod, waystoneHeaderStats, type ModHighlightKind, type WaystoneHeaderStat} from './waystoneMods.ts';

export type {ModHighlightKind, WaystoneHeaderStat};

export type StatCatalogEntry = {
  id: string;
  text: string;
  ru?: string;
  priority?: number;
};

/** Where a mod line comes from; decides which Trade id family (`explicit.` / `implicit.` …) is searched. */
export type PriceModType = 'explicit' | 'implicit' | 'enchant' | 'rune' | 'fractured' | 'desecrated' | 'crafted' | 'pseudo';

export type ParsedPriceMod = {
  index: number;
  raw: string;
  /** First Trade id for this mod (kept for older callers); `tradeIds` has all of them. */
  statId: string | null;
  /** All Trade ids for the line's mod type. Several ids (local + global) are searched as "any of". */
  tradeIds: string[];
  modType: PriceModType;
  /** English stat template from the stat db, or the raw line when unknown. */
  label: string;
  /** Value in Trade terms (sign/inversion applied, multi-value averaged); null for flag mods. */
  value: number | null;
  /** 1 = higher is better (search a minimum), -1 = lower is better (search a maximum). */
  better: 1 | -1;
  /** Option stats (e.g. "+# to Level of all Arc Skills") are searched as `id|option`. */
  option?: number;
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
  /** Trade category id (`armour.chest`, `map.waystone` …) when the item class is known. */
  tradeCategory?: string;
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
  /** Base name is not plain English (RU client): Trade can't search it by `type`, so the category is used. */
  localizedBase: boolean;
  mode: PriceCheckMode;
  mods: ParsedPriceMod[];
  /** Pseudo totals like Awakened PoE Trade (total resistances, life, attributes). Indices start at 1000. */
  pseudoMods: ParsedPriceMod[];
  dangerCount: number;
  valuableCount: number;
  /** Waystone header totals (Item Rarity, Rare Monsters, Monster Rarity…), graded for highlighting. Empty for other items. */
  mapHeader: WaystoneHeaderStat[];
};

/* ---------------------------------------------------------------- stat db */

type DbMatcher = [string, number?, number?];
type DbStat = {
  r: string;
  ids: Partial<Record<PriceModType, string[]>>;
  en: DbMatcher[];
  ru?: DbMatcher[];
  b?: number;
  inv?: number;
  opt?: number;
  local?: number;
};

type Candidate = {
  stat: DbStat;
  negate: boolean;
  fixed?: number;
  /** One slot per number in the template: 'v' = rolled value, a number = literal that must match. */
  slots: ('v' | number)[];
};

const NUMBER = /[+-]?\d+(?:[.,]\d+)?/g;
const PLACEHOLDER = /\+?#|[+-]?\d+(?:\.\d+)?/g;
const MOD_TYPE_SUFFIX = /\s*\((implicit|enchant|rune|fractured|desecrated|crafted|augmented|неявн[а-я]*|руна|зачарован[а-я]*|расколот[а-я]*|осквернён[а-я]*|осквернен[а-я]*)\)\s*$/i;

/** Wording-insensitive key: "Map has 30% increased X in your Maps" and "#% increased X" compare equal. */
function looseKey(text: string): string {
  return templateKey(text).key
    .replace(/^(?:map|area) has /, '')
    .replace(/ (?:in your maps|in map|in area|found in your maps)$/, '')
    .replace(/^your maps have /, '');
}

/** Auto-select priority from the curated list, keyed by wording (its ids are not all trustworthy). */
const oldPriority = new Map<string, number>();
for (const entry of statCatalog.stats as StatCatalogEntry[]) {
  const key = looseKey(entry.text);
  if (entry.priority !== undefined) oldPriority.set(key, Math.max(entry.priority, oldPriority.get(key) ?? 0));
}

let index: {single: Map<string, Candidate[]>; multi: Map<string, Candidate[]>; byRef: Map<string, DbStat>} | null = null;

function templateKey(template: string): {key: string; slots: ('v' | number)[]} {
  const slots: ('v' | number)[] = [];
  const key = template.trim().replace(PLACEHOLDER, token => {
    slots.push(token.includes('#') ? 'v' : Number(token));
    return '#';
  }).replace(/[ \t]+/g, ' ').toLowerCase();
  return {key, slots};
}

function statIndex() {
  if (index) return index;
  const single = new Map<string, Candidate[]>();
  const multi = new Map<string, Candidate[]>();
  const byRef = new Map<string, DbStat>();
  const db = priceStats.stats as DbStat[];
  // The curated list (trade2Stats.json) goes last for "…in your Maps" tablet wordings EE2 lacks, but only
  // where EE2 confirms the id belongs to the same stat — some of its ids point at unrelated stats.
  const refsById = new Map<string, string[]>();
  for (const stat of db) {
    for (const [type, ids] of Object.entries(stat.ids)) {
      for (const id of ids ?? []) {
        const full = id.includes('.') ? id : `${type}.${id}`;
        refsById.set(full, [...(refsById.get(full) ?? []), looseKey(stat.r)]);
      }
    }
  }
  const curated: DbStat[] = (statCatalog.stats as StatCatalogEntry[])
    .filter(entry => refsById.get(entry.id)?.includes(looseKey(entry.text)))
    .map(entry => ({
      r: entry.text,
      ids: {[entry.id.split('.')[0] as PriceModType]: [entry.id]},
      en: [[entry.text]],
      ...(entry.ru ? {ru: [[entry.ru] as DbMatcher]} : {}),
    }));
  for (const stat of [...db, ...curated]) {
    if (!byRef.has(stat.r)) byRef.set(stat.r, stat);
    for (const [string, negate, fixed] of [...stat.en, ...(stat.ru ?? [])]) {
      const {key, slots} = templateKey(string);
      const target = key.includes('\n') ? multi : single;
      const list = target.get(key) ?? [];
      list.push({stat, negate: negate === 1, fixed, slots});
      target.set(key, list);
    }
  }
  index = {single, multi, byRef};
  return index;
}

function lineKey(line: string): {key: string; numbers: number[]} {
  const numbers: number[] = [];
  const key = line.trim().replace(NUMBER, token => {
    numbers.push(Number(token.replace(',', '.')));
    return '#';
  }).replace(/[ \t]+/g, ' ').toLowerCase();
  return {key, numbers};
}

function fullIds(stat: DbStat, type: PriceModType): string[] {
  return (stat.ids[type] ?? []).map(id => id.includes('.') ? id : `${type}.${id}`);
}

type MatchResult = {stat: DbStat; type: PriceModType; tradeIds: string[]; value: number | null; better: 1 | -1; option?: number};

function resolve(candidates: Candidate[] | undefined, numbers: number[], type: PriceModType): MatchResult | null {
  if (!candidates) return null;
  const fits = candidates.filter(c => c.slots.length === numbers.length
    && c.slots.every((slot, i) => slot === 'v' || slot === numbers[i]));
  if (!fits.length) return null;
  // Prefer a stat that has ids for this mod type; otherwise fall back to explicit ids.
  const pick = fits.find(c => c.stat.ids[type]) ?? fits.find(c => c.stat.ids.explicit) ?? fits[0];
  const usedType: PriceModType = pick.stat.ids[type] ? type : pick.stat.ids.explicit ? 'explicit' : (Object.keys(pick.stat.ids)[0] as PriceModType);
  const rolled = numbers.filter((_, i) => pick.slots[i] === 'v');
  let value: number | null = null;
  let option: number | undefined;
  if (pick.stat.opt) {
    option = pick.fixed;
    value = rolled.length ? rolled.reduce((a, b) => a + b, 0) / rolled.length : null;
  } else if (rolled.length) {
    value = rolled.reduce((a, b) => a + b, 0) / rolled.length;
    if (pick.negate) value = -Math.abs(value);
  } else if (pick.fixed !== undefined) {
    value = pick.fixed;
  }
  if (value !== null && pick.stat.inv) value = -value;
  if (value !== null) value = Math.round(value * 100) / 100;
  const statBetter = pick.stat.b ?? 1;
  const tradeBetter = pick.stat.inv ? -statBetter : statBetter;
  return {stat: pick.stat, type: usedType, tradeIds: fullIds(pick.stat, usedType), value, better: tradeBetter < 0 ? -1 : 1, option};
}

/** Matches one (or a multi-line) mod text against the full stat db. Exported for tests and tooling. */
export function matchStatLine(line: string, type: PriceModType = 'explicit'): MatchResult | null {
  const {single, multi} = statIndex();
  const table = line.includes('\n') ? multi : single;
  const {key, numbers} = lineKey(line);
  const direct = resolve(table.get(key), numbers, type);
  if (direct || line.includes('\n')) return direct;
  // Waystone/tablet wordings differ between patches and item kinds ("…in your Maps", "Map has …").
  for (const variant of [
    key.replace(/ in your maps$/, ' in map'),
    key.replace(/ in your maps$/, ''),
    'map has ' + key,
    'map has ' + key.replace(/ in your maps$/, ''),
    key.replace(/^your maps have /, 'map has '),
    key + ' in map',
  ]) {
    if (variant === key) continue;
    const hit = resolve(table.get(variant), numbers, type);
    if (hit) return hit;
  }
  return null;
}

/* ------------------------------------------------------------ item text */

type ModLine = {text: string; type: PriceModType};

function cleanLine(line: string): ModLine {
  let text = line.trim()
    // Advanced copy (Ctrl+Alt+C) shows roll ranges right after numbers: "+86(80-89) to maximum Life".
    .replace(/(\d)\((?:[+-]?\d+(?:\.\d+)?)[-–](?:[+-]?\d+(?:\.\d+)?)\)/g, '$1');
  let type: PriceModType = 'explicit';
  const suffix = text.match(MOD_TYPE_SUFFIX);
  if (suffix) {
    const tag = suffix[1].toLowerCase();
    if (/^implicit|^неявн/.test(tag)) type = 'implicit';
    else if (/^enchant|^зачарован/.test(tag)) type = 'enchant';
    else if (/^rune|^руна/.test(tag)) type = 'rune';
    else if (/^fractured|^расколот/.test(tag)) type = 'fractured';
    else if (/^desecrated|^осквернён|^осквернен/.test(tag)) type = 'desecrated';
    else if (tag === 'crafted') type = 'crafted';
    text = text.slice(0, suffix.index).trim();
  }
  return {text, type};
}

function extractModLines(raw: string): ModLine[] {
  const sections = raw
    .replace(/^﻿/, '')
    .split(/^[-]{4,}[ \t]*\r?$/m)
    .map(block => block.split(/\r?\n/).map(l => l.trim()).filter(Boolean))
    .filter(lines => lines.length > 0);
  if (sections.length <= 1) return [];

  const modLines: ModLine[] = [];
  for (let i = 1; i < sections.length; i++) {
    const block = sections[i];
    if (block.every(line => /^(?:Item Level|Уровень предмета|Requirements|Требования|Level|Уровень|Str|Dex|Int|Sockets|Гнёзда|Corrupted|Оскверн|Unidentified|Неопознан|Note:|Place into|Right click|Hold|Waystone Tier|Uses Remaining|Quality|Armour|Evasion|Energy Shield|Physical Damage|Critical|Attacks per Second|Reload Time)/i.test(line))) {
      continue;
    }
    for (const line of block) {
      if (/^(?:Corrupted|Оскверн|Unidentified|Неопознан|Item Level|Уровень предмета|Waystone Tier|Uses Remaining|Sockets|Note:|Place into|Right click|Cannot be used)/i.test(line)) continue;
      if (line.startsWith('{')) continue; // advanced-copy mod headers
      if (line.startsWith('"') && line.endsWith('"')) continue; // flavour text on uniques
      if (/\((?:augmented|unmet)\)$/i.test(line)) continue; // item properties, not mods
      // "Label: value" is usually an item property, but Russian mods also use it
      // ("Карта имеет дополнительных случайных свойств: 2"), so keep anything the stat db knows.
      if (/^[A-Za-zА-Яа-яЁё\s]+:\s/.test(line)
        && !/^(?:Area|Your Maps|Monsters|Players|Map)/i.test(line)
        && !matchStatLine(cleanLine(line).text)) continue;
      modLines.push(cleanLine(line));
    }
  }
  return modLines;
}

/** Item class → Trade category, English and Russian client names. */
const CATEGORY_RULES: [RegExp, string][] = [
  [/waystone|путев/i, 'map.waystone'],
  [/tablet|таблич/i, 'map.tablet'],
  [/body armou?r|нательн|доспех/i, 'armour.chest'],
  [/helmet|шлем/i, 'armour.helmet'],
  [/gloves|перчат/i, 'armour.gloves'],
  [/boots|сапог|обув/i, 'armour.boots'],
  [/buckler|баклер/i, 'armour.buckler'],
  [/shield|щит/i, 'armour.shield'],
  [/foci|focus|фокус/i, 'armour.focus'],
  [/quiver|колчан/i, 'armour.quiver'],
  [/ring|кольц/i, 'accessory.ring'],
  [/amulet|амулет/i, 'accessory.amulet'],
  [/belt|пояс/i, 'accessory.belt'],
  [/crossbow|арбалет/i, 'weapon.crossbow'],
  [/quarterstaff|quarterstaves|боев(?:ой|ые) посох/i, 'weapon.warstaff'],
  [/bow|лук/i, 'weapon.bow'],
  [/wand|жезл/i, 'weapon.wand'],
  [/sta(?:ff|ves)|посох/i, 'weapon.staff'],
  [/sceptre|скипетр/i, 'weapon.sceptre'],
  [/spear|копь/i, 'weapon.spear'],
  [/flail|цеп/i, 'weapon.flail'],
  [/two hand maces?|двуручн(?:ая|ые) булав/i, 'weapon.twomace'],
  [/one hand maces?|mace|булав/i, 'weapon.onemace'],
  [/talisman|талисман/i, 'weapon.talisman'],
  [/charm|оберег/i, 'flask.charm'],
  [/flask|флакон|фляг/i, 'flask'],
  [/jewel|самоцвет/i, 'jewel'],
];

function tradeCategoryFor(itemClass: string): string | undefined {
  return CATEGORY_RULES.find(([pattern]) => pattern.test(itemClass))?.[1];
}

/* ------------------------------------------------------------- pseudo */

const RES: {ref: string; fire?: 1; cold?: 1; lightning?: 1; chaos?: 1}[] = [
  {ref: '#% to All Resistances', fire: 1, cold: 1, lightning: 1, chaos: 1},
  {ref: '#% to all Elemental Resistances', fire: 1, cold: 1, lightning: 1},
  {ref: '#% to Fire Resistance', fire: 1},
  {ref: '#% to Cold Resistance', cold: 1},
  {ref: '#% to Lightning Resistance', lightning: 1},
  {ref: '#% to Fire and Lightning Resistances', fire: 1, lightning: 1},
  {ref: '#% to Fire and Cold Resistances', fire: 1, cold: 1},
  {ref: '#% to Cold and Lightning Resistances', cold: 1, lightning: 1},
  {ref: '#% to Chaos Resistance', chaos: 1},
  {ref: '#% to Fire and Chaos Resistances', fire: 1, chaos: 1},
  {ref: '#% to Cold and Chaos Resistances', cold: 1, chaos: 1},
  {ref: '#% to Lightning and Chaos Resistances', lightning: 1, chaos: 1},
];
const ATTR: {ref: string; str?: 1; dex?: 1; int?: 1}[] = [
  {ref: '# to all Attributes', str: 1, dex: 1, int: 1},
  {ref: '# to Strength', str: 1},
  {ref: '# to Dexterity', dex: 1},
  {ref: '# to Intelligence', int: 1},
  {ref: '# to Strength and Intelligence', str: 1, int: 1},
  {ref: '# to Strength and Dexterity', str: 1, dex: 1},
  {ref: '# to Dexterity and Intelligence', dex: 1, int: 1},
];

type Source = {mod: ParsedPriceMod; ref: string};

function pseudoRow(index: number, ref: string, value: number, sourceIndices: number[]): ParsedPriceMod | null {
  const stat = statIndex().byRef.get(ref);
  if (!stat?.ids.pseudo) return null;
  const label = ref.replace('+#', `+${Math.round(value)}`).replace('#', String(Math.round(value)));
  return {
    index, raw: label, statId: fullIds(stat, 'pseudo')[0], tradeIds: fullIds(stat, 'pseudo'), modType: 'pseudo',
    label: ref, value: Math.round(value), better: 1, selected: false, priority: 0, highlight: 'neutral',
    highlightReason: `Sum of lines ${sourceIndices.map(i => i + 1).join(', ')}`,
  };
}

/** Totals like Awakened PoE Trade: a pseudo row only appears when it sums two or more sources. */
function buildPseudoMods(mods: ParsedPriceMod[]): ParsedPriceMod[] {
  const sources: Source[] = mods.filter(m => m.statId && m.value !== null && m.modType !== 'enchant').map(mod => ({mod, ref: mod.label}));
  const rows: ParsedPriceMod[] = [];
  let next = 1000;
  const sum = (picked: {s: Source; k: number}[]) => picked.reduce((total, {s, k}) => total + (s.mod.value ?? 0) * k, 0);
  const add = (ref: string, picked: {s: Source; k: number}[], minSources = 2) => {
    if (picked.length < minSources) return;
    const row = pseudoRow(next++, ref, sum(picked), picked.map(p => p.s.mod.index));
    if (row) rows.push(row);
  };

  const resSources = sources.flatMap(s => {
    const info = RES.find(r => r.ref === s.ref);
    return info ? [{s, info}] : [];
  });
  const ele = resSources.filter(r => r.info.fire || r.info.cold || r.info.lightning)
    .map(r => ({s: r.s, k: (r.info.fire ?? 0) + (r.info.cold ?? 0) + (r.info.lightning ?? 0)}));
  // One "all elemental" line already counts three times, so it alone is worth a total.
  add('#% total Elemental Resistance', ele, ele.some(e => e.k > 1) ? 1 : 2);
  const all = resSources.map(r => ({s: r.s, k: (r.info.fire ?? 0) + (r.info.cold ?? 0) + (r.info.lightning ?? 0) + (r.info.chaos ?? 0)}));
  if (resSources.some(r => r.info.chaos) && ele.length) add('#% total Resistance', all, 2);
  for (const element of ['fire', 'cold', 'lightning', 'chaos'] as const) {
    const label = element === 'fire' ? 'Fire' : element === 'cold' ? 'Cold' : element === 'lightning' ? 'Lightning' : 'Chaos';
    add(`#% total to ${label} Resistance`, resSources.filter(r => r.info[element]).map(r => ({s: r.s, k: 1})));
  }

  add('+# total maximum Life', sources.filter(s => s.ref === '# to maximum Life').map(s => ({s, k: 1})));
  add('+# total maximum Mana', sources.filter(s => s.ref === '# to maximum Mana').map(s => ({s, k: 1})));
  add('+# total maximum Energy Shield', sources.filter(s => s.ref === '# to maximum Energy Shield' && s.mod.modType !== 'rune').map(s => ({s, k: 1})));

  const attrs = sources.flatMap(s => {
    const info = ATTR.find(a => a.ref === s.ref);
    return info ? [{s, k: (info.str ?? 0) + (info.dex ?? 0) + (info.int ?? 0)}] : [];
  });
  add('+# total to Attributes', attrs);
  return rows;
}

/* ------------------------------------------------------------ analysis */

/**
 * QOL-2: Classifies Waystone & Tablet mod lines as dangerous (red), valuable (gold), or neutral.
 */
export function highlightMapOrTabletMod(line: string): {kind: ModHighlightKind; reason?: string} {
  return classifyWaystoneMod(line);
}

/**
 * Stats that drive the price of a rare in PoE 2, per item slot (what Awakened PoE Trade / Exiled Exchange
 * pre-select, plus what top listings have in common). Priority ≥ 8 is searched by default.
 * `cats` limits a rule to Trade categories by prefix; no `cats` = any gear.
 */
const KEY_STATS: {re: RegExp; priority: number; cats?: string[]}[] = [
  // Skill levels make or break weapons, foci and amulets.
  {re: /^# to level of all .*skills$/i, priority: 12},
  // Boots without movement speed are near worthless.
  {re: /^#% increased movement speed$/i, priority: 12, cats: ['armour.boots']},
  {re: /^# to spirit$/i, priority: 10},
  // Martial weapons: local physical / elemental damage and attack speed are the whole item.
  {re: /^#% increased physical damage$/i, priority: 11, cats: ['weapon.']},
  {re: /^adds # to # (?:physical|fire|cold|lightning|chaos) damage$/i, priority: 11, cats: ['weapon.']},
  {re: /^#% increased attack speed$/i, priority: 10, cats: ['weapon.']},
  {re: /^#% increased attack speed$/i, priority: 9, cats: ['armour.gloves', 'accessory.', 'armour.quiver']},
  {re: /^adds # to # (?:physical|fire|cold|lightning|chaos) damage to attacks$/i, priority: 9, cats: ['armour.gloves', 'accessory.', 'armour.quiver']},
  {re: /critical (?:hit|strike) chance/i, priority: 8, cats: ['weapon.', 'armour.focus', 'armour.quiver', 'accessory.', 'armour.helmet', 'armour.gloves']},
  {re: /critical (?:damage bonus|strike multiplier)/i, priority: 8},
  // Casters.
  {re: /^#% increased spell damage$/i, priority: 10},
  {re: /^#% increased (?:fire|cold|lightning|chaos|elemental) (?:spell )?damage$/i, priority: 9, cats: ['weapon.wand', 'weapon.staff', 'weapon.sceptre', 'armour.focus', 'accessory.']},
  {re: /^#% increased cast speed$/i, priority: 9},
  {re: /^#% increased skill speed$/i, priority: 9},
  {re: /^#% increased projectile (?:damage|speed)$/i, priority: 8, cats: ['armour.quiver', 'weapon.bow', 'weapon.crossbow', 'weapon.spear']},
  // Survivability: life, resistances and the local defence %.
  {re: /^# to maximum life$/i, priority: 9},
  {re: /^#% to (?:all elemental resistances|(?:fire|cold|lightning)(?: and (?:fire|cold|lightning))? resistances?)$/i, priority: 8},
  {re: /^#% to chaos resistance$/i, priority: 7},
  {re: /^#% increased (?:armour|evasion rating|energy shield)(?:,? and (?:evasion|energy shield|armour)(?: rating)?)*$/i, priority: 8, cats: ['armour.']},
  {re: /^# to maximum energy shield$/i, priority: 8, cats: ['armour.', 'accessory.']},
  {re: /^# to (?:armour|evasion rating)$/i, priority: 7, cats: ['armour.']},
  // Nice-to-have: visible but not searched by default.
  {re: /^#% increased rarity of items found$/i, priority: 7},
  {re: /^# to (?:strength|dexterity|intelligence|all attributes)/i, priority: 5},
  {re: /^# to maximum mana$/i, priority: 5},
];

function keyStatPriority(label: string, tradeCategory?: string): number {
  let best = 0;
  for (const rule of KEY_STATS) {
    if (rule.cats && !(tradeCategory && rule.cats.some(cat => tradeCategory.startsWith(cat)))) continue;
    if (rule.re.test(label.trim())) best = Math.max(best, rule.priority);
  }
  return best;
}

function priorityFor(mod: MatchResult, tradeCategory?: string): number {
  return Math.max(oldPriority.get(looseKey(mod.stat.r)) ?? 0, keyStatPriority(mod.stat.r, tradeCategory));
}

export function analyzeItemForPriceCheck(raw: string): AnalyzedPriceItem | null {
  const item = parseItemPreview(raw);
  if (!item) return null;

  const isWaystone = /waystone|путев(?:ой|ые)\s+кам/i.test(item.itemClass + ' ' + item.name + ' ' + item.base);
  const isTablet = /tablet|таблич/i.test(item.itemClass + ' ' + item.name + ' ' + item.base);
  const waystoneTierMatch = raw.match(/(?:Waystone Tier|Тир путевого камня|Уровень путевого камня):\s*(\d+)/i)
    ?? item.name.match(/(?:Tier|уровень)\s+(\d+)/i)
    ?? item.base.match(/(?:Tier|уровень)\s+(\d+)/i);
  const waystoneTier = waystoneTierMatch ? Number(waystoneTierMatch[1]) : undefined;
  const qualityMatch = raw.match(/^(?:Quality|Качество)(?:\s*\([^)]*\))?:\s*\+?(\d+)%/im);
  const socketsMatch = raw.match(/^(?:Sockets|Гн[её]зда):\s*(.+)$/im);
  const sockets = socketsMatch ? socketsMatch[1].trim().split(/\s+/).filter(Boolean).length : undefined;
  const corrupted = item.flags.includes('Осквернён');
  const unidentified = item.flags.includes('Не опознан');
  const isUnique = item.rarity === 'Уникальный';

  const tradeCategory = tradeCategoryFor(item.itemClass);
  const lines = unidentified ? [] : extractModLines(item.raw);
  const mods: ParsedPriceMod[] = [];
  for (let i = 0; i < lines.length; i++) {
    // Multi-line mods (some uniques, jewels) are tried first as 3 and 2 joined lines.
    let matched: MatchResult | null = null;
    let used = 1;
    for (const span of [3, 2]) {
      if (i + span > lines.length) continue;
      const joined = lines.slice(i, i + span).map(l => l.text).join('\n');
      const hit = matchStatLine(joined, lines[i].type);
      if (hit) { matched = hit; used = span; break; }
    }
    matched ??= matchStatLine(lines[i].text, lines[i].type);
    const text = lines.slice(i, i + used).map(l => l.text).join('\n');
    const hl: {kind: ModHighlightKind; reason?: string; tier?: string} = isWaystone || isTablet ? classifyWaystoneMod(text) : {kind: 'neutral'};
    // Waystones rank by the conveyor's value tier, so "2 additional random Modifiers" beats a rarity roll.
    const tierPriority = hl.kind !== 'valuable' ? 0 : hl.tier === 'top' ? 12 : hl.tier === 'high' ? 10 : 8;
    const priority = matched ? (isWaystone || isTablet ? tierPriority : priorityFor(matched, tradeCategory)) : 0;
    mods.push({
      index: mods.length,
      raw: text,
      statId: matched?.tradeIds[0] ?? null,
      tradeIds: matched?.tradeIds ?? [],
      modType: matched?.type ?? lines[i].type,
      label: matched?.stat.r ?? text,
      value: matched?.value ?? null,
      better: matched?.better ?? 1,
      ...(matched?.option !== undefined ? {option: matched.option} : {}),
      selected: Boolean(matched) && !isUnique && hl.kind !== 'danger' && priority >= 8,
      priority,
      highlight: hl.kind,
      highlightReason: hl.reason,
    });
    i += used - 1;
  }

  const pseudoMods = isUnique || isWaystone || isTablet ? [] : buildPseudoMods(mods);
  // Like Awakened PoE Trade: when a total exists, search the total instead of each resistance line.
  const eleTotal = pseudoMods.find(p => p.label === '#% total Elemental Resistance');
  const lifeTotal = pseudoMods.find(p => p.label === '+# total maximum Life');
  for (const total of [eleTotal, lifeTotal]) {
    if (!total) continue;
    const covered = total === eleTotal
      ? (m: ParsedPriceMod) => RES.some(r => r.ref === m.label && !r.chaos)
      : (m: ParsedPriceMod) => m.label === '# to maximum Life';
    total.selected = true;
    total.priority = 9;
    for (const m of mods) if (covered(m)) m.selected = false;
  }

  // Auto-select at most the top 3 flagged mods (totals come on top), so the first search isn't overly restrictive.
  const selectedMatched = mods.filter(m => m.selected).sort((a, b) => b.priority - a.priority);
  if (selectedMatched.length > 3) {
    const keep = new Set(selectedMatched.slice(0, 3).map(m => m.index));
    for (const m of mods) if (m.selected && !keep.has(m.index)) m.selected = false;
  }

  const isStackableOrCacheable =
    item.rarity === 'Валюта'
    || isUnique
    || item.rarity === 'Камень'
    || /omen|splinter|essence|rune|soul core|catalyst|distilled|liquid/i.test(item.itemClass + ' ' + item.name);
  const mode: PriceCheckMode = isStackableOrCacheable && !isTablet && !isWaystone ? 'fast-cache' : 'exact-trade';
  const baseForSearch = item.base || (!isUnique ? item.name : '');

  return {
    raw: item.raw,
    name: item.name,
    base: item.base,
    rarity: item.rarity,
    itemClass: item.itemClass,
    category: item.category,
    tradeCategory,
    itemLevel: item.itemLevel ? Number(item.itemLevel) : undefined,
    waystoneTier,
    quality: qualityMatch ? Number(qualityMatch[1]) : undefined,
    sockets,
    corrupted,
    unidentified,
    isWaystone,
    isTablet,
    localizedBase: /[^\x20-\x7e]/.test(baseForSearch + (isUnique ? item.name : '')),
    mode,
    mods,
    pseudoMods,
    dangerCount: mods.filter(m => m.highlight === 'danger').length,
    valuableCount: mods.filter(m => m.highlight === 'valuable').length,
    mapHeader: isWaystone || isTablet ? waystoneHeaderStats(item.raw) : [],
  };
}

/* -------------------------------------------------------------- query */

export function applyTolerance(value: number, tolerancePct: PriceTolerancePct): number {
  // Small counts ("2 additional Modifiers", "+1 to Level") stay exact: −10% of 2 is not 1.
  if (tolerancePct === 0 || (Number.isInteger(value) && Math.abs(value) <= 5)) return value;
  // Loosen downwards for any sign: 85 → 76, −9 → −10.
  return Math.floor(value - Math.abs(value) * tolerancePct / 100);
}

/** Upper bound for lower-is-better mods: value plus the tolerance. */
function applyToleranceUp(value: number, tolerancePct: PriceTolerancePct): number {
  // Small counts ("2 additional Modifiers", "+1 to Level") stay exact: −10% of 2 is not 1.
  if (tolerancePct === 0 || (Number.isInteger(value) && Math.abs(value) <= 5)) return value;
  return Math.ceil(value + Math.abs(value) * tolerancePct / 100);
}

export type TradeStatus = 'securable' | 'available' | 'online' | 'any';
export type TradeCurrency = 'any' | 'exalted' | 'chaos' | 'divine';

type StatFilter = {id: string; value: {min?: number; max?: number}};
type StatGroup = {type: 'and'; filters: StatFilter[]} | {type: 'count'; value: {min: number}; filters: StatFilter[]};

export type PriceCheckSearchPayload = {
  query: {
    status: {option: TradeStatus};
    name?: string;
    type?: string;
    stats: [{type: 'and'; filters: StatFilter[]}, ...StatGroup[]];
    filters?: Record<string, unknown>;
  };
  sort: {price: 'asc'};
};

/** Optional overrides from the price-check panel; omitted fields keep the old automatic behaviour. */
export type PriceCheckOptions = {
  /** Per-mod minimum typed by the user (`null` = search the stat without a minimum). */
  mins?: Readonly<Record<number, number | null>>;
  /** Per-mod maximum typed by the user (`null` = no maximum). */
  maxs?: Readonly<Record<number, number | null>>;
  /** securable = instant buyout, available = instant or online, online = seller online, any = also offline. */
  status?: TradeStatus;
  itemLevelMin?: number;
  qualityMin?: number;
  socketsMin?: number;
  /** `auto` = only filter when the item itself is corrupted (old behaviour). */
  corrupted?: 'auto' | 'any' | 'yes' | 'no';
  /** Listing currency filter; `any` = Exalted-equivalent (no filter). */
  currency?: TradeCurrency;
  /** Maximum price in the chosen currency. */
  priceMax?: number;
  /** One listing per seller, so a price fixer with 20 copies doesn't fill the list. */
  collapse?: boolean;
  /** `base` = exact base type (default), `category` = any base of this item class, `name` = unique by name. */
  searchBy?: 'base' | 'category' | 'name';
  /** Waystone tier minimum; defaults to the item's own tier, `null` = no tier filter. */
  mapTierMin?: number | null;
};

/** Default bound for a mod from its rolled value: a minimum, or a maximum for lower-is-better mods. */
export function defaultModMin(mod: ParsedPriceMod, tolerancePct: PriceTolerancePct): number | null {
  if (mod.value === null || mod.better < 0) return null;
  return applyTolerance(mod.value, tolerancePct);
}

export function defaultModMax(mod: ParsedPriceMod, tolerancePct: PriceTolerancePct): number | null {
  if (mod.value === null || mod.better > 0) return null;
  return applyToleranceUp(mod.value, tolerancePct);
}

function allMods(item: AnalyzedPriceItem): ParsedPriceMod[] {
  return [...item.mods, ...(item.pseudoMods ?? [])];
}

/**
 * Builds an official PoE 2 `/api/trade2/search/poe2/<league>` JSON payload from analyzed item + user checkboxes.
 */
export function buildPriceCheckPayload(
  item: AnalyzedPriceItem,
  selectedIndices: readonly number[],
  tolerancePct: PriceTolerancePct = 10,
  options: PriceCheckOptions = {},
): PriceCheckSearchPayload {
  const chosen = new Set(selectedIndices);
  const andFilters: StatFilter[] = [];
  const groups: StatGroup[] = [];
  for (const mod of allMods(item)) {
    if (!chosen.has(mod.index) || !mod.statId) continue;
    const min = options.mins && mod.index in options.mins ? options.mins[mod.index] : defaultModMin(mod, tolerancePct);
    const max = options.maxs && mod.index in options.maxs ? options.maxs[mod.index] : defaultModMax(mod, tolerancePct);
    const value: StatFilter['value'] = {};
    if (min !== null && min !== undefined && Number.isFinite(min)) value.min = min;
    if (max !== null && max !== undefined && Number.isFinite(max)) value.max = max;
    const ids = (mod.tradeIds?.length ? mod.tradeIds : [mod.statId]).map(id => mod.option !== undefined ? `${id}|${mod.option}` : id);
    if (ids.length === 1) andFilters.push({id: ids[0], value});
    // Local and global versions of the same stat: "any of" like Exiled Exchange 2.
    else groups.push({type: 'count', value: {min: 1}, filters: ids.map(id => ({id, value}))});
  }

  const isUnique = item.rarity === 'Уникальный';
  const searchBy = options.searchBy ?? (item.localizedBase && item.tradeCategory ? 'category' : 'base');
  const typeValue = item.base || (!isUnique ? item.name : '');
  const filters: Record<string, unknown> = {};
  const typeFilters: Record<string, unknown> = {};
  const misc: Record<string, unknown> = {};
  const trade: Record<string, unknown> = {};
  const positive = (value?: number) => value !== undefined && Number.isFinite(value) && value > 0;

  if (item.rarity === 'Редкий') typeFilters.rarity = {option: 'rare'};
  if (searchBy === 'category' && item.tradeCategory) typeFilters.category = {option: item.tradeCategory};
  if (Object.keys(typeFilters).length) filters.type_filters = {filters: typeFilters};

  const tier = options.mapTierMin === undefined ? item.waystoneTier : options.mapTierMin;
  if (item.isWaystone && tier) filters.map_filters = {filters: {map_tier: {min: tier}}};
  const corrupted = options.corrupted ?? 'auto';
  if ((corrupted === 'auto' && item.corrupted) || corrupted === 'yes') misc.corrupted = {option: 'true'};
  else if (corrupted === 'no') misc.corrupted = {option: 'false'};
  if (positive(options.itemLevelMin)) misc.ilvl = {min: options.itemLevelMin};
  if (positive(options.qualityMin)) misc.quality = {min: options.qualityMin};
  if (Object.keys(misc).length) filters.misc_filters = {filters: misc};
  if (positive(options.socketsMin)) filters.equipment_filters = {filters: {rune_sockets: {min: options.socketsMin}}};

  const currency = options.currency && options.currency !== 'any' ? options.currency : undefined;
  if (currency || positive(options.priceMax)) {
    trade.price = {...(currency ? {option: currency} : {}), ...(positive(options.priceMax) ? {max: options.priceMax} : {})};
  }
  if (options.collapse) trade.collapse = {option: 'true'};
  if (Object.keys(trade).length) filters.trade_filters = {filters: trade};

  const useName = isUnique && item.name && searchBy !== 'category' && !/[^\x20-\x7e]/.test(item.name);
  const useType = searchBy !== 'category' && typeValue && !/[^\x20-\x7e]/.test(typeValue)
    && !(isUnique && options.searchBy === 'name' && false);
  return {
    query: {
      status: {option: options.status ?? 'securable'},
      ...(useName ? {name: item.name} : {}),
      ...(useType ? {type: typeValue} : {}),
      stats: [{type: 'and', filters: andFilters}, ...groups],
      ...(Object.keys(filters).length ? {filters} : {}),
    },
    sort: {price: 'asc'},
  };
}

/** True when the payload names something to search (a base, a unique or a category). */
export function payloadIsSearchable(payload: PriceCheckSearchPayload): boolean {
  const typeFilters = (payload.query.filters?.type_filters as {filters?: Record<string, unknown>} | undefined)?.filters;
  return Boolean(payload.query.type || payload.query.name || typeFilters?.category);
}

export type PriceEstimate = {
  /** Typical asking price among the cheapest realistic listings. */
  value: number;
  low: number;
  high: number;
  currency: string;
  confidence: 'high' | 'medium' | 'low';
  /** Listings the estimate is based on, and cheap "bait" listings that were ignored. */
  used: number;
  skipped: number;
};

type EstimateListing = {priceAmount: number; priceCurrency: string};

/**
 * Quick estimate from the cheapest listings (sorted by price), the way traders read Trade: drop bait
 * listings far below the rest, then take the middle of the next few. Only the most common currency counts.
 */
export function estimatePrice(listings: readonly EstimateListing[], total = listings.length): PriceEstimate | null {
  const valid = listings.filter(l => Number.isFinite(l.priceAmount) && l.priceAmount > 0 && l.priceCurrency);
  if (!valid.length) return null;
  const counts = new Map<string, number>();
  for (const l of valid) counts.set(l.priceCurrency.toLowerCase(), (counts.get(l.priceCurrency.toLowerCase()) ?? 0) + 1);
  const currency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let prices = valid.filter(l => l.priceCurrency.toLowerCase() === currency).map(l => l.priceAmount).sort((a, b) => a - b);
  const median = (values: number[]) => {
    const mid = Math.floor(values.length / 2);
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  };
  let skipped = 0;
  while (prices.length >= 4 && skipped < 3 && prices[0] < 0.5 * median(prices.slice(1))) {
    prices = prices.slice(1);
    skipped++;
  }
  const window = prices.slice(0, Math.min(5, prices.length));
  const low = window[0];
  const high = window[window.length - 1];
  const spread = low > 0 ? high / low : Infinity;
  const confidence: PriceEstimate['confidence'] = total >= 6 && window.length >= 4 && spread <= 2
    ? 'high'
    : total >= 3 && window.length >= 3 && spread <= 4 ? 'medium' : 'low';
  return {value: median(window), low, high, currency, confidence, used: window.length, skipped};
}

export async function buildPriceCheckTradeUrl(
  league: string,
  item: AnalyzedPriceItem,
  selectedIndices: readonly number[],
  tolerancePct: PriceTolerancePct = 10,
  options: PriceCheckOptions = {},
): Promise<string> {
  const payload = buildPriceCheckPayload(item, selectedIndices, tolerancePct, options);
  if (!payloadIsSearchable(payload)) return tradeHome(league);
  return encodeTradeQuery(league, payload.query);
}
