import {zoneMatches} from './campaignZoneMatch.ts';
import type {ActSummary} from './campaignTracker.ts';
import type {LocationTime} from './campaignLocationTimes.ts';

export type StepPace = {
  index: number;
  status: 'done' | 'current' | 'upcoming';
  /** Time spent on this step: finished split, or live time for the current step. */
  segmentMs: number | null;
  /** Cumulative run time at the end of this step. */
  endMs: number | null;
  targetSegmentMs: number | null;
  targetEndMs: number | null;
  segmentDeltaMs: number | null;
  endDeltaMs: number | null;
};

const at = (times: readonly number[] | undefined, index: number) =>
  index < 0 ? 0 : times && times[index] !== undefined ? times[index] : null;

export function stepPace(stepCount: number, times: readonly number[], elapsed: number, active: boolean, target?: readonly number[]): StepPace[] {
  return Array.from({length: stepCount}, (_, index) => {
    const done = index < times.length;
    const current = active && index === times.length;
    const start = at(times, index - 1);
    const end = done ? times[index] : null;
    const segmentMs = done && start !== null ? end! - start : current && start !== null ? Math.max(0, elapsed - start) : null;
    const targetEnd = at(target, index);
    const targetStart = at(target, index - 1);
    const targetSegmentMs = targetEnd !== null && targetStart !== null ? targetEnd - targetStart : null;
    return {
      index,
      status: done ? 'done' : current ? 'current' : 'upcoming',
      segmentMs,
      endMs: end,
      targetSegmentMs,
      targetEndMs: targetEnd,
      segmentDeltaMs: done && segmentMs !== null && targetSegmentMs !== null ? segmentMs - targetSegmentMs : null,
      endDeltaMs: end !== null && targetEnd !== null ? end - targetEnd : null,
    };
  });
}

/**
 * LiveSplit-style pace: the last finished split's delta, or how far the current step already
 * runs over the comparison when that is worse.
 */
export function livePace(times: readonly number[], elapsed: number, active: boolean, target?: readonly number[]) {
  if (!target?.length) return null;
  const last = times.length - 1;
  const settled = last >= 0 && target[last] !== undefined ? times[last] - target[last] : null;
  const due = active ? target[times.length] : undefined;
  const running = due !== undefined && elapsed > due ? elapsed - due : null;
  if (settled === null) return running;
  return running !== null && running > settled ? running : settled;
}

export type ActPace = {
  durationMs: number | null;
  targetDurationMs: number | null;
  deltaMs: number | null;
  live: boolean;
};

export function actPace(act: ActSummary, times: readonly number[], elapsed: number, active: boolean, target?: readonly number[]): ActPace {
  const start = at(times, act.startIndex - 1);
  const targetStart = at(target, act.startIndex - 1);
  const targetEnd = at(target, act.endIndex);
  const targetDurationMs = targetStart !== null && targetEnd !== null ? targetEnd - targetStart : null;
  const finished = times[act.endIndex] !== undefined;
  const live = !finished && active && act.status === 'active';
  const durationMs = start === null ? null : finished ? times[act.endIndex] - start : live ? Math.max(0, elapsed - start) : null;
  const deltaMs = finished && durationMs !== null && targetDurationMs !== null ? durationMs - targetDurationMs
    : live && durationMs !== null && targetDurationMs !== null && durationMs > targetDurationMs ? durationMs - targetDurationMs : null;
  return {durationMs, targetDurationMs, deltaMs, live};
}

export type LocationPace = {zone: string; durationMs: number; targetMs: number | null; deltaMs: number | null; current: boolean};

export function locationPace(rows: readonly LocationTime[], target: readonly LocationTime[] | undefined, currentZone?: string): LocationPace[] {
  return rows.map(row => {
    const match = target?.find(candidate => zoneMatches(candidate.zone, row.zone));
    const current = !!currentZone && zoneMatches(currentZone, row.zone);
    return {
      zone: row.zone,
      durationMs: row.duration,
      targetMs: match?.duration ?? null,
      deltaMs: match && !current ? row.duration - match.duration : null,
      current,
    };
  });
}
