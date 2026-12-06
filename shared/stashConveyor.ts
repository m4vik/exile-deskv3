import {analyzeItemForPriceCheck, type AnalyzedPriceItem} from './priceCheck.ts';
import {scoreRolledItem, type RollEvaluation, type RollVerdict} from './tabletRoller.ts';
import {type ModOverride, type WaystoneRuleSettings} from './waystoneMods.ts';

export type ConveyorPriceStatus = 'queued' | 'pricing' | 'priced' | 'estimated' | 'error';

export interface ConveyorItem {
  id: string;
  fingerprint: string;
  rawText: string;
  name: string;
  base: string;
  itemClass: string;
  rarity: string;
  tier?: number;
  col: number;
  row: number;
  addedAt: number;
  analysis: AnalyzedPriceItem;
  roll: RollEvaluation;
  status: ConveyorPriceStatus;
  minEx: number | null;
  medianEx: number | null;
  listingsCount: number;
  priceFixerWarning: boolean;
  priceSource: string;
  error?: string;
  /** Manual highlight fixes, keyed by RollEvaluation.mods index. */
  overrides?: Record<number, ModOverride>;
}

export interface ConveyorState {
  tabName: string;
  gridSize: 12 | 24;
  profileId: string;
  items: ConveyorItem[];
}

export interface ConveyorSummary {
  totalItems: number;
  pricedCount: number;
  queuedCount: number;
  totalEx: number;
  totalDiv: number;
  sellCount: number;
  runCount: number;
  rerollCount: number;
  dangerCount: number;
  topHits: ConveyorItem[];
}

export function createConveyorState(
  tabName = 'Tablets & Waystones',
  gridSize: 12 | 24 = 12,
  profileId = 'waystone-loot',
): ConveyorState {
  return {tabName, gridSize, profileId, items: []};
}

export function itemFingerprint(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').trim().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(36)}_${normalized.length}`;
}

export function findNextFreeSlot(items: readonly ConveyorItem[], gridSize: 12 | 24): {col: number; row: number} | null {
  const occupied = new Set(items.map(item => `${item.col}:${item.row}`));
  // PoE stash fills top-to-bottom per column (like Ctrl+Click), then moves right.
  for (let col = 0; col < gridSize; col += 1) {
    for (let row = 0; row < gridSize; row += 1) {
      if (!occupied.has(`${col}:${row}`)) {
        return {col, row};
      }
    }
  }
  return null;
}

/** Live Ctrl+C capture may add identical items in the same millisecond; ids must stay unique. */
function uniqueItemId(state: ConveyorState, base: string): string {
  const taken = new Set(state.items.map(item => item.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
  return id;
}

export function addConveyorItem(
  state: ConveyorState,
  rawText: string,
  options: {col?: number; row?: number; profileId?: string; now?: number; allowDuplicate?: boolean} = {},
): {state: ConveyorState; added: ConveyorItem | null; reason?: string} {
  const analysis = analyzeItemForPriceCheck(rawText);
  if (!analysis) {
    return {state, added: null, reason: 'Could not read this as PoE 2 item text.'};
  }

  const fingerprint = itemFingerprint(rawText);
  if (!options.allowDuplicate && state.items.some(item => item.fingerprint === fingerprint)) {
    return {state, added: null, reason: 'This item is already in the conveyor.'};
  }

  const occupied = new Set(state.items.map(item => `${item.col}:${item.row}`));
  let slot: {col: number; row: number} | null = null;
  if (
    typeof options.col === 'number' &&
    typeof options.row === 'number' &&
    options.col >= 0 &&
    options.col < state.gridSize &&
    options.row >= 0 &&
    options.row < state.gridSize &&
    !occupied.has(`${options.col}:${options.row}`)
  ) {
    slot = {col: options.col, row: options.row};
  } else {
    slot = findNextFreeSlot(state.items, state.gridSize);
  }

  if (!slot) {
    return {state, added: null, reason: `The ${state.gridSize}×${state.gridSize} grid is full.`};
  }

  const activeProfile = options.profileId || state.profileId;
  const roll = scoreRolledItem(rawText, activeProfile);

  const item: ConveyorItem = {
    id: uniqueItemId(state, `${fingerprint}_${options.now ?? Date.now()}`),
    fingerprint,
    rawText,
    name: analysis.name,
    base: analysis.base,
    itemClass: analysis.itemClass,
    rarity: analysis.rarity,
    tier: analysis.waystoneTier,
    col: slot.col,
    row: slot.row,
    addedAt: options.now ?? Date.now(),
    analysis,
    roll,
    status: 'queued',
    minEx: roll.estimatedEx,
    medianEx: roll.estimatedEx,
    listingsCount: 0,
    priceFixerWarning: false,
    priceSource: 'roll estimate',
  };

  return {
    state: {...state, items: [...state.items, item]},
    added: item,
  };
}

export function applyConveyorPrice(
  state: ConveyorState,
  id: string,
  update: {
    status: ConveyorPriceStatus;
    minEx?: number | null;
    medianEx?: number | null;
    listingsCount?: number;
    priceFixerWarning?: boolean;
    priceSource?: string;
    error?: string;
  },
): ConveyorState {
  return {
    ...state,
    items: state.items.map(item => {
      if (item.id !== id) return item;
      return {
        ...item,
        status: update.status,
        minEx: update.minEx !== undefined ? update.minEx : item.minEx,
        medianEx: update.medianEx !== undefined ? update.medianEx : item.medianEx,
        listingsCount: update.listingsCount ?? item.listingsCount,
        priceFixerWarning: update.priceFixerWarning ?? item.priceFixerWarning,
        priceSource: update.priceSource ?? item.priceSource,
        error: update.error,
      };
    }),
  };
}

export function removeConveyorItem(state: ConveyorState, id: string): ConveyorState {
  return {...state, items: state.items.filter(item => item.id !== id)};
}

/** Removes several items at once (right-click, Delete, "clear all"). */
export function removeConveyorItems(state: ConveyorState, ids: readonly string[]): {state: ConveyorState; removed: ConveyorItem[]} {
  const drop = new Set(ids);
  const removed = state.items.filter(item => drop.has(item.id));
  return {state: {...state, items: state.items.filter(item => !drop.has(item.id))}, removed};
}

/** Puts removed items back (undo), skipping ones whose slot or id has been taken since. */
export function restoreConveyorItems(state: ConveyorState, items: readonly ConveyorItem[]): ConveyorState {
  const ids = new Set(state.items.map(item => item.id));
  const slots = new Set(state.items.map(item => `${item.col}:${item.row}`));
  const back = items.filter(item => !ids.has(item.id) && !slots.has(`${item.col}:${item.row}`));
  return {...state, items: [...state.items, ...back]};
}

function rescoreItem(item: ConveyorItem, profileId: string, settings?: WaystoneRuleSettings): ConveyorItem {
  const roll = scoreRolledItem(item.rawText, profileId, {settings, overrides: item.overrides});
  const keepLivePrice = item.status === 'priced';
  return {
    ...item,
    roll,
    minEx: keepLivePrice ? item.minEx : roll.estimatedEx,
    medianEx: keepLivePrice ? item.medianEx : roll.estimatedEx,
  };
}

/**
 * Manual fix for one mod line: cycles or sets the highlight. Passing the automatic kind
 * (or null) clears the override.
 */
export function setConveyorModOverride(
  state: ConveyorState,
  id: string,
  modIndex: number,
  next: ModOverride | null,
  settings?: WaystoneRuleSettings,
): ConveyorState {
  return {
    ...state,
    items: state.items.map(item => {
      if (item.id !== id) return item;
      const overrides = {...(item.overrides ?? {})};
      if (next === null) delete overrides[modIndex];
      else overrides[modIndex] = next;
      const cleaned = {...item, overrides};
      // Drop overrides that now equal the automatic result.
      const auto = scoreRolledItem(item.rawText, state.profileId, {settings});
      for (const [key, value] of Object.entries(overrides)) {
        const mod = auto.mods?.[Number(key)];
        if (mod && mod.kind === value) delete overrides[Number(key)];
      }
      return rescoreItem(cleaned, state.profileId, settings);
    }),
  };
}

export function rescoreConveyor(state: ConveyorState, profileId: string, settings?: WaystoneRuleSettings): ConveyorState {
  return {
    ...state,
    profileId,
    items: state.items.map(item => rescoreItem(item, profileId, settings)),
  };
}

export function effectiveItemEx(item: ConveyorItem): number {
  if (typeof item.medianEx === 'number' && Number.isFinite(item.medianEx) && item.medianEx > 0) {
    return item.medianEx;
  }
  if (typeof item.minEx === 'number' && Number.isFinite(item.minEx) && item.minEx > 0) {
    return item.minEx;
  }
  return item.roll.estimatedEx;
}

export function summarizeConveyor(state: ConveyorState, divineRateEx = 119): ConveyorSummary {
  let pricedCount = 0;
  let queuedCount = 0;
  let totalEx = 0;
  let sellCount = 0;
  let runCount = 0;
  let rerollCount = 0;
  let dangerCount = 0;

  for (const item of state.items) {
    if (item.status === 'priced' || item.status === 'estimated') pricedCount += 1;
    if (item.status === 'queued' || item.status === 'pricing') queuedCount += 1;
    totalEx += effectiveItemEx(item);

    const v: RollVerdict = item.roll.verdict;
    if (v === 'sell') sellCount += 1;
    else if (v === 'run') runCount += 1;
    else if (v === 'danger') dangerCount += 1;
    else rerollCount += 1;
  }

  const safeDivRate = divineRateEx > 0 ? divineRateEx : 119;
  const topHits = [...state.items]
    .sort((a, b) => effectiveItemEx(b) - effectiveItemEx(a))
    .slice(0, 5);

  return {
    totalItems: state.items.length,
    pricedCount,
    queuedCount,
    totalEx: Math.round(totalEx * 10) / 10,
    totalDiv: Math.round((totalEx / safeDivRate) * 100) / 100,
    sellCount,
    runCount,
    rerollCount,
    dangerCount,
    topHits,
  };
}

/**
 * Builds a PoE 2 stash search regex (<= 250 chars) that highlights sellable items >= minEx.
 */
export function buildSellStashRegex(items: readonly ConveyorItem[], minEx = 15): string {
  const names = items
    .filter(item => effectiveItemEx(item) >= minEx && item.roll.verdict !== 'danger')
    .map(item => item.name.trim())
    .filter(Boolean)
    .map(name => name.replace(/[.*+?^${}()|[\]\\"]/g, ''));

  const unique = [...new Set(names)];
  if (!unique.length) return '';

  const picked: string[] = [];
  let length = 2; // surrounding quotes
  for (const name of unique) {
    const addition = (picked.length ? 1 : 0) + name.length;
    if (length + addition > 250) break;
    picked.push(name);
    length += addition;
  }
  return picked.length ? `"${picked.join('|')}"` : '';
}

export const CONVEYOR_DEMO_BATCH: readonly string[] = [
  `Item Class: Waystones
Rarity: Rare
Gilded Sanctum
Waystone (Tier 15)
--------
Waystone Tier: 15
Item Level: 81
--------
108% increased Rarity of Items found in your Maps
31% increased Pack Size
48% increased number of Rare Monsters`,

  `Item Class: Precursor Tablets
Rarity: Magic
Bountiful Abyss Precursor Tablet of Hoards
--------
Item Level: 80
--------
Your Maps contain 2 additional Abysses
46% increased Rarity of Items found in your Maps
Abyssal Chests have 35% increased Rarity`,

  `Item Class: Waystones
Rarity: Rare
Blighted Route
Waystone (Tier 15)
--------
Waystone Tier: 15
Item Level: 80
--------
Monsters reflect 18% of Elemental Damage
64% increased Rarity of Items found in your Maps
18% increased Pack Size`,

  `Item Class: Precursor Tablets
Rarity: Magic
Dense Breach Precursor Tablet of Splinters
--------
Item Level: 81
--------
Your Maps contain 2 additional Breaches
24% increased Pack Size
30% increased quantity of Breach Splinters dropped`,

  `Item Class: Waystones
Rarity: Rare
Quiet Crossing
Waystone (Tier 15)
--------
Waystone Tier: 15
Item Level: 79
--------
54% increased Rarity of Items found in your Maps
22% increased Pack Size
25% increased Waystones found in Area`,

  `Item Class: Waystones
Rarity: Rare
Hollow Wastes
Waystone (Tier 14)
--------
Waystone Tier: 14
Item Level: 78
--------
Monsters have 30% increased Life
Monsters have 25% increased Accuracy Rating`,

  `Item Class: Waystones
Rarity: Rare
Grim Crossing
Waystone (Tier 16)
--------
Waystone Tier: 16
Revives Available: 0
Pack Size: +18% (augmented)
Magic Monsters: +23% (augmented)
Rare Monsters: +44% (augmented)
Item Rarity: +62% (augmented)
Waystone Drop Chance: +185% (augmented)
--------
Item Level: 82
--------
Map has 2 additional random Modifiers
Monsters deal 12% of Damage as Extra Fire
Monsters have 60% increased Stun Buildup
--------
Corrupted`,

  `Item Class: Precursor Tablets
Rarity: Magic
Precursor Tablet of Undertaking
--------
Item Level: 81
--------
Rare Monsters in your Maps have 1 additional Modifier
Map has 1 additional random Modifier`,
];
