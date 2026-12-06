import {zoneMatches} from './campaignZoneMatch.ts';

export type LocationTime = {zone: string; duration: number};
export type LocationTiming = {
  locationTimes?: LocationTime[];
  locationEntry?: {zone: string; startedAt: number};
};

export function locationTotals(run: LocationTiming, elapsed: number): LocationTime[] {
  const saved = run.locationTimes ?? [];
  const entry = run.locationEntry;
  const duration = entry ? elapsed - entry.startedAt : 0;
  if (!entry || duration <= 0) return saved;
  const index = saved.findIndex(row => zoneMatches(row.zone, entry.zone));
  if (index < 0) return [...saved, {zone: entry.zone, duration}];
  return saved.map((row, i) => i === index ? {...row, duration: row.duration + duration} : row);
}

export function enterLocation(run: LocationTiming, zone: string, elapsed: number) {
  if (zone && run.locationEntry && zoneMatches(run.locationEntry.zone, zone)) return;
  run.locationTimes = locationTotals(run, elapsed);
  run.locationEntry = zone ? {zone, startedAt: elapsed} : undefined;
}

export function compareLocations(current: LocationTime[], previous: LocationTime[]) {
  return current.map(row => {
    const benchmark = previous.find(candidate => zoneMatches(row.zone, candidate.zone));
    return {...row, previous: benchmark?.duration, delta: benchmark ? row.duration - benchmark.duration : undefined};
  });
}
