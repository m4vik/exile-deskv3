export type AscendancyInfo = {
  name: string;
  focus: string;
  levelingNote: string;
};

export type ClassInfo = {
  id: string;
  name: string;
  attributes: string;
  startingWeapon: string;
  ascendancies: AscendancyInfo[];
};

export type PermanentBonus = {
  id: string;
  act: string;
  zone: string;
  bossOrNpc: string;
  reward: string;
  category: 'spirit' | 'resist' | 'points' | 'life_attr' | 'rune_well';
  skippable?: boolean;
};

export type RegexPreset = {
  id: string;
  group: 'Waystones' | 'Tablets' | 'Relics' | 'Vendors';
  name: string;
  query: string;
  description: string;
};

export const POE2_CLASSES: ClassInfo[] = [
  {
    id: 'ranger',
    name: 'Ranger',
    attributes: 'DEX',
    startingWeapon: 'Bow / Quiver',
    ascendancies: [
      {name: 'Deadeye', focus: 'Speed, Tailwind, extra projectiles', levelingNote: 'Top pick for campaign speedruns: Lightning Arrow + Lightning Rod, early Tailwind.'},
      {name: 'Pathfinder', focus: 'Poison, flasks, slow immunity', levelingNote: 'Comfortable clearing with Poisonburst Arrow / Gas Arrow and strong flask sustain.'},
    ],
  },
  {
    id: 'sorceress',
    name: 'Sorceress',
    attributes: 'INT',
    startingWeapon: 'Staff / Wand + Focus',
    ascendancies: [
      {name: 'Stormweaver', focus: 'Elemental storms, double Shock, mana regen', levelingNote: 'Spark + Flame Wall + Orb of Storms until the Atlas; look for +Level of Spell/Lightning Skills.'},
      {name: 'Chronomancer', focus: 'Cooldown resets, boss slows, Time Freeze', levelingNote: 'Safe boss fights with Time Freeze and skill cooldown resets.'},
    ],
  },
  {
    id: 'witch',
    name: 'Witch',
    attributes: 'INT',
    startingWeapon: 'Sceptre / Wand',
    ascendancies: [
      {name: 'Infernalist', focus: 'Infernal Hound, Demon Form, Spirit reservation', levelingNote: 'Minions (Skeletal Arsonists) + Raging Spirits with minimal gear requirements.'},
      {name: 'Blood Mage', focus: 'Spell crit, life orbs, bleeding', levelingNote: 'Take the first ascendancy after picking up leech/regen so your life doesn’t tank.'},
    ],
  },
  {
    id: 'monk',
    name: 'Monk',
    attributes: 'DEX / INT',
    startingWeapon: 'Quarterstaff',
    ascendancies: [
      {name: 'Invoker', focus: 'Cold/lightning, Spirit from armour, crit', levelingNote: 'Ice Strike / Tempest Flurry + Tempest Bell melt act bosses in seconds.'},
      {name: 'Acolyte of Chayula', focus: 'Chaos damage, Darkness instead of Spirit, mana leech', levelingNote: 'Strong late game with chaos conversion and the Darkness shield.'},
    ],
  },
  {
    id: 'mercenary',
    name: 'Mercenary',
    attributes: 'STR / DEX',
    startingWeapon: 'Crossbow',
    ascendancies: [
      {name: 'Witchhunter', focus: 'Enemy explosions, Decimating Strike, Sorcery Ward', levelingNote: 'Galvanic Shards + Shockburst Rounds or grenades; check crossbow bases in Acts 1–2.'},
      {name: 'Gemling Legionnaire', focus: '+Gem levels, extra sockets, attribute stacking', levelingNote: 'Flexible scaling for any skill and double benefit from gem quality.'},
    ],
  },
  {
    id: 'warrior',
    name: 'Warrior',
    attributes: 'STR',
    startingWeapon: 'Mace / Shield',
    ascendancies: [
      {name: 'Titan', focus: 'Stun, +50% small passive effect, backpack', levelingNote: 'Rolling Slam / Boneshatter + Perfect Strike on stunned bosses.'},
      {name: 'Warbringer', focus: 'Warcries, armour break, shield block', levelingNote: 'High survivability thanks to Turtle Charm and totems.'},
    ],
  },
  {
    id: 'huntress',
    name: 'Huntress',
    attributes: 'DEX',
    startingWeapon: 'Spear / Buckler',
    ascendancies: [
      {name: 'Amazon', focus: 'Accuracy into crit, boss exposure, elemental charges', levelingNote: 'Lightning Spear clears packs very well in the campaign.'},
      {name: 'Ritualist', focus: 'Third ring, stronger amulets/rings', levelingNote: 'Huge power spike from rings with flat damage and resistances.'},
    ],
  },
];

export const PERMANENT_BONUSES: PermanentBonus[] = [
  {id: 'a1-beira', act: 'Act 1', zone: 'Clearfell', bossOrNpc: 'Beira of the Rotten Pack', reward: '+10% Cold Resistance', category: 'resist'},
  {id: 'a1-crowbell', act: 'Act 1', zone: 'Hunting Grounds', bossOrNpc: 'The Crowbell', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a1-king', act: 'Act 1', zone: 'Freythorn', bossOrNpc: 'The King in the Mists', reward: '+30 Spirit (Gembloom Skull)', category: 'spirit'},
  {id: 'a1-lute', act: 'Act 1', zone: 'Ogham Farmlands', bossOrNpc: 'Una’s Lute', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a1-candlemass', act: 'Act 1', zone: 'Ogham Manor', bossOrNpc: 'Candlemass, the Living Rite', reward: '+20 Maximum Life', category: 'life_attr'},
  {id: 'a2-kabala', act: 'Act 2', zone: 'Keth', bossOrNpc: 'Kabala, Constrictor Queen', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a2-relics', act: 'Act 2', zone: 'Valley of the Titans', bossOrNpc: 'Ancient Altar (2 relics)', reward: 'Choice: +30% Charm Charges OR +15% Mana Recovery (switchable)', category: 'rune_well'},
  {id: 'a2-sisters', act: 'Act 2', zone: 'Deshar', bossOrNpc: 'Sisters of Garukhan', reward: '+10% Lightning Resistance', category: 'resist'},
  {id: 'a2-letter', act: 'Act 2', zone: 'Deshar', bossOrNpc: 'Final Letter → Shambrin', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a3-silverfist', act: 'Act 3', zone: 'Jungle Ruins', bossOrNpc: 'Mighty Silverfist', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a3-ignagduk', act: 'Act 3', zone: 'The Azak Bog', bossOrNpc: 'Ignagduk, the Bog Witch', reward: '+30 Spirit (Gemrot Skull)', category: 'spirit'},
  {id: 'a3-venom', act: 'Act 3', zone: 'The Venom Crypts', bossOrNpc: 'Servi (Venom Draught)', reward: 'Choice: +25% Stun Threshold / +30% Elemental Ailment Threshold / +25% Mana Regen', category: 'life_attr'},
  {id: 'a3-blackjaw', act: 'Act 3', zone: 'Jiquani’s Machinarium', bossOrNpc: 'Blackjaw, the Remnant', reward: '+10% Fire Resistance', category: 'resist'},
  {id: 'a3-well', act: 'Act 3', zone: 'Aggorat / Utzaal', bossOrNpc: 'Sacrificial Heart & Well of Souls', reward: '+2 Weapon Set Skill Points + rune/soul core exchange', category: 'rune_well'},
  {id: 'a4-runes', act: 'Act 4', zone: 'Kingsmarch islands', bossOrNpc: 'Rune Rewards / Island trials', reward: '+2 Weapon Set Skill Points + runes and resistances', category: 'rune_well'},
  {id: 'int-lythara', act: 'Interlude 1', zone: 'Kriar Village', bossOrNpc: 'Lythara (Gemcrust Skull)', reward: '+40 Spirit (top priority in the interludes)', category: 'spirit'},
  {id: 'int-hilda', act: 'Interlude 1', zone: 'Howling Caves', bossOrNpc: 'Abominable Yeti → Hilda', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'int-oswin', act: 'Interlude 2', zone: 'Wolvenhold', bossOrNpc: 'Oswin (Warden’s Ledger)', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'int-khari', act: 'Interlude 3', zone: 'The Khari Crossing / Pools', bossOrNpc: 'Akthi & Anundr + Molten Shrine', reward: '+2 Skill Points + 5% Maximum Life + choice of Orbala’s Pillar', category: 'life_attr'},
  {id: 'int-hooded', act: 'Interlude (Finale)', zone: 'Kingsmarch', bossOrNpc: 'Hooded One (after all 3 interludes)', reward: '+2 Weapon Set Skill Points before the Atlas', category: 'points'},
];

export const ENDGAME_REGEX_PRESETS: RegexPreset[] = [
  {
    id: 'ws-safe',
    group: 'Waystones',
    name: 'Waystones without curses or extra chaos damage',
    query: '"!hains$" "!h el" "!ble$" "!a chaos$"',
    description: 'Excludes Temporal Chains, Elemental Weakness, Enfeeble and extra chaos damage.',
  },
  {
    id: 'ws-recovery-resists',
    group: 'Waystones',
    name: 'Waystones without recovery or resistance cuts',
    query: '"!less r" "!% ma"',
    description: 'Excludes Less Recovery Rate of Life and Energy Shield and reduced maximum resistances.',
  },
  {
    id: 'ws-tier15',
    group: 'Waystones',
    name: 'Waystone Tier 15–16 without curses',
    query: '"tier (15|16)\\)" "!cursed with"',
    description: 'Picks high-tier waystones with no player curses.',
  },
  {
    id: 'tab-quant',
    group: 'Tablets',
    name: 'Tablets · rarity, pack size or waystone drops',
    query: '"ms f|ze i|es f"',
    description: 'Highlights a tablet with any of the three common farming mods.',
  },
  {
    id: 'rel-sekhema',
    group: 'Relics',
    name: 'Sekhemas relics · Honour or merchant choice',
    query: '"o ho|m honour$|additional choice"',
    description: 'Highlights a relic with Honour Resistance, Maximum Honour or an additional Merchant choice.',
  },
];

export const OFFICIAL_LINKS = [
  {title: 'Official PoE 2 Trade', url: 'https://www.pathofexile.com/trade2', note: 'Search rare and unique items'},
  {title: 'PoE2DB (bases, mods, zones)', url: 'https://poe2db.tw/us/', note: 'Reference for zone codes, weights and act rewards'},
  {title: 'Atlas & passive tree planner (Maxroll)', url: 'https://maxroll.gg/poe2/planner/', note: 'Passive tree and Atlas branches'},
  {title: 'poe.ninja Economy PoE 2', url: 'https://poe.ninja/poe2/economy', note: 'Hourly league and unique price trends'},
  {title: 'GGG rules for third-party tools', url: 'https://www.pathofexile.com/developer/docs', note: '1 manual keypress = 1 in-game action'},
];
