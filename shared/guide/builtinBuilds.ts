import {campaignStarters} from '../campaignStarters.ts';
import {iceNovaStages, type LevelingStage} from '../iceNovaLeveling.ts';
import {monkStages} from '../monkLeveling.ts';
import {starterGemPlan} from './starterGemPlans.ts';
import {BUILD_FORMAT, type BuildActNotes, type BuildGuide, type BuildZoneNotes} from './schema.ts';

const STAGES: Record<string, LevelingStage[]> = {'ice-nova-stormweaver': iceNovaStages, 'glacial-cascade-monk': monkStages};

const CLASS: Record<string, {className: string; ascendancy?: string}> = {
  'ice-shot': {className: 'Ranger', ascendancy: 'Deadeye'},
  'ice-nova-stormweaver': {className: 'Sorceress', ascendancy: 'Stormweaver'},
  'glacial-cascade-monk': {className: 'Monk'},
  grenades: {className: 'Mercenary'},
  'witch-minions': {className: 'Witch'},
};

/**
 * The starters that already ship with the Campaign tab, as Build-layer guides.
 * A checkpoint tip belongs to the zone the player is in when it matters: the `after` zone
 * (on the way to `before`), or `before` itself when the tip has no `after`.
 */
export function builtinBuilds(): BuildGuide[] {
  return campaignStarters.map(starter => {
    const zones: Record<string, BuildZoneNotes> = {};
    for (const checkpoint of starter.checkpoints) {
      const key = checkpoint.after ?? checkpoint.before;
      (zones[key] ??= {notes: []}).notes!.push(checkpoint.tip);
    }
    const acts: Record<string, BuildActNotes> = {};
    for (const stage of STAGES[starter.id] ?? []) {
      acts[stage.act] = {summary: stage.summary, notes: stage.actions, tree: stage.tree || undefined};
    }
    const gemPlan = starterGemPlan(starter.id);
    return {
      format: BUILD_FORMAT,
      id: 'builtin:' + starter.id,
      name: starter.title,
      ...CLASS[starter.id],
      author: starter.author,
      source: starter.url,
      patch: '0.5.5',
      origin: 'builtin',
      zones,
      acts,
      // Gems along the route and random-drop priorities, in the same shape as a build file's gemPlan.
      ...(gemPlan ? {gemPlan} : {}),
    } satisfies BuildGuide;
  });
}

/** Built-in id for a starter picked on the Campaign tab (`ice-shot` → `builtin:ice-shot`). */
export const starterBuildId = (starterId: string) => 'builtin:' + starterId;
