import {useEffect, useRef, useState} from 'react';
import {
  ageText, altCurrency, altOptions, findListing, parseListing, priceChange, recordPrice, repriceOptions,
  type Listing, type RepriceOption, type TrackedListing,
} from '../shared/reprice';
import {broadcast, call, isTauri, read, subscribe, write} from './native';
import {useVsRates} from './vaalStreetData';
import './vaalReprice.css';

export const REPRICE_HISTORY_KEY = 'vaal-reprice-history';
export const REPRICE_SETTINGS_KEY = 'vaal-reprice-settings';
const REPRICE_EVENT = 'vaal-reprice-changed';
export type RepriceSettings = {minPct: number; count: number};
const DEFAULT_SETTINGS: RepriceSettings = {minPct: 10, count: 5};

/** Saved repricing history and settings, shared by the window and the Vaal Street tab. */
export function useReprice() {
  const [history, setHistory] = useState<TrackedListing[]>([]);
  const [settings, setSettings] = useState<RepriceSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let live = true;
    const load = () => {
      void read<TrackedListing[]>(REPRICE_HISTORY_KEY, []).then(value => {if (live) setHistory(Array.isArray(value) ? value : []);}).catch(() => {});
      void read<RepriceSettings | null>(REPRICE_SETTINGS_KEY, null).then(value => {if (live && value) setSettings({...DEFAULT_SETTINGS, ...value});}).catch(() => {});
    };
    load();
    const sub = subscribe(REPRICE_EVENT, load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const saveHistory = (next: TrackedListing[]) => {
    setHistory(next);
    void write(REPRICE_HISTORY_KEY, next).then(() => broadcast(REPRICE_EVENT)).catch(() => {});
  };
  const saveSettings = (next: RepriceSettings) => {
    setSettings(next);
    void write(REPRICE_SETTINGS_KEY, next).then(() => broadcast(REPRICE_EVENT)).catch(() => {});
  };
  return {history, saveHistory, settings, saveSettings};
}

const CURRENCY_SHORT: Record<string, string> = {exalted: 'ex', divine: 'div', chaos: 'c'};
const short = (currency: string) => CURRENCY_SHORT[currency] ?? currency.replace(/-/g, ' ');
const amountText = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/**
 * The quick-reprice window (`?vaalreprice`): opened by its hotkey over a listed item, after the game's
 * price box is open. One click types a lower price and confirms it.
 */
export function RepriceWindow() {
  const {history, saveHistory, settings} = useReprice();
  const {rates} = useVsRates();
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const state = useRef({history});
  state.current = {history};

  useEffect(() => {
    const sub = subscribe<{text: string; error: string | null}>('reprice-open', payload => {
      const parsed = payload.text ? parseListing(payload.text) : null;
      setListing(parsed);
      setError(payload.error ?? (parsed ? '' : 'No price found on this item.'));
    });
    return () => {void sub.then(stop => stop());};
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

  const tracked = listing ? findListing(history, listing) : null;
  const options = listing ? repriceOptions(listing.amount, settings.minPct, settings.count) : [];
  const alt = listing ? altCurrency(listing.currency) : null;
  const exaltedPer = {
    divine: rates.exaltedPerDivine,
    chaos: rates.exaltedPerDivine && rates.chaosPerDivine ? rates.exaltedPerDivine / rates.chaosPerDivine : null,
  };
  const altList = listing && alt ? altOptions(listing.amount, listing.currency, exaltedPer, settings.minPct, settings.count) : [];

  const apply = (option: RepriceOption, currency: string, confirm: boolean) => {
    if (!listing) return;
    saveHistory(recordPrice(state.current.history, listing, {at: Date.now(), amount: option.value, currency}, Date.now()));
    void call('reprice_apply', {value: String(option.value), confirm}).catch(cause => setError(String(cause)));
  };
  const close = (escape: boolean) => void call('reprice_close', {escape}).catch(() => {});

  const change = tracked ? priceChange(tracked) : null;
  return <div ref={root} className="vrp" role="dialog" aria-label="Quick reprice">
    <header className="vrp-head">
      <b title={listing ? `${listing.name}${listing.base && listing.base !== listing.name ? ' · ' + listing.base : ''}` : ''}>{listing?.name ?? 'Reprice'}</b>
      {listing && <span className="vrp-now">{amountText(listing.amount)} {short(listing.currency)}</span>}
      <button type="button" onClick={() => close(true)} aria-label="Close" title="Close (also closes the game's price box)">✕</button>
    </header>
    {error && <p className="vrp-error">{error}</p>}
    {listing && <>
      <div className="vrp-options">
        {options.map(option => <button key={option.value} type="button" onClick={() => apply(option, listing.currency, true)}
          title={`List at ${option.value} ${listing.currency} and confirm`}>
          <b>{amountText(option.value)}</b><small>−{option.pct}%</small>
        </button>)}
      </div>
      {altList.length > 0 && <>
        <small className="vrp-muted">In {alt} (switch the currency in the game box, then Enter):</small>
        <div className="vrp-options vrp-alt">
          {altList.map(option => <button key={option.value} type="button" onClick={() => apply(option, alt!, false)}
            title={`Type ${option.value} without confirming: pick ${alt} in the game box first`}>
            <b>{amountText(option.value)}</b><small>{short(alt!)}</small>
          </button>)}
        </div>
      </>}
      {tracked && <p className="vrp-history" title={tracked.prices.map(p => `${new Date(p.at).toLocaleString()}: ${amountText(p.amount)} ${short(p.currency)}`).join('\n')}>
        Listed {ageText(Date.now() - tracked.prices[0].at)} ago at {amountText(tracked.prices[0].amount)} {short(tracked.prices[0].currency)}
        {tracked.prices.length > 1 ? ` · ${tracked.prices.length - 1} change(s)` : ''}{change !== null ? ` · ${change > 0 ? '+' : ''}${change}%` : ''}
      </p>}
    </>}
  </div>;
}

/** The Vaal Street tab: repricing settings and the listings repriced so far. */
export function RepriceCard() {
  const {history, saveHistory, settings, saveSettings} = useReprice();
  const open = history.filter(entry => !entry.sold).sort((a, b) => a.prices[0].at - b.prices[0].at);
  const now = Date.now();
  return <div className="vrp-card">
    <form className="vs-rates-form" onSubmit={event => event.preventDefault()}>
      <label>First drop (%)<input type="number" min={5} max={50} step={5} value={settings.minPct}
        onChange={event => saveSettings({...settings, minPct: Math.min(50, Math.max(5, Number(event.target.value) || 10))})}/></label>
      <label>Suggestions<input type="number" min={2} max={8} value={settings.count}
        onChange={event => saveSettings({...settings, count: Math.min(8, Math.max(2, Number(event.target.value) || 5))})}/></label>
    </form>
    {open.length === 0 ? <p className="muted">No repriced listings yet.</p> : <table className="vs-log-table">
      <thead><tr><th>Item</th><th>Now</th><th>Change</th><th>Listed</th><th/></tr></thead>
      <tbody>{open.slice(0, 40).map(entry => {
        const last = entry.prices.at(-1)!;
        const change = priceChange(entry);
        return <tr key={entry.key + entry.prices[0].at}>
          <td title={entry.base}>{entry.name}</td>
          <td>{amountText(last.amount)} {short(last.currency)}</td>
          <td className={change !== null && change < 0 ? 'ui-down' : ''}>{change !== null ? `${change}%` : '—'}</td>
          <td>{ageText(now - entry.prices[0].at)} ({ageText(now - last.at)} at this price)</td>
          <td>
            <button type="button" className="ghost" onClick={() => saveHistory(history.map(item => (item === entry ? {...item, sold: Date.now()} : item)))} title="Mark as sold">Sold</button>
            <button type="button" className="ghost" onClick={() => saveHistory(history.filter(item => item !== entry))} title="Forget this listing">✕</button>
          </td>
        </tr>;
      })}</tbody>
    </table>}
  </div>;
}
