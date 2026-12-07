import type {LevelingStage} from './iceNovaLeveling.ts';

/**
 * Build-agnostic campaign stages for the helper bars. Used when no starter is picked on the route,
 * or when the picked starter has no stage notes of its own. Only points the app already checks
 * (vendor checks, permanent rewards, resistance penalty) so nothing here depends on one build.
 */
export const genericStages: LevelingStage[] = [
  {
    title: 'Act 1',
    act: 'act1',
    summary: 'No build picked. Clear with what you have, buy movement speed boots, and collect every permanent reward in the act.',
    actions: [
      'Vendor: movement speed boots by level 8 (Vendor card).',
      'Every permanent reward in the act (Rewards card) is worth taking before you leave.',
      'Pick a starter on the Campaign tab for build-specific steps here.',
      'Level targets: Ervig 6, before Ogham Village 11, Geonor 14. Enter a new instance if you are short.',
    ],
    tree: '',
  },
  {
    title: 'Act 2',
    act: 'act2',
    summary: 'Gear up for resistances before Act 3. Check vendors for resistance rings, belts and armour.',
    actions: [
      'Vendor: resistance gear by level 20 (Vendor card).',
      'Level targets: enter zones about 3 levels under the area; Jamanra 28 minimum; end of Act 2 at 28–29.',
      'Keep every permanent reward from this act (Rewards card).',
    ],
    tree: '',
  },
  {
    title: 'Act 3',
    act: 'act3',
    summary: 'The resistance penalty grows each act. Re-check resistances on the character sheet before Act 4.',
    actions: [
      'Check the Character row: resistances against the target for this act.',
      'Level targets: Trial of Chaos 32; end of Act 3 at 39 minimum, 40–41 ideal.',
      'Keep every permanent reward from this act (Rewards card).',
    ],
    tree: '',
  },
  {
    title: 'Act 4 and interludes',
    act: 'act4',
    summary: 'Final gear pass before maps. Check resistances and life against the target.',
    actions: [
      'Check the Character row: resistances and life against the target for this level.',
      'Level targets: Arastas 45; end of Act 4 at 46–48.',
      'Keep every permanent reward from this act (Rewards card).',
    ],
    tree: '',
  },
];

// Level targets above come from domistae/poe2-leveling ("Level targets" table), written for 0.5.5.
// 1.0 (11 Dec 2026) removes the Interludes and changes Acts V–VI, so re-check before the 1.0 release.
