// Ronarray, "[0.5] WHIRLING Trinity Martial Artist Monk Build - League Starter to Endgame" (mobalytics, read 2026-12-07).
// Four endgame variants in guide order. Source notes: docs/team/research/monk-endgame-whirling.md
export const monkEndgameGuideUrl = 'https://mobalytics.gg/poe-2/builds/martial-artist-monk-build-league-starter-to-endgame';

export type EndgameGemGroup = {main: string; supports: string[]};

export type EndgameVariant = {
  title: string;
  summary: string;
  gems: EndgameGemGroup[];
  gear: string[];
  tree: string;
  howToPlay: string;
  /** The guide's Build Planner export for this version, in public/. */
  buildFile: string;
};

export const monkEndgameVariants: EndgameVariant[] = [
  {
    title: 'Early Endgame',
    buildFile: 'ExileDesk_WhirlingMonk_Early-Endgame_0.5.5.build',
    summary: 'First endgame setup: Hollow Focus and Hollow Resonance feed Charged Staff and Hollow Form.',
    gems: [
      {main: 'Whirling Assault', supports: ['Rage III', 'Efficiency II', 'Pinpoint Critical', 'Ancestral Call II', 'Elemental Armament II']},
      {main: 'Killing Palm', supports: ['Thrill of the Kill II', 'Charge Profusion II', 'Blazing Critical', 'Rage III']},
      {main: 'Hollow Form', supports: ['Whirling Assault', 'Blindside', 'Pinpoint Critical', 'Elemental Armament II', 'Burgeon II']},
      {main: 'Trinity', supports: ['Fire Mastery']},
      {main: 'Tempest Bell', supports: ['Magnified Area II', 'Ancestral Call II', 'Elemental Armament II', 'Durability', 'Close Combat II']},
      {main: 'Hollow Focus', supports: ['Blind II', 'Culling Strike II', 'Magnified Area II', 'Cooldown Recovery II', 'Oisín\'s Oath']},
      {main: 'Hollow Resonance', supports: ['Magnified Area II', 'Cooldown Recovery II', 'Blind II', 'Stun II', 'Close Combat II']},
      {main: 'Herald of Ash', supports: ['Magnified Area II']},
      {main: 'Charged Staff', supports: ['Prolonged Duration II', 'Blazing Critical', 'Innervate']},
    ],
    gear: [
      'Belt: Shavronne\'s Satchel with an instant-recovery flask.',
      'Amulet: 60+ Spirit to run all auras, or the Free Trinity Amulet.',
      'Weapon: double or triple elemental quarterstaff. Rend talisman in set 2 is optional.',
    ],
    tree: 'Ascendancy: Hollow Focus Technique → Way of the Stonefist → Hollow Resonance → Hollow Form. Way of the Mountain does not work with CI.',
    howToPlay: 'Spam Whirling Assault and sprint between packs. For bosses and hard rares: Hollow Form plus Tempest Bell. Killing Palm on the Bells builds Power Charges for Charged Staff and Hollow Form.',
  },
  {
    title: 'Mid Endgame (CI)',
    buildFile: 'ExileDesk_WhirlingMonk_Mid-Endgame-CI_0.5.5.build',
    summary: 'Chaos Inoculation version. Ghost Dance keeps Energy Shield recovering.',
    gems: [
      {main: 'Whirling Assault', supports: ['Rage III', 'Efficiency II', 'Pinpoint Critical', 'Ancestral Call II', 'Elemental Armament II']},
      {main: 'Killing Palm', supports: ['Thrill of the Kill II', 'Charge Profusion II', 'Blazing Critical', 'Rage III']},
      {main: 'Hollow Form', supports: ['Whirling Assault', 'Blindside', 'Pinpoint Critical', 'Elemental Armament II', 'Burgeon II']},
      {main: 'Trinity', supports: ['Fire Mastery']},
      {main: 'Tempest Bell', supports: ['Magnified Area II', 'Ancestral Call II', 'Elemental Armament II', 'Durability', 'Close Combat II']},
      {main: 'Hollow Focus', supports: ['Blind II', 'Culling Strike II', 'Magnified Area II', 'Cooldown Recovery II', 'Oisín\'s Oath']},
      {main: 'Hollow Resonance', supports: ['Magnified Area II', 'Cooldown Recovery II', 'Blind II', 'Stun II', 'Close Combat II']},
      {main: 'Ghost Dance', supports: ['Cooldown Recovery II']},
      {main: 'Herald of Ash', supports: ['Magnified Area II']},
    ],
    gear: [
      'Belt: Shavronne\'s Satchel (CI with an instant-recovery flask). Mageblood is the budget-heavy option: two evasion mods plus Quicksilver.',
      'Jewels: max Energy Shield plus crit damage on rares. One jewel with mana on kill. Heart of the Well needs extra cold damage.',
    ],
    tree: 'Ascendancy: Hollow Focus Technique → Way of the Stonefist → Hollow Form → Hollow Resonance. Runic Meridians is the alternative to Hollow Resonance for defence. CI needs roughly 4–5k ES; otherwise drop it.',
    howToPlay: 'As Early Endgame, plus Ghost Dance for ES recovery. Charges come from Mantra of Destruction, Ailith\'s Chimes and Delayed Gratification.',
  },
  {
    title: 'Full Screen AOE (LIVE)',
    buildFile: 'ExileDesk_WhirlingMonk_Full-Screen-AOE_0.5.5.build',
    summary: 'Whirling Assault covers the screen. Choose this when damage is high and you want clear speed over single-target.',
    gems: [
      {main: 'Hollow Focus', supports: ['Magnified Area II', 'Cooldown Recovery II', 'Elemental Armament II', 'Blind II', 'Oisín\'s Oath']},
      {main: 'Hollow Resonance', supports: ['Magnified Area II', 'Blind II', 'Elemental Armament II', 'Close Combat II', 'Culling Strike II']},
      {main: 'Trinity', supports: ['Fire Mastery']},
      {main: 'Ghost Dance', supports: ['Cooldown Recovery II', 'Clarity I']},
      {main: 'Charged Staff', supports: ['Prolonged Duration II', 'Culling Strike II', 'Blazing Critical', 'Embitter', 'Innervate']},
      {main: 'Tempest Bell', supports: ['Magnified Area II', 'Ancestral Call II', 'Close Combat II', 'Durability', 'Blindside']},
      {main: 'Killing Palm', supports: ['Thrill of the Kill', 'Charge Profusion II', 'Blazing Critical', 'Rage III']},
      {main: 'Herald of Ash', supports: ['Magnified Area II']},
      {main: 'Whirling Assault', supports: ['Garukhan\'s Resolve', 'Efficiency II', 'Vorana\'s Siege', 'Rigwald\'s Ferocity', 'Rakiata\'s Flow']},
    ],
    gear: [
      'Helmet: two Bear Idols.',
      'Amulet: Megalomaniac anoint (Primal Growth or Devastation). Ruby with AoE, rage on hit and attack damage is the fallback.',
      'Rakiata\'s Flow goes last: many monsters have no resistances. Garukhan\'s Resolve is optional; Blindside replaces it if missing. Rigwald\'s Ferocity runs on weapon set 2, or swap it for Ancestral Call II.',
    ],
    tree: 'Resolute Reach can be dropped for damage if you are short. Two points before Dizzying Sweep can go to damage. Hollow Form is not needed for clearing; add it back for boss burst in place of Hollow Resonance.',
    howToPlay: 'Whirling Assault covers the screen. Charges from Culmination II and Ailith\'s Chimes inside Wind Dancer, or Mantra of Destruction as an extra click.',
  },
  {
    title: 'Uber Endgame',
    buildFile: 'ExileDesk_WhirlingMonk_Uber-Endgame_0.5.5.build',
    summary: 'Mantra of Destruction and Ailith\'s Chimes replace the Bell technique for charges. Hollow Form returns for bosses.',
    gems: [
      {main: 'Charged Staff', supports: ['Prolonged Duration II', 'Blazing Critical', 'Innervate']},
      {main: 'Whirling Assault', supports: ['Elemental Armament II', 'Rakiata\'s Flow', 'Garukhan\'s Resolve', 'Rigwald\'s Ferocity', 'Efficiency II']},
      {main: 'Mantra of Destruction', supports: ['Chaos Mastery', 'Prolonged Duration II', 'Ailith\'s Chimes', 'Charge Profusion II', 'Delayed Gratification']},
      {main: 'Trinity', supports: ['Fire Mastery', 'Dialla\'s Desire']},
      {main: 'Herald of Ash', supports: ['Magnified Area II']},
      {main: 'Tempest Bell', supports: ['Magnified Area II', 'Ancestral Call II', 'Durability', 'Close Combat II', 'Elemental Armament II']},
      {main: 'Hollow Form', supports: ['Whirling Assault', 'Elemental Armament II', 'Close Combat II', 'Pinpoint Critical', 'Blindside']},
      {main: 'Killing Palm', supports: ['Thrill of the Kill II', 'Blazing Critical', 'Charge Profusion II', 'Rage III']},
      {main: 'Wind Dancer', supports: ['Blind II', 'Maim']},
    ],
    gear: [
      'Belt: Shavronne\'s Satchel, or Olroth\'s Resolve for Energy Shield regen from flask spam. Headhunter belt is an option here only (expensive).',
      'Amulet: + melee skills, defensive stats, Subterfuge Mask (nerfed). Rings: damage to attacks, mana leech, max resistances.',
    ],
    tree: 'Way of the Mountain is not compatible with CI.',
    howToPlay: 'Whirling Assault with Tempest Bell for normal play. For bossing, swap expensive gems so Hollow Form replaces Whirling Assault. Charges come from Mantra of Destruction and Ailith\'s Chimes.',
  },
];
