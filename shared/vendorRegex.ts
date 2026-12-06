// Vendor search builder. Patterns match the English item text the game searches (case-insensitive, per line).
// Pattern choices follow the community-verified fragments used by poe2.re (patch 0.5.5); the code is our own.

export type Rarity = 'normal' | 'magic' | 'rare';
export type Range = {min?: number; max?: number};
export type VendorState = {
  classes: string[];
  rarity: Rarity[];
  quality: boolean;
  sockets: boolean;
  move: number | null;
  res: string[];
  mods: string[];
  match: 'any' | 'all';
  itemLevel: Range;
  reqLevel: Range;
  custom: string;
};

export const emptyVendorState: VendorState = {
  classes: [], rarity: [], quality: false, sockets: false, move: null, res: [], mods: [],
  match: 'any', itemLevel: {}, reqLevel: {}, custom: '',
};

type Option = {id: string; label: string; pattern: string};
export type ClassOption = Option & {group: string; icon?: string};

export const vendorClasses: ClassOption[] = [
  {id: 'amulets', label: 'Amulets', pattern: 'am', group: 'Бижутерия', icon: 'Solar Amulet'},
  {id: 'rings', label: 'Rings', pattern: 'ri', group: 'Бижутерия', icon: 'Gold Ring'},
  {id: 'belts', label: 'Belts', pattern: 'be', group: 'Бижутерия', icon: 'Rawhide Belt'},
  {id: 'helmets', label: 'Helmets', pattern: 'he', group: 'Броня', icon: 'Chain Tiara'},
  {id: 'body', label: 'Body Armours', pattern: 'bod', group: 'Броня', icon: 'Rusted Cuirass'},
  {id: 'gloves', label: 'Gloves', pattern: 'gl', group: 'Броня', icon: 'Stocky Mitts'},
  {id: 'boots', label: 'Boots', pattern: 'boo', group: 'Броня', icon: 'Rough Greaves'},
  {id: 'wands', label: 'Wands', pattern: 'wa', group: 'Одноручное', icon: 'Withered Wand'},
  {id: 'sceptres', label: 'Sceptres', pattern: 'sc', group: 'Одноручное', icon: 'Rattling Sceptre'},
  {id: 'maces1', label: 'One Hand Maces', pattern: 'on', group: 'Одноручное', icon: 'Wooden Club'},
  {id: 'daggers', label: 'Daggers', pattern: 'da', group: 'Одноручное', icon: 'Glass Shank'},
  {id: 'spears', label: 'Spears', pattern: 'spe', group: 'Одноручное', icon: 'Hardwood Spear'},
  {id: 'bows', label: 'Bows', pattern: 'bow', group: 'Двуручное', icon: 'Artillery Bow'},
  {id: 'crossbows', label: 'Crossbows', pattern: 'cr', group: 'Двуручное', icon: 'Makeshift Crossbow'},
  {id: 'staves', label: 'Staves', pattern: 'st', group: 'Двуручное', icon: 'Ashen Staff'},
  {id: 'quarterstaves', label: 'Quarterstaves', pattern: 'qua', group: 'Двуручное', icon: 'Wrapped Quarterstaff'},
  {id: 'maces2', label: 'Two Hand Maces', pattern: 'tw', group: 'Двуручное', icon: 'Felled Greatclub'},
  {id: 'talismans', label: 'Talismans', pattern: 'tali', group: 'Двуручное', icon: 'Changeling Talisman'},
  {id: 'foci', label: 'Foci', pattern: 'fo', group: 'Вторая рука', icon: 'Twig Focus'},
  {id: 'quivers', label: 'Quivers', pattern: 'qui', group: 'Вторая рука', icon: 'Broadhead Quiver'},
  {id: 'shields', label: 'Shields', pattern: 'sh', group: 'Вторая рука', icon: 'Splintered Tower Shield'},
  {id: 'bucklers', label: 'Bucklers', pattern: 'bu', group: 'Вторая рука', icon: 'Leather Buckler'},
];

export const vendorRarities: (Option & {id: Rarity})[] = [
  {id: 'normal', label: 'Normal', pattern: 'n'},
  {id: 'magic', label: 'Magic', pattern: 'm'},
  {id: 'rare', label: 'Rare', pattern: 'r'},
];

export const moveSpeeds = [10, 15, 20, 25, 30, 35];

export const vendorResists: Option[] = [
  {id: 'fire', label: 'Fire', pattern: 're'},
  {id: 'cold', label: 'Cold', pattern: 'ld'},
  {id: 'lightning', label: 'Lightning', pattern: 'ng'},
  {id: 'chaos', label: 'Chaos', pattern: 'os'},
  {id: 'all', label: 'All Elemental', pattern: 'al'},
];

export type ModOption = Option & {group: string; merge?: 'damage' | 'attribute'};
export const vendorMods: ModOption[] = [
  {id: 'phys', label: 'Physical Damage', pattern: 'ph.*da', group: 'Урон'},
  {id: 'spell', label: 'Spell Damage', pattern: 'ell.*ge$', group: 'Урон'},
  {id: 'fireDmg', label: 'Fire Damage', pattern: 'f', group: 'Урон', merge: 'damage'},
  {id: 'coldDmg', label: 'Cold Damage', pattern: 'co', group: 'Урон', merge: 'damage'},
  {id: 'lightningDmg', label: 'Lightning Damage', pattern: 'l', group: 'Урон', merge: 'damage'},
  {id: 'chaosDmg', label: 'Chaos Damage', pattern: 'ch', group: 'Урон', merge: 'damage'},
  {id: 'attackSpeed', label: 'Attack Speed', pattern: 'ck spe', group: 'Урон'},
  {id: 'castSpeed', label: 'Cast Speed', pattern: 'st spe', group: 'Урон'},
  {id: 'skills', label: '+# to Level of all Skills', pattern: '^\\+.*ills$', group: 'Уровень умений'},
  {id: 'spellSkills', label: 'all Spell Skills', pattern: '^\\+.*all sp.*ls$', group: 'Уровень умений'},
  {id: 'fireSkills', label: 'Fire Spell Skills', pattern: '^\\+.*re sp.*ls$', group: 'Уровень умений'},
  {id: 'coldSkills', label: 'Cold Spell Skills', pattern: '^\\+.*ld sp.*ls$', group: 'Уровень умений'},
  {id: 'lightningSkills', label: 'Lightning Spell Skills', pattern: '^\\+.*ng sp.*ls$', group: 'Уровень умений'},
  {id: 'chaosSkills', label: 'Chaos Spell Skills', pattern: '^\\+.*os sp.*ls$', group: 'Уровень умений'},
  {id: 'physSkills', label: 'Physical Spell Skills', pattern: '^\\+.*al sp.*ls$', group: 'Уровень умений'},
  {id: 'minionSkills', label: 'Minion Skills', pattern: '^\\+.*ion skills$', group: 'Уровень умений'},
  {id: 'meleeSkills', label: 'Melee Skills', pattern: '^\\+.*ee skills$', group: 'Уровень умений'},
  {id: 'projectileSkills', label: 'Projectile Skills', pattern: '^\\+.*ile skills$', group: 'Уровень умений'},
  {id: 'life', label: 'Maximum Life', pattern: '\\d.+m life', group: 'Защита и ресурсы'},
  {id: 'mana', label: 'Maximum Mana', pattern: '\\d.+mana', group: 'Защита и ресурсы'},
  {id: 'spirit', label: '+# Spirit', pattern: 'o sp', group: 'Защита и ресурсы'},
  {id: 'rarity', label: 'Increased Rarity', pattern: 'd rari', group: 'Защита и ресурсы'},
  {id: 'str', label: 'Strength', pattern: 'str', group: 'Атрибуты', merge: 'attribute'},
  {id: 'dex', label: 'Dexterity', pattern: 'd', group: 'Атрибуты', merge: 'attribute'},
  {id: 'int', label: 'Intelligence', pattern: 'int', group: 'Атрибуты', merge: 'attribute'},
  {id: 'allAttr', label: 'all Attributes', pattern: 'all a', group: 'Атрибуты', merge: 'attribute'},
];

const alternatives = (parts: string[]) => parts.length > 1 ? '(' + parts.join('|') + ')' : parts[0];

/** Regex for a whole number in [min, max] (1-99 by default), grouped by tens: 12-31 -> 1[2-9]|2\d|3[01]. */
export function levelRange(range: Range, prefix: string): string | null {
  const low = Math.max(1, Math.floor(range.min ?? 1));
  const high = Math.min(99, Math.floor(range.max ?? 99));
  if ((!range.min && !range.max) || low > high) return null;
  if (low === high) return prefix + low + '\\b';
  const digits = (from: number, to: number) => from === to ? String(from) : from === 0 && to === 9 ? '\\d' : `[${from}-${to}]`;
  const parts: string[] = [];
  let fullFrom = -1;
  const flush = (end: number) => {
    if (fullFrom < 0) return;
    parts.push((fullFrom === end ? String(fullFrom) : `[${fullFrom}-${end}]`) + '\\d');
    fullFrom = -1;
  };
  for (let tens = Math.floor(low / 10); tens <= Math.floor(high / 10); tens++) {
    const from = Math.max(low, tens * 10) % 10;
    const to = Math.min(high, tens * 10 + 9) % 10;
    if (tens > 0 && from === 0 && to === 9) {
      if (fullFrom < 0) fullFrom = tens;
      continue;
    }
    flush(tens - 1);
    parts.push((tens > 0 ? String(tens) : '') + digits(from, to));
  }
  flush(Math.floor(high / 10));
  return prefix + alternatives(parts) + '\\b';
}

export function movePattern(minimum: number | null): string | null {
  if (!minimum) return null;
  const values = moveSpeeds.filter(value => value >= minimum);
  return values.length ? alternatives(values.map(String)) + '% i.+mov' : null;
}

/** Item filters every result must pass (class, rarity, quality, sockets, levels). */
export function vendorFilters(state: VendorState): string[] {
  const pick = <T extends Option>(list: T[], ids: string[]) => list.filter(option => ids.includes(option.id)).map(option => option.pattern);
  const classes = pick(vendorClasses, state.classes);
  const rarity = pick(vendorRarities, state.rarity);
  return [
    classes.length ? 's: ' + alternatives(classes) : null,
    rarity.length && rarity.length < 3 ? 'y: ' + alternatives(rarity) : null,
    state.quality ? 'y: \\+' : null,
    state.sockets ? 'ts: S' : null,
    levelRange(state.itemLevel, 'm level: '),
    levelRange(state.reqLevel, 's: level '),
  ].filter((term): term is string => !!term);
}

/** Wanted modifiers; combined as "any of" or "all of" depending on state.match. */
export function vendorModTerms(state: VendorState): string[] {
  const chosen = vendorMods.filter(mod => state.mods.includes(mod.id));
  const resists = vendorResists.filter(option => state.res.includes(option.id)).map(option => option.pattern);
  const damage = chosen.filter(mod => mod.merge === 'damage').map(mod => mod.pattern);
  const attributes = chosen.filter(mod => mod.merge === 'attribute').map(mod => mod.pattern);
  return [
    resists.length ? alternatives(resists) + ' res' : null,
    movePattern(state.move),
    ...chosen.filter(mod => !mod.merge).map(mod => mod.pattern),
    damage.length ? '\\d ' + alternatives(damage) + '.+da' : null,
    attributes.length ? 'o ' + alternatives(attributes) : null,
  ].filter((term): term is string => !!term);
}

export function buildVendorRegex(state: VendorState): string {
  const quote = (term: string) => '"' + term + '"';
  const mods = vendorModTerms(state);
  const modPart = !mods.length ? [] : state.match === 'any' ? [quote(mods.join('|'))] : mods.map(quote);
  return [...vendorFilters(state).map(quote), ...modPart, state.custom.trim()].filter(Boolean).join(' ');
}

export type VendorPreset = {id: string; label: string; hint: string; state: Partial<VendorState>};
export const vendorPresets: VendorPreset[] = [
  {id: 'boots', label: 'Ботинки со скоростью', hint: 'Boots · от 25% скорости бега', state: {classes: ['boots'], move: 25}},
  {id: 'resists', label: 'Сопротивления на броне', hint: 'Броня и бижутерия с любым сопротивлением',
    state: {classes: ['helmets', 'body', 'gloves', 'boots', 'rings', 'amulets', 'belts'], res: ['fire', 'cold', 'lightning', 'chaos', 'all']}},
  {id: 'caster', label: 'Кастер', hint: 'Жезлы, скипетры, посохи, фокусы: уровни заклинаний и урон',
    state: {classes: ['wands', 'sceptres', 'staves', 'foci'], mods: ['spellSkills', 'fireSkills', 'coldSkills', 'lightningSkills', 'chaosSkills', 'spell', 'castSpeed']}},
  {id: 'attack', label: 'Оружие атаки', hint: 'Физ. урон, стихийный урон и скорость атаки',
    state: {mods: ['phys', 'fireDmg', 'coldDmg', 'lightningDmg', 'attackSpeed']}},
  {id: 'minion', label: 'Миньоны', hint: 'Уровень умений миньонов и дух',
    state: {mods: ['minionSkills', 'spirit']}},
];
