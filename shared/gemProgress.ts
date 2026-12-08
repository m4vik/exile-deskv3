import {zoneMatches} from './campaignZoneMatch.ts';
import type {BuildGemAction, BuildGemPlan} from './guide/schema.ts';
import {stepHere} from './guide/position.ts';

export type GemAction = BuildGemAction;
export type GemStep = {zone: string; name?: string; hint: string; pobActions?: GemAction[]};

/**
 * Where each point of a gem plan lands on a route: step index → actions.
 *
 * A point's `zone` is the zone the player is IN when the action happens (the Bloated Miller gem is on
 * "The Riverbank"). On the route, step `i` is played in `here[i]` (the previous step's destination), so a
 * point goes to the first step at or after the previous point whose `here` is that zone. When the zone is
 * visited several times, `step` (a route step name) picks the visit; a route without that step falls back
 * to the zone. Gems applied from a PoB2 import (`pobActions`) are added on their own steps.
 *
 * Every surface (bars, tracker, mini guide, HUD) places actions through this one function.
 */
export function placeGemPlan(steps: readonly GemStep[], plan: BuildGemPlan | undefined, start?: string): Map<number, GemAction[]> {
  const actions = new Map<number, GemAction[]>();
  const here = stepHere(steps, start);
  let from = 0;
  for (const point of plan?.points ?? []) {
    const at = (k: number) => k >= from && !!here[k] && zoneMatches(here[k], point.zone);
    let i = point.step ? steps.findIndex((s, k) => at(k) && s.name === point.step) : -1;
    if (i < 0) i = steps.findIndex((_, k) => at(k));
    if (i < 0) continue;
    actions.set(i, [...(actions.get(i) ?? []), ...point.actions]);
    from = i;
  }
  steps.forEach((s, i) => {if (s.pobActions?.length) actions.set(i, [...(actions.get(i) ?? []), ...s.pobActions]);});
  return actions;
}

/**
 * Gem progress at route step `index`: the links all actions up to it add up to, the actions of this step,
 * and the random-drop plan. Without a plan only PoB2-applied gems count. Built-in starters bring their
 * plan as a build (`shared/guide/starterGemPlans.ts`), the same way as any build file.
 */
export function gemProgress(steps: readonly GemStep[], index: number, plan?: BuildGemPlan, start?: string) {
  const actions = placeGemPlan(steps, plan, start);
  return {active: !!plan?.drops, links: linksAt(actions, index), now: actions.get(index) ?? [], drops: plan?.drops, actions};
}

/** The links the actions up to `index` add up to: skills, with supports moved or replaced on the way. */
export function linksAt(actions: Map<number, GemAction[]>, index: number) {
  const links = new Map<string, Set<string>>();
  for (const [i, list] of [...actions].sort((a, b) => a[0] - b[0])) {
    if (i > index) break;
    for (const a of list) {
      // A support with `replace` swaps out another support in the same skill; a skill with `replace` drops that skill.
      if (a.replace && a.target && a.kind === 'Support') links.get(a.target)?.delete(a.replace);
      else if (a.replace) links.delete(a.replace);
      if (a.from) links.get(a.from)?.delete(a.gem);
      const name = a.target ?? a.gem;
      if (!links.has(name)) links.set(name, new Set());
      if (a.target) links.get(name)!.add(a.gem);
    }
  }
  return links;
}
