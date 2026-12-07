import type {DecoderZone} from './schema.ts';

/**
 * Act-Decoder picture tree and per-zone choices, modelled on Exile-UI:
 * - level 0: identifiers `1`, `2`, … (what the minimap looks like near the entrance) or example layouts;
 * - picking `n` shows its children `n_1`, `n_2`, …; a child with children of its own (`n_1_1`) is a deeper
 *   identifier; a node without children is a final layout;
 * - "3" discards the pair on show and brings up the next pair; right-click discards one picture;
 * - flips and rotations are per picture and stack; Q resets the zone.
 */
export type Rotation = 0 | 90 | 180 | 270;
export type Orientation = {rot: Rotation; flipH: boolean; flipV: boolean};
export const UPRIGHT: Orientation = {rot: 0, flipH: false, flipV: false};

export type DecoderNode = {id: string; image: string | null; label: string; kind: 'identifier' | 'layout' | 'example'};

export type ZoneChoice = {
  /** Picked ids from the top level down. */
  path: string[];
  discarded: string[];
  orient: Record<string, Orientation>;
};
export const EMPTY_CHOICE: ZoneChoice = {path: [], discarded: [], orient: {}};

/** Every picture of a zone, flat, by id. */
export function allNodes(entry: DecoderZone): DecoderNode[] {
  const examples = entry.variantKind === 'examples';
  const out: DecoderNode[] = [];
  for (const variant of entry.variants ?? []) {
    out.push({id: variant.id, image: variant.image ?? null, label: variant.label, kind: examples ? 'example' : 'identifier'});
    for (const layout of variant.layouts ?? []) {
      out.push({id: layout.id, image: layout.image, label: `Layout ${layout.id.replace(/_/g, '.')}`, kind: 'layout'});
    }
  }
  return out;
}

/** Children of `parent` (one level deeper), or the top level for null. */
export function childrenOf(entry: DecoderZone, parent: string | null): DecoderNode[] {
  const nodes = allNodes(entry);
  if (parent === null) return nodes.filter(node => !node.id.includes('_'));
  const pattern = new RegExp(`^${parent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_[^_]+$`);
  return nodes.filter(node => pattern.test(node.id)).map(node => {
    // A child that has children of its own is the next identifier level.
    const deeper = nodes.some(other => other.id.startsWith(node.id + '_'));
    return deeper ? {...node, kind: 'identifier' as const, label: `Identifier ${node.id.replace(/_/g, '.')}`} : node;
  });
}

export type DecoderView = {
  /** Pictures to choose from at this level (not discarded), in order. */
  level: DecoderNode[];
  /** The pair on show (Exile-UI's 1 / 2). */
  shown: DecoderNode[];
  /** The final layout once the path reaches a picture without children. */
  final: DecoderNode | null;
  /** Picked pictures from the top down, for the breadcrumb. */
  trail: DecoderNode[];
};

export function viewOf(entry: DecoderZone, choice: ZoneChoice): DecoderView {
  const nodes = allNodes(entry);
  const trail = choice.path.map(id => nodes.find(node => node.id === id)).filter((node): node is DecoderNode => !!node);
  const parent = choice.path.length ? choice.path[choice.path.length - 1] : null;
  const children = childrenOf(entry, parent);
  if (parent !== null && !children.length) return {level: [], shown: [], final: trail[trail.length - 1] ?? null, trail};
  let level = children.filter(node => !choice.discarded.includes(node.id));
  // Everything discarded: start over at this level rather than showing nothing.
  if (!level.length) level = children;
  return {level, shown: level.slice(0, 2), final: null, trail};
}

/** Pick by number key (1, 2, 4–6 = position in the level) or by id (click). */
export function pick(entry: DecoderZone, choice: ZoneChoice, target: number | string): ZoneChoice {
  const view = viewOf(entry, choice);
  const node = typeof target === 'number' ? view.level[target <= 2 ? target - 1 : target - 2] : view.level.find(n => n.id === target);
  if (!node || view.final) return choice;
  return {...choice, path: [...choice.path, node.id]};
}

export function discard(choice: ZoneChoice, id: string): ZoneChoice {
  return choice.discarded.includes(id) ? choice : {...choice, discarded: [...choice.discarded, id]};
}

/** "3": not these two — discard the pair on show and bring up the next. */
export function nextSet(entry: DecoderZone, choice: ZoneChoice): ZoneChoice {
  const view = viewOf(entry, choice);
  if (view.final) return choice;
  const fresh = view.level.filter(node => !view.shown.includes(node));
  // Last pair: clear this level's discards so the cycle starts over.
  if (!fresh.length) {
    const here = new Set(childrenOf(entry, choice.path.at(-1) ?? null).map(node => node.id));
    return {...choice, discarded: choice.discarded.filter(id => !here.has(id))};
  }
  return view.shown.reduce((next, node) => discard(next, node.id), choice);
}

/** One level up (breadcrumb / back). */
export function back(choice: ZoneChoice): ZoneChoice {
  return choice.path.length ? {...choice, path: choice.path.slice(0, -1)} : choice;
}

const ROTATIONS: Rotation[] = [0, 90, 180, 270];
export function rotate(choice: ZoneChoice, id: string, step: 1 | -1): ZoneChoice {
  const current = choice.orient[id] ?? UPRIGHT;
  const rot = ROTATIONS[(ROTATIONS.indexOf(current.rot) + step + 4) % 4];
  return {...choice, orient: {...choice.orient, [id]: {...current, rot}}};
}

export function flip(choice: ZoneChoice, id: string, axis: 'h' | 'v'): ZoneChoice {
  const current = choice.orient[id] ?? UPRIGHT;
  return {...choice, orient: {...choice.orient, [id]: axis === 'h' ? {...current, flipH: !current.flipH} : {...current, flipV: !current.flipV}}};
}

export function setOrientation(choice: ZoneChoice, id: string, orientation: Orientation): ZoneChoice {
  return {...choice, orient: {...choice.orient, [id]: orientation}};
}

/** CSS transform: flips first, then the rotation (clockwise). */
export function orientationCss(o: Orientation | undefined): string | undefined {
  if (!o || (o.rot === 0 && !o.flipH && !o.flipV)) return undefined;
  return `rotate(${o.rot}deg) scale(${o.flipH ? -1 : 1}, ${o.flipV ? -1 : 1})`;
}
