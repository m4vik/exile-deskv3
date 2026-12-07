export const iceNovaGuideUrl = 'https://www.poe-vault.com/poe2/sorceress/stormweaver/ice-nova-leveling-build';
export const iceNovaTreeUrl = 'https://www.poe-vault.com/poe2/tools/passive-tree?protocol=1&uid=SPVrr1bz2Hb6';
export const iceNovaBuildFilename = 'ExileDesk_IceNova_Stormweaver_0.5.5.build';

/** One campaign stage of a leveling guide; `act` picks the drop-priority table for it. */
export type LevelingStage = {
  title: string;
  act: string;
  summary: string;
  actions: string[];
  tree: string;
  /** Character level of the guide variant file this stage should be played with (see the guide's `variants`). */
  variantLevel?: number;
};

export const iceNovaStages: LevelingStage[] = [
  {
    title: 'Act 1',
    act: 'act1',
    summary: 'Spark → Volcano on bosses. Contagion + Essence Drain on packs.',
    actions: [
      'Grab Spark in the Riverbank. The level 1 gem from Renly goes into Frost Bomb. Pick up the gem for Contagion in Mysterious Campsite in Clearfell.',
      'The first level 3 Uncut Skill goes into Essence Drain, the next level 3–4 into Volcano. On packs cast Contagion first, then Essence Drain on the same target.',
      'Make Controlled Destruction for Spark from your first supports, then move it to Volcano and add Concentrated Area. Put Unleash and Magnified Area I into Contagion — both are useful in Act 2.',
      'Take the +30 Spirit in Freythorn and cut Arctic Armour from a level 4+ Uncut Spirit. Level 3 Pounce with a Changeling Talisman on the second set is an optional movement skill. Keep Pounce at level 3.',
      'After the Executioner, take the level 5 Uncut Skill from the NPC. From level 14 you can put Ember Fusillade in place of Volcano before Geonor. Move Controlled Destruction over. Before 14, keep Volcano.',
    ],
    tree: 'First 14 regular points: Raw Power → Elemental Force → Practiced Signs. The sixth regular node left of Raw Power goes to STR if you are short. The second such node (#12) helps with Volcano.',
  },
  {
    title: 'Act 2',
    act: 'act2',
    summary: 'Ice Nova → Snap for clearing. Orb of Storms → Frost Bomb → Ember Fusillade for bosses.',
    actions: [
      'From level 14 cut Ember Fusillade from a level 5 Uncut Skill if you did not do it before Geonor. Orb of Storms can come from a separate level 3+ gem; save the next two level 5s for Snap and Ice Nova. Ice Nova can be cut from a cheaper level 1+ gem.',
      'Keep Contagion + Essence Drain until both cold gems are ready. After switching, move Unleash from Contagion to Orb of Storms and Magnified Area I to Snap. Add Overabundance I to Orb of Storms.',
      'Get a second Overabundance I for Frost Bomb. Pair it with Spell Echo from a level 2 Uncut Support: without Echo there is no extra bomb per cast. Keep the first Overabundance I in Orb of Storms.',
      'First free sockets: Ice Nova — Ice Bite I + Rising Tempest, Freeze third. Ember Fusillade — Multishot II + Considered Casting, Controlled Destruction third. Until you have level 2 supports, keep Controlled Destruction on Fusillade. Snap — Magnified Area I + its own Rising Tempest.',
      'The first Lesser Jeweller’s Orb goes into Ice Nova, the next into Ember Fusillade if Frost Wall is still far away. Mana Tempest (level 7 Uncut Skill, character level 22) with Efficiency I — for burst during boss fights.',
      'Get a Djinn Barya from Balbala in Traitor’s Passage or from the Watchful Twins in Deshar. Complete the Sekhemas and take Refracted Infusion. Level 7 Freezing Mark in Pounce is an option with 24 DEX from tree and gear.',
    ],
    tree: 'After Practiced Signs go through Potent Incantation to Empowering Infusions. The first two Stormweaver points go to the Refracted Infusion branch.',
  },
  {
    title: 'Act 3',
    act: 'act3',
    summary: 'Ember Fusillade → Frost Wall after the second trial. Ice Nova detonates the walls.',
    actions: [
      'In Chimeral Wetlands get the Ultimatum from Xyclucian. After the Trial of Chaos take Storm’s Recollection. Switch to Frost Wall once you have both ascendancy nodes, level 31+, 57 INT and a level 9+ Uncut Skill. Until then keep Ember Fusillade.',
      'Move Considered Casting from Ember Fusillade to Frost Wall and add Spell Cascade. Rising Tempest for Wall comes after the third socket. Before a boss, build Lightning Infusions with Orb of Storms; Frost Wall with Spell Cascade uses three per cast.',
      'Keep Spell Echo in Frost Bomb until Secrets of the Orb. Once you take the node, replace Echo with a separate Spell Cascade. Overabundance I stays. Frost Bomb’s third socket is Cooldown Recovery I.',
      'The first level 3 upgrade you need is Ice Bite II in Ice Nova. Then Magnified Area II in Snap. For ranged play, Astral Projection can replace Freeze.',
      'After Ignagduk in Azak Bog check you have 60 Spirit. Then turn off Arctic Armour, cut Blasphemy (level 8+ Uncut Spirit) and socket Elemental Weakness. If you lack the Spirit or the gem, keep Arctic Armour.',
      'Look for a Gelid Staff with +levels to cold/all spell skills. The high +3–4 cold spells roll appears from ilvl 36. If bosses one-shot you, upgrade life, resistances and flasks.',
    ],
    tree: 'From Empowering Infusions go through Overexposure and Stormbreaker to Secrets of the Orb (regular point #41), then Climate Change. Second ascendancy — Storm’s Recollection.',
  },
  {
    title: 'Act 4',
    act: 'act4',
    summary: 'Links stay the same. Fill open sockets first, then upgrade supports.',
    actions: [
      'Level 4 Uncut Support: Cooldown Recovery I → II in Frost Bomb, Efficiency I → II in Mana Tempest.',
      'If a Greater Jeweller’s Orb drops, give the first to Ice Nova for Magnified Area II, the next to Frost Wall for Deliberation.',
      'For free sockets: Snap → Considered Casting, Pounce → Eternal Mark. Check attribute requirements before cutting.',
    ],
    tree: 'After Climate Change move through Roil to Echoing Frost / Thunder / Flames and Hastening Barrier. Pick up INT on the way for Ice Nova and Frost Wall levels.',
  },
  {
    title: 'Interludes',
    act: 'interlude',
    summary: '100 Spirit after Lythara unlocks a second permanent reservation.',
    actions: [
      'In Kriar Village defeat Lythara and use the Gemcrust Skull. At 100 Spirit add Siphon Elements (level 8+ Uncut Spirit) with Clarity I. Later add Harmonic Remnants II in a free socket.',
      'On bosses pre-place Frost Bomb and Orb of Storms for infusions. Then Frost Wall → Ice Nova, refreshing Exposure from Frost Bomb. Use Mana Tempest for burst while your mana holds.',
      'Before maps, upgrade your staff, resistances, boots and flasks. Perfect Jeweller’s Orbs and fifth supports can wait until maps.',
    ],
    tree: 'Next on the tree: Exploit the Elements → Endless Blizzard → Inescapable Cold → Efficient Casting. After the extra trials take Constant Gale, then Force of Will.',
  },
];
