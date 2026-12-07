import {useEffect, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {DEFAULT_MAP_ROI_PERCENT, dragToRoiFraction, roiPercentToFraction, type RoiFraction} from '../shared/mapRegion';
import {broadcast, call, isTauri, read, subscribe, write} from './native';
import './regionPicker.css';

export const MAP_ROI_KEY = 'map-mods-roi';
export const MAP_ROI_EVENT = 'map-mods-roi-changed';

type Point = {x: number; y: number};

/**
 * Transparent window laid over the game (`?pick`): the player drags a rectangle around the map mod
 * panel on the live game picture. Enter or "Save" stores it, Esc cancels; both hand the keyboard back.
 */
export function RegionPicker() {
  const [saved, setSaved] = useState<RoiFraction>(() => roiPercentToFraction(DEFAULT_MAP_ROI_PERCENT));
  const [start, setStart] = useState<Point | null>(null);
  const [end, setEnd] = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const reset = () => {
    setStart(null);
    setEnd(null);
    setDragging(false);
    setError('');
    void read<RoiFraction | null>(MAP_ROI_KEY, null).then(value => {
      if (value) setSaved(value);
    }).catch(() => {});
  };

  useEffect(() => {
    reset();
    const sub = subscribe('region-pick-start', reset);
    return () => {void sub.then(stop => stop());};
  }, []);

  const size = () => ({width: rootRef.current?.clientWidth ?? window.innerWidth, height: rootRef.current?.clientHeight ?? window.innerHeight});
  const picked = start && end ? dragToRoiFraction(start.x, start.y, end.x, end.y, size().width, size().height) : null;

  const close = () => {
    if (isTauri()) void call('region_pick_close').catch(() => {});
  };
  const save = async () => {
    if (!picked) return;
    try {
      await write(MAP_ROI_KEY, picked);
      await broadcast(MAP_ROI_EVENT);
      setSaved(picked);
      close();
    } catch (cause) {
      setError(String(cause));
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Enter' && picked && !dragging) void save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const point = (event: ReactPointerEvent): Point => {
    const box = rootRef.current!.getBoundingClientRect();
    return {x: event.clientX - box.left, y: event.clientY - box.top};
  };
  const box = (roi: RoiFraction) => ({
    left: `${roi.left * 100}%`, top: `${roi.top * 100}%`,
    width: `${(roi.right - roi.left) * 100}%`, height: `${(roi.bottom - roi.top) * 100}%`,
  });
  const live = start && end ? {
    left: Math.min(start.x, end.x), top: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
  } : null;

  return <div ref={rootRef} className={'rpk' + (live ? ' rpk-has-pick' : '')}
    onPointerDown={event => {
      if ((event.target as HTMLElement).closest('.rpk-bar')) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const at = point(event);
      setStart(at);
      setEnd(at);
      setDragging(true);
    }}
    onPointerMove={event => {if (dragging) setEnd(point(event));}}
    onPointerUp={event => {
      if (!dragging) return;
      setEnd(point(event));
      setDragging(false);
    }}>
    {!live && <div className="rpk-saved" style={box(saved)}><span>Current area</span></div>}
    {live && <div className={'rpk-live' + (picked ? '' : ' rpk-too-small')}
      style={{left: live.left, top: live.top, width: live.width, height: live.height}}/>}
    <div className="rpk-bar" role="dialog" aria-label="Select the map mod area">
      <b>Map mods area</b>
      <span>{!live ? 'Open a map so its mod list shows under the minimap, then drag a rectangle around it.'
        : dragging ? 'Release to finish.'
        : picked ? 'Enter saves · drag again to redo · Esc cancels'
        : 'Too small: drag a bigger rectangle.'}</span>
      {error && <span className="rpk-error">{error}</span>}
      <button type="button" disabled={!picked || dragging} onClick={() => void save()}>Save</button>
      <button type="button" onClick={close}>Cancel</button>
    </div>
  </div>;
}
