import type {GridRow} from '../shared/vaalStreet';
import type {MarketPayload} from './vaalStreetPanel';

/**
 * Browser preview of the panel (`?vaalstreet&demo`): the market read of a real exchange (I want Chaos,
 * I have Divine), as the grid reader returns it, with two unsure rows.
 */
const row = (y: number, table: 'available' | 'competing', ratios: string[], stock: number, extra: Partial<GridRow> = {}): GridRow => ({
  y0: y, y1: y + 12, kind: 'row', table, ratios, stock, worse: false, sure: true, text: '', marks: [], ...extra,
});
const line = (y: number, kind: 'title' | 'header'): GridRow => ({y0: y, y1: y + 14, kind, table: null, ratios: [], stock: null, worse: false, sure: true, text: '', marks: []});

export const DEMO_MARKET: MarketPayload = {
  words: [], passes: [], calibrated: true, wantName: 'Chaos Orb', haveName: 'Divine Orb', error: null,
  grid: {
    width: 216, height: 400, split: 93, splitFound: true, digitHeight: 12, millis: 310, image: null,
    rows: [
      line(6, 'title'), line(34, 'header'),
      row(58, 'available', ['6:1'], 603), row(82, 'available', ['5.50:1'], 5500), row(104, 'available', ['510:1'], 51, {sure: false}),
      row(128, 'available', ['5:1'], 2140), row(150, 'available', ['4.44:1'], 200), row(172, 'available', ['4.44:1'], 81021, {worse: true}),
      line(202, 'title'), line(228, 'header'),
      row(252, 'competing', ['780:1'], 445, {sure: false}), row(274, 'competing', ['8:1'], 2025), row(296, 'competing', ['9:1'], 1096),
      row(320, 'competing', ['10:1'], 5126), row(342, 'competing', ['11:1'], 2162), row(366, 'competing', ['11:1'], 2575, {worse: true}),
    ],
  },
};
