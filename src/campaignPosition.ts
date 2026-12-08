import {useEffect, useMemo, useState} from 'react';
import {resolvePosition, routeStart, type CampaignPosition} from '../shared/guide/position';
import {actOneRoute} from './actOneRoute';
import {actTwoRoute} from './actTwoRoute';
import {actThreeRoute} from './actThreeRoute';
import {actFourRoute} from './actFourRoute';
import {interludeRoute} from './interludeRoute';
import {subscribe, type Run, type Step} from './native';

/** The full campaign route (same as the tracker's "Full campaign" preset). Partial routes find their start in it. */
export const FULL_ROUTE: Step[] = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];

/** Zone the first step of `steps` is played in (The Riverbank for routes that start the campaign). */
export const startOf = (steps: readonly Step[]) => routeStart(steps, FULL_ROUTE);

/**
 * One saved cursor per route, shared by every window (bars, mini guide, HUD): when one of them follows
 * Client.txt to a step, the others pick it up from the `storage` event.
 */
const PREFIX = 'exile:campaign-cursor:';
const cursorKey = (steps: readonly Step[]) => PREFIX + JSON.stringify([steps.length, steps[0]?.name, steps[steps.length - 1]?.name]);
function savedCursor(key: string) {
  try {const n = Number(localStorage.getItem(key)); return Number.isInteger(n) && n > 0 ? n : 0;} catch {return 0;}
}
export function saveCursor(steps: readonly Step[], index: number) {
  try {localStorage.setItem(cursorKey(steps), String(index));} catch {}
}

export type PositionArgs = {
  steps: readonly Step[];
  /** The campaign timer: pass the Run, or {index, running} when only those are known. */
  run?: Run | {index: number; running: boolean; finished?: boolean} | null;
  observed?: string | null;
  pinned?: string | null;
  level?: number | null;
};

/**
 * The campaign position every surface reads (see shared/guide/position.ts): pinned zone, else the running
 * timer, else the Client.txt zone near the saved cursor. The cursor follows the resolved step and is
 * forgotten on a run reset.
 */
export function useCampaignPosition({steps, run, observed, pinned, level}: PositionArgs): {position: CampaignPosition | null; start: string; steps: readonly Step[]; setCursor: (index: number) => void} {
  const key = cursorKey(steps);
  const [cursor, setCursor] = useState(() => savedCursor(key));
  useEffect(() => {setCursor(savedCursor(key));}, [key]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {if (e.key === key) setCursor(savedCursor(key));};
    window.addEventListener('storage', onStorage);
    let live = true, stop: (() => void) | undefined;
    void subscribe('campaign-run-reset', () => {
      try {Object.keys(localStorage).filter(k => k.startsWith(PREFIX) || k.startsWith('exile:mini-guide:')).forEach(k => localStorage.removeItem(k));} catch {}
      setCursor(0);
    }).then(off => {if (live) stop = off; else off();}, () => {});
    return () => {live = false; stop?.(); window.removeEventListener('storage', onStorage);};
  }, [key]);
  const start = useMemo(() => startOf(steps), [steps]);
  const runIndex = !run ? -1 : 'index' in run ? run.index : run.steps.length ? run.times.length : -1;
  const running = !!run?.running, finished = !!run?.finished;
  const position = useMemo(() => resolvePosition({
    steps, start, observed, pinned, cursor, level,
    run: runIndex >= 0 ? {index: runIndex, running, finished} : null,
  }), [steps, start, observed, pinned, cursor, level, runIndex, running, finished]);
  useEffect(() => {
    if (!position || position.source === 'cursor' || position.stepIndex === cursor) return;
    setCursor(position.stepIndex);
    saveCursor(steps, position.stepIndex);
  }, [position, cursor, steps]);
  const pin = (index: number) => {setCursor(index); saveCursor(steps, index);};
  return {position, start, steps, setCursor: pin};
}
