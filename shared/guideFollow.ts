import {nearestStep, stepHere} from './guide/position.ts';

/** Route steps describe work in the previous destination, not in their own destination. Same as `stepHere`. */
export function guideSources(steps: readonly {zone: string}[], start: string) {
  return stepHere(steps, start);
}

/** Read-only cursor: never manufactures timer splits or assumes a boss died. Same as `nearestStep`. */
export function locateGuide(sources: readonly string[], observed: string, anchor: number) {
  return nearestStep(sources, observed, anchor);
}
