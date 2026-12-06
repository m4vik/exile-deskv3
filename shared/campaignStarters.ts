import {splitStepHint} from './pobBuild.ts';
import {zoneMatches} from './campaignZoneMatch.ts';
import {iceNovaGuideUrl} from './iceNovaLeveling.ts';
import {monkGuideUrl} from './monkLeveling.ts';

type Checkpoint = {after?: string; before: string; tip: string};

type Starter = {
  id: string;
  title: string;
  author: string;
  url: string;
  checkpoints: Checkpoint[];
};

export const campaignStarters: Starter[] = [
  {
    id: 'ice-shot',
    title: 'Ice Shot Deadeye',
    author: 'Fubgun',
    url: 'https://mobalytics.gg/poe-2/builds/ice-shot-deadeye-leveling-guide',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Start with Lightning Arrow and Lightning Rod. Check vendors for movement speed boots and added attack damage.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Visit Areagne for a support gem before the Rust King.'},
      {after: 'Clearfell Encampment', before: 'Ogham Village', tip: 'From level 11 check for a Warden Bow. Save rare currency for a Recurve Bow at level 16.'},
      {after: 'The Ardura Caravan', before: "Traitor's Passage", tip: 'If you are already level 16, check vendors for a Recurve Bow. Compare bows by total DPS.'},
      {after: 'Ziggurat Encampment', before: 'Jungle Ruins', tip: 'Switch to Ice Shot at level 31. Until then keep using Lightning Arrow and Lightning Rod.'},
    ],
  },
  {
    id: 'ice-nova-stormweaver',
    title: 'Ice Nova Stormweaver',
    author: 'Lexyu',
    url: iceNovaGuideUrl,
    checkpoints: [
      {before: 'Clearfell Encampment', tip: 'Grab Spark on the beach. The first level 1 Uncut Skill from Renly goes into Frost Bomb.'},
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Find the gem for Contagion in Mysterious Campsite. Keep the first level 3 Uncut Skill for Essence Drain.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Controlled Destruction → Spark, later Volcano. Unleash and Magnified Area I → Contagion. Save the next level 3–4 Uncut Skill for Volcano.'},
      {after: 'Freythorn', before: 'Hunting Grounds', tip: 'After the King in the Mists, use the +30 Spirit for Arctic Armour.'},
      {after: 'The Manor Ramparts', before: 'Ogham Manor', tip: 'If you are already level 14, take the level 5 Uncut Skill from the Executioner: Ember Fusillade instead of Volcano, move Controlled Destruction over. Otherwise keep Volcano for Geonor.'},
      {before: 'Vastiri Outskirts', tip: 'In Act 2 pick up Ember Fusillade and Orb of Storms. Save gems for Snap and Ice Nova while clearing with Contagion + Essence Drain.'},
      {after: 'Vastiri Outskirts', before: 'The Ardura Caravan', tip: 'Once Nova and Snap are ready: Unleash from Contagion → Orb of Storms (+ Overabundance I), Magnified Area I → Snap. Put the second Overabundance I into Frost Bomb along with Spell Echo.'},
      {before: "Traitor's Passage", tip: 'Balbala gives the Djinn Barya. After the Sekhemas take Refracted Infusion. The first Lesser Jeweller’s Orb goes into Ice Nova.'},
      {before: 'Dreadnought', tip: 'On Jamanra: Orb of Storms → Frost Bomb → Ember Fusillade with Multishot II. From level 22 add Mana Tempest for burst.'},
      {before: 'Chimeral Wetlands', tip: 'Get the Ultimatum from Xyclucian. From level 31 and after the Trial of Chaos take Frost Wall. Keep Ember Fusillade until the trial, then move Considered Casting to Wall.'},
      {after: 'The Azak Bog', before: 'Ziggurat Encampment', tip: 'After Ignagduk with 60 Spirit: Arctic Armour → Blasphemy + Elemental Weakness. Once you take Secrets of the Orb, Frost Bomb: Spell Echo → Spell Cascade.'},
      {before: 'Kingsmarch', tip: 'In Act 4 fill the open sockets. Cooldown Recovery II → Frost Bomb, Efficiency II → Mana Tempest. The first Greater Jeweller’s Orb goes into Ice Nova.'},
      {after: 'Kriar Village', before: 'Glacial Tarn', tip: 'After Lythara and the Gemcrust Skull, with 100 Spirit add Siphon Elements + Clarity I to Blasphemy.'},
    ],
  },
  {
    id: 'glacial-cascade-monk',
    title: 'Glacial Cascade Monk',
    author: 'GuyThatDies',
    url: monkGuideUrl,
    checkpoints: [
      {before: 'Clearfell Encampment', tip: 'The gem from Renly goes into Glacial Cascade. The level 1 gem in Clearfell goes into Frost Bomb.'},
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Visit Mud Burrow: level 2 gem → Frozen Locus, The Devourer → Concentrated Area in Glacial Cascade. From level 3 place Frozen Locus and detonate it with Glacial Cascade.'},
      {after: 'Clearfell', before: 'The Grelwood', tip: 'Areagne in the hut → Cold Attunement in Glacial Cascade. Level 2–3 gems (Red Vale, Rust King) upgrade Glacial Cascade.'},
      {before: 'Hunting Grounds', tip: 'Tomb of the Consort: Haunted Treasure → Ice Bite I in Frozen Locus. Lachlann upgrades Frost Bomb, Crowbell gives Pounce.'},
      {after: 'Hunting Grounds', before: 'Freythorn', tip: 'After the King in the Mists (+30 Spirit), from level 10 run Herald of Ice + Cold Attunement.'},
      {after: 'The Manor Ramparts', before: 'Ogham Manor', tip: 'Executioner → Cold Attunement in Frozen Locus. Leitis upgrades Glacial Cascade. League mechanic: Tempest Flurry + Lightning Attunement, gallows → Shock (from 14). Path to Hollow Palm Technique on the tree and drop your weapon.'},
      {before: 'Vastiri Outskirts', tip: 'Act 2: Tempest Flurry goes on the second weapon set. Raided Camp in Vastiri → Elemental Armament II in Herald of Ice.'},
      {before: "Traitor's Passage", tip: 'Balbala gives the Djinn Barya. After the Sekhemas: Invoker — I am the Thunder…, Martial Artist — Mountain Teachings.'},
      {after: 'The Ardura Caravan', before: 'Mastodon Badlands', tip: 'Mastodon Badlands → Elemental Armament II in Glacial Cascade. Add Freezing Mark: on bosses mark → shock → freeze → Glacial Cascade.'},
      {after: 'The Lost City', before: 'Buried Shrines', tip: 'Buried Shrines → Potent Exposure in Frost Bomb. The first Lesser Jeweller’s Orb goes into Glacial Cascade.'},
      {after: 'Ziggurat Encampment', before: 'Jungle Ruins', tip: 'From here build the final links: Frozen Locus → Ice Bite II + Elemental Armament II + Freeze, Tempest Flurry + Rapid Attacks II, Herald of Ice + Magnified Area II, Glacial Cascade + Elemental Focus.'},
    ],
  },
  {
    id: 'grenades',
    title: 'Grenade Mercenary',
    author: 'GuyThatDies',
    url: 'https://mobalytics.gg/poe-2/profile/guythatdies/builds/0-4-mercenary-grenades-leaguestarter',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Spend the first gem from Renly on Explosive Grenade. Go into Clearfell for the next gem for Frost Bomb.'},
      {after: 'The Grelwood', before: 'The Red Vale', tip: 'Take the support gem from Areagne and make Multishot I for Explosive Grenade.'},
      {after: 'Clearfell Encampment', before: 'Ogham Village', tip: 'Check for movement speed boots. Save Regal, Alchemy, Exalted and runes for a Varnished Crossbow.'},
      {after: 'The Manor Ramparts', before: 'Ogham Manor', tip: 'Aim for level 14 before Geonor for Gas Grenade. If you are short on XP, top it up before the fight.'},
      {after: 'The Ardura Caravan', before: "Traitor's Passage", tip: 'From level 16 look for a Varnished Crossbow. Check rings and gloves for added attack damage.'},
    ],
  },
  {
    id: 'witch-minions',
    title: 'Witch Minions',
    author: 'GuyThatDies',
    url: 'https://mobalytics.gg/poe-2/builds/witch-minions-leveling',
    checkpoints: [
      {after: 'Clearfell Encampment', before: 'Clearfell', tip: 'Make Contagion from the gem Renly gives you and pick up a gem for Flame Wall in Clearfell. Check vendors for a sceptre with minion levels and movement speed boots.'},
      {after: 'Clearfell', before: 'The Grelwood', tip: 'Visit Mud Burrow for gems for Skeletal Sniper and Multishot I.'},
      {after: 'Hunting Grounds', before: 'Freythorn', tip: 'Go into Freythorn for Spirit and Raging Spirits. After the switch you can drop Essence Drain.'},
      {after: 'The Azak Bog', before: 'Ziggurat Encampment', tip: 'Collect the extra Spirit from Ignagduk. After claiming it, check which reservations now fit.'},
    ],
  },
];

const starterMarker = ' · [Starter 0.5.5] ';
export function splitCampaignHint(hint: string) {
  const {route, build} = splitStepHint(hint);
  // Routes saved by older versions use the Russian marker, so both are recognised.
  const [instruction, starter = ''] = route.split(/(?:^| )· \[(?:Starter|Стартер) 0\.5\.5\] /, 2);
  return {instruction: instruction.trim(), starter: starter.trim(), build};
}

export function applyCampaignStarter<T extends {zone: string; hint: string}>(
  steps: T[],
  starter?: Starter,
) {
  const tips = new Map<number, string>();
  const missing: string[] = [];
  for (const checkpoint of starter?.checkpoints ?? []) {
    const index = steps.findIndex((step, index) =>
      zoneMatches(step.zone, checkpoint.before) &&
      (!checkpoint.after || zoneMatches(steps[index - 1]?.zone ?? '', checkpoint.after)),
    );
    if (index === -1) missing.push(checkpoint.before);
    else tips.set(index, checkpoint.tip);
  }
  const updated = steps.map((step, index) => {
    const {instruction, starter: oldTip, build} = splitCampaignHint(step.hint);
    if (!oldTip && !tips.has(index)) return step;
    const tip = tips.get(index);
    const buildSuffix = build ? ' · [PoB2] ' + build : '';
    return {...step, hint: instruction + (tip ? starterMarker + tip : '') + buildSuffix};
  });
  return {steps: updated, placed: tips.size, missing};
}
