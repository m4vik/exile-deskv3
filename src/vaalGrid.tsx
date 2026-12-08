import {bookFromGrid, ratioNumber, type BookRow, type GridRead} from '../shared/vaalStreet';
import './vaalGrid.css';

const ROW_COLOUR: Record<string, string> = {available: '#5fb36b', competing: '#d9734f'};

/**
 * What the grid reader saw: the capture with the lines it found drawn over it. Titles gold, the
 * "Ratio / Stock" headers grey, Available rows green, Competing rows orange, the column line blue, the
 * colon and decimal points it found as small boxes.
 */
export function GridPicture({grid, maxWidth = 260}: {grid: GridRead; maxWidth?: number}) {
  const scale = Math.min(1, maxWidth / Math.max(1, grid.width));
  return <svg className="vsg-picture" viewBox={`0 0 ${grid.width} ${grid.height}`} width={Math.round(grid.width * scale)} height={Math.round(grid.height * scale)}
    role="img" aria-label="The market tables with the rows and columns the reader found">
    {grid.image && <image href={grid.image} x={0} y={0} width={grid.width} height={grid.height}/>}
    {grid.rows.map((row, index) => {
      const colour = row.kind === 'title' ? '#d3bc82' : row.kind === 'header' ? '#9a9a9a' : ROW_COLOUR[row.table ?? ''] ?? '#c8c8c8';
      return <g key={index}>
        <rect x={0.5} y={row.y0 - 0.5} width={grid.width - 1} height={row.y1 - row.y0 + 1} fill="none" stroke={colour} strokeWidth={1}
          strokeDasharray={row.kind === 'row' && !row.sure ? '3 2' : undefined}/>
        {row.marks.filter(mark => mark.kind === 'colon' || mark.kind === 'point' || mark.kind === 'worse').map((mark, k) =>
          <rect key={k} x={mark.x0 - 0.5} y={mark.y0 - 0.5} width={mark.x1 - mark.x0 + 1} height={mark.y1 - mark.y0 + 1} fill="none"
            stroke={mark.kind === 'colon' ? '#4fa8ff' : mark.kind === 'point' ? '#53e0e0' : '#ffd24f'} strokeWidth={1}/>)}
      </g>;
    })}
    <line x1={grid.split + 0.5} x2={grid.split + 0.5} y1={0} y2={grid.height} stroke="#4fa8ff" strokeWidth={1} strokeDasharray={grid.splitFound ? undefined : '4 3'}/>
  </svg>;
}

const rowText = (row: BookRow, mark: string) => `${row.worse ? mark + ' ' : ''}${ratioNumber(row.want)} : ${ratioNumber(row.have)}`;

/** The two tables as read, row by row, beside the picture. */
export function GridRows({grid}: {grid: GridRead}) {
  const book = bookFromGrid(grid);
  const lines = grid.rows.filter(row => row.kind === 'row');
  const table = (title: string, rows: BookRow[], mark: string) => <div className="vsg-table">
    <small>{title} · {rows.length}</small>
    {rows.length === 0 ? <span className="vsg-none">none</span> : rows.map((row, index) => <div key={index} className="vsg-row">
      <b>{rowText(row, mark)}</b><span>{row.stock?.toLocaleString() ?? '?'}</span>
    </div>)}
  </div>;
  return <div className="vsg-rows">
    {table('Available trades', book.available, '<')}
    {table('Competing trades', book.competing, '>')}
    <p className="vsg-note">
      {lines.length} rows found{book.dropped ? `, ${book.dropped} unreadable` : ''}
      {lines.some(row => !row.sure) ? ' · dashed rows were unsure' : ''}
      {grid.splitFound ? '' : ' · column line not found: draw the area wider, both columns inside'}
      {grid.rows.some(row => row.kind === 'title') ? '' : ' · no titles found: include "Available trades" and "Competing trades"'}
      {` · ${grid.millis} ms`}
    </p>
  </div>;
}
