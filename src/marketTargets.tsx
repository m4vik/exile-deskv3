import React, {useState} from 'react';
import {marketTargetQuote, type Market, type MarketTarget} from '../shared/market';
import {CurrencyIcon, currencyShortName} from './currencyArt';

const number = (value: number) => value.toLocaleString('en-US', {maximumFractionDigits: 8});

export function MarketTargetEditor({base, quote, target, save}: {
  base: string;
  quote: string;
  target?: MarketTarget;
  save: (buy?: number, sell?: number) => Promise<void>;
}) {
  const [buyText, setBuyText] = useState(target?.buy?.toString() ?? '');
  const [sellText, setSellText] = useState(target?.sell?.toString() ?? '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    const buy = buyText.trim() ? Number(buyText.trim().replace(',', '.')) : undefined;
    const sell = sellText.trim() ? Number(sellText.trim().replace(',', '.')) : undefined;
    if ([buy, sell].some(value => value !== undefined && (!Number.isFinite(value) || value <= 0)) ||
      (buy !== undefined && sell !== undefined && buy >= sell)) {
      setMessage('Enter positive prices. The buy price must be below the sell price.');
      return;
    }
    setBusy(true);
    try {await save(buy, sell); setMessage(buy || sell ? 'Targets saved' : 'Targets removed');}
    catch {setMessage('Could not save targets.');}
    finally {setBusy(false);}
  }

  return <details className="market-target-editor">
    <summary>{target ? 'Edit price targets' : 'Set price targets'}</summary>
    <form onSubmit={event => {event.preventDefault(); void submit();}}>
      <small>{currencyShortName(quote)} per 1 {currencyShortName(base)} · an empty field removes the target</small>
      <div className="market-target-fields">
        <label>Buy at or below<input inputMode="decimal" value={buyText} onChange={event => setBuyText(event.target.value)}/></label>
        <label>Sell at or above<input inputMode="decimal" value={sellText} onChange={event => setSellText(event.target.value)}/></label>
        <button type="submit" disabled={busy}>Save targets</button>
      </div>
      {message && <small role="status">{message}</small>}
    </form>
  </details>;
}

export function MarketTargetList({targets, market, onOpen}: {
  targets: MarketTarget[];
  market: Market | undefined;
  onOpen: (target: MarketTarget) => void;
}) {
  const rows = targets.map(target => ({target, reading: market && marketTargetQuote(target, market)}))
    .sort((a,b) => Number(!!b.reading?.reached) - Number(!!a.reading?.reached));
  if (!rows.length) return <p className="muted">Open a currency pair and set a buy or sell price.</p>;
  return <><small className="muted">Targets are checked against the snapshot of completed exchanges.</small>
    <div className="pair-cards-list" aria-label="Price targets">
    {rows.map(({target, reading}) => <button key={`${target.base}|${target.quote}`} type="button" className="pair-card market-target-card"
      onClick={() => onOpen(target)}>
      <CurrencyIcon id={target.base} size={34}/>
      <span className="pair-card-info">
        <strong>{currencyShortName(target.base)} / {currencyShortName(target.quote)}</strong>
        <small>{[target.buy && `Buy ≤ ${number(target.buy)}`, target.sell && `Sell ≥ ${number(target.sell)}`].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="pair-card-right">
        <strong className={reading?.reached ? 'delta-pos' : 'muted'}>
          {reading ? reading.reached === 'buy' ? 'Buy target reached' : reading.reached === 'sell' ? 'Sell target reached' : 'Not reached' : 'No fresh data'}
        </strong>
        {reading && <small>{number(reading.rate)} {currencyShortName(target.quote)}</small>}
      </span>
    </button>)}
  </div></>;
}
