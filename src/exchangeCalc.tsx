import {useEffect, useMemo, useRef, useState, type KeyboardEvent} from 'react';
import {exchangeListing} from '../shared/exchangeCalc';
import {
  BAR_CURRENCIES, BAR_CURRENCY_LABEL, BAR_CURRENCY_SHORT, cleanBarPins, convertBarPrice, formatBarPrice, MAX_BAR_PINS,
  type BarCurrency, type BarRates, type ExchangeEntry,
} from '../shared/marketBar';
import './exchangeCalc.css';
import {CurrencyIcon, currencyName, useCurrencyCatalog} from './currencyArt';
import {EmptyState, ItemIcon} from './ui/components';
import {marketGet, marketProblem} from './vaalStreetData';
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
export function ExchangeCalcPanel({itemId, itemName, pricePerItem, currency, onClose, inline = false}: {
  itemId: string; itemName: string; pricePerItem: number; currency: BarCurrency; onClose: () => void; inline?: boolean;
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

  return <div className={'hb-calc' + (inline ? ' hb-calc-inline' : '')} role="dialog" aria-label={`Exchange calculator: ${itemName}`}>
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

/** Exchange items of the latest archive hour for the league picked in the app (most traded first). */
export async function loadExchangeItems(): Promise<ExchangeEntry[]> {
  const {body} = await marketGet<{items?: ExchangeEntry[]}>('/v1/market/exchange-items');
  return Array.isArray(body.items) ? body.items : [];
}

/** Vaal Street tab: pick any exchange item, enter the stack and the price, get the listing ratio. */
export function ExchangeCalcStandalone() {
  const ready = useCurrencyCatalog();
  const [items, setItems] = useState<ExchangeEntry[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [problem, setProblem] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ExchangeEntry | null>(null);
  const [currency, setCurrency] = useState<BarCurrency>('chaos');

  useEffect(() => {
    let live = true;
    void read<BarCurrency | null>(BAR_CURRENCY_STORE_KEY, null).then(saved => {
      if (live && saved && BAR_CURRENCIES.includes(saved)) setCurrency(saved);
    }).catch(() => {});
    loadExchangeItems()
      .then(list => {if (live) {setItems(list); setState('ready');}})
      .catch(error => {if (live) {setProblem(marketProblem(error, false)); setState('offline');}});
    return () => {live = false;};
  }, []);

  const priceOf = (gggId: string) => items.find(item => item.id.endsWith('/' + gggId))?.priceEx ?? null;
  const rates: BarRates = {chaos: priceOf('CurrencyRerollRare'), divine: priceOf('CurrencyModValues')};
  const needle = query.trim().toLowerCase();
  const rows = items
    .filter(item => !needle || currencyName(item.id).toLowerCase().includes(needle))
    .slice(0, 40);
  const unit = BAR_CURRENCY_SHORT[currency];
  const pickedPrice = picked ? convertBarPrice(picked.priceEx, currency, rates) : null;
  const pickedName = picked ? (ready ? currencyName(picked.id) : picked.id.split('/').at(-1) ?? picked.id) : '';

  return <div className="vs-calc">
    <div className="vs-calc-top">
      <span className="vs-unit" role="group" aria-label="Show prices in">
        {BAR_CURRENCIES.map(option => (
          <button key={option} type="button" className={option === currency ? 'vs-on' : ''} aria-pressed={option === currency}
            onClick={() => {setCurrency(option); setPicked(null); void write(BAR_CURRENCY_STORE_KEY, option).catch(() => {});}}>
            {BAR_CURRENCY_LABEL[option]}
          </button>
        ))}
      </span>
      <input type="search" placeholder="Find an item" value={query} onChange={event => setQuery(event.target.value)} disabled={state !== 'ready'}/>
    </div>
    {state === 'loading' && <small>Loading the exchange list…</small>}
    {state === 'offline' && <p className="ui-notice ui-notice-warning">{problem}</p>}
    {state === 'ready' && items.length === 0 && <EmptyState icon="divine" title="No exchange data for this league">Pick another league in the header, or load the GGG archive on the Market tab.</EmptyState>}
    {state === 'ready' && items.length > 0 && <ul className="vs-list">
      {rows.map(item => {
        const price = convertBarPrice(item.priceEx, currency, rates);
        return <li key={item.id}>
          <button type="button" className={picked?.id === item.id ? 'vs-on' : ''} aria-pressed={picked?.id === item.id} onClick={() => setPicked(item)}>
            <ItemIcon id={item.id} size={20} link={false}/>
            <span>{ready ? currencyName(item.id) : item.id.split('/').at(-1)}</span>
            <small>{price === null ? 'no rate' : `${formatBarPrice(price)}${unit}`}</small>
          </button>
        </li>;
      })}
    </ul>}
    {picked && pickedPrice !== null && pickedPrice > 0 && <ExchangeCalcPanel key={picked.id + currency} inline itemId={picked.id}
      itemName={pickedName} pricePerItem={pickedPrice} currency={currency} onClose={() => setPicked(null)}/>}
  </div>;
}

const BAR_CURRENCY_STORE_KEY = 'market-bar-currency';

/** Settings: pick up to four exchange items to pin in front of the ticker (waystones, splinters, runes…). */
export function BarPinsPicker() {
  const ready = useCurrencyCatalog();
  const [pins, setPins] = useState<string[]>([]);
  const [items, setItems] = useState<ExchangeEntry[]>([]);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    void read<string[]>(BAR_PINS_KEY, []).then(saved => {if (live) setPins(cleanBarPins(Array.isArray(saved) ? saved : []));}).catch(() => {});
    loadExchangeItems()
      .then(list => {if (live) {setItems(list); setState('ready');}})
      .catch(error => {if (live) {setProblem(marketProblem(error, false)); setState('offline');}});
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
    <small>Pin up to {MAX_BAR_PINS} items to show first on the bars' market ticker.</small>
    <div className="bar-pins-chosen">
      {pins.length === 0 && <span className="muted">Nothing pinned yet.</span>}
      {pins.map(id => <button key={id} type="button" className="bar-pin" onClick={() => save(pins.filter(pin => pin !== id))} title="Remove from the ticker">
        <ItemIcon id={id} size={18} link={false}/>{ready ? currencyName(id) : id.split('/').at(-1)} <span aria-hidden="true">✕</span>
      </button>)}
    </div>
    {state === 'offline' && <p className="ui-notice ui-notice-warning">{problem}</p>}
    {state === 'ready' && items.length === 0 && <EmptyState icon="divine" title="No exchange data for this league">Pick another league in the header.</EmptyState>}
    {state === 'ready' && items.length > 0 && <>
      <input type="search" placeholder="Find an item (most traded first)" value={query} onChange={event => setQuery(event.target.value)}
        disabled={pins.length >= MAX_BAR_PINS}/>
      <ul className="bar-pins-list">
        {shown.map(item => <li key={item.id}>
          <button type="button" disabled={pins.length >= MAX_BAR_PINS} onClick={() => save([...pins, item.id])}>
            <ItemIcon id={item.id} size={18} link={false}/><span>{ready ? currencyName(item.id) : item.id.split('/').at(-1)}</span>
            <small>{formatBarPrice(item.priceEx)} ex</small>
          </button>
        </li>)}
      </ul>
    </>}
  </fieldset>;
}
