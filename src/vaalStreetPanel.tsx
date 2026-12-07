import {useEffect, useRef, useState, type KeyboardEvent, type WheelEvent} from 'react';
import {
  appendTrade, counterpart, divineBalance, flipPlan, parseDepthLines, ratioLabel, reducedRatio, tradesOfDay,
  VS_CURRENCIES, type DepthRow, type VsCurrency,
} from '../shared/vaalStreet';
import {CurrencyIcon} from './currencyArt';
import {call, isTauri, read, subscribe, write} from './native';
import {DEPTH_LAST_KEY, useVsLog, useVsRates} from './vaalStreetData';
import './vaalStreetPanel.css';

const ICON: Record<VsCurrency, string> = {chaos: 'chaos', divine: 'divine', exalted: 'exalted'};
const SHORT: Record<VsCurrency, string> = {chaos: 'c', divine: 'div', exalted: 'ex'};
const VIEW_KEY = 'vaal-street-view';

type View = {inventory: boolean; flip: boolean};

const keyboard = (enabled: boolean) => {
  if (isTauri()) void call('band_keyboard', {enabled}).catch(() => {});
};

const fmt = (value: number) => (value >= 100 ? String(Math.round(value)) : value >= 10 ? value.toFixed(1).replace(/\.0$/, '') : value.toFixed(3).replace(/\.?0+$/, ''));

/** Which side is a currency: click cycles item → Chaos → Divine → Exalted. */
function CurrencyToggle({value, onChange, label}: {value: VsCurrency | null; onChange: (next: VsCurrency | null) => void; label: string}) {
  const next = () => {
    const index = value ? VS_CURRENCIES.indexOf(value) : -1;
    onChange(index + 1 < VS_CURRENCIES.length ? VS_CURRENCIES[index + 1] : null);
  };
  return <button type="button" className={'vsp-cur' + (value ? ' vsp-cur-on' : '')} onClick={next}
    title={`${label} is ${value ?? 'an item'} (click to change). Currency sides count toward today's balance.`}>
    {value ? <CurrencyIcon id={ICON[value]} size={18}/> : <span>item</span>}
  </button>;
}

/**
 * The panel laid over the in-game Currency Exchange (`?vaalstreet` window, opened by its hotkey).
 * Left-click an amount box in the game to copy its number here, right-click it to type this number
 * there, Space over it to clear it, click the game's order button to log the trade. Alt hides the
 * panel; Alt+R reads the market list for the flip row.
 */
export function VaalStreetPanel() {
  const {rates, source} = useVsRates();
  const [log, saveLog] = useVsLog();
  const [want, setWant] = useState(0);
  const [have, setHave] = useState(0);
  const [wantCurrency, setWantCurrency] = useState<VsCurrency | null>(null);
  const [haveCurrency, setHaveCurrency] = useState<VsCurrency | null>(null);
  const [locked, setLocked] = useState<{want: number; have: number} | null>(null);
  const [view, setView] = useState<View>({inventory: true, flip: false});
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  // Flip row
  const [flipCurrency, setFlipCurrency] = useState<VsCurrency>('chaos');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');
  const [qty, setQty] = useState('1');
  const [depth, setDepth] = useState<DepthRow[]>([]);
  const [invert, setInvert] = useState(false);
  const typing = useRef(false);
  const state = useRef({want, have, wantCurrency, haveCurrency, locked, log, view});
  state.current = {want, have, wantCurrency, haveCurrency, locked, log, view};

  // The hook types these numbers into the game's boxes on a right click.
  useEffect(() => {
    if (isTauri()) void call('vaal_street_values', {want: Math.round(want), have: Math.round(have)}).catch(() => {});
  }, [want, have]);

  const sendLayout = (next: View) => {
    if (isTauri()) void call('vaal_street_layout', {inventory: next.inventory, tall: next.flip}).catch(() => {});
  };
  const changeView = (next: View) => {
    setView(next);
    sendLayout(next);
    void write(VIEW_KEY, next).catch(() => {});
  };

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

  const show = (text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash(current => (current === text ? '' : current)), 3000);
  };

  useEffect(() => {
    void read<View | null>(VIEW_KEY, null).then(saved => {
      if (saved) {
        setView(saved);
        sendLayout(saved);
      }
    }).catch(() => {});
    const subs = [
      subscribe<{side: 'want' | 'have'; value: number}>('vaal-street-field', payload => setSide(payload.side, payload.value)),
      subscribe('vaal-street-order', () => {
        const current = state.current;
        if (current.want > 0 && current.have > 0) {
          saveLog(appendTrade(current.log, {
            at: Date.now(), want: current.want, have: current.have,
            wantCurrency: current.wantCurrency, haveCurrency: current.haveCurrency,
          }));
          show(`Logged ${current.want} ← ${current.have}`);
        }
        // Like Exile-UI: placing the order starts the next one from 0 : 0.
        setWant(0);
        setHave(0);
        setLocked(null);
      }),
      subscribe<{lines: string[]; error: string | null}>('vaal-street-depth', payload => {
        void write(DEPTH_LAST_KEY, {at: Date.now(), lines: payload.lines ?? [], error: payload.error ?? null}).catch(() => {});
        if (payload.error) {
          setError(payload.error);
          return;
        }
        const rows = parseDepthLines(payload.lines ?? []);
        setDepth(rows);
        setError('');
        if (!state.current.view.flip) changeView({...state.current.view, flip: true});
        show(rows.length ? `Read ${rows.length} market rows` : 'No "a : b" rows found in the market list area');
      }),
      subscribe<string>('vaal-street-error', message => setError(String(message))),
      subscribe('vaal-street-open', () => {
        setError('');
        sendLayout(state.current.view);
      }),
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

  // Wheel: ±1 (Shift ±10) on a box; on the ratio, one whole lot more or less on both sides.
  const wheelSide = (side: 'want' | 'have') => (event: WheelEvent) => {
    const step = (event.shiftKey ? 10 : 1) * (event.deltaY < 0 ? 1 : -1);
    setSide(side, (side === 'want' ? want : have) + step);
  };
  const wheelRatio = (event: WheelEvent) => {
    if (!lot) return;
    const lots = Math.max(1, Math.round(want / lot[0]) + (event.deltaY < 0 ? 1 : -1));
    setWant(lot[0] * lots);
    setHave(lot[1] * lots);
  };

  const amount = (side: 'want' | 'have', value: number) => <input inputMode="numeric" aria-label={side === 'want' ? 'I want' : 'I have'}
    value={value || ''} placeholder="0" onFocus={startTyping} onKeyDown={onKey} onWheel={wheelSide(side)}
    onChange={event => setSide(side, Number(event.target.value.replace(/\D/g, '')) || 0)}/>;

  const number = (text: string) => {
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const plan = flipPlan(number(buy), number(sell), number(qty));
  const unit = SHORT[flipCurrency];
  const useLeg = (leg: 'buy' | 'sell') => {
    if (!plan) return;
    setLocked(null);
    if (leg === 'buy') {
      setWant(plan.buy.want);
      setHave(plan.buy.have);
      setWantCurrency(null);
      setHaveCurrency(flipCurrency);
    } else {
      setWant(plan.sell.want);
      setHave(plan.sell.have);
      setWantCurrency(flipCurrency);
      setHaveCurrency(null);
    }
    show(leg === 'buy' ? 'Buy order set: right-click the boxes in game' : 'Sell order set: right-click the boxes in game');
  };
  const depthPrice = (row: DepthRow) => (invert ? 1 / row.price : row.price);

  return <div className={'vsp' + (view.flip ? ' vsp-tall' : '')} role="region" aria-label="Vaal Street">
    <div className="vsp-row">
      <span className="vsp-tag">Vaal Street</span>
      <label className="vsp-side"><small>I want</small>{amount('want', want)}
        <CurrencyToggle value={wantCurrency} onChange={setWantCurrency} label="What you receive"/></label>
      <button type="button" className={'vsp-ratio' + (locked ? ' vsp-locked' : '')} disabled={!lot} onWheel={wheelRatio}
        title={locked ? 'Ratio locked: one box fills the other. Click to unlock. Scroll: one lot more or less.' : 'Click to lock this ratio. Scroll: one lot more or less on both sides.'}
        onClick={() => setLocked(locked ? null : lot ? {want: lot[0], have: lot[1]} : null)}>
        <b>{ratio ?? '— : —'}</b><small>{locked ? 'locked' : lot && lot[0] !== want ? `lot ${lot[0]} : ${lot[1]}` : 'lock'}</small>
      </button>
      <label className="vsp-side"><small>I have</small>{amount('have', have)}
        <CurrencyToggle value={haveCurrency} onChange={setHaveCurrency} label="What you pay"/></label>
      <span className="vsp-today" title={balance.skipped ? `${balance.skipped} trade(s) without a currency side or rate are not counted` : 'Currency received minus currency paid today'}>
        <small>Today</small>
        <b className={balance.balance > 0 ? 'vsp-up' : balance.balance < 0 ? 'vsp-down' : ''}>
          {today.length ? `${balance.balance > 0 ? '+' : ''}${balance.balance} div` : '—'}
        </b>
      </span>
      <span className="vsp-tools">
        <button type="button" className={view.flip ? 'vsp-on' : ''} aria-pressed={view.flip} onClick={() => changeView({...view, flip: !view.flip})}
          title="Flip row: buy and sell prices, profit, the two orders, and the market list (Alt+R)">Flip</button>
        <button type="button" className={view.inventory ? 'vsp-on' : ''} aria-pressed={view.inventory} onClick={() => changeView({...view, inventory: !view.inventory})}
          title={view.inventory ? 'Inventory open: the exchange sits left of centre. Click if your inventory is closed.' : 'Inventory closed: the exchange is centred. Click if your inventory is open.'}>Inv</button>
        <button type="button" onClick={close} aria-label="Close Vaal Street">✕</button>
      </span>
    </div>

    {view.flip && <div className="vsp-row vsp-flip">
      <span className="vsp-flip-cur" role="group" aria-label="Flip currency">
        {VS_CURRENCIES.map(option => <button key={option} type="button" className={option === flipCurrency ? 'vsp-on' : ''} aria-pressed={option === flipCurrency}
          onClick={() => setFlipCurrency(option)} title={`Prices in ${option}`}><CurrencyIcon id={ICON[option]} size={16}/></button>)}
      </span>
      <label className="vsp-side"><small>Buy</small>
        <input className="vsp-price" inputMode="decimal" aria-label="Buy price each" value={buy} placeholder="122" onFocus={startTyping} onKeyDown={onKey}
          onChange={event => setBuy(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
      <label className="vsp-side"><small>Sell</small>
        <input className="vsp-price" inputMode="decimal" aria-label="Sell price each" value={sell} placeholder="148" onFocus={startTyping} onKeyDown={onKey}
          onChange={event => setSell(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
      <label className="vsp-side"><small>Qty</small>
        <input className="vsp-qty" inputMode="numeric" aria-label="Quantity" value={qty} onFocus={startTyping} onKeyDown={onKey}
          onChange={event => setQty(event.target.value.replace(/\D/g, ''))}/></label>
      <span className="vsp-profit">
        {plan ? <><b className={plan.profitTotal > 0 ? 'vsp-up' : 'vsp-down'}>{plan.profitTotal > 0 ? '+' : ''}{fmt(plan.profitTotal)} {unit}</b>
          <small>{plan.profitEach > 0 ? '+' : ''}{fmt(plan.profitEach)} each · {plan.roiPct}%</small></> : <small>Buy, sell and qty</small>}
      </span>
      <button type="button" disabled={!plan} onClick={() => useLeg('buy')} title="Put the buy order in the boxes above (items for currency)">Buy order</button>
      <button type="button" disabled={!plan} onClick={() => useLeg('sell')} title="Put the sell order in the boxes above (currency for items)">Sell order</button>
    </div>}

    {view.flip && <div className="vsp-row vsp-depth">
      <small className="vsp-depth-tag" title="Hold Alt in game to show the market list, then press R. Click a row: buy price. Right-click: sell price.">Market (Alt+R)</small>
      {depth.length === 0 && <small>Hold Alt over the exchange and press R to read who buys and sells at what ratio.</small>}
      {depth.slice(0, 10).map((row, index) => <button key={index} type="button" className="vsp-depth-row"
        title={`${row.line}\nClick: use as buy price · Right-click: use as sell price`}
        onClick={() => setBuy(fmt(depthPrice(row)))}
        onContextMenu={event => {event.preventDefault(); setSell(fmt(depthPrice(row)));}}>
        <b>{fmt(depthPrice(row))}</b>{row.stock !== null && <small>×{row.stock}</small>}
      </button>)}
      {depth.length > 0 && <button type="button" className={invert ? 'vsp-on' : ''} onClick={() => setInvert(!invert)}
        title="Prices read as right ÷ left of each ratio. Flip them if the item is on the other side.">⇄</button>}
    </div>}

    <div className="vsp-hint">
      {error ? <span className="vsp-error">{error}</span> : flash || <>Left-click a box: copy · Right-click: type · Space: clear · Order button: log · Alt: hide
        {rateText && <span className="vsp-rates"> · {rateText}{source === 'manual' ? ' (typed)' : ''}</span>}</>}
    </div>
  </div>;
}
