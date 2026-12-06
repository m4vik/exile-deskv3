export type Side = 'prefix' | 'suffix';
export type Rarity = 'normal' | 'magic' | 'rare';
export type Modifier = {
  name: string;
  side: Side;
  group: string;
  protected?: boolean;
  minLevel?: number;
};
export type Entry = Modifier & {
  weight: number;
  minLevel?: number;
  weightUnknown?: boolean;
};
export type CraftItem = {
  name: string;
  rarity: Rarity;
  limit: number;
  rareLimit?: number;
  level?: number;
  corrupted?: boolean;
  implicit?: string;
  extraSocket?: boolean;
  sockets?: number;
  socketLimit?: 0 | 1 | 2;
  mods: Modifier[];
};
export type Operation =
  | 'transmute'
  | 'alchemy'
  | 'exalt'
  | 'augment'
  | 'annul'
  | 'regal'
  | 'chaos'
  | 'omen_whittling'
  | 'omen_sinistral_exalt'
  | 'omen_dextral_exalt'
  | 'omen_sinistral_annul'
  | 'omen_dextral_annul'
  | 'essence'
  | 'perfect_essence'
  | 'artificer'
  | 'vaal';

export type Outcome = {
  mod: Modifier;
  removed?: Modifier;
  note?: string;
  weight: number;
  item: CraftItem;
};

export type CraftGoalAnalysis = {
  probability: number;
  expectedAttempts: number | null;
  attemptsFor50: number | null;
  attemptsFor90: number | null;
  expectedCost: number | null;
  matchingOutcomes: number;
  totalOutcomes: number;
  hasUnknownWeights: boolean;
};

function removeModifier(item: CraftItem, side?: Side): Outcome[] {
  if (item.corrupted) return [];
  return item.mods.flatMap((mod, index) => {
    if (mod.protected || (side && mod.side !== side)) return [];
    return [{mod, weight: 1, item: {...item, mods: item.mods.filter((_, n) => n !== index)}}];
  });
}

function addModifier(item: CraftItem, pool: Entry[], side?: Side, targetGroup?: string): Outcome[] {
  if (item.corrupted) return [];
  const used = new Set(item.mods.map(mod => mod.group));
  const counts = {prefix: 0, suffix: 0};
  for (const mod of item.mods) counts[mod.side]++;
  return pool.flatMap(({weight, minLevel, weightUnknown: _wu, ...mod}) => {
    if (
      (side && mod.side !== side) ||
      (targetGroup && mod.group !== targetGroup) ||
      counts[mod.side] >= item.limit ||
      used.has(mod.group) ||
      !Number.isFinite(weight) ||
      weight <= 0 ||
      (minLevel !== undefined && (item.level === undefined || item.level < minLevel))
    ) {
      return [];
    }
    const attached: Modifier = minLevel !== undefined ? {...mod, minLevel} : mod;
    return [{mod: attached, weight, item: {...item, mods: [...item.mods, attached]}}];
  });
}

function lowestLevelRemovals(item: CraftItem, pool: Entry[]): Outcome[] {
  if (item.corrupted) return [];
  const removable = item.mods
    .map((mod, index) => {
      const levels = new Set(pool.filter(entry => entry.name === mod.name && entry.group === mod.group &&
        entry.side === mod.side).map(entry => entry.minLevel));
      const [inferred] = levels;
      return {mod, index, reqLevel: mod.minLevel ?? (levels.size === 1 ? inferred : undefined)};
    })
    .filter(row => !row.mod.protected);

  if (!removable.length || removable.some(row => row.reqLevel === undefined)) return [];
  const minLvl = Math.min(...removable.map(r => r.reqLevel!));
  return removable
    .filter(r => r.reqLevel === minLvl)
    .map(({mod, index}) => ({
      mod,
      weight: 1,
      item: {...item, mods: item.mods.filter((_, n) => n !== index)},
    }));
}

function replacements(removals: Outcome[], pool: Entry[], group?: string): Outcome[] {
  const branches = removals.map(removal => ({
    removed: removal.mod,
    outcomes: addModifier(removal.item, pool, undefined, group),
  }));
  const weights = branches.map(branch => branch.outcomes.reduce((sum, outcome) => sum + outcome.weight, 0));
  if (weights.some(weight => weight <= 0 || !Number.isFinite(weight))) return [];
  return branches.flatMap((branch, index) => branch.outcomes.map(outcome => ({
    ...outcome,
    removed: branch.removed,
    weight: outcome.weight / weights[index] / removals.length,
  })));
}

function alchemyBase(item: CraftItem): CraftItem | undefined {
  if (item.corrupted || item.rarity === 'rare' || item.mods.some(mod => mod.protected)) return undefined;
  return {...item, rarity: 'rare', limit: item.rareLimit ?? 3, mods: []};
}

function canCompleteAlchemy(item: CraftItem, pool: Entry[]) {
  const missing = 4 - item.mods.length;
  if (missing === 0) return true;
  const available = addModifier(item, pool);
  const prefixes = new Set(available.filter(entry => entry.mod.side === 'prefix').map(entry => entry.mod.group));
  const suffixes = new Set(available.filter(entry => entry.mod.side === 'suffix').map(entry => entry.mod.group));
  const prefixCapacity = item.limit - item.mods.filter(mod => mod.side === 'prefix').length;
  const suffixCapacity = item.limit - item.mods.filter(mod => mod.side === 'suffix').length;
  return new Set([...prefixes, ...suffixes]).size >= missing &&
    Math.min(prefixCapacity, prefixes.size) + Math.min(suffixCapacity, suffixes.size) >= missing;
}

export function canRollAlchemy(item: CraftItem, pool: Entry[]) {
  const base = alchemyBase(item);
  return base !== undefined && canCompleteAlchemy(base, pool);
}

export function rollAlchemy(item: CraftItem, pool: Entry[], random: () => number): Outcome | undefined {
  let base = alchemyBase(item);
  if (!base || !canCompleteAlchemy(base, pool)) return undefined;
  for (let index = 0; index < 4; index++) {
    const candidates = addModifier(base, pool).filter(entry => canCompleteAlchemy(entry.item, pool));
    const chosen = rollCraft(candidates, random());
    if (!chosen) return undefined;
    base = chosen.item;
  }
  return {mod: {name: '4 случайных модификатора', side: 'prefix', group: 'alchemy'}, item: base, weight: 1};
}

export function craftOutcomes(
  item: CraftItem,
  operation: Operation,
  pool: Entry[],
  side?: Side,
  essenceGroup?: string,
): Outcome[] {
  if (item.corrupted) return [];

  switch (operation) {
    case 'transmute':
      if (item.rarity !== 'normal') return [];
      return addModifier({...item, rarity: 'magic', limit: 1}, pool, side);

    case 'alchemy':
      return []; // Four-step sampling is handled by rollAlchemy.

    case 'annul':
      return removeModifier(item, side);

    case 'omen_sinistral_annul':
      return removeModifier(item, 'prefix');

    case 'omen_dextral_annul':
      return removeModifier(item, 'suffix');

    case 'regal':
      return item.rarity === 'magic'
        ? addModifier({...item, rarity: 'rare', limit: item.rareLimit ?? 3}, pool, side)
        : [];

    case 'essence':
      return item.rarity === 'magic' && essenceGroup
        ? addModifier({...item, rarity: 'rare', limit: item.rareLimit ?? 3}, pool, undefined, essenceGroup) : [];
    case 'perfect_essence':
      return item.rarity === 'rare' && essenceGroup
        ? replacements(removeModifier(item), pool, essenceGroup) : [];

    case 'chaos': {
      if (item.rarity !== 'rare') return [];
      return replacements(removeModifier(item, side), pool);
    }

    case 'omen_whittling': {
      if (item.rarity !== 'rare') return [];
      return replacements(lowestLevelRemovals(item, pool), pool);
    }

    case 'exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, side) : [];

    case 'omen_sinistral_exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, 'prefix') : [];

    case 'omen_dextral_exalt':
      return item.rarity === 'rare' ? addModifier(item, pool, 'suffix') : [];

    case 'augment':
      return item.rarity === 'magic' ? addModifier(item, pool, side) : [];

    case 'artificer': {
      const sockets = item.sockets ?? 0;
      if (!item.socketLimit || sockets >= item.socketLimit) return [];
      return [{mod: {name: '+1 гнездо', side: 'prefix', group: 'socket'}, weight: 1,
        item: {...item, sockets: sockets + 1}}];
    }

    case 'vaal': {
      const result = (name: string, group: string, outcome: Partial<CraftItem> = {}): Outcome => ({
        mod: {name, group, side: 'prefix'}, weight: 1, item: {...item, ...outcome, corrupted: true},
      });
      const outcomes = [
        result('Осквернение без изменений', 'vaal_nothing'),
        result('Новый энчант · значение неизвестно', 'vaal_enchant', {implicit: 'Энчант не указан'}),
        result('Изменились модификаторы или их значения · результат не указан', 'vaal_unresolved'),
      ];
      if (item.socketLimit && item.sockets !== undefined) {
        outcomes.push(result('+1 гнездо при осквернении', 'vaal_socket', {sockets: item.sockets + 1, extraSocket: true}));
      }
      return outcomes;
    }
  }
}

export function rollCraft(options: Outcome[], fraction: number) {
  const total = options.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(fraction) || fraction < 0 || fraction >= 1) {
    return undefined;
  }
  let roll = total * fraction;
  for (const entry of options) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }
  return options.at(-1);
}

export function analyzeCraftGoal(
  outcomes: Outcome[],
  targetGroups: string[],
  costPerAttempt?: number,
  pool?: Entry[],
): CraftGoalAnalysis {
  const targetSet = new Set(targetGroups.map(g => g.trim()).filter(Boolean));
  const totalWeight = outcomes.reduce((s, o) => s + o.weight, 0);
  const matching = outcomes.filter(o => targetSet.has(o.mod.group));
  const hitWeight = matching.reduce((s, o) => s + o.weight, 0);
  const probability = totalWeight > 0 && Number.isFinite(totalWeight) ? hitWeight / totalWeight : 0;
  const hasUnknownWeights = Boolean(pool?.some(entry => entry.weightUnknown));

  if (probability <= 0) {
    return {
      probability: 0,
      expectedAttempts: null,
      attemptsFor50: null,
      attemptsFor90: null,
      expectedCost: null,
      matchingOutcomes: 0,
      totalOutcomes: outcomes.length,
      hasUnknownWeights,
    };
  }

  const expectedAttempts = 1 / probability;
  const attemptsFor50 = probability >= 1 ? 1 : Math.ceil(Math.log(0.5) / Math.log(1 - probability));
  const attemptsFor90 = probability >= 1 ? 1 : Math.ceil(Math.log(0.1) / Math.log(1 - probability));
  const expectedCost =
    costPerAttempt !== undefined && Number.isFinite(costPerAttempt) && costPerAttempt >= 0
      ? expectedAttempts * costPerAttempt
      : null;

  return {
    probability,
    expectedAttempts,
    attemptsFor50,
    attemptsFor90,
    expectedCost,
    matchingOutcomes: matching.length,
    totalOutcomes: outcomes.length,
    hasUnknownWeights,
  };
}

export function readAffixes(text: string, weighted: false): Modifier[];
export function readAffixes(text: string, weighted: true): Entry[];
export function readAffixes(text: string, weighted: boolean) {
  return text.split(/\r?\n/).flatMap<Modifier | Entry>((line, index) => {
    if (!line.trim()) return [];
    const [side, group, name, last, lock, ...extra] = line.split('|').map(s => s.trim());
    const minLevel = !weighted && last !== undefined && last !== 'lock' ? Number(last) : undefined;
    if (
      (side !== 'prefix' && side !== 'suffix') ||
      !group ||
      !name ||
      extra.length ||
      (weighted
        ? !last || lock !== undefined || !Number.isFinite(Number(last)) || Number(last) <= 0
        : (minLevel !== undefined && (!Number.isInteger(minLevel) || minLevel < 1 || minLevel > 100)) ||
          (lock !== undefined && (minLevel === undefined || lock !== 'lock')))
    ) {
      throw Error('Проверь формат строки ' + (index + 1) + '.');
    }
    const mod: Modifier = {side, group, name};
    return weighted ? [{...mod, weight: Number(last)}] :
      [{...mod, ...(minLevel === undefined ? {} : {minLevel}), protected: last === 'lock' || lock === 'lock'}];
  });
}
