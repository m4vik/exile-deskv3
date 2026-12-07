import {zoneMatches} from '../campaignZoneMatch.ts';
import type {
  BuildGuide, BuildZoneNotes, DecoderData, DecoderZone, GenericRoute, GuideAct, GuideActId, Hint, RegexEntry, ZoneGuide,
} from './schema.ts';

/** A route or decoder entry matches by its area id ("G1_2") or its name. */
export function matchesEntry(entry: {zone?: string; areaId?: string}, zone: string): boolean {
  const observed = zone.trim();
  if (!observed) return false;
  if (entry.areaId && entry.areaId.toLowerCase() === observed.toLowerCase()) return true;
  return !!entry.zone && zoneMatches(entry.zone, observed);
}

export type ZoneLocation = {act: GuideAct; zone: ZoneGuide; actIndex: number; zoneIndex: number};

/**
 * The route entry for a zone. Towns and hub zones are visited many times, so `after` (the previous
 * location) picks the visit that follows it; without a match the first visit wins.
 */
export function locateZone(route: GenericRoute | null | undefined, zone: string, after?: ZoneLocation): ZoneLocation | undefined {
  if (!route || !zone.trim()) return undefined;
  const all: ZoneLocation[] = [];
  route.acts.forEach((act, actIndex) => act.zones.forEach((entry, zoneIndex) => {
    if (matchesEntry(entry, zone)) all.push({act, zone: entry, actIndex, zoneIndex});
  }));
  if (!all.length) return undefined;
  if (after) {
    const order = (l: ZoneLocation) => l.actIndex * 10_000 + l.zoneIndex;
    const from = order(after);
    const forward = all.find(location => order(location) > from);
    if (forward) return forward;
  }
  return all[0];
}

/** The next route entry after a location (crosses act boundaries). */
export function nextZone(route: GenericRoute, at: ZoneLocation): ZoneLocation | undefined {
  const act = route.acts[at.actIndex];
  if (at.zoneIndex + 1 < act.zones.length) return {act, zone: act.zones[at.zoneIndex + 1], actIndex: at.actIndex, zoneIndex: at.zoneIndex + 1};
  for (let a = at.actIndex + 1; a < route.acts.length; a++) {
    if (route.acts[a].zones.length) return {act: route.acts[a], zone: route.acts[a].zones[0], actIndex: a, zoneIndex: 0};
  }
  return undefined;
}

/** Every zone of the route in order, for manual act/zone switching. */
export function flattenRoute(route: GenericRoute | null | undefined): ZoneLocation[] {
  if (!route) return [];
  return route.acts.flatMap((act, actIndex) => act.zones.map((zone, zoneIndex) => ({act, zone, actIndex, zoneIndex})));
}

export function inLevelRange(entry: {minLevel?: number; maxLevel?: number}, level: number | null | undefined): boolean {
  if (level == null) return entry.minLevel === undefined || entry.minLevel <= 1;
  return (entry.minLevel ?? 0) <= level && level <= (entry.maxLevel ?? Infinity);
}

/** Build notes recorded for a zone. Several keys may match (an id and a name); they are merged. */
export function buildZoneNotes(build: BuildGuide | null | undefined, zone: string): BuildZoneNotes {
  const out: Required<BuildZoneNotes> = {gems: [], notes: [], regex: []};
  if (!build?.zones || !zone) return out;
  for (const [key, notes] of Object.entries(build.zones)) {
    if (!zoneMatches(key, zone)) continue;
    out.gems.push(...(notes.gems ?? []));
    out.notes.push(...(notes.notes ?? []));
    out.regex.push(...(notes.regex ?? []));
  }
  return out;
}

export type HintRequest = {
  zone: string;
  level?: number | null;
  /** Act of the zone when known (from the route or the tracker). */
  act?: GuideActId;
  route?: GenericRoute | null;
  build?: BuildGuide | null;
  /** Generic lines from another source (the Exile-UI guide) used when the route has none for this zone. */
  fallbackGeneric?: readonly string[];
};

const sameRegex = (a: RegexEntry, b: RegexEntry) => a.regex === b.regex;

/**
 * Generic + Build hints for the zone the player is in. Generic is always there (route steps, else the
 * fallback lines); build hints are added under it when a build is active, never instead of it.
 */
export function zoneHints(request: HintRequest): Hint[] {
  const {zone, level, build} = request;
  const location = locateZone(request.route, zone);
  const act = request.act ?? location?.act.id;
  const hints: Hint[] = [];

  const steps = location?.zone.steps.length ? location.zone.steps : request.fallbackGeneric ?? [];
  for (const text of steps) {
    // Route files mix guide notes into the steps ("Tip: …", "Warning: …"); they belong with the tips.
    const note = /^(?:Tip|Warning|Note):\s*/i.exec(text);
    hints.push(note ? {layer: 'generic', kind: 'note', text: text.slice(note[0].length)} : {layer: 'generic', kind: 'step', text});
  }
  for (const reward of location?.zone.rewards ?? []) hints.push({layer: 'generic', kind: 'reward', text: reward.text});
  for (const cue of location?.zone.cues ?? []) hints.push({layer: 'generic', kind: 'note', text: cue});

  if (!build) return hints;
  const notes = buildZoneNotes(build, zone);
  for (const text of notes.gems ?? []) hints.push({layer: 'build', kind: 'gem', text});
  for (const text of notes.notes ?? []) hints.push({layer: 'build', kind: 'note', text});
  for (const boss of build.bosses ?? []) {
    if (boss.zone && zoneMatches(boss.zone, zone)) hints.push({layer: 'build', kind: 'boss', text: `${boss.boss}: ${boss.text}`});
  }
  for (const point of build.breakpoints ?? []) {
    if ((!point.act || point.act === act) && inLevelRange(point, level) && (point.act || point.minLevel !== undefined)) {
      hints.push({layer: 'build', kind: 'breakpoint', text: point.text});
    }
  }
  const regex: RegexEntry[] = [...(notes.regex ?? [])];
  for (const entry of build.vendorRegex ?? []) {
    if ((!entry.act || entry.act === act) && inLevelRange(entry, level) && !regex.some(other => sameRegex(other, entry))) regex.push(entry);
  }
  for (const entry of regex.slice(0, 3)) hints.push({layer: 'build', kind: 'regex', text: entry.label, regex: entry.regex});
  return hints;
}

/** Act notes of the active build for an act (the "stage" card). */
export function buildActNotes(build: BuildGuide | null | undefined, act: GuideActId | undefined) {
  if (!build?.acts || !act) return undefined;
  return build.acts[act] ?? Object.entries(build.acts).find(([key]) => key.toLowerCase() === act.toLowerCase())?.[1];
}

/** Decoder entry for a zone; `none` when the zone is unknown. */
export function decoderFor(data: DecoderData | null | undefined, zone: string): DecoderZone & {key?: string} {
  if (data && zone) {
    for (const [key, entry] of Object.entries(data.zones)) if (matchesEntry({zone: key, areaId: entry.areaId}, zone)) return {...entry, key};
  }
  return {mode: 'none'};
}

/** Cycles a variant index forwards (+1) or backwards (−1), wrapping around. */
export function cycleVariant(index: number, count: number, step: 1 | -1): number {
  if (count <= 0) return 0;
  return ((index + step) % count + count) % count;
}

/** Decoder position: which identifier (or example) and which of its exact layouts. */
export type DecoderCursor = {variant: number; layout: number};

/**
 * Decoder keys: Alt+key = next identifier/example, Alt+Shift+key = previous one,
 * Ctrl+key = next exact layout of the current identifier. Changing identifier resets the layout.
 */
export function stepDecoder(entry: DecoderZone, cursor: DecoderCursor, action: 'next' | 'prev' | 'layout'): DecoderCursor {
  const variants = entry.variants ?? [];
  if (action === 'layout') {
    const layouts = variants[cursor.variant]?.layouts?.length ?? 0;
    return {variant: cursor.variant, layout: cycleVariant(cursor.layout, layouts, 1)};
  }
  return {variant: cycleVariant(cursor.variant, variants.length, action === 'next' ? 1 : -1), layout: 0};
}
