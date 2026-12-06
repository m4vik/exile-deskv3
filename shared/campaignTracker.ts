import zones from './campaignZones.json' with {type: 'json'};
import {zoneMatches} from './campaignZoneMatch.ts';

export type CampaignStep = {name: string; zone: string; hint: string};

export type StepKind = 'town' | 'boss' | 'waypoint' | 'trial' | 'quest' | 'zone';

export type ActId = 'act1' | 'act2' | 'act3' | 'act4' | 'interlude' | 'act56' | 'custom';

export type ActSummary = {
  id: ActId;
  shortLabel: string;
  label: string;
  startIndex: number;
  endIndex: number;
  totalSteps: number;
  completedSteps: number;
  status: 'done' | 'active' | 'upcoming';
  splitMs: number | null;
  durationMs: number | null;
  deltaMs: number | null;
};

const TOWN_IDS = new Set([
  'g1_town',
  'g2_town',
  'g3_town',
  'g4_town',
  'p1_town',
  'p2_town',
  'p3_town',
]);

const TOWN_NAMES = new Set(
  Object.entries(zones)
    .filter(([id]) => TOWN_IDS.has(id.toLowerCase()))
    .map(([, name]) => name.toLowerCase()),
);

const NAME_TO_IDS = new Map<string, string[]>();
for (const [id, name] of Object.entries(zones)) {
  const key = name.toLowerCase();
  const list = NAME_TO_IDS.get(key) ?? [];
  list.push(id);
  NAME_TO_IDS.set(key, list);
}

const ID_TO_NAME = new Map<string, string>(
  Object.entries(zones).map(([id, name]) => [id.toLowerCase(), name]),
);

export function isTownZone(zoneOrAlias: string): boolean {
  const tokens = zoneOrAlias
    .split('|')
    .map(part => part.trim().toLowerCase())
    .filter(Boolean);
  return tokens.some(token => TOWN_IDS.has(token) || TOWN_NAMES.has(token));
}

export function resolveZoneId(zoneOrAlias: string): string | null {
  const tokens = zoneOrAlias
    .split('|')
    .map(part => part.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const low = token.toLowerCase();
    if (ID_TO_NAME.has(low)) return token;
    const mapped = NAME_TO_IDS.get(low);
    if (mapped?.length) return mapped[0];
  }
  return null;
}

export function parseClientLogLine(line: string): string | null {
  const genIdx = line.indexOf('Generating level ');
  if (genIdx !== -1) {
    const areaMarker = ' area "';
    const areaIdx = line.indexOf(areaMarker, genIdx);
    if (areaIdx !== -1) {
      const start = areaIdx + areaMarker.length;
      const end = line.indexOf('"', start);
      if (end > start) return line.slice(start, end);
    }
  }
  const colonIdx = line.indexOf('] : ');
  if (colonIdx !== -1) {
    const msg = line.slice(colonIdx + 4).trim();
    for (const prefix of ['You have entered ', 'Вы вошли в область ']) {
      if (msg.startsWith(prefix)) {
        return msg.slice(prefix.length).replace(/\.+$/, '').trim();
      }
    }
  }
  return null;
}

/**
 * Exile UI-style automatic progression resolver.
 *
 * Returns the target step index to complete up to (inclusive) when `observedZone` is entered,
 * or `null` if the zone should not advance the run.
 *
 * Key rules:
 * 1. Exact match on current step (`completedCount`) always advances immediately.
 * 2. Lookahead up to 4 steps forward when the player finishes a manual/boss milestone (`zone === ''`)
 *    or skips an optional side zone and enters a later story zone.
 * 3. Town safety: visiting town (`Clearfell Encampment`, `The Ardura Caravan`, etc.) NEVER skips
 *    forward past unvisited field zones — it only matches the exact next step, OR immediately after
 *    a single boss/quest step with `zone === ''`.
 */
export function resolveZoneAdvance(
  steps: readonly CampaignStep[],
  completedCount: number,
  observedZone: string,
  maxLookahead = 4,
): number | null {
  const observed = observedZone.trim();
  if (!observed || completedCount < 0 || completedCount >= steps.length) return null;

  const current = steps[completedCount];
  if (current.zone && zoneMatches(current.zone, observed)) {
    return completedCount;
  }

  const observedIsTown = isTownZone(observed);
  const limit = Math.min(steps.length - 1, completedCount + maxLookahead);

  for (let idx = completedCount + 1; idx <= limit; idx++) {
    const candidate = steps[idx];
    if (!candidate.zone || !zoneMatches(candidate.zone, observed)) continue;

    if (observedIsTown) {
      // Allow auto-advancing across a single unzoned boss/quest milestone into town,
      // but never skip ahead across field zones just because the player used a Portal Scroll.
      const onlyUnzonedBetween = steps
        .slice(completedCount, idx)
        .every(step => !step.zone.trim());
      if (onlyUnzonedBetween) return idx;
      continue;
    }

    return idx;
  }

  return null;
}

export function shouldAutoStart(steps: readonly CampaignStep[], observedZone: string): boolean {
  if (!steps.length || !observedZone.trim()) return false;
  const first = steps[0];
  if (first.zone && zoneMatches(first.zone, observedZone)) return true;
  if (!first.zone && steps[1]?.zone && zoneMatches(steps[1].zone, observedZone)) return true;
  if (zoneMatches('The Riverbank', observedZone) && detectStepAct(first, 'act1') === 'act1') {
    return true;
  }
  return false;
}

export function detectStepAct(step: CampaignStep, fallback: ActId = 'act1'): ActId {
  const id = step.zone ? resolveZoneId(step.zone) : null;
  if (id) {
    const upper = id.toUpperCase();
    if (upper.startsWith('G1_')) return 'act1';
    if (upper.startsWith('G2_')) return 'act2';
    if (upper.startsWith('G3_')) return 'act3';
    if (upper.startsWith('G4_')) return 'act4';
    if (upper.startsWith('P1_') || upper.startsWith('P2_') || upper.startsWith('P3_')) return 'interlude';
  }
  const combined = `${step.name} ${step.hint}`.toLowerCase();
  if (/акт\s*[56]|act\s*[56]/.test(combined)) return 'act56';
  if (/интерлюд|interlude|mount kriar|khari bazaar|ориат|oriath|атлас|atlas/.test(combined)) return 'interlude';
  return fallback;
}

export const ACT_META: Record<ActId, {shortLabel: string; label: string}> = {
  act1: {shortLabel: 'Act 1', label: 'Act 1 · Ogham'},
  act2: {shortLabel: 'Act 2', label: 'Act 2 · Vastiri'},
  act3: {shortLabel: 'Act 3', label: 'Act 3 · Ziggurat'},
  act4: {shortLabel: 'Act 4', label: 'Act 4 · Kingsmarch'},
  interlude: {shortLabel: 'Interludes', label: 'Interludes → Atlas'},
  act56: {shortLabel: 'Acts 5–6', label: 'Acts 5–6 · 1.0 template'},
  custom: {shortLabel: 'Route', label: 'Custom route'},
};

const ACT_ORDER: Record<ActId, number> = {
  act1: 1,
  act2: 2,
  act3: 3,
  act4: 4,
  interlude: 5,
  act56: 6,
  custom: 7,
};

export function tagStepActs(steps: readonly CampaignStep[]): ActId[] {
  if (!steps.length) return [];
  let current: ActId = detectStepAct(steps[0], 'act1');
  const result: ActId[] = [];
  for (const step of steps) {
    const detected = detectStepAct(step, current);
    if (ACT_ORDER[detected] >= ACT_ORDER[current]) {
      current = detected;
    }
    result.push(current);
  }
  return result;
}

export function summarizeActs(
  steps: readonly CampaignStep[],
  times: readonly number[],
  bestTimes?: readonly number[],
): ActSummary[] {
  if (!steps.length) return [];
  const acts = tagStepActs(steps);
  const summaries: ActSummary[] = [];

  let i = 0;
  while (i < steps.length) {
    const id = acts[i];
    const startIndex = i;
    while (i + 1 < steps.length && acts[i + 1] === id) {
      i++;
    }
    const endIndex = i;
    const totalSteps = endIndex - startIndex + 1;
    const completedSteps = Math.max(0, Math.min(totalSteps, times.length - startIndex));
    const status: ActSummary['status'] =
      completedSteps >= totalSteps ? 'done' : times.length >= startIndex ? 'active' : 'upcoming';

    const splitMs = completedSteps >= totalSteps ? times[endIndex] ?? null : null;
    const prevEndMs = startIndex > 0 ? times[startIndex - 1] ?? 0 : 0;
    const durationMs = splitMs !== null ? Math.max(0, splitMs - prevEndMs) : null;

    let deltaMs: number | null = null;
    if (bestTimes && bestTimes.length > endIndex) {
      if (splitMs !== null) {
        deltaMs = splitMs - bestTimes[endIndex];
      } else if (status === 'active' && times.length > startIndex) {
        const lastIdx = times.length - 1;
        if (bestTimes[lastIdx] !== undefined) {
          deltaMs = times[lastIdx] - bestTimes[lastIdx];
        }
      }
    }

    const meta = ACT_META[id];
    summaries.push({
      id,
      shortLabel: meta.shortLabel,
      label: meta.label,
      startIndex,
      endIndex,
      totalSteps,
      completedSteps,
      status,
      splitMs,
      durationMs,
      deltaMs,
    });
    i++;
  }

  return summaries;
}

export function classifyStepKind(step: CampaignStep): StepKind {
  if (step.zone && isTownZone(step.zone)) return 'town';
  const text = `${step.name} ${step.hint}`.toLowerCase();
  if (/побед|геонор|jamanra|doryani|tavakai|босс|boss|defeat|\bkill\b|geonor/.test(text) && !step.zone) return 'boss';
  if (/trial|испытан|восхожд|ascend/.test(text)) return 'trial';
  if (/бонус|spirit|сопротивл|очк|ключ|алтар|дерево душ|сдать|квест|bonus|resist|point|\bkey\b|altar|tree of souls|turn in|hand in|quest/.test(text) && !step.zone) return 'quest';
  if (/точк.*переход|waypoint|вернуться в|return to|go back to/.test(text)) return 'waypoint';
  if (/побед|defeat/.test(text)) return 'boss';
  return 'zone';
}
