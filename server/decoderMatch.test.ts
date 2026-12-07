import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIZE, decide, distanceTransform, edgeMapFromRgba, invert, libraryCandidates, orient, packEdges, prepare, rank, remember,
  unpackEdges, type EdgeMap,
} from '../shared/decoderMatch.ts';
import {
  EMPTY_CHOICE, back, childrenOf, discard, flip, nextSet, orientationCss, pick, rotate, viewOf,
} from '../shared/guide/decoderState.ts';
import type {DecoderZone} from '../shared/guide/schema.ts';

/** Line art on a SIZE×SIZE grid from segments. */
function draw(segments: [number, number, number, number][]): EdgeMap {
  const out = new Uint8Array(SIZE * SIZE);
  for (const [x0, y0, x1, y1] of segments) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps);
      out[y * SIZE + x] = 1;
    }
  }
  return out;
}

// An asymmetric corridor (an "F" shape), a ring, and a zig-zag.
const corridor = draw([[10, 8, 10, 56], [10, 8, 50, 8], [10, 30, 36, 30], [36, 30, 36, 44]]);
const ring = draw([[16, 16, 48, 16], [48, 16, 48, 48], [48, 48, 16, 48], [16, 48, 16, 16]]);
const zigzag = draw([[6, 50, 20, 14], [20, 14, 34, 50], [34, 50, 48, 14], [48, 14, 58, 40]]);

test('a rotated and mirrored capture finds its picture, and the orientation lines it up', () => {
  const turned = {rot: 90 as const, flipH: true, flipV: false};
  const capture = orient(corridor, turned);
  // A bit of noise: drop every 7th line pixel, add a stray dot.
  for (let i = 0; i < capture.length; i += 7) capture[i] = 0;
  capture[5 * SIZE + 60] = 1;
  const ranked = rank(capture, [{id: 'ring', prepared: prepare(ring)}, {id: 'corridor', prepared: prepare(corridor)}, {id: 'zig', prepared: prepare(zigzag)}]);
  assert.equal(ranked[0].id, 'corridor');
  assert.ok(ranked[0].score > 0.8, `score ${ranked[0].score}`);
  // Turning the picture by the reported orientation reproduces the capture's frame.
  const shown = orient(corridor, ranked[0].orientation);
  const clean = orient(corridor, turned);
  let same = 0, total = 0;
  for (let i = 0; i < shown.length; i++) if (clean[i]) {total++; if (shown[i]) same++;}
  assert.ok(same / total > 0.95);
  assert.ok(decide(ranked), 'clear winner is auto-picked');
});

test('an unrelated capture is not auto-picked', () => {
  const ranked = rank(zigzag, [{id: 'ring', prepared: prepare(ring)}, {id: 'corridor', prepared: prepare(corridor)}]);
  assert.equal(decide(ranked, 0.75), null);
  assert.deepEqual(rank(new Uint8Array(SIZE * SIZE), [{id: 'x', prepared: prepare(corridor)}]), [], 'empty capture ranks nothing');
});

test('edge maps keep bright grey lines, drop coloured markers and the centre', () => {
  const w = 32, h = 32, px = new Uint8Array(w * h * 4);
  const set = (x: number, y: number, r: number, g: number, b: number) => px.set([r, g, b, 255], (y * w + x) * 4);
  for (let x = 0; x < w; x++) set(x, 2, 230, 230, 230);     // wall line
  for (let x = 0; x < w; x++) set(x, 28, 250, 120, 20);     // orange arrow
  for (let x = 12; x < 20; x++) set(x, 16, 240, 240, 240);  // player marker in the middle
  const edges = edgeMapFromRgba(px, w, h, {maskCentre: 0.12});
  const row = (y: number) => [...edges.slice(y * SIZE, (y + 1) * SIZE)].some(Boolean);
  assert.ok(row(4) || row(5), 'wall kept');
  assert.ok(!row(56) && !row(57), 'orange dropped');
  assert.ok(!row(32) && !row(33), 'centre masked');
});

test('distance transform, orientation inverse, and packing round-trip', () => {
  const dt = distanceTransform(draw([[0, 0, 0, 63]]));
  assert.equal(dt[0], 0);
  assert.ok(Math.abs(dt[10] - 10) < 0.01);
  for (const o of [{rot: 90 as const, flipH: false, flipV: false}, {rot: 270 as const, flipH: true, flipV: false}]) {
    assert.deepEqual(orient(orient(corridor, o), invert(o)), corridor);
  }
  assert.deepEqual(unpackEdges(packEdges(corridor)), corridor);
});

test('personal library: newest first, capped per zone, votes for the picture on show', () => {
  let library = [] as ReturnType<typeof remember>;
  for (let i = 0; i < 25; i++) library = remember(library, {zone: 'G1_2', id: i % 2 ? '1_1' : '2', edges: packEdges(corridor), at: i});
  library = remember(library, {zone: 'G1_3', id: '1', edges: packEdges(ring), at: 99});
  assert.equal(library.filter(e => e.zone === 'G1_2').length, 20);
  const votes = libraryCandidates(library, 'G1_2', ['1', '2']);
  assert.deepEqual([...new Set(votes.map(v => v.id))].sort(), ['1', '2']);
});

const zone: DecoderZone = {mode: 'layouts', variantKind: 'decoder', variants: [
  {id: '1', label: 'Identifier 1', image: 'a1', hint: '', layouts: [{id: '1_1', image: 'l11'}]},
  {id: '2', label: 'Identifier 2', image: 'a2', hint: '', layouts: [{id: '2_1', image: 'l21'}, {id: '2_1_1', image: 'l211'}, {id: '2_1_2', image: 'l212'}, {id: '2_2', image: 'l22'}]},
  {id: '3', label: 'Identifier 3', image: 'a3', hint: ''},
]};

test('decoder state: pairs, 3 cycles, picks walk down, deeper identifiers, back and reset', () => {
  let c = EMPTY_CHOICE;
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['1', '2']);
  c = nextSet(zone, c);
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['3']);
  c = nextSet(zone, c); // last set: start over
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['1', '2']);
  c = pick(zone, c, 2);
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['2_1', '2_2']);
  assert.equal(childrenOf(zone, '2')[0].kind, 'identifier', '2_1 has children: next identifier level');
  c = pick(zone, c, '2_1');
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['2_1_1', '2_1_2']);
  c = pick(zone, c, 1);
  assert.equal(viewOf(zone, c).final?.id, '2_1_1');
  assert.equal(pick(zone, c, 1), c, 'nothing to pick below a final layout');
  c = back(back(c));
  assert.deepEqual(c.path, ['2']);
  c = discard(c, '2_1');
  assert.deepEqual(viewOf(zone, c).shown.map(n => n.id), ['2_2']);
});

test('flips and rotations stack per picture', () => {
  let c = rotate(EMPTY_CHOICE, '1', 1);
  c = rotate(c, '1', 1);
  c = flip(c, '1', 'h');
  assert.deepEqual(c.orient['1'], {rot: 180, flipH: true, flipV: false});
  c = rotate(c, '1', -1);
  assert.equal(c.orient['1'].rot, 90);
  assert.equal(orientationCss(c.orient['1']), 'rotate(90deg) scale(-1, 1)');
  assert.equal(orientationCss(undefined), undefined);
});
