import type {BuildGemPlan} from './schema.ts';
import {dropPlans} from '../dropPriority.ts';

/**
 * Gem plans of the built-in starters, in the same shape as any build file's `gemPlan`.
 * Point `zone` is the zone the player is in when the action happens; `step` names the route step when
 * the zone is visited several times (towns, hubs). See docs/BUILD-ANALYSIS.md.
 */
const POINTS: Record<string, BuildGemPlan['points']> = {
  "ice-nova-stormweaver": [
    {zone: "The Riverbank", actions: [
      {source:"Riverbank", gem:"Spark", kind:"Skill"},
    ]},
    {zone: "Clearfell Encampment", actions: [
      {source:"Renly", gem:"Frost Bomb", level:1, kind:"Skill"},
    ]},
    {zone: "Clearfell", actions: [
      {source:"Clearfell · camp", gem:"Contagion", level:1, kind:"Skill"},
    ]},
    {zone: "The Grelwood", actions: [
      {source:"First support", gem:"Controlled Destruction", target:"Spark", level:1, kind:"Support"},
    ]},
    {zone: "The Grim Tangle", actions: [
      {source:"First lvl 3", gem:"Essence Drain", level:3, kind:"Skill"},
    ]},
    {zone: "Cemetery of the Eternals", actions: [
      {source:"Next lvl 3", gem:"Volcano", level:3, replace:"Spark", kind:"Skill"},
      {source:"Move", gem:"Controlled Destruction", target:"Volcano", from:"Spark", kind:"Support"},
      {source:"When it drops", gem:"Concentrated Area", target:"Volcano", kind:"Support"},
    ]},
    {zone: "Hunting Grounds", actions: [
      {source:"When it drops", gem:"Unleash", target:"Contagion", kind:"Support"},
      {source:"When it drops", gem:"Magnified Area I", target:"Contagion", kind:"Support"},
    ]},
    {zone: "Hunting Grounds", step: "Enter the Ogham Farmlands", actions: [
      {source:"After King in the Mists · 30 Spirit", gem:"Arctic Armour", kind:"Spirit", level:4},
    ]},
    {zone: "The Manor Ramparts", actions: [
      {source:"Executioner · character lvl 14", gem:"Ember Fusillade", level:5, replace:"Volcano", kind:"Skill"},
      {source:"Move", gem:"Controlled Destruction", target:"Ember Fusillade", from:"Volcano", kind:"Support"},
    ]},
    {zone: "Ogham Manor", actions: [
      {source:"Separate gem", gem:"Orb of Storms", level:3, kind:"Skill"},
    ]},
    {zone: "Vastiri Outskirts", actions: [
      {source:"When both are ready", gem:"Ice Nova", level:1, replace:"Contagion", kind:"Skill"},
      {source:"Paired with Nova", gem:"Snap", level:5, replace:"Essence Drain", kind:"Skill"},
      {source:"From Contagion", gem:"Unleash", target:"Orb of Storms", kind:"Support"},
      {source:"From Contagion", gem:"Magnified Area I", target:"Snap", kind:"Support"},
    ]},
    {zone: "The Ardura Caravan", actions: [
      {source:"First sockets", gem:"Ice Bite I", target:"Ice Nova", kind:"Support"},
      {source:"Second socket", gem:"Rising Tempest", target:"Ice Nova", kind:"Support"},
    ]},
    {zone: "The Ardura Caravan", step: "Enter Mawdun Quarry", actions: [
      {source:"Free socket", gem:"Rising Tempest", target:"Snap", kind:"Support"},
    ]},
    {zone: "The Ardura Caravan", step: "Enter Traitor’s Passage", actions: [
      {source:"When it drops", gem:"Overabundance I", target:"Orb of Storms", kind:"Support"},
      {source:"Second copy", gem:"Overabundance I", target:"Frost Bomb", kind:"Support"},
      {source:"Paired with Overabundance", gem:"Spell Echo", target:"Frost Bomb", level:2, kind:"Support"},
    ]},
    {zone: "The Ardura Caravan", step: "Enter the Dreadnought", actions: [
      {source:"When it drops", gem:"Multishot II", target:"Ember Fusillade", level:2, kind:"Support"},
      {source:"When it drops", gem:"Considered Casting", target:"Ember Fusillade", kind:"Support"},
      {source:"Character lvl 22", gem:"Mana Tempest", level:7, kind:"Skill"},
    ]},
    {zone: "Infested Barrens", actions: [
      {source:"After Trial of Chaos · lvl 31 · 57 INT", gem:"Frost Wall", level:9, replace:"Ember Fusillade", kind:"Skill"},
      {source:"Move", gem:"Considered Casting", target:"Frost Wall", from:"Ember Fusillade", kind:"Support"},
      {source:"When it drops", gem:"Spell Cascade", target:"Frost Wall", kind:"Support"},
    ]},
    {zone: "The Azak Bog", actions: [
      {source:"After Ignagduk · 60 Spirit", gem:"Blasphemy", kind:"Spirit", level:8, replace:"Arctic Armour"},
      {source:"Socket", gem:"Elemental Weakness", target:"Blasphemy", kind:"Skill"},
    ]},
    {zone: "The Black Chambers", actions: [
      {source:"Upgrade", gem:"Cooldown Recovery II", target:"Frost Bomb", level:4, kind:"Support"},
      {source:"Upgrade", gem:"Efficiency II", target:"Mana Tempest", level:4, kind:"Support"},
    ]},
    {zone: "Kriar Village", actions: [
      {source:"After Lythara · 100 Spirit", kind:"Spirit", level:8, gem:"Siphon Elements"},
      {source:"When it drops", gem:"Clarity I", target:"Siphon Elements", kind:"Support"},
    ]},
  ],
  "glacial-cascade-monk": [
    {zone: "Clearfell Encampment", actions: [
      {source:"Renly", gem:"Glacial Cascade", level:1, kind:"Skill"},
    ]},
    {zone: "Clearfell", actions: [
      {source:"Clearfell", gem:"Frost Bomb", level:1, kind:"Skill"},
      {source:"Mud Burrow", gem:"Frozen Locus", level:2, kind:"Skill"},
      {source:"The Devourer · Mud Burrow", gem:"Concentrated Area", target:"Glacial Cascade", level:1, kind:"Support"},
    ]},
    {zone: "The Grelwood", actions: [
      {source:"Areagne · Grelwood", gem:"Cold Attunement", target:"Glacial Cascade", level:1, kind:"Support"},
    ]},
    {zone: "Cemetery of the Eternals", actions: [
      {source:"Tomb of the Consort", gem:"Ice Bite I", target:"Frozen Locus", level:1, kind:"Support"},
      {source:"Crowbell", gem:"Pounce", level:3, kind:"Skill"},
    ]},
    {zone: "Hunting Grounds", step: "Enter the Ogham Farmlands", actions: [
      {source:"After King in the Mists · 30 Spirit · lvl 10", gem:"Herald of Ice", kind:"Spirit"},
      {source:"When it drops", gem:"Cold Attunement", target:"Herald of Ice", kind:"Support"},
    ]},
    {zone: "The Manor Ramparts", actions: [
      {source:"The Executioner", gem:"Cold Attunement", target:"Frozen Locus", level:1, kind:"Support"},
      {source:"Manor Ramparts · league mechanic", gem:"Tempest Flurry", level:5, kind:"Skill"},
      {source:"When it drops", gem:"Lightning Attunement", target:"Tempest Flurry", kind:"Support"},
      {source:"Gallows · from lvl 14", gem:"Shock", target:"Tempest Flurry", level:1, kind:"Support"},
    ]},
    {zone: "Vastiri Outskirts", actions: [
      {source:"Vastiri Outskirts · Raided Camp", gem:"Elemental Armament II", target:"Herald of Ice", level:2, kind:"Support"},
    ]},
    {zone: "Mastodon Badlands", actions: [
      {source:"Mastodon Badlands", gem:"Elemental Armament II", target:"Glacial Cascade", level:2, kind:"Support"},
      {source:"For bosses · from lvl 22", gem:"Freezing Mark", level:7, kind:"Skill"},
    ]},
    {zone: "The Ardura Caravan", step: "Enter the Valley of the Titans", actions: [
      {source:"Buried Shrines", gem:"Potent Exposure", target:"Frost Bomb", level:2, kind:"Support"},
    ]},
  ],
  "grenades": [
    {zone: "Clearfell Encampment", actions: [
      {source:"Renly", gem:"Explosive Grenade", level:1, kind:"Skill"},
    ]},
    {zone: "Clearfell", actions: [
      {source:"Clearfell", gem:"Frost Bomb", level:1, kind:"Skill"},
    ]},
    {zone: "The Grelwood", actions: [
      {source:"Areagne", gem:"Multishot I", target:"Explosive Grenade", level:1, kind:"Support"},
    ]},
  ],
  "ice-shot": [
    {zone: "Clearfell Encampment", actions: [
      {source:"Start", gem:"Lightning Arrow", kind:"Skill"},
      {source:"Start", gem:"Lightning Rod", kind:"Skill"},
    ]},
    {zone: "Ziggurat Encampment", actions: [
      {source:"Character lvl 31", gem:"Ice Shot", replace:"Lightning Arrow", kind:"Skill"},
    ]},
  ],
  "witch-minions": [
    {zone: "Clearfell Encampment", actions: [
      {source:"Renly", gem:"Contagion", kind:"Skill"},
    ]},
    {zone: "Clearfell", actions: [
      {source:"Clearfell", gem:"Flame Wall", kind:"Skill"},
      {source:"Mud Burrow", gem:"Skeletal Sniper", kind:"Skill"},
      {source:"Mud Burrow", gem:"Multishot I", target:"Skeletal Sniper", kind:"Support"},
    ]},
  ],
};

/** The starter's gem plan (points + random-drop priorities when it has them), or undefined. */
export function starterGemPlan(starterId: string): BuildGemPlan | undefined {
  const points = POINTS[starterId];
  if (!points) return undefined;
  return {points, ...(dropPlans[starterId] ? {drops: dropPlans[starterId]} : {})};
}
