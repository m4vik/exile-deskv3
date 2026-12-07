import type {LevelingStage} from './iceNovaLeveling.ts';

// GuyThatDies, "[0.5.5] Glacial Cascade Monk Levelling", variants Level 1-14 / 15-28 / 58 (mobalytics, checked 2026-12-05).
export const monkGuideUrl = 'https://mobalytics.gg/poe-2/builds/hollow-palm-levelling';
export const monkBuildFilename = 'ExileDesk_GlacialCascade_Monk_0.5.5.build';

/**
 * One .build per guide variant, exported from the guide's "Download Build File" (files in public/).
 * `level` is the variant's character level; stages point at it through `variantLevel`.
 */
export type GuideVariant = {label: string; level: number; file: string};
export const monkVariants: GuideVariant[] = [
  {label: 'Level 1–14 (Act 1)', level: 14, file: 'ExileDesk_GlacialCascade_Monk_0.5.5_L1-14.build'},
  {label: 'Level 15–28 (Act 2)', level: 28, file: 'ExileDesk_GlacialCascade_Monk_0.5.5_L15-28.build'},
  {label: 'Level 58 (final tree)', level: 58, file: 'ExileDesk_GlacialCascade_Monk_0.5.5_L58.build'},
];

export const monkStages: LevelingStage[] = [
  {
    title: 'Act 1 · lvl 1–14',
    act: 'act1',
    summary: 'Frozen Locus → Glacial Cascade on it from level 3. From level 10 Herald of Ice speeds up clearing a lot.',
    actions: [
      'The gem from Renly goes into Glacial Cascade, the level 1 gem in Clearfell into Frost Bomb. Hard until level 6, easier after.',
      'Mud Burrow: level 2 gem → Frozen Locus, The Devourer → Concentrated Area in Glacial Cascade. Areagne in Grelwood → Cold Attunement in Glacial Cascade.',
      'Level 2–3 gems from The Red Vale and The Rust King upgrade Glacial Cascade. Lachlann (lvl 3) upgrades Frost Bomb, Crowbell (lvl 3) gives Pounce.',
      'Tomb of the Consort, Haunted Treasure → Ice Bite I in Frozen Locus. The Executioner → Cold Attunement in Frozen Locus.',
      'After the King in the Mists (+30 Spirit), from level 10: Herald of Ice + Cold Attunement.',
      'Leitis (lvl 5) upgrades Glacial Cascade. League mechanic on The Manor Ramparts (lvl 5) — Tempest Flurry + Lightning Attunement. Gallows → Shock in Tempest Flurry (from 14).',
      'Weapon or focus: % physical damage / added damage > +skill levels. After Hollow Palm Technique you remove the weapon.',
    ],
    tree: 'Load the Level 1–14 file. It holds only the Act 1 nodes and links: attack speed nodes through to Hollow Palm Technique, then Concussive Attack.',
    variantLevel: 14,
  },
  {
    title: 'Act 2 · lvl 15–28',
    act: 'act2',
    summary: 'Tempest Flurry on the second weapon set. Bosses: Freezing Mark → shock → freeze → Glacial Cascade.',
    actions: [
      'Vastiri Outskirts, Raided Camp → Elemental Armament II in Herald of Ice.',
      'Mastodon Badlands → Elemental Armament II in Glacial Cascade. The first Lesser Jeweller’s Orb (Buried Shrines) goes into Glacial Cascade for this support.',
      'Buried Shrines → Potent Exposure in Frost Bomb.',
      'Add Freezing Mark. Keep Tempest Flurry with Shock and Lightning Attunement on weapon set II.',
      'On bosses: Freezing Mark, shock with Tempest Flurry, freeze with Frozen Locus (detonate it with Glacial Cascade), then Glacial Cascade on the frozen target — it consumes the freeze.',
      'Gem upgrades: Glacial Cascade > Frozen Locus > Tempest Flurry > Freezing Mark. Supports: 10 STR, 10 DEX, 30 INT.',
    ],
    tree: 'Load the Level 15–28 file, which has the Act 2 tree: INT and cold on the main tree, attacks/area on set I, lightning and shock on set II. Ascendancy after the Sekhemas: Invoker → I am the Thunder… or Martial Artist → Mountain Teachings.',
    variantLevel: 28,
  },
  {
    title: 'Acts 3–4 and interludes',
    act: 'act3',
    summary: 'Same links; add the final supports as you get sockets.',
    actions: [
      'Glacial Cascade: Concentrated Area, Cold Attunement, Elemental Armament II, Elemental Focus.',
      'Frozen Locus: Ice Bite II, Elemental Armament II, Freeze. Cold Attunement moves out of it.',
      'Tempest Flurry (set II): Shock, Lightning Attunement, Rapid Attacks II.',
      'Herald of Ice: Cold Attunement, Elemental Armament II, Magnified Area II. Frost Bomb: Potent Exposure. Pounce for movement.',
      'From level 31: Hand of Chayula with Freezing Mark and Elemental Weakness. It is in the .build, but GGG says the planner does not support meta gems yet — if it is missing, add it by hand.',
      'Final supports: 15 STR, 15 DEX, 40 INT. Gloves and amulet: +skill levels; rings: added damage; boots: movement speed; Rawhide Belt. The build is very fragile — keep resistances and life up.',
    ],
    tree: 'Load the Level 58 file for the final tree: evasion/ES, DEX and elemental damage on the main tree, attacks on set I, shock and lightning on set II.',
    variantLevel: 58,
  },
];
