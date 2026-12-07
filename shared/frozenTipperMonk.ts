// Ruse_Cruize, "Frozen Tipper - The Ultimate Monk League Starter" (mobalytics, read 2026-12-07). Glacial Cascade caster, 0.5.5.
// Four variants: Level 1-13, 14-30, 31-65, 65-90. The gem groups shown in the app are read from each variant's .build file.
export const frozenTipperGuideUrl = 'https://mobalytics.gg/poe-2/builds/monk-glacial-cascade-ruze-cruize';

export type FrozenTipperStage = {
  title: string;
  file: string;
  summary: string;
  actions: string[];
};

export const frozenTipperStages: FrozenTipperStage[] = [
  {
    title: 'Level 1–13',
    file: 'ExileDesk_FrozenTipperMonk_L1-13_0.5.5.build',
    summary: 'Frozen Locus pulls packs together and Glacial Cascade blows them up. The main combo is online from level 2.',
    actions: [
      'Clear packs by casting Frozen Locus behind you, then destroying it with Glacial Cascade.',
      'Frozen Locus freezes the pack and procs Herald of Ice, which is part of this variant\'s setup.',
    ],
  },
  {
    title: 'Level 14–30',
    file: 'ExileDesk_FrozenTipperMonk_L14-30_0.5.5.build',
    summary: 'Tempest Flurry adds shock, and Frost Bomb keeps exposure up for single-target.',
    actions: [
      'Single target: keep Frost Bomb exposure up, apply Shock with Tempest Flurry, freeze with Frozen Locus until the boss is frozen, then hit a tipper Glacial Cascade to burst the freeze.',
      'Campaign pickups: do the Chimereal Wetlands league mechanic for the level 9 gem; Isle of Kin guarantees a Gemcutter\'s Prism; Ngakanu gives a Greater Jeweller\'s Orb.',
    ],
  },
  {
    title: 'Level 31–65 (bossing combo)',
    file: 'ExileDesk_FrozenTipperMonk_L31-65_0.5.5.build',
    summary: 'Hand of Chayula applies Freezing Mark and Elemental Weakness, so Glacial Cascade hits frozen enemies for big bonus damage. The one-shot combo is online.',
    actions: [
      'Freezing Mark and Elemental Weakness come from Hand of Chayula; Glacial Cascade on the frozen target consumes the freeze.',
    ],
  },
  {
    title: 'Level 65–90 (endgame transition)',
    file: 'ExileDesk_FrozenTipperMonk_L65-90_0.5.5.build',
    summary: 'Endgame transition: Storm Wave and Herald of Thunder join the setup, with Hand of Chayula still driving the freeze combo.',
    actions: [
      'Storm Wave and Herald of Thunder appear in this variant alongside Tempest Flurry and Hand of Chayula.',
      'Load this file; the gem groups in the app are read from it.',
    ],
  },
];

export const frozenTipperGear: string[] = [
  'Gloves: +1 Melee is mandatory. Never replace gloves that already have it.',
  'Boots: movement speed first, then evasion, resistances and life.',
  'Chest and helmet: evasion, then resistances, attributes and life.',
  'Rings: resistances, then added damage, then attributes.',
  'Amulet: +Melee if you find it; otherwise attributes, resistances, evasion or energy shield.',
  'Weapon: check every quarterstaff near the end of Act 4; a good one can beat Hollow Palm Technique.',
];

/** Gem name from a .build skill id, e.g. "SkillGemFrozenLocus" -> "Frozen Locus", "SupportGemIceBiteTwo" -> "Ice Bite II". */
export function gemName(id: string): string {
  const raw = (id.split('/').pop() ?? id).replace(/^(SkillGem|SupportGem)/, '');
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(' ')
    .map(word => (word === 'Two' ? 'II' : word === 'One' ? 'I' : word))
    .join(' ');
}
