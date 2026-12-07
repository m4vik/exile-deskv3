import {useEffect, useMemo, useRef, useState, type KeyboardEvent} from 'react';
import {exchangeListing} from '../shared/exchangeCalc';
import {BAR_CURRENCY_LABEL, BAR_CURRENCY_SHORT, cleanBarPins, formatBarPrice, MAX_BAR_PINS, type BarCurrency, type ExchangeEntry} from '../shared/marketBar';
import {CurrencyIcon, currencyName, useCurrencyCatalog} from './currencyArt';
import {resolveInitialLeague} from './leagueState';
import {broadcast, call, isTauri, read, write} from './native';

export const BAR_PINS_KEY = 'market-bar-pins';
export const BAR_PINS_EVENT = 'market-bar-pins-changed';

/** Bars never take the keyboard; the calculator asks for it while the player types and gives it back. */
const keyboard = (enabled: boolean) => {
  if (isTauri()) void call('band_keyboard', {enabled}).catch(() => {});
};

const UNDERCUTS = [0, 1, 2, 5];

/**
 * Currency Exchange calculator for one ticker item (like Exile-UI's Vaal Street): how many you have and
 * the price, and it answers with the whole-number ratio to post and what is left over.
 */
export function ExchangeCalcPanel({itemId, itemName, pricePerItem, currency, onClose}: {
  itemId: string; itemName: string; pricePerItem: number; currency: BarCurrency; onClose: () => void;
}) {
  const unit = BAR_CURRENCY_SHORT[currency];
  // Cheap items are thought of as "12 per Divine", dear ones as "3.4 Chaos each".
  const [perCurrency, setPerCurrency] = useState(pricePerItem < 1);
  const [quantity, setQuantity] = useState('');
  const [rate, setRate] = useState(() => formatBarPrice(pricePerItem < 1 ? 1 / pricePerItem : pricePerItem));
  const [undercut, setUndercut] = useState(0);
  const typing = useRef(false);
  const qtyRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (typing.current) keyboard(false);
  }, []);

  const startTyping = () => {
    if (typing.current) return;
    typing.current = true;
    keyboard(true);
  };
  const stopTyping = () => {
    if (!typing.current) return;
    typing.current = false;
    keyboard(false);
  };
  const close = () => {
    stopTyping();
    onClose();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      (event.target as HTMLInputElement).blur();
      stopTyping();
    }
  };
  const switchMode = () => {
    const value = Number(rate.replace(',', '.'));
    if (Number.isFinite(value) && value > 0) setRate(formatBarPrice(1 / value));
    setPerCurrency(mode => !mode);
  };

  const rateValue = Number(rate.replace(',', '.'));
  const price = Number.isFinite(rateValue) && rateValue > 0 ? (perCurrency ? 1 / rateValue : rateValue) : NaN;
  const qty = Number(quantity);
  const listing = useMemo(() => exchangeListing(qty, price, undercut), [qty, price, undercut]);

  return <div className="hb-calc" role="dialog" aria-label={`Exchange calculator: ${itemName}`}>
    <div className="hb-calc-head">
      <CurrencyIcon id={itemId} size={20}/>
      <b>{itemName}</b>
      <small>market {formatBarPrice(pricePerItem)}{unit} each</small>
      <button type="button" className="hb-mini-btn" onClick={close} aria-label="Close calculator">✕</button>
    </div>
    <div className="hb-calc-body">
      <label>You have
        <input ref={qtyRef} inputMode="numeric" value={quantity} placeholder="134" autoComplete="off"
          onFocus={startTyping} onKeyDown={onKey} onChange={event => setQuantity(event.target.value.replace(/[^\d]/g, ''))}/>
      </label>
      <label>{perCurrency ? `Items per 1 ${unit}` : `${BAR_CURRENCY_LABEL[currency]} per item`}
        <span className="hb-calc-rate">
          <input inputMode="decimal" value={rate} autoComplete="off"
            onFocus={startTyping} onKeyDown={onKey} onChange={event => setRate(event.target.value.replace(/[^\d.,]/g, ''))}/>
          <button type="button" className="hb-mini-btn" onClick={switchMode} title="Switch between items per currency and currency per item">⇄</button>
        </span>
      </label>
      <span className="hb-calc-undercut" role="group" aria-label="Undercut">
        <small>Undercut</small>
        {UNDERCUTS.map(value => (
          <button key={value} type="button" className={value === undercut ? 'hb-primary' : ''} aria-pressed={value === undercut}
            onClick={() => setUndercut(value)}>{value}%</button>
        ))}
      </span>
      <div className="hb-calc-result" aria-live="polite">
        {!quantity && <small>Click "You have" and type how many you are selling. Enter gives the keyboard back to the game.</small>}
        {!!quantity && !listing && <small>No whole-number ratio fits this price. Check the numbers.</small>}
        {listing && <>
          <p>List <strong>{listing.items}</strong> for <strong>{listing.price} {unit}</strong>
            {listing.left > 0 && <span> · {listing.left} left over</span>}</p>
          <small>Ratio {listing.lotItems} : {listing.lotPrice} · {formatBarPrice(listing.unitPrice)}{unit} each
            {listing.deviationPct !== 0 && ` (${listing.deviationPct > 0 ? '+' : ''}${listing.deviationPct}% vs your price)`}</small>
        </>}
      </div>
    </div>
  </div>;
}

/** Settings: pick up to four exchange items to pin in front of the ticker (waystones, splinters, runes…). */
export function BarPinsPicker() {
  const ready = useCurrencyCatalog();
  const [pins, setPins] = useState<string[]>([]);
  const [items, setItems] = useState<ExchangeEntry[]>([]);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');

  useEffect(() => {
    let live = true;
    void read<string[]>(BAR_PINS_KEY, []).then(saved => {if (live) setPins(cleanBarPins(Array.isArray(saved) ? saved : []));}).catch(() => {});
    void (async () => {
      try {
        const conn = await read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''});
        const league = await resolveInitialLeague(conn.host, conn.token);
        const res = await fetch(conn.host + '/v1/market/exchange-items?' + new URLSearchParams({league: league.active}), {
          headers: conn.token ? {Authorization: 'Bearer ' + conn.token} : {},
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) throw Error('HTTP ' + res.status);
        const body = await res.json() as {items?: ExchangeEntry[]};
        if (live) {
          setItems(Array.isArray(body.items) ? body.items : []);
          setState('ready');
        }
      } catch {
        if (live) setState('offline');
      }
    })();
    return () => {live = false;};
  }, []);

  const save = (next: string[]) => {
    const clean = cleanBarPins(next);
    setPins(clean);
    void write(BAR_PINS_KEY, clean).then(() => broadcast(BAR_PINS_EVENT)).catch(() => {});
  };

  const needle = query.trim().toLowerCase();
  const shown = items
    .filter(item => !pins.includes(item.id))
    .filter(item => !needle || currencyName(item.id).toLowerCase().includes(needle))
    .slice(0, 24);

  return <fieldset className="bar-pins">
    <legend>Ticker slots (Endgame and Uber bars)</legend>
    <p className="muted">Pin up to {MAX_BAR_PINS} items you farm or buy (waystones, splinters, runes…). They show first on the market ticker; click any ticker price in game for the exchange calculator.</p>
    <div className="bar-pins-chosen">
      {pins.length === 0 && <span className="muted">Nothing pinned yet.</span>}
      {pins.map(id => <button key={id} type="button" className="bar-pin" onClick={() => save(pins.filter(pin => pin !== id))} title="Remove from the ticker">
        <CurrencyIcon id={id} size={18}/>{ready ? currencyName(id) : id.split('/').at(-1)} <span aria-hidden="true">✕</span>
      </button>)}
    </div>
    {state === 'offline' && <p className="muted">The market service is not answering, so the exchange list is empty. Start it on the Market tab.</p>}
    {state === 'ready' && items.length === 0 && <p className="muted">No exchange data for this league yet. Load the GGG archive on the Market tab.</p>}
    {state === 'ready' && items.length > 0 && <>
      <input type="search" placeholder="Find an item (most traded first)" value={query} onChange={event => setQuery(event.target.value)}
        disabled={pins.length >= MAX_BAR_PINS}/>
      <ul className="bar-pins-list">
        {shown.map(item => <li key={item.id}>
          <button type="button" disabled={pins.length >= MAX_BAR_PINS} onClick={() => save([...pins, item.id])}>
            <CurrencyIcon id={item.id} size={18}/><span>{ready ? currencyName(item.id) : item.id.split('/').at(-1)}</span>
            <small>{formatBarPrice(item.priceEx)} ex</small>
          </button>
        </li>)}
      </ul>
    </>}
  </fieldset>;
}
