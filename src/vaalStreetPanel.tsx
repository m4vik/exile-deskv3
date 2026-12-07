import {useEffect, useRef, useState, type KeyboardEvent} from 'react';
import {
  appendTrade, counterpart, divineBalance, ratioLabel, reducedRatio, tradesOfDay, VS_CURRENCIES,
  type VsCurrency,
} from '../shared/vaalStreet';
import {CurrencyIcon} from './currencyArt';
import {call, isTauri, subscribe} from './native';
import {useVsLog, useVsRates} from './vaalStreetData';
import './vaalStreetPanel.css';

const ICON: Record<VsCurrency, string> = {chaos: 'chaos', divine: 'divine', exalted: 'exalted'};
const SHORT: Record<VsCurrency, string> = {chaos: 'c', divine: 'div', exalted: 'ex'};

const keyboard = (enabled: boolean) => {
  if (isTauri()) void call('band_keyboard', {enabled}).catch(() => {});
};

/** Which side is a currency: click cycles none → Chaos → Divine → Exalted. */
function CurrencyToggle({value, onChange, label}: {value: VsCurrency | null; onChange: (next: VsCurrency | null) => void; label: string}) {
  const next = () => {
    const index = value ? VS_CURRENCIES.indexOf(value) : -1;
    onChange(index + 1 < VS_CURRENCIES.length ? VS_CURRENCIES[index + 1] : null);
  };
  return <button type="button" className={'vsp-cur' + (value ? ' vsp-cur-on' : '')} onClick={next}
    title={`${label} is ${value ? value : 'an item'} (click to change). Currency sides count toward today's balance.`}>
    {value ? <CurrencyIcon id={ICON[value]} size={18}/> : <span>item</span>}
  </button>;
}

/**
 * The panel laid over the in-game Currency Exchange (`?vaalstreet` window, opened by its hotkey).
 * Left-click an amount box in the game to copy its number here, right-click it to type this number
 * there, click the game's order button to log the trade.
 */
export function VaalStreetPanel() {
  const {rates, source} = useVsRates();
  const [log, saveLog] = useVsLog();
  const [want, setWant] = useState(0);
  const [have, setHave] = useState(0);
  const [wantCurrency, setWantCurrency] = useState<VsCurrency | null>(null);
  const [haveCurrency, setHaveCurrency] = useState<VsCurrency | null>(null);
  const [locked, setLocked] = useState<{want: number; have: number} | null>(null);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const typing = useRef(false);
  const state = useRef({want, have, wantCurrency, haveCurrency, locked, log});
  state.current = {want, have, wantCurrency, haveCurrency, locked, log};

  // The hook types these numbers into the game's boxes on a right click.
  useEffect(() => {
    if (isTauri()) void call('vaal_street_values', {want: Math.round(want), have: Math.round(have)}).catch(() => {});
  }, [want, have]);

  const setSide = (side: 'want' | 'have', value: number) => {
    const clean = Math.max(0, Math.floor(value));
    const lock = state.current.locked;
    if (side === 'want') {
      setWant(clean);
      if (lock) setHave(counterpart(clean, 'want', lock));
    } else {
      setHave(clean);
      if (lock) setWant(counterpart(clean, 'have', lock));
    }
  };

  useEffect(() => {
    const subs = [
      subscribe<{side: 'want' | 'have'; value: number}>('vaal-street-field', payload => setSide(payload.side, payload.value)),
      subscribe('vaal-street-order', () => {
        const current = state.current;
        if (!(current.want > 0 && current.have > 0)) return;
        saveLog(appendTrade(current.log, {
          at: Date.now(), want: current.want, have: current.have,
          wantCurrency: current.wantCurrency, haveCurrency: current.haveCurrency,
        }));
        setFlash(`Logged ${current.want} ← ${current.have}`);
        window.setTimeout(() => setFlash(''), 2500);
      }),
      subscribe<string>('vaal-street-error', message => setError(String(message))),
      subscribe('vaal-street-open', () => setError('')),
    ];
    return () => subs.forEach(sub => void sub.then(stop => stop()));
  }, []);

  const startTyping = () => {
    if (!typing.current) {
      typing.current = true;
      keyboard(true);
    }
  };
  const stopTyping = () => {
    if (typing.current) {
      typing.current = false;
      keyboard(false);
    }
  };
  const close = () => {
    stopTyping();
    if (isTauri()) void call('vaal_street_close').catch(() => {});
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      event.currentTarget.blur();
      stopTyping();
    }
  };

  const ratio = ratioLabel(want, have);
  const lot = reducedRatio(want, have);
  const today = tradesOfDay(log, Date.now());
  const balance = divineBalance(today, rates);
  const rateText = [
    rates.chaosPerDivine ? `1 div = ${rates.chaosPerDivine} c` : '',
    rates.exaltedPerDivine ? `${rates.exaltedPerDivine} ex` : '',
  ].filter(Boolean).join(' · ');

  const amount = (side: 'want' | 'have', value: number) => <input inputMode="numeric" aria-label={side === 'want' ? 'I want' : 'I have'}
    value={value || ''} placeholder="0" onFocus={startTyping} onKeyDown={onKey}
    onChange={event => setSide(side, Number(event.target.value.replace(/\D/g, '')) || 0)}/>;

  return <div className="vsp" role="region" aria-label="Vaal Street">
    <div className="vsp-row">
      <span className="vsp-tag">Vaal Street</span>
      <label className="vsp-side"><small>I want</small>{amount('want', want)}
        <CurrencyToggle value={wantCurrency} onChange={setWantCurrency} label="What you receive"/></label>
      <button type="button" className={'vsp-ratio' + (locked ? ' vsp-locked' : '')} disabled={!lot}
        title={locked ? 'Ratio locked: one box fills the other. Click to unlock.' : 'Lock this ratio: typing or copying one box fills the other.'}
        onClick={() => setLocked(locked ? null : lot ? {want: lot[0], have: lot[1]} : null)}>
        <b>{ratio ?? '— : —'}</b><small>{locked ? 'locked' : lot && (lot[0] !== want) ? `lot ${lot[0]} : ${lot[1]}` : 'lock'}</small>
      </button>
      <label className="vsp-side"><small>I have</small>{amount('have', have)}
        <CurrencyToggle value={haveCurrency} onChange={setHaveCurrency} label="What you pay"/></label>
      <span className="vsp-today" title={balance.skipped ? `${balance.skipped} trade(s) without a currency side or rate are not counted` : 'Currency received minus currency paid today'}>
        <small>Today</small>
        <b className={balance.balance > 0 ? 'vsp-up' : balance.balance < 0 ? 'vsp-down' : ''}>
          {today.length ? `${balance.balance > 0 ? '+' : ''}${balance.balance} div` : '—'}
        </b>
        <small>{today.length} trade{today.length === 1 ? '' : 's'}</small>
      </span>
      <button type="button" className="vsp-close" onClick={close} aria-label="Close Vaal Street">✕</button>
    </div>
    <div className="vsp-hint">
      {error || flash || <>Left-click a box in the exchange: copy · Right-click: type this number · Order button: log the trade
        {rateText && <span className="vsp-rates"> · {rateText}{source === 'manual' ? ' (typed)' : ''}</span>}</>}
    </div>
  </div>;
}
