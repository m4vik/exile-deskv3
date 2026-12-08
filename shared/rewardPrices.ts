/**
 * Reward prices on screen: OCR lines → item names → prices.
 *
 * Windows OCR returns whole text lines with boxes. A reward window (Runes of Aldur Remnant recipes,
 * Expedition vendors, Ritual altar) shows item names, sometimes with a stack size ("3x Chaos Orb",
 * "Greater Rune of Leadership x2"), next to UI chrome ("Inscribe", "Requires Level 45"). Lines are matched
 * to known item names with a tolerant edit distance, because OCR confuses letters ("Firc" for "Fire",
 * "0rb" for "Orb"); short or generic lines never match.
 */

import runeData from './runes.json' with {type: 'json'};

/** Rune names of the current PoE 2 patch (see shared/runes.json; update the data there, not here). */
export const RUNE_NAMES: readonly string[] = runeData.entries;
// Compared in normalized form, like every key ("Lesser" is stored as "iesser": l is folded to i).
const TIER_WORDS = new Set(runeData.tierWords.map(word => normalizeName(word)));

export type OcrLine = {text: string; x: number; y: number; w: number; h: number};
export type PriceQuote = {name: string; divine: number; category: string};
export type PriceBook = {quotes: PriceQuote[]; exaltedPerDivine: number | null; league: string; received: number; stale: boolean};

export type RewardMatch = {
  name: string;
  /** How sure the match is, 0–1 (1 = exact). */
  score: number;
  quantity: number;
  /** Value of one item in Divine Orbs; null when the item has no market price. */
  each: number | null;
  total: number | null;
  category?: string;
  /** Where to draw the tag, in the same pixels as the OCR boxes. */
  x: number; y: number; w: number; h: number;
  text: string;
};

/** OCR look-alikes folded together before comparing: 0→o, 1/l→i, 5→s, rn→m. */
export function normalizeName(text: string): string {
  return text.toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/rn/g, 'm')
    .replace(/[0]/g, 'o').replace(/[1|l]/g, 'i').replace(/5/g, 's')
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Stack size written next to a reward: "3x Name", "3 x Name", "Name x3", "Name (3)". */
export function parseQuantity(text: string): {quantity: number; rest: string} {
  const clean = text.trim();
  let m = /^(\d{1,4})\s*[x×X]\s+(.+)$/.exec(clean) ?? /^(\d{1,4})\s+(?=[A-Za-z])(.+)$/.exec(clean);
  if (m) return {quantity: Math.max(1, Number(m[1])), rest: m[2]};
  m = /^(.+?)\s*(?:[x×X]\s*(\d{1,4})|\((\d{1,4})\))$/.exec(clean);
  if (m) return {quantity: Math.max(1, Number(m[2] ?? m[3])), rest: m[1]};
  return {quantity: 1, rest: clean};
}

/** Lines that are UI text, not item names. */
const CHROME = /^(?:inscribe|craft|accept|decline|close|reward|rewards|select|choose|confirm|cancel|requires|level|stack size|verisium|waves?|bonus reward|runeshape|remnant|tribute|reroll|defer|buy|sell|cost|price|purchase|trade|exchange)\b/i;

export function isChrome(text: string): boolean {
  const letters = text.replace(/[^a-z]/gi, '');
  return letters.length < 4 || CHROME.test(text.trim()) || /^[\d\s.,:%/+-]+$/.test(text);
}

/** Levenshtein distance with an early exit once `limit` is passed. */
export function editDistance(a: string, b: string, limit = Infinity): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

export type NameIndex = {entries: {name: string; key: string}[]; exact: Map<string, string>};

export function buildNameIndex(names: Iterable<string>): NameIndex {
  const exact = new Map<string, string>();
  for (const name of names) {
    const key = normalizeName(name);
    if (key.length >= 3 && !exact.has(key)) exact.set(key, name);
  }
  return {entries: [...exact].map(([key, name]) => ({key, name})), exact};
}

/** Best item name for a piece of text, or null. Short names must match exactly. */
export function matchName(index: NameIndex, text: string): {name: string; score: number} | null {
  const key = normalizeName(text);
  if (key.length < 3) return null;
  const hit = index.exact.get(key);
  if (hit) return {name: hit, score: 1};
  if (key.length < 6) return null;
  const limit = Math.max(1, Math.floor(key.length * 0.18));
  let best: {name: string; score: number} | null = null;
  for (const entry of index.entries) {
    if (entry.key.length < 6 || Math.abs(entry.key.length - key.length) > limit) continue;
    const distance = editDistance(key, entry.key, limit);
    if (distance > limit) continue;
    const score = 1 - distance / Math.max(key.length, entry.key.length);
    if (!best || score > best.score) best = {name: entry.name, score};
  }
  return best && best.score >= 0.8 ? best : null;
}

/**
 * True when a shorter name sits inside a longer one: "Ward Rune" in "Lesser Ward Rune" (a tier word
 * right before it) or in any longer name that the index knows. Such a match would price the wrong item.
 */
function isPartOfLongerName(index: NameIndex, key: string, at: number, name: string): boolean {
  const word = key.slice(0, at).trim().split(' ').pop() ?? '';
  if (!word) return false;
  if (TIER_WORDS.has(word)) return true;
  return index.exact.has(normalizeName(`${word} ${name}`));
}

/**
 * Item names inside one OCR line. OCR often joins neighbouring rewards into one line, so after the
 * whole line, known names are also searched as substrings (longest first); their tag is placed at
 * the matching part of the line box, estimated from the character position.
 */
export function namesInLine(index: NameIndex, line: OcrLine): {name: string; score: number; quantity: number; x: number; w: number}[] {
  if (isChrome(line.text)) return [];
  const {quantity, rest} = parseQuantity(line.text);
  const whole = matchName(index, rest);
  if (whole) return [{...whole, quantity, x: line.x, w: line.w}];
  const key = normalizeName(line.text);
  const found: {name: string; score: number; quantity: number; x: number; w: number}[] = [];
  const taken: [number, number][] = [];
  for (const entry of [...index.entries].sort((a, b) => b.key.length - a.key.length)) {
    if (entry.key.length < 8) continue;
    const at = key.indexOf(entry.key);
    if (at < 0 || taken.some(([a, b]) => at < b && at + entry.key.length > a)) continue;
    if (isPartOfLongerName(index, key, at, entry.key)) continue;
    taken.push([at, at + entry.key.length]);
    // Digits are folded away in the key, so the stack size is read from the original text.
    const first = entry.name.split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const before = new RegExp(`(\\d{1,4})\\s*[x×]?\\s*${first}`, 'i').exec(line.text);
    found.push({
      name: entry.name, score: 0.95, quantity: before ? Number(before[1]) : 1,
      x: line.x + line.w * (at / key.length), w: line.w * (entry.key.length / key.length),
    });
  }
  return found;
}

/** Prices every recognised reward and sorts by total value, most valuable first; unpriced last. */
export function priceRewards(lines: readonly OcrLine[], book: PriceBook, extraNames: Iterable<string> = []): RewardMatch[] {
  const byName = new Map(book.quotes.map(q => [q.name, q]));
  const index = buildNameIndex([...book.quotes.map(q => q.name), ...extraNames]);
  const out: RewardMatch[] = [];
  for (const line of lines) {
    for (const hit of namesInLine(index, line)) {
      const quote = byName.get(hit.name);
      out.push({
        name: hit.name, score: hit.score, quantity: hit.quantity,
        each: quote ? quote.divine : null, total: quote ? quote.divine * hit.quantity : null, category: quote?.category,
        x: hit.x, y: line.y, w: hit.w, h: line.h, text: line.text,
      });
    }
  }
  return out.sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
}

/** Parses a poe.ninja exchange overview (as served by the market server's /v1/overview) into Divine prices. */
export function parseOverview(payload: unknown, category: string): {quotes: PriceQuote[]; exaltedPerDivine: number | null} {
  const body = payload as {core?: {primary?: string; rates?: Record<string, number>; items?: {id: string; name: string}[]}; items?: {id: string; name: string}[]; lines?: {id: string; primaryValue: number}[]} | null;
  const primary = body?.core?.primary;
  const rates = body?.core?.rates ?? {};
  const scale = primary === 'divine' ? 1 : rates.divine;
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0 || !Array.isArray(body?.lines)) return {quotes: [], exaltedPerDivine: null};
  const names = new Map([...(body.core?.items ?? []), ...(body.items ?? [])].map(item => [item.id, item.name]));
  const quotes: PriceQuote[] = [];
  for (const line of body.lines) {
    const name = names.get(line.id);
    const divine = line.primaryValue / scale;
    if (name && Number.isFinite(divine) && divine > 0) quotes.push({name, divine, category});
  }
  // Exalted per Divine: the overview's own rate when it is in Divine, else derived from both rates.
  const exalted = primary === 'divine' ? rates.exalted : primary === 'exalted' ? scale : rates.exalted && rates.divine ? rates.exalted / rates.divine : undefined;
  return {quotes, exaltedPerDivine: typeof exalted === 'number' && exalted > 0 ? exalted : null};
}

/** "1.4 div", "35 ex", "0.6 ex": Divine from 1, Exalted below. */
export function formatPrice(divine: number | null, exaltedPerDivine: number | null): string {
  if (divine === null || !Number.isFinite(divine)) return '—';
  if (divine >= 1 || !exaltedPerDivine) return `${divine >= 10 ? Math.round(divine) : Number(divine.toFixed(divine >= 1 ? 1 : 2))} div`;
  const ex = divine * exaltedPerDivine;
  return `${ex >= 10 ? Math.round(ex) : Number(ex.toFixed(1))} ex`;
}

/** Categories asked from the market server; together they cover the Remnant recipes and vendor rewards. */
export const REWARD_CATEGORIES = ['Currency', 'Runes', 'Expedition', 'SoulCores', 'Essences', 'Fragments', 'Abyss', 'Ritual', 'Delirium', 'Breach'] as const;
