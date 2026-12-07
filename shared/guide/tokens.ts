/**
 * Entity markup inside hint text: `[[kind:slug]]` or `[[kind:slug|Shown text]]`.
 * Kinds are open-ended but the UI knows these: item, obj (chest, altar, shrine…), boss, npc, area, gem, reward.
 * Unknown kinds still render as a highlighted token; an unknown slug just has no tooltip.
 */
export type EntityKind = 'item' | 'obj' | 'boss' | 'npc' | 'area' | 'gem' | 'reward' | (string & {});

export type TextSegment =
  | {type: 'text'; text: string}
  | {type: 'entity'; id: string; kind: EntityKind; slug: string; text: string};

const TOKEN = /\[\[([a-z][a-z0-9-]*):([a-z0-9][a-z0-9'-]*)(?:\|([^\]|]+))?\]\]/gi;

/** Readable label from a slug: `lesser-jewel` → `Lesser Jewel`. */
export function slugLabel(slug: string): string {
  return slug.split('-').filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(' ');
}

export function entityId(kind: string, slug: string): string {
  return `${kind.toLowerCase()}:${slug.toLowerCase()}`;
}

/** Splits hint text into plain text and entity tokens. Malformed markup stays plain text. */
export function parseHintText(input: string): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  for (const match of input.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) out.push({type: 'text', text: input.slice(last, at)});
    const [, kind, slug, shown] = match;
    out.push({type: 'entity', id: entityId(kind, slug), kind: kind.toLowerCase(), slug: slug.toLowerCase(), text: shown?.trim() || slugLabel(slug)});
    last = at + match[0].length;
  }
  if (last < input.length) out.push({type: 'text', text: input.slice(last)});
  return out;
}

/** Hint text without markup, for titles, clipboard and search. */
export function plainHintText(input: string): string {
  return parseHintText(input).map(segment => segment.text).join('');
}

/** Every entity id referenced by the text, in order, without repeats. */
export function entityIds(input: string): string[] {
  return [...new Set(parseHintText(input).flatMap(segment => segment.type === 'entity' ? [segment.id] : []))];
}

/**
 * Adds markup to known names in plain text (for imported guides that have none).
 * Longest names first, whole words only, and text already inside `[[…]]` is left alone.
 */
export function autoTag(input: string, names: readonly {id: string; name: string}[]): string {
  if (!names.length || input.includes('[[')) return input;
  const sorted = [...names].filter(entry => entry.name.length >= 3).sort((a, b) => b.name.length - a.name.length);
  let text = input;
  const taken: [number, number][] = [];
  const parts: {at: number; end: number; replacement: string}[] = [];
  for (const {id, name} of sorted) {
    const pattern = new RegExp(`(?<![\\w'])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w'])`, 'gi');
    for (const match of text.matchAll(pattern)) {
      const at = match.index ?? 0, end = at + match[0].length;
      if (taken.some(([a, b]) => at < b && end > a)) continue;
      taken.push([at, end]);
      parts.push({at, end, replacement: `[[${id}|${match[0]}]]`});
    }
  }
  parts.sort((a, b) => b.at - a.at);
  for (const part of parts) text = text.slice(0, part.at) + part.replacement + text.slice(part.end);
  return text;
}
