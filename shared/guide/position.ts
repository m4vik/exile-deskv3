import {zoneMatches} from '../campaignZoneMatch.ts';
import {tagStepActs, type ActId} from '../campaignTracker.ts';

/**
 * One campaign position for every surface (info bars, tracker, mini guide, HUD).
 *
 * The route is a list of steps; step `i` leads to `steps[i].zone` (its destination) and is played in
 * `here[i]`, the previous step's destination. So "where am I" and "what step am I on" are one answer:
 * a step index. Generic hints, build notes, gem actions, regexes and the act all come from it.
 * The character level never moves the position; it only marks what is not ready yet.
 */
export type RouteStep = {zone: string; name?: string; hint?: string};

/** run: the running timer's split count; client: Client.txt zone on the route; pinned: zone picked by hand; cursor: last known step. */
export type PositionSource = 'run' | 'client' | 'pinned' | 'cursor';

export type CampaignPosition = {
  /** Route step index (0-based). */
  stepIndex: number;
  /** Zone the player is in for this step: build `zones[...]` notes and gem plan points use this name. */
  here: string;
  /** The step's destination ('' for steps that end on a kill or a manual split). */
  next: string;
  act: ActId | undefined;
  level: number | null;
  source: PositionSource;
  /** Client.txt reports a zone that is not on the route around the cursor; the cursor step is kept. */
  offRoute: boolean;
};

export const CAMPAIGN_START = 'The Riverbank';

/**
 * The zone each step is played in. Without `start`, a route that opens with the Act 1 encampment starts
 * on the Riverbank; other routes have no known zone for their first step.
 */
export function stepHere(steps: readonly {zone: string}[], start?: string): string[] {
  let here = start ?? defaultStart(steps);
  return steps.map(step => {
    const current = here;
    if (step.zone) here = step.zone;
    return current;
  });
}

function defaultStart(steps: readonly {zone: string}[]): string {
  return steps[0] && zoneMatches(steps[0].zone, 'Clearfell Encampment') ? CAMPAIGN_START : '';
}

/**
 * Where a partial route starts: the zone its first step is played in on the full route. A route that is
 * not a slice of the full one gets the default.
 */
export function routeStart(steps: readonly RouteStep[], full: readonly RouteStep[]): string {
  if (!steps.length) return '';
  const i = full.findIndex(s => s.zone === steps[0].zone && (s.name ?? '') === (steps[0].name ?? ''));
  return i < 0 ? defaultStart(steps) : stepHere(full)[i] ?? '';
}

/**
 * The step at `zone` nearest to `anchor`, ties going forward. A zone visited many times (towns, hubs)
 * resolves to the visit closest to where the player was.
 */
export function nearestStep(here: readonly string[], zone: string, anchor: number): number | null {
  if (!zone.trim()) return null;
  let best: number | null = null;
  for (let i = 0; i < here.length; i++) {
    if (!here[i] || !zoneMatches(here[i], zone)) continue;
    const d = Math.abs(i - anchor), bd = best === null ? Infinity : Math.abs(best - anchor);
    if (d < bd || (d === bd && i >= anchor)) best = i;
  }
  return best;
}

export type PositionInput = {
  steps: readonly RouteStep[];
  /** Zone of the first step (`routeStart`); defaults as in `stepHere`. */
  start?: string;
  /** The campaign timer. Authoritative while it runs: its auto-splits read the same Client.txt. */
  run?: {index: number; running: boolean; finished?: boolean} | null;
  /** Zone from Client.txt. */
  observed?: string | null;
  /** Zone picked by hand (◀ ▶ on the bars, "I am here" in the mini guide). */
  pinned?: string | null;
  /** Last known step (persisted by the caller), used to pick a visit and when nothing else is known. */
  cursor?: number | null;
  level?: number | null;
};

/**
 * The campaign position: pinned zone first (the player asked for it), then the running timer, then the
 * Client.txt zone located near the cursor, then the cursor itself. Null for an empty route.
 */
export function resolvePosition(input: PositionInput): CampaignPosition | null {
  const {steps} = input;
  if (!steps.length) return null;
  const here = stepHere(steps, input.start);
  const clamp = (i: number) => Math.max(0, Math.min(steps.length - 1, i));
  const cursor = clamp(input.cursor ?? 0);
  const at = (stepIndex: number, source: PositionSource, offRoute = false): CampaignPosition => ({
    stepIndex, here: here[stepIndex] ?? '', next: steps[stepIndex]?.zone ?? '', act: tagStepActs(steps.map(s => ({name: s.name ?? '', zone: s.zone, hint: s.hint ?? ''})))[stepIndex],
    level: input.level ?? null, source, offRoute,
  });
  const run = input.run;
  const runOn = !!run && run.running && !run.finished;
  if (input.pinned) {
    const found = nearestStep(here, input.pinned, runOn ? run!.index : cursor);
    if (found !== null) return at(found, 'pinned');
  }
  if (runOn) return at(clamp(run!.index), 'run');
  if (input.observed) {
    const found = nearestStep(here, input.observed, cursor);
    if (found !== null) return at(found, 'client');
    return at(cursor, 'cursor', true);
  }
  return at(cursor, 'cursor');
}

/**
 * Character level needed to use an uncut gem of a gem level (PoE 2 gem requirements: 1→1, 5→14, 7→22, 9→31).
 * Unknown levels give undefined.
 */
const GEM_LEVEL_REQ = [0, 1, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 51];
export function gemLevelRequirement(gemLevel: number | undefined): number | undefined {
  return gemLevel && gemLevel > 0 ? GEM_LEVEL_REQ[gemLevel] : undefined;
}

/** The character level an action needs: its `minLevel`, else the requirement of its uncut Skill/Spirit gem level. */
export function actionLevel(action: {minLevel?: number; level?: number; kind?: string}): number | undefined {
  if (action.minLevel) return action.minLevel;
  return action.kind === 'Support' ? undefined : gemLevelRequirement(action.level);
}

/** Ready when the level is unknown or high enough; otherwise the level still needed. */
export function actionReadiness(action: {minLevel?: number; level?: number; kind?: string}, level: number | null | undefined): {ready: boolean; needs?: number} {
  const needs = actionLevel(action);
  if (!needs || level == null || level >= needs) return {ready: true};
  return {ready: false, needs};
}
