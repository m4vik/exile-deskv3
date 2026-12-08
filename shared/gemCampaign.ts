import {placeGemPlan, type GemAction, type GemStep} from './gemProgress.ts';
import {actionReadiness, stepHere} from './guide/position.ts';
import type {BuildGemPlan} from './guide/schema.ts';

/**
 * Campaign gem highlights for the bars and HUD: what to pick up at the current step, and the next
 * step that unlocks anything. Built on placeGemPlan (the one placement every surface uses); pure, unit tested.
 */
/** A gem action as shown: `needsLevel` is set when the character is below the level it needs. */
export type ShownGemAction = GemAction & {needsLevel?: number};

export type NextGemUnlock = {
  index: number;
  /** Zone the player is in at that step (where the gems are taken). */
  zone: string;
  actions: ShownGemAction[];
};

export type CampaignGemHighlights = {
  /** Gems to take at the current step (highlighted). */
  unlocking: ShownGemAction[];
  /** The next step after the current one that has gem actions, or null when none is left. */
  next: NextGemUnlock | null;
};

export type GemHighlightOptions = {level?: number | null; start?: string};

const shown = (action: GemAction, level: number | null | undefined): ShownGemAction => {
  const {needs} = actionReadiness(action, level);
  return needs ? {...action, needsLevel: needs} : action;
};

/** Highlights for the step at `index`: the current unlocks and the next unlock ahead. */
export function campaignGemHighlights(steps: GemStep[], index: number, plan?: BuildGemPlan, options: GemHighlightOptions = {}): CampaignGemHighlights {
  const placed = placeGemPlan(steps, plan, options.start);
  const unlocking = index >= 0 && index < steps.length ? (placed.get(index) ?? []).map(a => shown(a, options.level)) : [];
  let next: NextGemUnlock | null = null;
  const ahead = [...placed.keys()].filter(i => i > index && i < steps.length).sort((a, b) => a - b)[0];
  if (ahead !== undefined) next = {index: ahead, zone: stepHere(steps, options.start)[ahead] || steps[ahead].zone, actions: placed.get(ahead)!.map(a => shown(a, options.level))};
  return {unlocking, next};
}

/** Gem names with no icon in the art map; they are shown as text chips instead. */
export function gemsMissingArt(names: readonly string[], art: Readonly<Record<string, string>>): string[] {
  return [...new Set(names)].filter(name => !(name in art)).sort();
}

/** Tooltip text for a gem action: the gem, what it links to or replaces, where it comes from, and the level it still needs. */
export function gemActionTitle(action: ShownGemAction): string {
  const parts = [action.gem];
  if (action.level) parts.push(`level ${action.level}`);
  if (action.kind) parts.push(action.kind);
  if (action.target) parts.push(`→ ${action.target}`);
  if (action.replace) parts.push(`replaces ${action.replace}`);
  parts.push(`from ${action.source}`);
  if (action.needsLevel) parts.push(`needs character level ${action.needsLevel}`);
  return parts.join(' · ');
}
