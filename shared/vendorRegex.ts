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
  {id: 'amulets', label: 'Amulets', pattern: 'am', group: 'Jewellery', icon: 'Solar Amulet'},
  {id: 'rings', label: 'Rings', pattern: 'ri', group: 'Jewellery', icon: 'Gold Ring'},
  {id: 'belts', label: 'Belts', pattern: 'be', group: 'Jewellery', icon: 'Rawhide Belt'},
  {id: 'helmets', label: 'Helmets', pattern: 'he', group: 'Armour', icon: 'Chain Tiara'},
  {id: 'body', label: 'Body Armours', pattern: 'bod', group: 'Armour', icon: 'Rusted Cuirass'},
  {id: 'gloves', label: 'Gloves', pattern: 'gl', group: 'Armour', icon: 'Stocky Mitts'},
  {id: 'boots', label: 'Boots', pattern: 'boo', group: 'Armour', icon: 'Rough Greaves'},
  {id: 'wands', label: 'Wands', pattern: 'wa', group: 'One-handed', icon: 'Withered Wand'},
  {id: 'sceptres', label: 'Sceptres', pattern: 'sc', group: 'One-handed', icon: 'Rattling Sceptre'},
  {id: 'maces1', label: 'One Hand Maces', pattern: 'on', group: 'One-handed', icon: 'Wooden Club'},
  {id: 'daggers', label: 'Daggers', pattern: 'da', group: 'One-handed', icon: 'Glass Shank'},
  {id: 'spears', label: 'Spears', pattern: 'spe', group: 'One-handed', icon: 'Hardwood Spear'},
  {id: 'bows', label: 'Bows', pattern: 'bow', group: 'Two-handed', icon: 'Artillery Bow'},
  {id: 'crossbows', label: 'Crossbows', pattern: 'cr', group: 'Two-handed', icon: 'Makeshift Crossbow'},
  {id: 'staves', label: 'Staves', pattern: 'st', group: 'Two-handed', icon: 'Ashen Staff'},
  {id: 'quarterstaves', label: 'Quarterstaves', pattern: 'qua', group: 'Two-handed', icon: 'Wrapped Quarterstaff'},
  {id: 'maces2', label: 'Two Hand Maces', pattern: 'tw', group: 'Two-handed', icon: 'Felled Greatclub'},
  {id: 'talismans', label: 'Talismans', pattern: 'tali', group: 'Two-handed', icon: 'Changeling Talisman'},
  {id: 'foci', label: 'Foci', pattern: 'fo', group: 'Off-hand', icon: 'Twig Focus'},
  {id: 'quivers', label: 'Quivers', pattern: 'qui', group: 'Off-hand', icon: 'Broadhead Quiver'},
  {id: 'shields', label: 'Shields', pattern: 'sh', group: 'Off-hand', icon: 'Splintered Tower Shield'},
  {id: 'bucklers', label: 'Bucklers', pattern: 'bu', group: 'Off-hand', icon: 'Leather Buckler'},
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
  {id: 'phys', label: 'Physical Damage', pattern: 'ph.*da', group: 'Damage'},
  {id: 'spell', label: 'Spell Damage', pattern: 'ell.*ge$', group: 'Damage'},
  {id: 'fireDmg', label: 'Fire Damage', pattern: 'f', group: 'Damage', merge: 'damage'},
  {id: 'coldDmg', label: 'Cold Damage', pattern: 'co', group: 'Damage', merge: 'damage'},
  {id: 'lightningDmg', label: 'Lightning Damage', pattern: 'l', group: 'Damage', merge: 'damage'},
  {id: 'chaosDmg', label: 'Chaos Damage', pattern: 'ch', group: 'Damage', merge: 'damage'},
  {id: 'attackSpeed', label: 'Attack Speed', pattern: 'ck spe', group: 'Damage'},
  {id: 'castSpeed', label: 'Cast Speed', pattern: 'st spe', group: 'Damage'},
  {id: 'skills', label: '+# to Level of all Skills', pattern: '^\\+.*ills$', group: 'Skill levels'},
  {id: 'spellSkills', label: 'all Spell Skills', pattern: '^\\+.*all sp.*ls$', group: 'Skill levels'},
  {id: 'fireSkills', label: 'Fire Spell Skills', pattern: '^\\+.*re sp.*ls$', group: 'Skill levels'},
  {id: 'coldSkills', label: 'Cold Spell Skills', pattern: '^\\+.*ld sp.*ls$', group: 'Skill levels'},
  {id: 'lightningSkills', label: 'Lightning Spell Skills', pattern: '^\\+.*ng sp.*ls$', group: 'Skill levels'},
  {id: 'chaosSkills', label: 'Chaos Spell Skills', pattern: '^\\+.*os sp.*ls$', group: 'Skill levels'},
  {id: 'physSkills', label: 'Physical Spell Skills', pattern: '^\\+.*al sp.*ls$', group: 'Skill levels'},
  {id: 'minionSkills', label: 'Minion Skills', pattern: '^\\+.*ion skills$', group: 'Skill levels'},
  {id: 'meleeSkills', label: 'Melee Skills', pattern: '^\\+.*ee skills$', group: 'Skill levels'},
  {id: 'projectileSkills', label: 'Projectile Skills', pattern: '^\\+.*ile skills$', group: 'Skill levels'},
  {id: 'life', label: 'Maximum Life', pattern: '\\d.+m life', group: 'Defences and resources'},
  {id: 'mana', label: 'Maximum Mana', pattern: '\\d.+mana', group: 'Defences and resources'},
  {id: 'spirit', label: '+# Spirit', pattern: 'o sp', group: 'Defences and resources'},
  {id: 'rarity', label: 'Increased Rarity', pattern: 'd rari', group: 'Defences and resources'},
  {id: 'str', label: 'Strength', pattern: 'str', group: 'Attributes', merge: 'attribute'},
  {id: 'dex', label: 'Dexterity', pattern: 'd', group: 'Attributes', merge: 'attribute'},
  {id: 'int', label: 'Intelligence', pattern: 'int', group: 'Attributes', merge: 'attribute'},
  {id: 'allAttr', label: 'all Attributes', pattern: 'all a', group: 'Attributes', merge: 'attribute'},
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
  {id: 'boots', label: 'Movement speed boots', hint: 'Boots · 25%+ movement speed', state: {classes: ['boots'], move: 25}},
  {id: 'resists', label: 'Resistances on gear', hint: 'Armour and jewellery with any resistance',
    state: {classes: ['helmets', 'body', 'gloves', 'boots', 'rings', 'amulets', 'belts'], res: ['fire', 'cold', 'lightning', 'chaos', 'all']}},
  {id: 'caster', label: 'Caster', hint: 'Wands, sceptres, staves, foci: spell levels and damage',
    state: {classes: ['wands', 'sceptres', 'staves', 'foci'], mods: ['spellSkills', 'fireSkills', 'coldSkills', 'lightningSkills', 'chaosSkills', 'spell', 'castSpeed']}},
  {id: 'attack', label: 'Attack weapons', hint: 'Physical damage, elemental damage and attack speed',
    state: {mods: ['phys', 'fireDmg', 'coldDmg', 'lightningDmg', 'attackSpeed']}},
  {id: 'minion', label: 'Minions', hint: 'Minion skill levels and Spirit',
    state: {mods: ['minionSkills', 'spirit']}},
];
