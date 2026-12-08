import {useEffect, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {dragToRoiFraction, type RoiFraction} from '../shared/mapRegion';
import type {GridRead} from '../shared/vaalStreet';
import {call, isTauri} from './native';
import {GridPicture, GridRows} from './vaalGrid';

type Frozen = {image: string; width: number; height: number; tables: RoiFraction; wantName: RoiFraction; haveName: RoiFraction; calibrated: boolean};
type Step = 'tables' | 'want' | 'have';
type Point = {x: number; y: number};

const STEPS: {id: Step; title: string; hint: string}[] = [
  {id: 'tables', title: 'Market tables', hint: 'Drag a rectangle around both tables: from the "Available trades" title down to the last Competing row, Ratio and Stock columns inside.'},
  {id: 'want', title: '"I want" name', hint: 'Drag around the item name in the "I want" field (the text only, not the icon). Skip keeps the current area.'},
  {id: 'have', title: '"I have" name', hint: 'Drag around the item name in the "I have" field. Skip keeps the current area.'},
];

/**
 * Vaal Street calibration over a frozen picture of the game (taken on Alt+R, the market tables showing):
 * the player draws the tables and the two name fields, and sees at once the rows and columns the reader
 * finds in the tables area. Saved relative to the exchange window, so it follows the inventory.
 */
export function VaalCalibrator() {
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const [areas, setAreas] = useState<Record<Step, RoiFraction | null>>({tables: null, want: null, have: null});
  const [step, setStep] = useState<Step>('tables');
  const [start, setStart] = useState<Point | null>(null);
  const [end, setEnd] = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);
  const [grid, setGrid] = useState<GridRead | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTauri()) return;
    void call<Frozen>('vaal_street_frozen').then(value => {
      setFrozen(value);
      setAreas({tables: value.tables, want: value.wantName, have: value.haveName});
      void test(value.tables);
    }).catch(cause => setError(String(cause)));
  }, []);

  const test = async (tables: RoiFraction) => {
    setTesting(true);
    try {
      setGrid(await call<GridRead>('vaal_street_test_tables', {tables}));
      setError('');
    } catch (cause) {
      setGrid(null);
      setError(String(cause));
    } finally {
      setTesting(false);
    }
  };

  const size = () => ({width: rootRef.current?.clientWidth ?? window.innerWidth, height: rootRef.current?.clientHeight ?? window.innerHeight});
  const picked = start && end ? dragToRoiFraction(start.x, start.y, end.x, end.y, size().width, size().height) : null;
  const index = STEPS.findIndex(item => item.id === step);
  const spec = STEPS[index];

  const close = () => {
    if (isTauri()) void call('region_pick_close').catch(() => {});
  };
  const save = async () => {
    if (!areas.tables) return;
    try {
      await call('vaal_street_save_calibration', {tables: areas.tables, wantName: areas.want, haveName: areas.have});
      close();
    } catch (cause) {
      setError(String(cause));
    }
  };
  const next = () => {
    setStart(null);
    setEnd(null);
    if (index + 1 < STEPS.length) setStep(STEPS[index + 1].id);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Enter' && !dragging) void save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const point = (event: ReactPointerEvent): Point => {
    const box = rootRef.current!.getBoundingClientRect();
    return {x: event.clientX - box.left, y: event.clientY - box.top};
  };
  const box = (roi: RoiFraction) => ({
    left: `${roi.left * 100}%`, top: `${roi.top * 100}%`, width: `${(roi.right - roi.left) * 100}%`, height: `${(roi.bottom - roi.top) * 100}%`,
  });
  const live = start && end ? {left: Math.min(start.x, end.x), top: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y)} : null;

  return <div ref={rootRef} className="rpk rpk-frozen"
    onPointerDown={event => {
      if ((event.target as HTMLElement).closest('.rpk-bar, .vcal-preview')) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const at = point(event);
      setStart(at);
      setEnd(at);
      setDragging(true);
    }}
    onPointerMove={event => {if (dragging) setEnd(point(event));}}
    onPointerUp={event => {
      if (!dragging) return;
      const at = point(event);
      setEnd(at);
      setDragging(false);
      const roi = start ? dragToRoiFraction(start.x, start.y, at.x, at.y, size().width, size().height) : null;
      if (!roi) return;
      setAreas(current => ({...current, [step]: roi}));
      if (step === 'tables') void test(roi);
    }}>
    {frozen && <img className="vcal-image" src={frozen.image} alt="" draggable={false}/>}
    {STEPS.map(item => {
      const area = areas[item.id];
      if (!area || (live && item.id === step)) return null;
      return <div key={item.id} className={'rpk-saved' + (item.id === step ? ' vcal-current' : '')} style={box(area)}><span>{item.title}</span></div>;
    })}
    {live && <div className={'rpk-live' + (picked ? '' : ' rpk-too-small')} style={live}/>}

    <aside className="vcal-preview" aria-label="What the reader finds in the tables area">
      <b>Reader preview</b>
      {testing && <span className="vcal-muted">Reading…</span>}
      {grid && <div className="vcal-grid"><GridPicture grid={grid} maxWidth={240}/><GridRows grid={grid}/></div>}
      {!grid && !testing && <span className="vcal-muted">Draw the tables area to see the rows it finds.</span>}
    </aside>

    <div className="rpk-bar" role="dialog" aria-label="Vaal Street calibration">
      <b>{index + 1}/{STEPS.length} · {spec.title}</b>
      <span>{error ? <span className="rpk-error">{error}</span> : dragging ? 'Release to finish.' : spec.hint}</span>
      {index > 0 && <button type="button" onClick={() => setStep(STEPS[index - 1].id)}>Back</button>}
      {index + 1 < STEPS.length && <button type="button" onClick={next}>{step === 'tables' ? 'Next' : 'Skip'}</button>}
      <button type="button" disabled={!areas.tables || dragging} onClick={() => void save()}>Save</button>
      <button type="button" onClick={close}>Cancel</button>
    </div>
  </div>;
}
