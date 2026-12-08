import {splitCampaignHint} from './campaignStarters.ts';

/**
 * Starter tips and gems live in the route's step hints, but only a starter picked on the Builds tab may
 * show them. With no build picked (or a non-starter build) the bars show the campaign hints alone: these
 * helpers remove the starter part from what is displayed and computed, and leave the route data as it is.
 */

/** The hint without its starter tip: the instruction, and the build part if there is one. */
export function stripStarterHint(hint: string): string {
  const {instruction, starter, build} = splitCampaignHint(hint);
  if (!starter) return hint;
  return instruction + (build ? ' · [PoB2] ' + build : '');
}

/** The same steps with their starter tips removed (new objects only where a tip was there). */
export function withoutStarterHints<T extends {hint: string}>(steps: readonly T[]): T[] {
  return steps.map(step => {
    const hint = stripStarterHint(step.hint ?? '');
    return hint === step.hint ? step : {...step, hint};
  });
}
