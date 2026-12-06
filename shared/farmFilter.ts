export type FarmMechanic = 'All' | 'Abyss' | 'Delirium' | 'Breach' | 'Ritual' | 'Expedition' | 'Tablets';
export type FarmBudget = 'all' | 'low' | 'medium' | 'high';

export type FarmStat = {label: string; value: string};

export type FarmStrategyEntry = {
  name: string;
  investment?: string | null;
  atlas?: string | null;
  video?: string | null;
  sections: {title: string; content: string}[];
  source?: string;
  patch?: string;
  verifiedAt?: string;
  /** User farms only: free-form category (a mechanic name or the user's own). */
  category?: string;
  /** User farms only: key facts shown as tiles. Built-in farms derive these from "Strategy overview". */
  stats?: FarmStat[];
};

export type CustomFarm = FarmStrategyEntry & {id: string; category: string; custom: true; difficulty?: number; tier?: string};
export type CustomFarmStore = {categories: string[]; farms: CustomFarm[]};

export const FARM_MECHANICS: readonly FarmMechanic[] = [
  'All', 'Abyss', 'Delirium', 'Breach', 'Ritual', 'Expedition', 'Tablets',
];

export function detectFarmMechanics(entry: Pick<FarmStrategyEntry, 'name' | 'sections'> & {category?: string}): FarmMechanic[] {
  if (entry.category) {
    const known = FARM_MECHANICS.find(item => item !== 'All' && item.toLowerCase() === entry.category!.toLowerCase());
    if (known) return [known];
  }
  const patterns: [Exclude<FarmMechanic, 'All'>, RegExp][] = [
    ['Abyss', /abyss|amanamu/],
    ['Delirium', /delirium|simulacrum|splinter|fracturing mirror/],
    ['Breach', /breach|hiveblood/],
    ['Ritual', /ritual|nameless|omen/],
    ['Expedition', /expedition|logbook|aldur'?s saga|remnant/],
  ];
  const name = entry.name.toLowerCase();
  const hay = (entry.name + ' ' + entry.sections.slice(0, 3).map(s => s.content).join(' ')).toLowerCase();
  // The mechanic named in the title comes first: it is the farm's main category.
  const primary = patterns.find(([, pattern]) => pattern.test(name))?.[0] ?? (/tablet/.test(name) ? 'Tablets' : undefined);
  const found: FarmMechanic[] = primary ? [primary] : [];
  for (const [mechanic, pattern] of patterns) if (!found.includes(mechanic) && pattern.test(hay)) found.push(mechanic);
  if (/tablet/.test(name) && !found.includes('Tablets')) found.push('Tablets');
  return found.length ? found : ['Tablets'];
}

/** The category a farm is grouped under: the user's own for custom farms, else the main mechanic. */
export function farmCategory(entry: FarmStrategyEntry): string {
  return entry.category?.trim() || detectFarmMechanics(entry)[0];
}

export function normalizeFarmBudget(investment?: string | null): Exclude<FarmBudget, 'all'> {
  const raw = (investment ?? '').trim().toLowerCase();
  if (!raw) return 'medium';
  if (/very high|high/.test(raw) && !/low|medium/.test(raw)) return 'high';
  if (/✦✦✦✦/.test(raw)) return 'high';
  if (/low|✦✧✧✧✧|✦✦✧✧✧/.test(raw)) return 'low';
  if (/medium to (?:very )?high/.test(raw)) return 'high';
  return 'medium';
}

export function budgetLabelRu(budget: Exclude<FarmBudget, 'all'>): string {
  if (budget === 'low') return 'Low';
  if (budget === 'high') return 'High';
  return 'Medium';
}

export function filterFarmStrategies<T extends FarmStrategyEntry>(
  list: readonly T[],
  filter: {mechanic: string; budget: FarmBudget; query: string},
): T[] {
  const q = filter.query.trim().toLowerCase();
  return list.filter(entry => {
    if (filter.mechanic !== 'All') {
      const own = entry.category?.trim();
      const matches = own
        ? own.toLowerCase() === filter.mechanic.toLowerCase()
        : detectFarmMechanics(entry).includes(filter.mechanic as FarmMechanic);
      if (!matches) return false;
    }
    if (filter.budget !== 'all' && normalizeFarmBudget(entry.investment) !== filter.budget) return false;
    if (q) {
      const hay = (entry.name + ' ' + (entry.investment ?? '') + ' ' + (entry.category ?? '') + ' ' +
        (entry.stats ?? []).map(s => s.label + ' ' + s.value).join(' ') + ' ' +
        entry.sections.map(s => s.title + ' ' + s.content).join(' ')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// ---------- Content parsing (the guides use a tiny markdown: `| a | b |` tables and `- ` lists) ----------

export type FarmBlock =
  | {kind: 'table'; head: string[]; rows: string[][]}
  | {kind: 'list'; items: string[]}
  | {kind: 'text'; text: string};

const tableCells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());

export function parseFarmContent(content: string): FarmBlock[] {
  const blocks: FarmBlock[] = [];
  for (const line of content.replace(/\r/g, '').split('\n')) {
    const trimmed = line.trim();
    const last = blocks.at(-1);
    if (!trimmed) {
      if (last?.kind === 'text') blocks.push({kind: 'text', text: ''});
      continue;
    }
    if (/^\|.*\|$/.test(trimmed)) {
      const cells = tableCells(trimmed);
      if (cells.every(cell => /^:?-{2,}:?$/.test(cell))) continue;
      if (last?.kind === 'table') last.rows.push(cells);
      else blocks.push({kind: 'table', head: cells, rows: []});
    } else if (/^[-•*]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^[-•*]\s+/, '');
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({kind: 'list', items: [item]});
    } else if (last?.kind === 'text' && last.text) {
      last.text += '\n' + trimmed;
    } else if (last?.kind === 'text') {
      last.text = trimmed;
    } else {
      blocks.push({kind: 'text', text: trimmed});
    }
  }
  return blocks.filter(block => block.kind !== 'text' || block.text);
}

/** Key facts of a farm: the user's stats, or the two-column "Strategy overview" table of a built-in guide. */
export function farmOverview(entry: FarmStrategyEntry): FarmStat[] {
  if (entry.stats?.length) return entry.stats.filter(stat => stat.label.trim() && stat.value.trim());
  const section = entry.sections.find(part => /overview/i.test(part.title));
  if (!section) return [];
  const table = parseFarmContent(section.content).find(block => block.kind === 'table');
  if (!table || table.kind !== 'table') return [];
  return table.rows.filter(row => row.length >= 2 && row[0] && row[1]).map(([label, value]) => ({label, value}));
}

const statValue = (stats: FarmStat[], pattern: RegExp) => stats.find(stat => pattern.test(stat.label))?.value;

export function farmTier(entry: FarmStrategyEntry & {tier?: string}): string | undefined {
  const raw = entry.tier || statValue(farmOverview(entry), /^tier$/i);
  const letter = raw?.match(/\b([SABCD])\b/i)?.[1];
  return letter?.toUpperCase();
}

/** 1-5 on the guides' ★ scale; "Low/Medium/High" words map onto it. */
export function farmDifficulty(entry: FarmStrategyEntry & {difficulty?: number}): number | undefined {
  if (entry.difficulty && entry.difficulty >= 1 && entry.difficulty <= 5) return Math.round(entry.difficulty);
  const raw = statValue(farmOverview(entry), /difficulty/i);
  if (!raw) return undefined;
  const stars = (raw.match(/★/g) ?? []).length;
  if (stars) return stars;
  if (/very high/i.test(raw)) return 5;
  if (/high/i.test(raw)) return 4;
  if (/medium/i.test(raw)) return 3;
  if (/low/i.test(raw)) return 2;
  return undefined;
}

/** Headline profit claim, if the guide states one ("About 45+ Div/hour", "5-8 Div"). */
export function farmProfit(entry: FarmStrategyEntry): string | undefined {
  const stats = farmOverview(entry);
  const stated = stats.find(stat => /profit|expected reward|доход|прибыль/i.test(stat.label) && /\d/.test(stat.value))?.value;
  if (stated) return stated.replace(/^about\s+/i, '~').replace(/\s+if run fast$/i, '');
  for (const part of entry.sections) {
    if (!/profit/i.test(part.title)) continue;
    const match = part.content.match(/\d[\d.,+-]*\s*(?:-\s*\d[\d.,+]*\s*)?(?:div(?:ine)?s?|ex(?:alted)?)(?:\s*\/\s*(?:hour|h|map))?/i);
    if (match) return match[0].trim();
  }
  return undefined;
}

// ---------- Highlighting numbers and game terms inside guide text ----------

export type FarmToken = {text: string; tone?: 'num' | 'tier' | 'currency' | 'warn' | 'stars'};

const TOKEN_PATTERN = new RegExp([
  String.raw`(?<stars>[★☆✦✧]{2,})`,
  String.raw`(?<tier>\bT1[0-7]\b|\b[SABC] Tier\b|\b\d-mod(?:\+)?\b)`,
  String.raw`(?<currency>\b\d[\d.,]*\+?\s*(?:-\s*\d[\d.,]*\+?\s*)?(?:Div(?:ine)?s?|Exalted|Ex|Chaos)\b(?:\s*\/\s*(?:hour|h|map))?|\bDivine Orbs?\b|\bMirror of Kalandra\b|\bHeadhunter\b|\bMageblood\b)`,
  String.raw`(?<num>[+-]?\d[\d.,]*\s*(?:-\s*\d[\d.,]*)?\s*%|\b\d+x\b|\b\d[\d.,]*\+)`,
  String.raw`(?<warn>\b(?:mandatory|required|avoid|do not|don't|never|warning|dangerous)\b)`,
].join('|'), 'gi');

export function highlightFarmText(text: string): FarmToken[] {
  const tokens: FarmToken[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) tokens.push({text: text.slice(last, index)});
    const groups = match.groups ?? {};
    const tone = (['stars', 'tier', 'currency', 'num', 'warn'] as const).find(name => groups[name]);
    tokens.push({text: match[0], tone});
    last = index + match[0].length;
  }
  if (last < text.length) tokens.push({text: text.slice(last)});
  return tokens;
}

// ---------- User farms ----------

export const EMPTY_FARM_STORE: CustomFarmStore = {categories: [], farms: []};

const cleanText = (value: unknown, max = 4000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const cleanUrl = (value: unknown) => {
  const text = cleanText(value, 600);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

/** Validates whatever came out of storage so a hand-edited or old record can't break the tab. */
export function normalizeFarmStore(raw: unknown): CustomFarmStore {
  if (!raw || typeof raw !== 'object') return {categories: [], farms: []};
  const source = raw as {categories?: unknown; farms?: unknown};
  const farms: CustomFarm[] = [];
  const ids = new Set<string>();
  for (const item of Array.isArray(source.farms) ? source.farms : []) {
    if (!item || typeof item !== 'object') continue;
    const farm = item as Record<string, unknown>;
    const name = cleanText(farm.name, 120);
    if (!name) continue;
    let id = cleanText(farm.id, 80) || 'farm-' + name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-');
    while (ids.has(id)) id += '-1';
    ids.add(id);
    const difficulty = Number(farm.difficulty);
    farms.push({
      id,
      custom: true,
      name,
      category: cleanText(farm.category, 60) || DEFAULT_FARM_CATEGORY,
      investment: cleanText(farm.investment, 60) || null,
      tier: cleanText(farm.tier, 4) || undefined,
      difficulty: difficulty >= 1 && difficulty <= 5 ? Math.round(difficulty) : undefined,
      atlas: cleanUrl(farm.atlas),
      video: cleanUrl(farm.video),
      stats: (Array.isArray(farm.stats) ? farm.stats : [])
        .map(stat => ({label: cleanText((stat as FarmStat)?.label, 60), value: cleanText((stat as FarmStat)?.value, 200)}))
        .filter(stat => stat.label && stat.value)
        .slice(0, 16),
      sections: (Array.isArray(farm.sections) ? farm.sections : [])
        .map(part => ({title: cleanText((part as {title?: unknown})?.title, 120), content: cleanText((part as {content?: unknown})?.content)}))
        .filter(part => part.title || part.content)
        .map(part => ({title: part.title || 'Notes', content: part.content}))
        .slice(0, 30),
      verifiedAt: cleanText(farm.verifiedAt, 10) || undefined,
    });
  }
  const categories = [...new Set([
    ...(Array.isArray(source.categories) ? source.categories : []).map(value => cleanText(value, 60)).filter(Boolean),
    ...farms.map(farm => farm.category),
  ])];
  return {categories, farms};
}

export function upsertCustomFarm(store: CustomFarmStore, farm: CustomFarm): CustomFarmStore {
  const exists = store.farms.some(item => item.id === farm.id);
  return normalizeFarmStore({
    categories: [...store.categories, farm.category],
    farms: exists ? store.farms.map(item => (item.id === farm.id ? farm : item)) : [...store.farms, farm],
  });
}

export function removeCustomFarm(store: CustomFarmStore, id: string): CustomFarmStore {
  return {...store, farms: store.farms.filter(item => item.id !== id)};
}

export const DEFAULT_FARM_CATEGORY = 'My farms';

/** Deletes a user category; its farms move to the fallback so nothing is lost silently. */
export function removeFarmCategory(store: CustomFarmStore, category: string, fallback = DEFAULT_FARM_CATEGORY): CustomFarmStore {
  return normalizeFarmStore({
    categories: store.categories.filter(item => item !== category),
    farms: store.farms.map(farm => (farm.category === category ? {...farm, category: fallback} : farm)),
  });
}
