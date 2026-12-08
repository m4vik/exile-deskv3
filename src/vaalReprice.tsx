import {useEffect, useRef, useState, type PointerEvent, type WheelEvent} from 'react';
import {ageText, repriceOptions, type RepriceOption} from '../shared/reprice';
import {broadcast, call, emitInBrowser, isTauri, read, subscribe, write} from './native';
import './vaalReprice.css';

export const REPRICE_LOG_KEY = 'vaal-reprice-log';
export const REPRICE_SETTINGS_KEY = 'vaal-reprice-settings';
const REPRICE_EVENT = 'vaal-reprice-changed';
/** `confirm`: send Enter after typing the price (off: the player confirms in the game). */
export type RepriceSettings = {minPct: number; count: number; confirm: boolean};
const DEFAULT_SETTINGS: RepriceSettings = {minPct: 10, count: 5, confirm: false};
export type RepriceEntry = {at: number; from: number; to: number};
const LOG_LIMIT = 200;

/** Saved settings and the log of reprices, shared by the window and the Vaal Street tab. */
export function useReprice() {
  const [log, setLog] = useState<RepriceEntry[]>([]);
  const [settings, setSettings] = useState<RepriceSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let live = true;
    const load = () => {
      void read<RepriceEntry[]>(REPRICE_LOG_KEY, []).then(value => {if (live) setLog(Array.isArray(value) ? value : []);}).catch(() => {});
      void read<Partial<RepriceSettings> | null>(REPRICE_SETTINGS_KEY, null).then(value => {if (live && value) setSettings({...DEFAULT_SETTINGS, ...value});}).catch(() => {});
    };
    load();
    const sub = subscribe(REPRICE_EVENT, load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const saveLog = (next: RepriceEntry[]) => {
    setLog(next);
    void write(REPRICE_LOG_KEY, next.slice(-LOG_LIMIT)).then(() => broadcast(REPRICE_EVENT)).catch(() => {});
  };
  const saveSettings = (next: RepriceSettings) => {
    setSettings(next);
    void write(REPRICE_SETTINGS_KEY, next).then(() => broadcast(REPRICE_EVENT)).catch(() => {});
  };
  return {log, saveLog, settings, saveSettings};
}

const amountText = (value: number) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100));
/** Whole steps from 10 up, tenths below. */
const stepOf = (value: number) => (value >= 10 ? 1 : 0.1);

type PricePayload = {value: number | null; fromNote: boolean; currency: string | null; error: string | null};

/**
 * Reprice mode (`?vaalreprice`), on and off with its hotkey. Right-click a listed item in the game:
 * its price box opens with the price selected, the window reads it and offers lower prices. A click
 * types one into the box; the player confirms it in the game (or the window sends Enter when asked).
 */
export function RepriceWindow() {
  const {log, saveLog, settings, saveSettings} = useReprice();
  const [price, setPrice] = useState<PricePayload | null>(null);
  const [custom, setCustom] = useState<number | null>(null);
  const [done, setDone] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const state = useRef({log});
  // Dragged by its header; the place is saved on release and kept until moved again.
  const drag = useRef<{x: number; y: number; frame: number} | null>(null);
  const onDown = (event: PointerEvent<HTMLElement>) => {
    if (!isTauri() || event.button !== 0 || (event.target as HTMLElement).closest('button, input')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {x: event.screenX, y: event.screenY, frame: 0};
    void call('reprice_drag', {phase: 'start', dx: 0, dy: 0}).catch(() => {});
  };
  const onMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.frame) return;
    const dx = event.screenX - current.x;
    const dy = event.screenY - current.y;
    current.frame = requestAnimationFrame(() => {
      current.frame = 0;
      void call('reprice_drag', {phase: 'move', dx, dy}).catch(() => {});
    });
  };
  const onUp = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    if (current.frame) cancelAnimationFrame(current.frame);
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const dx = event.screenX - current.x;
    const dy = event.screenY - current.y;
    void call('reprice_drag', {phase: 'move', dx, dy})
      .then(() => call('reprice_drag', {phase: 'end', dx, dy}))
      .catch(() => {});
  };
  state.current = {log};

  useEffect(() => {
    const subs = [
      subscribe<PricePayload>('reprice-price', payload => {
        setPrice(payload);
        setDone('');
        setCustom(payload.value);
      }),
      subscribe<boolean>('reprice-mode', on => {
        if (on) {
          setPrice(null);
          setDone('');
        }
      }),
    ];
    // Browser preview (`?vaalreprice&demo`): a price box showing 12.
    if (!isTauri() && new URLSearchParams(location.search).has('demo')) {
      window.setTimeout(() => emitInBrowser<PricePayload>('reprice-price', {value: 12, fromNote: false, currency: null, error: null}), 200);
    }
    return () => subs.forEach(sub => void sub.then(stop => stop()));
  }, []);

  // The window is as big as its content.
  useEffect(() => {
    const element = root.current;
    if (!element || !isTauri()) return;
    const fit = () => void call('reprice_fit', {width: element.offsetWidth, height: element.offsetHeight}).catch(() => {});
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, []);

  const now = price?.value ?? null;
  const options = now ? repriceOptions(now, settings.minPct, settings.count) : [];
  const apply = (value: number) => {
    if (!now) return;
    void call('reprice_apply', {value: amountText(value), confirm: settings.confirm}).then(() => {
      saveLog([...state.current.log, {at: Date.now(), from: now, to: value}]);
      setDone(settings.confirm ? `Listed at ${amountText(value)}.` : `${amountText(value)} typed in: confirm it in the game.`);
      setPrice(current => (current ? {...current, value} : current));
      setCustom(value);
    }).catch(cause => setDone(String(cause)));
  };
  const wheel = (event: WheelEvent) => {
    if (custom === null) return;
    const step = stepOf(custom) * (event.shiftKey ? 10 : 1) * (event.deltaY < 0 ? 1 : -1);
    const next = Math.round((custom + step) * 100) / 100;
    if (next > 0) setCustom(next);
  };
  const pct = (value: number) => (now ? Math.round((1 - value / now) * 100) : 0);

  return <div ref={root} className="vrp" role="dialog" aria-label="Reprice">
    <header className="vrp-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} title="Drag to move; it stays where you put it">
      <span className="vrp-grip" aria-hidden="true">⠿</span>
      <b>Reprice</b>
      {now !== null && <span className="vrp-now" title={price?.fromNote ? `From the item note (${price.currency ?? ''})` : 'Read from the price box'}>now {amountText(now)}{price?.fromNote ? ` ${price.currency ?? ''}` : ''}</span>}
      <button type="button" onClick={() => void call('reprice_read').catch(() => {})} title="Read the price box again (its price selected)" aria-label="Read again">↻</button>
      <button type="button" className={settings.confirm ? 'vrp-on' : ''} aria-pressed={settings.confirm} onClick={() => saveSettings({...settings, confirm: !settings.confirm})}
        title={settings.confirm ? 'Enter is sent after the price: the listing is confirmed. Click to confirm by hand.' : 'Only the price is typed; you confirm in the game. Click to also send Enter.'}>⏎</button>
      <button type="button" onClick={() => void call('reprice_close').catch(() => {})} aria-label="Turn reprice mode off" title="Reprice mode off (or its hotkey)">✕</button>
    </header>
    {!price && <p className="vrp-muted">Right-click an item you listed: its price box opens and the price shows here.</p>}
    {price?.error && <p className="vrp-error">{price.error}</p>}
    {now !== null && <>
      <div className="vrp-options">
        {options.map((option: RepriceOption) => <button key={option.value} type="button" onClick={() => apply(option.value)} title={`Type ${amountText(option.value)} into the price box`}>
          <b>{amountText(option.value)}</b><small>−{option.pct}%</small>
        </button>)}
      </div>
      {custom !== null && <div className="vrp-custom">
        <span className="vrp-wheel" onWheel={wheel} title="Wheel: ±1 (tenths under 10), Shift ×10">
          <b>{amountText(custom)}</b><small>{custom < now ? `−${pct(custom)}%` : custom > now ? `+${-pct(custom)}%` : 'same'}</small>
        </span>
        <button type="button" disabled={custom === now} onClick={() => apply(custom)}>Paste</button>
      </div>}
    </>}
    {done && <p className="vrp-done">{done}</p>}
  </div>;
}

/** The Vaal Street tab: reprice settings and the latest reprices. */
export function RepriceCard() {
  const {log, saveLog, settings, saveSettings} = useReprice();
  const recent = [...log].reverse().slice(0, 30);
  const now = Date.now();
  return <div className="vrp-card">
    <form className="vs-rates-form" onSubmit={event => event.preventDefault()}>
      <label>First drop (%)<input type="number" min={5} max={50} step={5} value={settings.minPct}
        onChange={event => saveSettings({...settings, minPct: Math.min(50, Math.max(5, Number(event.target.value) || 10))})}/></label>
      <label>Suggestions<input type="number" min={2} max={8} value={settings.count}
        onChange={event => saveSettings({...settings, count: Math.min(8, Math.max(2, Number(event.target.value) || 5))})}/></label>
      <label className="vrp-check"><input type="checkbox" checked={settings.confirm} onChange={event => saveSettings({...settings, confirm: event.target.checked})}/>
        Confirm with Enter</label>
    </form>
    {recent.length === 0 ? <p className="muted">No reprices yet.</p> : <>
      <table className="vs-log-table">
        <thead><tr><th>When</th><th>From</th><th>To</th><th>Change</th></tr></thead>
        <tbody>{recent.map(entry => <tr key={entry.at}>
          <td>{ageText(now - entry.at)} ago</td><td>{amountText(entry.from)}</td><td>{amountText(entry.to)}</td>
          <td className={entry.to < entry.from ? 'ui-down' : ''}>{Math.round((entry.to / entry.from - 1) * 100)}%</td>
        </tr>)}</tbody>
      </table>
      <div className="actions"><button type="button" className="ghost" onClick={() => saveLog([])}>Clear</button></div>
    </>}
  </div>;
}
