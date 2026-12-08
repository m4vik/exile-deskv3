import {zoneMatches} from './campaignZoneMatch.ts';

/**
 * Rewards and side objectives per campaign area, from PoE2DB act pages (area bosses, map
 * content and quest rewards, checked 2026-12-04). `pick` is the speedrun call:
 *  - core:   permanent power every build wants (passive points, spirit, life, resistances, ascendancy)
 *  - useful: permanent but situational; take it if it is on the way or your build needs it
 *  - skip:   items, gems and gold you also get from drops; fine to run past
 *  - auto:   handed out by the main story, you get it anyway
 */
export type RewardPick = 'core' | 'useful' | 'skip' | 'auto';
export type RewardKind = 'passive' | 'weapon-set' | 'spirit' | 'life' | 'mana' | 'resist' | 'choice' | 'ascendancy' | 'gem' | 'item' | 'side' | 'chest' | 'league';
export type CampaignReward = {
  zone: string;
  /** Optional area entered from `zone`; the reward is listed there so the detour is visible on the route. */
  detour?: string;
  kind: RewardKind;
  pick: RewardPick;
  /** What you get, short. */
  reward: string;
  /** What to do for it. */
  task: string;
  /** Why a speedrunner takes or skips it. */
  note?: string;
  /** Where this was checked. */
  source?: string;
};

/** A known route trick: a skip, an abuse or a layout tell that saves time in an area. */
export type CampaignTrick = {
  zone: string;
  /** skip: saves time by an abuse or shortcut; path: a layout tell for finding the way. */
  type: 'skip' | 'path';
  title: string;
  /** How to do it, one or two sentences. */
  how: string;
  /** Time saved, when a source states it. */
  saves?: string;
  /** What can go wrong, or that it may be patched. */
  risk?: string;
  source?: string;
};

const s = (zone: string, title: string, how: string, extra: Partial<CampaignTrick> = {}): CampaignTrick =>
  ({zone, type: 'skip', title, how, ...extra});
const t = (zone: string, title: string, how: string, extra: Partial<CampaignTrick> = {}): CampaignTrick =>
  ({zone, type: 'path', title, how, ...extra});

const G = 'https://github.com/Lailloken/Exile-UI/blob/main/data/english/%5Bleveltracker%5D%20default%20guide%202.json';
export const campaignTricks: CampaignTrick[] = [
  // Skips: Exile-UI racing guide (updated 2026-12-03 for 1.0) plus player reports.
  s('The Grim Tangle', 'Pass the roots with Una', 'Summon Una at the roots. Step away, and when she starts singing, come back: the roots let you through. If it fails, touch the checkpoint — it takes you past the roots.', {risk: 'Song timing is from player reports; the guide confirms the checkpoint version', source: G}),
  s('Cemetery of the Eternals', "Lachlann's gate: respawn", 'Checkpoint back to the waypoint, open the gate, and as soon as it starts opening press Esc → “Resurrect” — no waiting for the cutscene.', {source: G}),
  s('The Ardura Caravan', 'End of Act 2: relog', 'Wait for the “Talk to Asala…” quest step, then Esc → character select and log back in — no walking to Asala.', {risk: 'Leave too early and the quest won’t update', source: G}),
  s('Temple of Kopec', 'Portal on “wait”', 'After Ketzuli, as soon as Alva says “wait”, open a portal to town — skip the rest of her line.', {source: G}),
  s('The Excavation', 'Excavation: respawn', 'When the quest changes to “Speak to the…”, press Esc → “Resurrect” — skips the cutscene and the walk.', {source: G}),
  s('The Khari Crossing', 'Molten Gift: respawn', "After taking Molten One's Gift on the stairs, press Esc → “Resurrect” — no walking back.", {source: G}),
  s('Chimeral Wetlands', 'Portal instead of walking through town', 'Activate the waypoint and leave by portal: the town portal lands closer to the NPC you need than the waypoint.', {source: G}),

  t('Arastas', 'Stairs by the guards', 'Follow Missionari Lorandis and destroy the shield. The relog-at-the-stairs skip still needs confirming on the current patch.', {source:'https://domistae.github.io/poe2-leveling/poe2_act4_guide.html'}),

  // Layout tells from the same guide.
  t('The Grelwood', 'Roots, mushrooms and the river', 'Glowing roots lead to the waypoint, mushrooms to The Grim Tangle entrance, The Red Vale is upriver.', {source: G}),
  t('Hunting Grounds', 'Follow the edge', 'Exits to Ogham Farmlands and the Crowbell are on the map edge; follow the edge to reach Freythorn too.', {source: G}),
  t('Freythorn', 'Each ritual points to the next', 'Every ritual you complete points toward the next one.', {source: G}),
  t('Ogham Farmlands', "Road to Una's house", "The road leads to Una's house with the lute; from there any road goes to Ogham Village.", {source: G}),
  t('The Manor Ramparts', 'Gallows by the edge', 'The checkpoint by the gallows is on the outer edge of the map.', {source: G}),
  t('Vastiri Outskirts', 'Follow the spears', 'Rows of planted spears lead to Bone Passage; portal out after Rathbreaker.', {source: G}),
  t("Traitor's Passage", 'Plain walls', 'Follow the plain, undecorated walls to The Halani Gates; parchments lead to Balbala.', {source: G}),
  t('Mastodon Badlands', 'Cracks in the ground', 'Cracks lead to Lightless Passage (waypoint) and The Bone Pits.', {source: G}),
  t('Keth', 'Snakes lead to Kabala', "Snakes lead to Kabala's arena; The Lost City is at the far end of the zone.", {source: G}),
  t('The Lost City', 'V-shaped bridge', 'The first corridor sets the direction; the V-shaped bridge by the edge leads to Buried Shrines.', {source: G}),
  t('Valley of the Titans', 'Seals at canyon ends', 'A seal sits at the end of each of the three canyons; the waypoint and relics are in one of them.', {source: G}),
  t('The Spires of Deshar', 'Statue and Tor Gul', "The checkpoint by the sisters' statue is along an L-shaped path; Tor Gul's arena is at the far end.", {source: G}),
  t('Jungle Ruins', 'Along the canal', 'The canal leads to the waypoint, snakes to the crypt entrance; Silverfist is in the middle.', {source: G}),
  t('Infested Barrens', 'Ask the camp NPC', 'The NPC by the camp checkpoint shows where Chimeral Wetlands is.', {source: G}),
  t('Chimeral Wetlands', 'Journal and edges', 'The journal in the camp unlocks the Temple of Chaos; the temple entrance and the Chimera are along the edge.', {source: G}),
  t("Jiquani's Machinarium", 'The red line', 'Blackjaw is in a room by the side edge; a red line leads to the locked exit.', {source: G}),
  t('The Azak Bog', 'Where the witch is', 'The start and the waypoint face toward Ignagduk.', {source: G}),
  t('Apex of Filth', 'Cauldron opposite the entrance', 'The cauldron for the three mushrooms is on the opposite side from the waypoint.', {source: G}),
  t('Temple of Kopec', 'Exits in the corners', 'Exits to Ketzuli are in the corners; check the cracks around the centre.', {source: G}),
  t('Utzaal', 'Follow the war cry', "The war cry leads to Napuatzi; if the heart didn't drop from the goliaths, it's in the second half of the next zone.", {source: G}),
  t('Aggorat', 'Y from the plaza', 'Follow the voice to the plaza, then find the altar along a Y-shaped layout from it.', {source: G}),
  t('The Black Chambers', 'Find the next bridge', 'The zone is mazes connected by bridges.', {source: G}),
  t('Volcanic Warrens', 'Up the lava', 'Go upstream along the lava flow.', {source: G}),
  t('Kedge Bay', 'Along the beach', "Follow the beach to reach Journey's End.", {source: G}),
  t('Solitary Confinement', 'Along the shore', 'The end of the zone is along the ocean edge.', {source: G}),
  t('Shrike Island', 'The island is a loop', 'The zone is one big loop — follow it.', {source: G}),
  t('Eye of Hinekora', 'Silent Hall by the edge', 'Silent Hall is usually on the outer edge.', {source: G}),
  t('Heart of the Tribe', "Don't follow checkpoints", 'Checkpoints here lead to dead ends; Tavakai is past them.', {source: G}),
  t('Kriar Peaks', 'Owls by the edge', 'The way to Etched Ravine is marked by owls on the map edge.', {source: G}),
  t('Qimah', 'Pillar room', 'The bonus room is along the edge or by the arena entrance/exit.', {source: G}),
];

const W = 'https://www.poe2wiki.net/wiki/';
const D = 'https://poe2db.tw/us/';
const RUNES = 'Runes of Aldur (league 0.5): ';
const r = (zone: string, kind: RewardKind, pick: RewardPick, reward: string, task: string, extra: Partial<CampaignReward> = {}): CampaignReward =>
  ({zone, kind, pick, reward, task, ...extra});

const SPLIT = 'Can be assigned when setting up weapon sets';

export const campaignRewards: CampaignReward[] = [
  // Act 1
  r('The Riverbank', 'gem', 'auto', 'Uncut Skill Gem (Level 1)', 'Defeat The Bloated Miller'),
  r('Clearfell', 'resist', 'core', '+10% to Cold Resistance', 'Kill Beira of the Rotten Pack and use the Head of the Winter Wolf', {source:D+'Clearfell', note: 'Right next to the route'}),
  r('Clearfell', 'side', 'skip', 'Uncut Support Gem (Tier 1)', 'Kill The Devourer in Mud Burrow and talk to Renly in camp', {detour: 'Mud Burrow', note: 'Separate zone, just a gem and gold'}),
  r('Cemetery of the Eternals', 'gem', 'auto', 'Uncut Support Gem', 'Give Lachlann both keys (Sorrow Among Stones)'),
  r('Hunting Grounds', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Kill The Crowbell', {note: 'Permanent points from a boss'}),
  r('Hunting Grounds', 'gem', 'auto', 'Uncut Skill Gem (Level 5)', 'Quest: The Trail of Corruption'),
  r('Freythorn', 'spirit', 'core', '+30 Spirit', 'Complete the rituals, kill The King in the Mists'),
  r('Freythorn', 'item', 'skip', 'Ruby Charm', 'Quest: Ominous Altars'),
  r('Ogham Farmlands', 'passive', 'core', 'Book of Specialisation: +2 Passive Skill Points', "Find the lute in Una's hut and give it to her"),
  r('The Manor Ramparts', 'gem', 'auto', 'Uncut Support Gem', 'Gallows: quest The Mad Wolf of Ogham'),
  r('Ogham Manor', 'life', 'core', '+20 to Maximum Life', 'Kill Candlemass, the Living Rite (1st floor)'),

  // Act 2
  r('Vastiri Outskirts', 'gem', 'auto', 'Uncut Skill Gem (Level 5), 200 gold', 'Kill Rathbreaker (Earning Passage)'),
  r('Traitor\'s Passage', 'ascendancy', 'core', "Balbala's Barya for the Trial of the Sekhemas", 'Kill Balbala, the Traitor', {note: 'Key to your first ascendancy'}),
  r('The Halani Gates', 'gem', 'auto', 'Uncut Skill Gem (Level 7)', 'Kill Jamanra, the Risen King'),
  r('Keth', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points + skill gem (lvl 6–7)', 'Kill Kabala, Constrictor Queen', {note: 'Points only matter for the second weapon set'}),
  r('Buried Shrines', 'gem', 'auto', 'Uncut Support Gem, 400 gold', 'Kill Azarian, the Forsaken Son'),
  r('The Bone Pits', 'gem', 'auto', 'Uncut Support Gem, 400 gold', 'Kill Ekbab, Ancient Steed'),
  r('Valley of the Titans', 'choice', 'core', '+1 charm slot and a choice of charm bonus', 'Place the medallion in the altar', {note: 'The medallion drops in Titan Grotto'}),
  r('The Titan Grotto', 'gem', 'auto', 'Uncut Support Gem, 400 gold', 'Kill Zalmarath, the Colossus'),
  r('Deshar', 'passive', 'core', 'Book of Specialisation: +2 Passive Skill Points', 'Find the final letter by the abandoned roha (Tradition\'s Toll)'),
  r('The Spires of Deshar', 'resist', 'core', '+10% to Lightning Resistance', 'Shrine of the Sisters of Garukhan'),
  r('Trial of the Sekhemas', 'ascendancy', 'core', 'First ascendancy (2 points)', 'Complete the Trial of the Sekhemas with the barya'),
  r('The Ardura Caravan', 'side', 'skip', 'Ancient Arsenal expedition', 'Skull of the Titan', {detour: 'Skull of the Titan', note: 'League content'}),

  // Act 3
  r('Jungle Ruins', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points + Uncut Skill Gem (Level 9)', 'Kill Mighty Silverfist', {note: 'Points only matter for the second weapon set'}),
  r('Infested Barrens', 'choice', 'useful', 'Venom Draught: stun threshold, elemental ailment threshold or mana regen', 'The Venom Crypts: quest The Slithering Dead', {detour: 'The Venom Crypts', note: 'Permanent but small bonus; zone is off the path'}),
  r('Chimeral Wetlands', 'ascendancy', 'core', 'Ultimatum for the Trial of Chaos', 'Kill Xyclucian, the Chimera', {note: 'Key to your second ascendancy'}),
  r('The Matlan Waterways', 'resist', 'core', '+10% to Fire Resistance', 'Jiquani\'s Machinarium: kill Blackjaw, the Remnant', {detour: 'Jiquani\'s Machinarium'}),
  r('The Azak Bog', 'spirit', 'core', '+30 Spirit', 'Kill Ignagduk, the Bog Witch'),
  r('The Azak Bog', 'item', 'skip', 'Thawing Charm', 'Quest: Tribal Vengeance'),
  r('The Drowned City', 'side', 'skip', '1000 gold, Uncut Skill Gem (Level 11), Artificer\'s Orb', 'The Molten Vault: quest Treasures of Utzaal', {detour: 'The Molten Vault', note: 'Items only'}),
  r('Aggorat', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Blood Sacrifice', {note: SPLIT}),

  // Act 4
  r('Kingsmarch', 'passive', 'auto', 'Book of Specialisation', 'Quest Siege of Oriath at the end of the act'),
  r('Isle of Kin', 'item', 'skip', 'Sulphite Potion, Uncut Skill Gem (Level 12)', 'Kill The Blind Beast'),
  r('Shrike Island', 'gem', 'auto', 'Ruby Ring, Uncut Skill Gem (Level 12)', 'Explore the island'),
  r('Whakapanu Island', 'choice', 'core', 'Defence of choice: +30% armour/evasion/ES or a bonus to every defence', 'Kill Great White One (Shark Fin)', {source: D + 'Whakapanu_Island'}),
  r('Abandoned Prison', 'choice', 'useful', '+30% life and mana recovery from flasks', 'Goddess of Justice statue'),
  r('Abandoned Prison', 'item', 'skip', 'Amber Amulet, Uncut Skill Gem (Level 12)', 'Quest: Abandoned Prison'),
  r('Eye of Hinekora', 'mana', 'useful', '+5% to Maximum Mana', 'Complete 3 trials, honour Navali (Pay your Respects)'),
  r('Halls of the Dead', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Kill Yama The White', {note: SPLIT}),
  r('Halls of the Dead', 'choice', 'core', 'Tattoo: +5 to an attribute and +5% to a resistance', 'Complete the trials of Tawhoa, Tasalio or Ngamahu'),
  r('Trial of the Ancestors', 'ascendancy', 'useful', 'Tattoo of Hinekora', 'Trial of the Ancestors: talk to Matiki after the Siren'),
  r('Ngakanu', 'item', 'skip', 'Kaom\'s Lesson', 'Quest: Tribal Medicine'),
  r('Heart of the Tribe', 'gem', 'auto', 'Uncut Skill Gem (Level 13), 7500 gold', 'Kill Tavakai (Dark Mists)'),

  // Interludes
  r('Wolvenhold', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Kill Oswin, the Dread Warden', {note: SPLIT}),
  r('Kriar Village', 'spirit', 'core', '+40 Spirit', 'Kill Lythara, the Wayward Spear'),
  r('Howling Caves', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Kill The Abominable Yeti', {note: SPLIT}),
  r('Howling Caves', 'passive', 'core', 'Book of Specialisation', 'Quest: Howling Winds'),
  r('The Khari Crossing', 'life', 'core', '+5% to Maximum Life', 'Molten Shrine: take Molten One\'s Gift'),
  r('The Khari Crossing', 'passive', 'core', 'Book of Specialisation', 'Quest: Clearing the Way'),
  r('The Khari Crossing', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Kill Akthi and Anundr', {note: SPLIT}),
  r('Qimah', 'choice', 'core', 'Pillar of choice: +5% all resistances, +5 all attributes, +3% speed, etc.', 'Activate one of the Seven Pillars'),
  r('Sel Khari Sanctuary', 'choice', 'useful', "Two djinn's wishes", 'Djinn coin after Elzarah, the Cobra Lord'),

  // Small guaranteed drops: chests, side bosses, map objects (poe2wiki "Points of interest", poe2db).
  r('Clearfell', 'chest', 'skip', 'Uncut Skill Gem (Level 1)', 'Open the Abandoned Stash in Mysterious Campsite', {note: 'Abandoned stash guarded by Rotting Guards', source: W + 'Clearfell'}),
  r('The Grelwood', 'gem', 'skip', 'Uncut Skill Gem (Level 2)', 'Kill The Brambleghast', {note: 'Boss inside a ring of thorny vines', source: W + 'The_Grelwood'}),
  r('The Grelwood', 'gem', 'skip', 'Uncut Support Gem (Tier 1) + life and mana flasks', "Witch's hut: cauldron and Areagne", {note: 'Areagne attacks when you leave the hut', source: W + 'The_Grelwood'}),
  r('The Red Vale', 'gem', 'auto', 'Uncut Skill Gem (Level 3)', 'Third obelisk: kill The Rust King', {source: W + 'The_Red_Vale'}),
  r('The Grim Tangle', 'gem', 'auto', 'Uncut Support Gem (Tier 1)', 'Kill Ervig, the Rotten Druid', {source: W + 'The_Grim_Tangle'}),
  r('Cemetery of the Eternals', 'chest', 'skip', 'Normal ring', 'Sarcophagus in the Ancient Ruin', {source: W + 'Cemetery_of_the_Eternals'}),
  r('Hunting Grounds', 'gem', 'useful', 'Uncut Skill Gem (Level 4)', 'Ritual altar in the middle of the zone', {note: 'Also starts the Ominous Altars quest', source: W + 'Hunting_Grounds'}),
  r('Hunting Grounds', 'gem', 'skip', 'Uncut Support Gem (Tier 1)', 'Dryadic Ritual: kill three Skeleton Spriggans', {source: W + 'Hunting_Grounds'}),
  r('Ogham Farmlands', 'gem', 'skip', 'Uncut Skill Gem (Level 4)', 'Crop Circle: kill Vargir the Feral Mutt', {source: W + 'Ogham_Farmlands'}),
  r('Ogham Village', 'chest', 'skip', 'Blank Rune', "Blacksmith's chest in Renly's workshop", {source: W + 'Ogham_Village'}),
  r('Ogham Village', 'gem', 'auto', 'Uncut Support Gem (Tier 1)', 'Kill The Executioner', {source: W + 'Ogham_Village'}),
  r('Vastiri Outskirts', 'chest', 'skip', 'Gold and a rare chest', 'Raided Camp', {source: W + 'Vastiri_Outskirts'}),
  r('Mawdun Quarry', 'chest', 'useful', "Artificer's Orb", 'Faridun War Cache chest', {note: 'An armour socket — useful early', source: W + 'Mawdun_Quarry'}),
  r('Mawdun Mine', 'gem', 'auto', 'Uncut Skill Gem (Level 6)', 'Kill Rudja, Dread Engineer', {source: W + 'Mawdun_Mine'}),
  r('Keth', 'chest', 'skip', 'Magic amulet and gold', 'Rare chest in the Abandoned Shrine', {source: W + 'Keth'}),
  r('The Lost City', 'chest', 'core', 'Uncut Spirit Gem (Level 7)', 'Golden Tomb, guarded by Adorned Beetles', {note: 'Checkpoint nearby; almost every build needs a spirit gem', source: W + 'The_Lost_City'}),
  r('The Lost City', 'item', 'skip', 'Magic jewel', 'Galleria: kill The Ninth Treasure of Keth', {source: W + 'The_Lost_City'}),
  r('Buried Shrines', 'chest', 'skip', 'Uncut Support Gem (Tier 2)', 'Suspicious Sarcophagus', {note: 'Raises an army of terracotta soldiers — dangerous in HC', source: W + 'Buried_Shrines'}),
  r('Buried Shrines', 'item', 'useful', 'Magic resistance ring + lesser rune', 'Elemental Offering: pick fire, cold or lightning', {note: 'Plugs a resistance gap', source: W + 'Buried_Shrines'}),
  r('Mastodon Badlands', 'chest', 'skip', 'Uncut Support Gem (Tier 2)', 'Bone Effigy chest (Shrine of Bones)', {source: W + 'Mastodon_Badlands'}),
  r('The Titan Grotto', 'item', 'skip', 'Random lesser rune', "Dagger in the petrified titan's neck (Titan's Sword)", {source: W + 'The_Titan_Grotto'}),
  r('Deshar', 'item', 'useful', "Artificer's Orb", 'The Unremembered corpse at the start of the zone', {note: 'On the way, a couple of seconds', source: W + 'Deshar'}),
  r('Deshar', 'item', 'skip', 'Djinn Barya', 'Watchful Twins: kill the two vultures', {source: W + 'Deshar'}),
  r('Sandswept Marsh', 'chest', 'useful', "Lesser Jeweller's Orb", 'Chest by the Orok Campfire', {note: 'One more support socket', source: W + 'Sandswept_Marsh'}),
  r('Sandswept Marsh', 'gem', 'auto', 'Uncut Skill Gem (Level 9)', 'Kill Rootdredge', {source: W + 'Sandswept_Marsh'}),
  r('Chimeral Wetlands', 'chest', 'skip', 'A rare item and 2 magic items', 'Ravaged Camp', {note: 'The journal there also shows the Temple of Chaos entrance', source: W + 'Chimeral_Wetlands'}),
  r('The Matlan Waterways', 'item', 'skip', 'Rare belt', 'Jungle Grave: call Servi at the corpse (hidden quest My Son)', {source: W + 'The_Matlan_Waterways'}),
  r('The Azak Bog', 'choice', 'useful', '+25% to Fire Resistance and +25% rarity until you leave the zone', 'Flameskin Ritual', {note: 'Temporary buff, helps against Ignagduk', source: W + 'The_Azak_Bog'}),
  r('Apex of Filth', 'item', 'skip', 'Magic flasks with quality', 'Bubbling Respite: drop 3 mushrooms into the cauldron', {source: W + 'Apex_of_Filth'}),
  r('Utzaal', 'gem', 'auto', 'Uncut gems: support (lvl 3) and skill (lvl 11)', 'Kill Viper Napuatzi', {source: W + 'Utzaal'}),
  r('Utzaal', 'item', 'useful', 'Idols worth 3000 / 4000 / 6000 gold', 'Peculiar Fortunes: three side quarters', {note: 'Sell to a vendor; gold for gambling', source: W + 'Utzaal'}),
  r('Isle of Kin', 'gem', 'skip', 'Uncut gems: support (lvl 4) and skill (lvl 12)', 'Beast Pen: kill Mimbok', {source: W + 'Isle_of_Kin'}),
  r('Isle of Kin', 'chest', 'skip', "Lesser Jeweller's Orb and gold", 'Fossiled Formation chest (Doomed Mine)', {source: W + 'Isle_of_Kin'}),
  r('Isle of Kin', 'choice', 'useful', 'Buff: +10% speed, +15% resistances, lightning damage', 'Touch the Voltaxic Spire in the middle of the island', {note: 'Temporary', source: W + 'Isle_of_Kin'}),
  r('Whakapanu Island', 'gem', 'skip', 'Uncut Support Gem (Tier 4)', 'Crabshell Cavern: kill Clawcrunch', {source: W + 'Whakapanu_Island'}),
  r('Singing Caverns', 'item', 'useful', 'Rare Pearlescent Amulet', 'Beckoning Clam: take the Humming Pearl and give it to Rog', {source: W + 'Singing_Caverns'}),
  r('Singing Caverns', 'gem', 'skip', 'Uncut Support Gem (Tier 4)', 'Egg Cave by the checkpoint', {source: W + 'Singing_Caverns'}),
  r('Abandoned Prison', 'chest', 'skip', 'Normal strongbox', 'Dead end with a checkpoint', {source: W + 'Abandoned_Prison'}),
  r('Arastas', 'item', 'useful', '3 Regal Orb + 3 Exalted Orb', 'Ring the Morning Bell (centre) and Evening Bell (east)', {note: 'The most valuable currency in the campaign', source: W + 'Arastas'}),
  r('Arastas', 'gem', 'auto', 'Uncut Skill Gem (Level 12)', 'Kill Torvian', {source: W + 'Arastas'}),
  r('Heart of the Tribe', 'chest', 'skip', 'Rare and magic chests', 'Meeting House', {source: W + 'Heart_of_the_Tribe'}),
  r('Holten', 'item', 'useful', 'Greater runes for 2046 gold', 'Soul of the Ferryman', {note: 'Guaranteed strongbox by the checkpoint', source: W + 'Holten'}),
  r('Kriar Peaks', 'item', 'useful', 'Free unique item of your choice', 'Follow the owls to Elder Madox', {note: 'Once per character', source: W + 'Kriar_Peaks'}),
  r('Ashen Forest', 'gem', 'useful', 'Uncut Skill Gem (Level 13)', 'Click the horned serpent statue (Ancient Monument)', {source: W + 'Ashen_Forest'}),
  r('Qimah Reservoir', 'item', 'useful', 'Random currency (Regal / Exalted / Vaal)', 'Take the Vial of Sacred Water to 2 Sacred Wells', {source: W + 'Qimah_Reservoir'}),

  // Fixed league-mechanic encounters. None gives permanent power, so they are skips on a speedrun.
  r('Clearfell Encampment', 'league', 'skip', 'Tome of rune forms, 30 Verisium, Verisium Anvil', 'Help Farrow by the camp and activate the Remnant (The Runeseeker)', {note: RUNES + 'unlocks Runeforging, crafting only', source: W + 'The_Runeseeker_(Runes_of_Aldur,_Act_1)'}),
  r('The Grim Tangle', 'league', 'skip', 'Farrow quest step', 'Decrepit Runestones: touch the stones and summon Farrow', {note: RUNES + 'Runeforging quest', source: W + 'The_Grim_Tangle'}),
  r('Hunting Grounds', 'league', 'skip', 'Farrow quest step', 'Wild Runestones: touch the stones and summon Farrow', {note: RUNES + 'Runeforging quest', source: W + 'Hunting_Grounds'}),
  r('Ogham Farmlands', 'league', 'skip', 'Farrow quest step', 'Bared Runestones: touch the stones and summon Farrow', {note: RUNES + 'Runeforging quest', source: W + 'Ogham_Farmlands'}),
  r('The Grelwood', 'league', 'skip', '30 Verisium + unlocks Runeforging', 'Lost Catacombs: reach the Runic Vault', {detour: 'Lost Catacombs', note: RUNES + 'separate zone, crafting only', source: W + 'Lost_Catacombs'}),
  r('The Azak Bog', 'league', 'skip', 'Path to the Mystic Refuge', 'Runic Inscriptions: summon Farrow', {note: RUNES + 'leads to unique Runeforging', source: W + 'The_Azak_Bog'}),
  r('Infested Barrens', 'league', 'skip', 'Unlocks Runeforging of unique items', 'Find the Mystic Refuge (Farrow quest, Act 3)', {detour: 'Mystic Refuge', note: RUNES + 'crafting only', source: W + 'Runeforging'}),
  r('Kingsmarch', 'league', 'skip', '30 Verisium, Verisium Anvil, alloy recipes', "Collect 4 Torn Map Pieces on the islands, give them to Dannig and blow up the expedition at Plunder's Point", {detour: "Plunder's Point", note: RUNES + 'one attempt, lost on death', source: W + 'The_Runeseeker'}),
  r('Mastodon Badlands', 'league', 'skip', 'Abyss loot, unlocks The Well of Souls quest', 'Guaranteed Abyss', {note: 'Abyss: random reward, needed for desecrate crafting', source: W + 'Mastodon_Badlands'}),
  r('Valley of the Titans', 'league', 'skip', 'Abyss loot and an essence', 'Guaranteed Abyss and essence', {note: 'Random loot', source: W + 'Valley_of_the_Titans'}),
  r('Infested Barrens', 'league', 'skip', 'Abyss loot and a Vaal Beacon', 'Guaranteed Abyss in The Venom Crypts', {detour: 'The Venom Crypts', note: 'You go there for the venom anyway', source: W + 'The_Venom_Crypts'}),
];

export const pickLabels: Record<RewardPick, {short: string; long: string}> = {
  core: {short: 'Take', long: 'Permanent power for any build'},
  useful: {short: 'Situational', long: 'Take it if it’s on the way or your build needs it'},
  skip: {short: 'Skippable', long: 'Items and gems that will drop anyway'},
  auto: {short: 'Story', long: 'You get it just by following the story'},
};

export const kindIcons: Record<RewardKind, string> = {
  passive: '✦', 'weapon-set': '⚔', spirit: '◈', life: '♥', mana: '◆', resist: '◎', choice: '❖', ascendancy: '♛', gem: '◇', item: '▢', side: '↪', chest: '▣', league: '✺',
};

/** The short name of each kind, shown on every reward line (the glyphs it replaces were not clear). */
export const kindLabels: Record<RewardKind, string> = {
  passive: 'Passive', 'weapon-set': 'Weapon set', spirit: 'Spirit', life: 'Life', mana: 'Mana', resist: 'Resist',
  choice: 'Choice', ascendancy: 'Ascendancy', gem: 'Gem', item: 'Item', side: 'Side quest', chest: 'Chest', league: 'Mechanic',
};

export type DropRarity = 'normal' | 'magic' | 'rare' | 'unique';
export type DropIcon =
  | {type: 'base'; name: string; rarity: DropRarity | null}
  | {type: 'currency'; name: string; rarity: null}
  | {type: 'chest'; rarity: DropRarity | null};

/** One base type per kind of item a chest or reward names, as a picture from the item catalog. */
const DROP_BASES: [RegExp, string][] = [
  [/\bring\b/i, 'Iron Ring'], [/\bamulet\b/i, 'Azure Amulet'], [/\bgloves\b/i, 'Torn Gloves'], [/\bboots\b/i, 'Rawhide Boots'],
  [/\bbelt\b/i, 'Rawhide Belt'], [/\bhelmet\b/i, 'Random Helmet'], [/\barmour\b/i, 'Arctic Armour'], [/\bcharm\b/i, 'Ruby Charm'],
];

/**
 * The picture a chest or item reward shows: the base type it drops (ring, gloves …), a currency
 * ("Artificer's Orb"), or a plain chest when the reward names neither. The rarity of the thing shown
 * (normal, magic, rare, unique) sets the colour of its frame; null when the text names none.
 */
export function dropIconOf(reward: string): DropIcon {
  const rarity: DropRarity | null = /\bunique\b/i.test(reward) ? 'unique'
    : /\brare\b/i.test(reward) ? 'rare'
    : /\bmagic\b/i.test(reward) ? 'magic'
    : /\bnormal\b/i.test(reward) ? 'normal' : null;
  const orb = reward.match(/([A-Z][\w'’]*(?:\s[A-Z][\w'’]*)*\sOrb)\b/);
  if (orb) return {type: 'currency', name: orb[1].replace(/’/g, "'"), rarity: null};
  const base = DROP_BASES.find(([pattern]) => pattern.test(reward));
  if (base) return {type: 'base', name: base[1], rarity};
  return {type: 'chest', rarity};
}

export function rewardsAt(zone: string) {
  return campaignRewards.filter(item => zoneMatches(zone, item.zone));
}

/** The area a step is played in: the zone entered by the previous zoned step. */
export function stepLocations(steps: readonly {zone: string}[], start = 'The Riverbank') {
  let here = start;
  return steps.map(step => {
    const current = here;
    if (step.zone) here = step.zone;
    return current;
  });
}

/** Rewards to show on each step: an area's rewards appear on the first step played there. */
export function rewardsBySteps(steps: readonly {zone: string}[], start?: string) {
  const seen = new Set<CampaignReward>();
  return stepLocations(steps, start).map(zone => rewardsAt(zone).filter(item => !seen.has(item) && !!seen.add(item)));
}

export function tricksAt(zone: string) {
  return campaignTricks.filter(item => zoneMatches(zone, item.zone));
}

/** Tricks to show on each step, on the first step played in their area. */
export function tricksBySteps(steps: readonly {zone: string}[], start?: string) {
  const seen = new Set<CampaignTrick>();
  return stepLocations(steps, start).map(zone => tricksAt(zone).filter(item => !seen.has(item) && !!seen.add(item)));
}
