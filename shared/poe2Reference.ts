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
    name: 'Ranger (Охотница)',
    attributes: 'DEX',
    startingWeapon: 'Лук / Колчан',
    ascendancies: [
      {name: 'Deadeye', focus: 'Скорость, Tailwind, доп. снаряды', levelingNote: 'Топ-выбор для спидрана кампании: Lightning Arrow + Lightning Rod, ранний Tailwind.'},
      {name: 'Pathfinder', focus: 'Яды, фласки, иммунитет к замедлению', levelingNote: 'Удобная зачистка через Poisonburst Arrow / Gas Arrow и сильный сустейн фласок.'},
    ],
  },
  {
    id: 'sorceress',
    name: 'Sorceress (Чародейка)',
    attributes: 'INT',
    startingWeapon: 'Посох / Жезл + Фокус',
    ascendancies: [
      {name: 'Stormweaver', focus: 'Стихийные штормы, двойной Shock, мана-реген', levelingNote: 'Spark + Flame Wall + Orb of Storms до Атласа; смотри +Level of Spell/Lightning Skills.'},
      {name: 'Chronomancer', focus: 'Откат кулдаунов, замедление боссов, Time Freeze', levelingNote: 'Безопасные бои с боссами через Time Freeze и сброс перезарядки умений.'},
    ],
  },
  {
    id: 'witch',
    name: 'Witch (Ведьма)',
    attributes: 'INT',
    startingWeapon: 'Скипетр / Жезл',
    ascendancies: [
      {name: 'Infernalist', focus: 'Адская гончая, Демон-форма, Spirit-резерв', levelingNote: 'Миньоны (Skeletal Arsonists) + Raging Spirits с минимальными требованиями к гиру.'},
      {name: 'Blood Mage', focus: 'Крит заклинаний, орбы здоровья, кровотечение', levelingNote: 'Первое восхождение бери после набора лича/регена, чтобы не проседать по здоровью.'},
    ],
  },
  {
    id: 'monk',
    name: 'Monk (Монах)',
    attributes: 'DEX / INT',
    startingWeapon: 'Боевой посох (Quarterstaff)',
    ascendancies: [
      {name: 'Invoker', focus: 'Холод/молния, Spirit от брони, крит', levelingNote: 'Ice Strike / Tempest Flurry + Tempest Bell плавят боссов актов за секунды.'},
      {name: 'Acolyte of Chayula', focus: 'Урон хаосом, тьма вместо Spirit, мана-лич', levelingNote: 'Силён в поздней игре с конвертацией хаоса и Darkness-щитом.'},
    ],
  },
  {
    id: 'mercenary',
    name: 'Mercenary (Наёмник)',
    attributes: 'STR / DEX',
    startingWeapon: 'Арбалет (Crossbow)',
    ascendancies: [
      {name: 'Witchhunter', focus: 'Взрыв врагов, Decimating Strike, Sorcery Ward', levelingNote: 'Galvanic Shards + Shockburst Rounds или гранаты; проверяй базы арбалетов в Актах 1–2.'},
      {name: 'Gemling Legionnaire', focus: '+Уровень камней, доп. слоты, стак атрибутов', levelingNote: 'Гибкий скейлинг любых умений и двойной бонус от качества камней.'},
    ],
  },
  {
    id: 'warrior',
    name: 'Warrior (Воин)',
    attributes: 'STR',
    startingWeapon: 'Булава / Щит',
    ascendancies: [
      {name: 'Titan', focus: 'Оглушение, +50% усиление малых пассивок, рюкзак', levelingNote: 'Rolling Slam / Boneshatter + Perfect Strike по оглушённым боссам.'},
      {name: 'Warbringer', focus: 'Боевые кличи, слом брони, блок щитом', levelingNote: 'Высокая выживаемость за счёт Turtle Charm и тотемов.'},
    ],
  },
  {
    id: 'huntress',
    name: 'Huntress (Копейщица)',
    attributes: 'DEX',
    startingWeapon: 'Копьё / Баклер',
    ascendancies: [
      {name: 'Amazon', focus: 'Точность в крит, уязвимости боссов, стихийные заряды', levelingNote: 'Lightning Spear отлично чистит паки в кампании.'},
      {name: 'Ritualist', focus: 'Третье кольцо, усиление амулетов/колец', levelingNote: 'Мощнейший разгон от колец с плоским уроном и сопротивлениями.'},
    ],
  },
];

export const PERMANENT_BONUSES: PermanentBonus[] = [
  {id: 'a1-beira', act: 'Акт 1', zone: 'Clearfell', bossOrNpc: 'Beira of the Rotten Pack', reward: '+10% Cold Resistance', category: 'resist'},
  {id: 'a1-crowbell', act: 'Акт 1', zone: 'Hunting Grounds', bossOrNpc: 'The Crowbell', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a1-king', act: 'Акт 1', zone: 'Freythorn', bossOrNpc: 'The King in the Mists', reward: '+30 Spirit (Gembloom Skull)', category: 'spirit'},
  {id: 'a1-lute', act: 'Акт 1', zone: 'Ogham Farmlands', bossOrNpc: 'Una’s Lute', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a1-candlemass', act: 'Акт 1', zone: 'Ogham Manor', bossOrNpc: 'Candlemass, the Living Rite', reward: '+20 Maximum Life', category: 'life_attr'},
  {id: 'a2-kabala', act: 'Акт 2', zone: 'Keth', bossOrNpc: 'Kabala, Constrictor Queen', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a2-relics', act: 'Акт 2', zone: 'Valley of the Titans', bossOrNpc: 'Ancient Altar (2 реликвии)', reward: 'Выбор: +30% Charm Charges ИЛИ +15% Mana Recovery (переключаемо)', category: 'rune_well'},
  {id: 'a2-sisters', act: 'Акт 2', zone: 'Deshar', bossOrNpc: 'Sisters of Garukhan', reward: '+10% Lightning Resistance', category: 'resist'},
  {id: 'a2-letter', act: 'Акт 2', zone: 'Deshar', bossOrNpc: 'Final Letter → Shambrin', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a3-silverfist', act: 'Акт 3', zone: 'Jungle Ruins', bossOrNpc: 'Mighty Silverfist', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'a3-ignagduk', act: 'Акт 3', zone: 'The Azak Bog', bossOrNpc: 'Ignagduk, the Bog Witch', reward: '+30 Spirit (Gemrot Skull)', category: 'spirit'},
  {id: 'a3-venom', act: 'Акт 3', zone: 'The Venom Crypts', bossOrNpc: 'Servi (Venom Draught)', reward: 'Выбор: +25% Stun Threshold / +30% Elemental Ailment Threshold / +25% Mana Regen', category: 'life_attr'},
  {id: 'a3-blackjaw', act: 'Акт 3', zone: 'Jiquani’s Machinarium', bossOrNpc: 'Blackjaw, the Remnant', reward: '+10% Fire Resistance', category: 'resist'},
  {id: 'a3-well', act: 'Акт 3', zone: 'Aggorat / Utzaal', bossOrNpc: 'Sacrificial Heart & Well of Souls', reward: '+2 Weapon Set Skill Points + обмен рун/ядер душ', category: 'rune_well'},
  {id: 'a4-runes', act: 'Акт 4', zone: 'Острова Кингсмарча', bossOrNpc: 'Rune Rewards / Испытания островов', reward: '+2 Weapon Set Skill Points + руны и сопротивления', category: 'rune_well'},
  {id: 'int-lythara', act: 'Интерлюдия 1', zone: 'Kriar Village', bossOrNpc: 'Lythara (Gemcrust Skull)', reward: '+40 Spirit (приоритет №1 в интерлюдиях)', category: 'spirit'},
  {id: 'int-hilda', act: 'Интерлюдия 1', zone: 'Howling Caves', bossOrNpc: 'Abominable Yeti → Hilda', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'int-oswin', act: 'Интерлюдия 2', zone: 'Wolvenhold', bossOrNpc: 'Oswin (Warden’s Ledger)', reward: '+2 Weapon Set Skill Points', category: 'points'},
  {id: 'int-khari', act: 'Интерлюдия 3', zone: 'The Khari Crossing / Pools', bossOrNpc: 'Akthi & Anundr + Molten Shrine', reward: '+2 Skill Points + 5% Maximum Life + выбор Orbala’s Pillar', category: 'life_attr'},
  {id: 'int-hooded', act: 'Интерлюдия (Финал)', zone: 'Kingsmarch', bossOrNpc: 'Hooded One (после 3 интерлюдий)', reward: '+2 Weapon Set Skill Points перед Атласом', category: 'points'},
];

export const ENDGAME_REGEX_PRESETS: RegexPreset[] = [
  {
    id: 'ws-safe',
    group: 'Waystones',
    name: 'Waystones без проклятий и доп. урона хаосом',
    query: '"!hains$" "!h el" "!ble$" "!a chaos$"',
    description: 'Исключает Temporal Chains, Elemental Weakness, Enfeeble и дополнительный урон хаосом.',
  },
  {
    id: 'ws-recovery-resists',
    group: 'Waystones',
    name: 'Waystones без среза восстановления и резистов',
    query: '"!less r" "!% ma"',
    description: 'Исключает Less Recovery Rate of Life and Energy Shield и снижение максимальных сопротивлений.',
  },
  {
    id: 'ws-tier15',
    group: 'Waystones',
    name: 'Waystone Tier 15–16 без проклятий',
    query: '"tier (15|16)\\)" "!cursed with"',
    description: 'Отбирает высокоуровневые камни без проклятий на игрока.',
  },
  {
    id: 'tab-quant',
    group: 'Tablets',
    name: 'Tablets · редкость, размер групп или дроп вейстоунов',
    query: '"ms f|ze i|es f"',
    description: 'Подсвечивает таблетку с любым из трёх обычных модов для фарма.',
  },
  {
    id: 'rel-sekhema',
    group: 'Relics',
    name: 'Реликвии Sekhemas · Honour или выбор у торговца',
    query: '"o ho|m honour$|additional choice"',
    description: 'Подсвечивает реликвию с Honour Resistance, Maximum Honour или дополнительным выбором у Merchant.',
  },
];

export const OFFICIAL_LINKS = [
  {title: 'Официальный Trade PoE 2', url: 'https://www.pathofexile.com/trade2', note: 'Поиск редких и уникальных предметов'},
  {title: 'PoE2DB (базы, моды, зоны)', url: 'https://poe2db.tw/us/', note: 'Справочник кодов зон, весов и наград актов'},
  {title: 'Планировщик Атласа и дерева (Maxroll)', url: 'https://maxroll.gg/poe2/planner/', note: 'Дерево пассивов и ветки Атласа'},
  {title: 'poe.ninja Economy PoE 2', url: 'https://poe.ninja/poe2/economy', note: 'Почасовая динамика лиг и уников'},
  {title: 'Правила GGG для сторонних утилит', url: 'https://www.pathofexile.com/developer/docs', note: '1 ручное нажатие = 1 действие в игре'},
];
