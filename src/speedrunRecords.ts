import type {ActId} from '../shared/campaignTracker';

// World records from speedrun.com/poe2 (Any Class Any %; the full-campaign board has only per-class runs). Refresh: node scripts/update-speedrun-records.mjs
export type SpeedrunRecord = {
  id: 'act1' | 'acts1to3';
  label: string;
  /** The record covers these acts back to back, so it compares against the run time at the end of the last one. */
  acts: ActId[];
  ms: number;
  runner: string;
  version: string;
  date: string;
  url: string;
};

export const speedrunCheckedAt = '2026-12-04';
export const speedrunRecords: SpeedrunRecord[] = [
  {id: 'act1', label: 'Акт 1', acts: ['act1'], ms: 1232000, runner: 'GuyThatDies', version: '0.5', date: '2026-11-20', url: 'https://www.speedrun.com/poe2/runs/zx1vdwgy'},
  {id: 'acts1to3', label: 'Акты 1–3', acts: ['act1', 'act2', 'act3'], ms: 5538000, runner: 'Angormus', version: '0.2', date: '2025-07-27', url: 'https://www.speedrun.com/poe2/runs/y4n6jjnm'},
];

/** A record whose last act is this act, e.g. the Acts 1–3 record belongs to Act 3. */
export function recordEndingAt(act: ActId) {
  return speedrunRecords.find(record => record.acts.at(-1) === act);
}
