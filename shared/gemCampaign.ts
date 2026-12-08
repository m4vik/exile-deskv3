import {gemProgress, type GemAction, type GemStep} from './gemProgress.ts';
import type {BuildGemPlan} from './guide/schema.ts';

/**
 * Campaign gem highlights for the bars and HUD: what to pick up at the current step, and the next
 * step that unlocks anything. Built on gemProgress (no new route data); pure, so it is unit tested.
 */
export type NextGemUnlock = {
  index: number;
  zone: string;
  actions: GemAction[];
};

export type CampaignGemHighlights = {
  /** Gems to take at the current step (highlighted). */
  unlocking: GemAction[];
  /** The next step after the current one that has gem actions, or null when none is left. */
  next: NextGemUnlock | null;
};

/** Actions that gemProgress attaches to one step index (independent of earlier steps). */
function actionsAt(steps: GemStep[], index: number, plan?: BuildGemPlan): GemAction[] {
  return gemProgress(steps, index, plan).now;
}

/** Highlights for the step at `index`: the current unlocks and the next unlock ahead. */
export function campaignGemHighlights(steps: GemStep[], index: number, plan?: BuildGemPlan): CampaignGemHighlights {
  const unlocking = index >= 0 && index < steps.length ? actionsAt(steps, index, plan) : [];
  let next: NextGemUnlock | null = null;
  for (let i = Math.max(index + 1, 0); i < steps.length; i++) {
    const actions = actionsAt(steps, i, plan);
    if (actions.length) {
      next = {index: i, zone: steps[i].zone, actions};
      break;
    }
  }
  return {unlocking, next};
}

/** Gem names with no icon in the art map; they are shown as text chips instead. */
export function gemsMissingArt(names: readonly string[], art: Readonly<Record<string, string>>): string[] {
  return [...new Set(names)].filter(name => !(name in art)).sort();
}

/** Tooltip text for a gem action: the gem, what it links to or replaces, and where it comes from. */
export function gemActionTitle(action: GemAction): string {
  const parts = [action.gem];
  if (action.level) parts.push(`level ${action.level}`);
  if (action.kind) parts.push(action.kind);
  if (action.target) parts.push(`→ ${action.target}`);
  if (action.replace) parts.push(`replaces ${action.replace}`);
  parts.push(`from ${action.source}`);
  return parts.join(' · ');
}
