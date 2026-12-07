/**
 * Minimap → layout matching for the Act-Decoder. Pure functions, no DOM: the page turns pictures and
 * captures into RGBA and calls these.
 *
 * Pipeline (same for the minimap capture and for the reference pictures):
 *   1. keep bright, low-saturation pixels: wall/edge lines. Coloured arrows, icons and the player
 *      marker are dropped by the saturation test (and the minimap centre is masked);
 *   2. area-downsample to SIZE×SIZE and threshold → a binary edge map;
 *   3. compare with a symmetric chamfer distance (distance-transformed edges), which tolerates
 *      lines that are a few pixels off, across 8 orientations (4 rotations × mirror) and 3 zoom levels.
 *
 * Accuracy against Exile-UI's hand-drawn tracings is modest; captures saved from the player's own
 * confirmed picks (the personal library) are the same kind of image and match far better.
 */
import type {Orientation, Rotation} from './guide/decoderState.ts';

export const SIZE = 64;
export type EdgeMap = Uint8Array;

export type EdgeOptions = {
  /** Brightness (max channel, 0–255) a line pixel needs. */
  brightMin?: number;
  /** Highest saturation still counted as a line: colours are markers, not walls. */
  satMax?: number;
  /** Clear a disc of this radius (fraction of the size) in the middle: the player marker on the minimap. */
  maskCentre?: number;
  /** Share of a cell that must be line pixels for the cell to be on. */
  fill?: number;
};

export function edgeMapFromRgba(rgba: ArrayLike<number>, width: number, height: number, options: EdgeOptions = {}): EdgeMap {
  const {brightMin = 150, satMax = 0.35, maskCentre = 0, fill = 0.06} = options;
  const sums = new Float32Array(SIZE * SIZE);
  const counts = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(SIZE - 1, Math.floor(y * SIZE / height));
    for (let x = 0; x < width; x++) {
      const cx = Math.min(SIZE - 1, Math.floor(x * SIZE / width));
      const i = (y * width + x) * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const line = max >= brightMin && (max === 0 ? 0 : (max - min) / max) <= satMax;
      const cell = cy * SIZE + cx;
      if (line) sums[cell]++;
      counts[cell]++;
    }
  }
  const out = new Uint8Array(SIZE * SIZE);
  const radius = maskCentre * SIZE, centre = (SIZE - 1) / 2;
  for (let cell = 0; cell < out.length; cell++) {
    const x = cell % SIZE, y = Math.floor(cell / SIZE);
    if (radius > 0 && Math.hypot(x - centre, y - centre) <= radius) continue;
    if (counts[cell] > 0 && sums[cell] / counts[cell] >= fill) out[cell] = 1;
  }
  return out;
}

export function edgeCount(edges: EdgeMap): number {
  let count = 0;
  for (const value of edges) count += value;
  return count;
}

/** Chamfer (3-4) distance transform in pixels: distance from every cell to the nearest edge. */
export function distanceTransform(edges: EdgeMap): Float32Array {
  const far = SIZE * 4;
  const d = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < d.length; i++) d[i] = edges[i] ? 0 : far * 3;
  const at = (x: number, y: number) => d[y * SIZE + x];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let v = at(x, y);
    if (x > 0) v = Math.min(v, at(x - 1, y) + 3);
    if (y > 0) {
      v = Math.min(v, at(x, y - 1) + 3);
      if (x > 0) v = Math.min(v, at(x - 1, y - 1) + 4);
      if (x < SIZE - 1) v = Math.min(v, at(x + 1, y - 1) + 4);
    }
    d[y * SIZE + x] = v;
  }
  for (let y = SIZE - 1; y >= 0; y--) for (let x = SIZE - 1; x >= 0; x--) {
    let v = at(x, y);
    if (x < SIZE - 1) v = Math.min(v, at(x + 1, y) + 3);
    if (y < SIZE - 1) {
      v = Math.min(v, at(x, y + 1) + 3);
      if (x < SIZE - 1) v = Math.min(v, at(x + 1, y + 1) + 4);
      if (x > 0) v = Math.min(v, at(x - 1, y + 1) + 4);
    }
    d[y * SIZE + x] = v;
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}

/** Applies an orientation (flips first, then clockwise rotation — same as the CSS on the pictures). */
export function orient(edges: EdgeMap, o: Orientation): EdgeMap {
  const out = new Uint8Array(SIZE * SIZE);
  const n = SIZE - 1;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!edges[y * SIZE + x]) continue;
    let px = o.flipH ? n - x : x, py = o.flipV ? n - y : y;
    for (let r = 0; r < o.rot; r += 90) [px, py] = [n - py, px];
    out[py * SIZE + px] = 1;
  }
  return out;
}

/** Zooms an edge map about its centre (scale > 1 enlarges). */
export function zoom(edges: EdgeMap, scale: number): EdgeMap {
  if (scale === 1) return edges;
  const out = new Uint8Array(SIZE * SIZE);
  const c = (SIZE - 1) / 2;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const sx = Math.round(c + (x - c) / scale), sy = Math.round(c + (y - c) / scale);
    if (sx >= 0 && sy >= 0 && sx < SIZE && sy < SIZE && edges[sy * SIZE + sx]) out[y * SIZE + x] = 1;
  }
  return out;
}

export const ORIENTATIONS: Orientation[] = ([0, 90, 180, 270] as Rotation[]).flatMap(rot => [false, true].map(flipH => ({rot, flipH, flipV: false})));
const ZOOMS = [0.8, 1, 1.25];

/** The orientation that undoes `o`: show a reference turned by this and it looks like the capture. */
export function invert(o: Orientation): Orientation {
  const flipped = o.flipH !== o.flipV;
  const rot = ((o.flipV ? (o.rot + 180) % 360 : o.rot) as Rotation);
  return flipped ? {rot, flipH: true, flipV: false} : {rot: ((360 - rot) % 360) as Rotation, flipH: false, flipV: false};
}

function meanDistance(edges: EdgeMap, dt: Float32Array): number {
  let sum = 0, count = 0;
  for (let i = 0; i < edges.length; i++) if (edges[i]) {sum += dt[i]; count++;}
  return count ? sum / count : Infinity;
}

/** 0–1: 1 = identical line art, 0 = lines on average ≥ 12% of the picture apart. */
export function similarity(a: EdgeMap, dtA: Float32Array, b: EdgeMap, dtB: Float32Array): number {
  const d = (meanDistance(a, dtB) + meanDistance(b, dtA)) / 2;
  return Number.isFinite(d) ? Math.max(0, 1 - d / (SIZE * 0.12)) : 0;
}

export type Prepared = {edges: EdgeMap; dt: Float32Array};
export const prepare = (edges: EdgeMap): Prepared => ({edges, dt: distanceTransform(edges)});

/** Every orientation and zoom of a capture, prepared once per capture and reused for all candidates. */
export function captureVariants(capture: EdgeMap): {orientation: Orientation; prepared: Prepared}[] {
  return ORIENTATIONS.flatMap(orientation => ZOOMS.map(scale => ({orientation, prepared: prepare(zoom(orient(capture, orientation), scale))})));
}

export type Ranked = {id: string; score: number; orientation: Orientation};

/**
 * Ranks candidates against a capture. `orientation` is how to turn the candidate's picture so it lines
 * up with the minimap. Candidates may repeat an id (several library captures): the best one counts.
 */
export function rank(capture: EdgeMap, candidates: {id: string; prepared: Prepared}[]): Ranked[] {
  if (edgeCount(capture) < 12) return [];
  const variants = captureVariants(capture);
  const best = new Map<string, Ranked>();
  for (const candidate of candidates) {
    if (edgeCount(candidate.prepared.edges) < 12) continue;
    for (const variant of variants) {
      const score = similarity(variant.prepared.edges, variant.prepared.dt, candidate.prepared.edges, candidate.prepared.dt);
      const previous = best.get(candidate.id);
      if (!previous || score > previous.score) best.set(candidate.id, {id: candidate.id, score, orientation: invert(variant.orientation)});
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** Auto-pick only a clear winner: good enough on its own and clearly ahead of the runner-up. */
export function decide(ranked: Ranked[], minimum = 0.55, margin = 0.1): Ranked | null {
  const [first, second] = ranked;
  if (!first || first.score < minimum) return null;
  if (second && first.score - second.score < margin) return null;
  return first;
}

/** 64×64 bits ↔ base64, for the personal library in storage (512 bytes a capture). */
export function packEdges(edges: EdgeMap): string {
  const bytes = new Uint8Array(edges.length / 8);
  for (let i = 0; i < edges.length; i++) if (edges[i]) bytes[i >> 3] |= 1 << (i & 7);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function unpackEdges(text: string): EdgeMap {
  const binary = atob(text);
  const out = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) if (binary.charCodeAt(i >> 3) & (1 << (i & 7))) out[i] = 1;
  return out;
}

export type LibraryEntry = {zone: string; id: string; edges: string; at: number};
export const LIBRARY_PER_ZONE = 20;

/** Adds a confirmed capture, keeping the newest LIBRARY_PER_ZONE per zone. */
export function remember(library: LibraryEntry[], entry: LibraryEntry): LibraryEntry[] {
  const others = library.filter(item => item.zone !== entry.zone);
  const zone = [entry, ...library.filter(item => item.zone === entry.zone)].slice(0, LIBRARY_PER_ZONE);
  return [...others, ...zone];
}

/** Library captures that vote for a picture on show: the id itself or anything below it. */
export function libraryCandidates(library: LibraryEntry[], zone: string, shownIds: string[]): {id: string; prepared: Prepared}[] {
  return library.filter(item => item.zone === zone).flatMap(item => {
    const target = shownIds.find(id => item.id === id || item.id.startsWith(id + '_'));
    return target ? [{id: target, prepared: prepare(unpackEdges(item.edges))}] : [];
  });
}
