import React, {useEffect, useRef, useState} from 'react';
import {read, write, type Step} from './native';

type MarkerKind = 'waypoint' | 'boss' | 'exit' | 'town';
type Stroke = {points: Array<{x: number; y: number}>; color: string};
type Marker = {x: number; y: number; kind: MarkerKind; label: string};
type BoardData = {strokes: Stroke[]; markers: Marker[]; note: string};

const BOARD_KEY = 'route-board-notes';

const MARKER_META: Record<MarkerKind, {short: string; color: string; title: string}> = {
  waypoint: {short: 'WP', color: '#78c5f0', title: 'Waypoint'},
  boss: {short: 'BOSS', color: '#e88b76', title: 'Boss'},
  exit: {short: 'EXIT', color: '#b6e7ae', title: 'Exit'},
  town: {short: 'TP', color: '#e6ca7a', title: 'Portal'},
};

const EMPTY_BOARD: BoardData = {strokes: [], markers: [], note: ''};

export function RouteBoard({steps, activeIndex}: {steps: Step[]; activeIndex: number}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [boards, setBoards] = useState<Record<string, BoardData>>({});
  const [tool, setTool] = useState<'pen' | MarkerKind>('pen');
  const [status, setStatus] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<Stroke | null>(null);

  useEffect(() => {
    if (activeIndex >= 0 && activeIndex < steps.length) {
      setSelectedIdx(activeIndex);
    }
  }, [activeIndex, steps.length]);

  useEffect(() => {
    let live = true;
    void read<Record<string, BoardData>>(BOARD_KEY, {}).then(
      data => {
        if (live) setBoards(data);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const step = steps[selectedIdx] ?? steps[0];
  const boardId = step ? `${step.zone || step.name}` : 'default';
  const current = boards[boardId] ?? EMPTY_BOARD;

  function redraw(data: BoardData, activeStroke?: Stroke | null) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const {width, height} = canvas;

    ctx.fillStyle = '#111614';
    ctx.fillRect(0, 0, width, height);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 32; x < width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 32; y < height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const allStrokes = activeStroke ? [...data.strokes, activeStroke] : data.strokes;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of allStrokes) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }

    for (const m of data.markers) {
      const meta = MARKER_META[m.kind];
      ctx.fillStyle = '#171d1a';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(m.x - 24, m.y - 12, 48, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = meta.color;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.short, m.x, m.y);
    }
  }

  useEffect(() => {
    redraw(current);
  }, [current, boardId]);

  function persist(nextBoard: BoardData, msg?: string) {
    const nextAll = {...boards, [boardId]: nextBoard};
    setBoards(nextAll);
    void write(BOARD_KEY, nextAll).then(() => {
      if (msg) setStatus(msg);
    });
  }

  function pointFromEvent(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = pointFromEvent(e);
    if (tool !== 'pen') {
      const next: BoardData = {
        ...current,
        markers: [...current.markers, {x: pt.x, y: pt.y, kind: tool, label: MARKER_META[tool].title}],
      };
      persist(next, `Marker “${MARKER_META[tool].title}” added.`);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = {points: [pt], color: '#b6e7ae'};
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current.points.push(pointFromEvent(e));
    redraw(current, drawingRef.current);
  }

  function onPointerUp() {
    if (!drawingRef.current) return;
    const finished = drawingRef.current;
    drawingRef.current = null;
    if (finished.points.length >= 2) {
      persist({...current, strokes: [...current.strokes, finished]});
    }
  }

  return (
    <section>
      <details>
        <summary>Route and zone landmark board</summary>
        <p>Sketch forks, waypoints and exits for any route step. Markup is saved locally per zone.</p>

        {steps.length > 0 && (
          <label>
            Route step
            <select value={selectedIdx} onChange={e => setSelectedIdx(Number(e.target.value))}>
              {steps.map((s, idx) => (
                <option key={idx} value={idx}>
                  {String(idx + 1).padStart(2, '0')} · {s.name}
                  {s.zone ? ` (${s.zone})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="actions">
          <button
            type="button"
            className={tool === 'pen' ? 'primary' : ''}
            onClick={() => setTool('pen')}
          >
            Path line
          </button>
          {(Object.keys(MARKER_META) as MarkerKind[]).map(kind => (
            <button
              key={kind}
              type="button"
              className={tool === kind ? 'primary' : ''}
              onClick={() => setTool(kind)}
            >
              Marker: {MARKER_META[kind].title}
            </button>
          ))}
          <button
            type="button"
            disabled={!current.strokes.length && !current.markers.length}
            onClick={() => {
              if (current.markers.length) {
                persist({...current, markers: current.markers.slice(0, -1)}, 'Last marker removed.');
              } else {
                persist({...current, strokes: current.strokes.slice(0, -1)}, 'Last line removed.');
              }
            }}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!current.strokes.length && !current.markers.length}
            onClick={() => persist({...current, strokes: [], markers: []}, 'Canvas cleared.')}
          >
            Clear canvas
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={260}
          className="route-canvas"
          aria-label="Zone markup canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />

        <label>
          Text note about the zone layout
          <input
            value={current.note}
            onChange={e => persist({...current, note: e.target.value})}
            placeholder="E.g. the river leads to the Red Vale, the 3rd altar is often in the middle"
          />
        </label>
        {status && <p role="status">{status}</p>}
      </details>
    </section>
  );
}
