import {useState} from 'react';
import {divineBalance, tradesOfDay, type VsCurrency, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {CurrencyIcon} from './currencyArt';
import {BarPinsPicker, ExchangeCalcStandalone} from './exchangeCalc';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {isTauri} from './native';
import {useVsLog, useVsRates} from './vaalStreetData';

const ICON: Record<VsCurrency, string> = {chaos: 'chaos', divine: 'divine', exalted: 'exalted'};

function Side({amount, currency}: {amount: number; currency: VsCurrency | null}) {
  return <span className="vs-side">
    <b>{amount}</b>{currency ? <CurrencyIcon id={ICON[currency]} size={18}/> : <small>item</small>}
  </span>;
}

function RatesSettings() {
  const {rates, source, league, problem, manual, saveManual} = useVsRates();
  const [draft, setDraft] = useState<{chaos: string; exalted: string} | null>(null);
  const shown = draft ?? {chaos: manual.chaosPerDivine ? String(manual.chaosPerDivine) : '', exalted: manual.exaltedPerDivine ? String(manual.exaltedPerDivine) : ''};
  const save = () => {
    const parse = (text: string) => {
      const value = Number(text.replace(',', '.'));
      return Number.isFinite(value) && value > 0 ? value : null;
    };
    const next: VsRates = {chaosPerDivine: parse(shown.chaos), exaltedPerDivine: parse(shown.exalted)};
    saveManual(next);
    setDraft(null);
  };
  return <div className="vs-rates">
    <p>
      {source === 'market' && <>Rates from the market{league ? ` (${league})` : ''}: </>}
      {source === 'manual' && <>Market not available, using your rates: </>}
      {source === 'none' && <>No rates yet. </>}
      {rates.chaosPerDivine && <span className="vs-rate"><CurrencyIcon id="divine" size={16}/> = {rates.chaosPerDivine} <CurrencyIcon id="chaos" size={16}/></span>}
      {rates.exaltedPerDivine && <span className="vs-rate"><CurrencyIcon id="divine" size={16}/> = {rates.exaltedPerDivine} <CurrencyIcon id="exalted" size={16}/></span>}
    </p>
    {problem && <p className="muted">{problem}</p>}
    <form className="vs-rates-form" onSubmit={event => {event.preventDefault(); save();}}>
      <label>Chaos per Divine<input inputMode="decimal" value={shown.chaos} placeholder="e.g. 30" onChange={event => setDraft({...shown, chaos: event.target.value})}/></label>
      <label>Exalted per Divine<input inputMode="decimal" value={shown.exalted} placeholder="e.g. 150" onChange={event => setDraft({...shown, exalted: event.target.value})}/></label>
      <button disabled={!draft}>Save my rates</button>
    </form>
    <p className="muted">Your rates are used only when the market has no price, and for the balance of the trade log.</p>
  </div>;
}

function TradeLog() {
  const [log, saveLog] = useVsLog();
  const {rates} = useVsRates();
  const today = tradesOfDay(log, Date.now());
  const day = divineBalance(today, rates);
  const week = divineBalance(log.filter(trade => trade.at > Date.now() - 7 * 86_400_000), rates);
  const recent = [...log].reverse().slice(0, 30);
  const remove = (trade: VsTrade) => saveLog(log.filter(entry => entry !== trade));
  const fmt = (value: number) => `${value > 0 ? '+' : ''}${value} div`;
  return <div className="vs-log">
    <div className="vs-log-summary">
      <div><small>Today</small><b className={day.balance > 0 ? 'vs-up' : day.balance < 0 ? 'vs-down' : ''}>{today.length ? fmt(day.balance) : '—'}</b><small>{today.length} trades</small></div>
      <div><small>Last 7 days</small><b className={week.balance > 0 ? 'vs-up' : week.balance < 0 ? 'vs-down' : ''}>{week.counted ? fmt(week.balance) : '—'}</b><small>{week.counted + week.skipped} trades</small></div>
    </div>
    {recent.length === 0 && <p className="muted">No trades yet. Open the panel in game, set the boxes and click the exchange's order button: the trade is logged here.</p>}
    {recent.length > 0 && <table className="vs-log-table">
      <thead><tr><th>When</th><th>Received</th><th>Paid</th><th/></tr></thead>
      <tbody>
        {recent.map(trade => <tr key={trade.at + ':' + trade.want + ':' + trade.have}>
          <td>{new Date(trade.at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}</td>
          <td><Side amount={trade.want} currency={trade.wantCurrency}/></td>
          <td><Side amount={trade.have} currency={trade.haveCurrency}/></td>
          <td><button type="button" className="vs-remove" onClick={() => remove(trade)} title="Remove this trade from the log">✕</button></td>
        </tr>)}
      </tbody>
    </table>}
    {log.length > 0 && <div className="actions"><button onClick={() => {if (window.confirm('Clear the whole trade log?')) saveLog([]);}}>Clear the log</button></div>}
  </div>;
}

/** Vaal Street: panel over the in-game Currency Exchange, its trade log, rates, calculator and ticker slots. */
export function VaalStreetPage({bindings, onBindings}: {bindings: Bindings; onBindings: (next: Bindings) => void}) {
  const key = bindings['vaal-street']?.key;
  return <div className="feature-tab vs-page">
    <section>
      <h2>How it works</h2>
      <p>Open the Currency Exchange in game and press <kbd>{key ? shortcutLabel(key) : 'Ctrl+Shift+X'}</kbd>. A panel appears above the exchange window, like Exile-UI's Vaal Street. It only reacts to your own clicks while it is open:</p>
      <dl className="vs-keys">
        <div><dt>Left-click an amount box</dt><dd>its number is copied into the panel</dd></div>
        <div><dt>Right-click an amount box</dt><dd>the panel's number is typed into it</dd></div>
        <div><dt>Ratio button</dt><dd>locks the ratio: one box then fills the other</dd></div>
        <div><dt>Currency button next to a box</dt><dd>marks that side as Chaos / Divine / Exalted for the balance</dd></div>
        <div><dt>The exchange's order button</dt><dd>logs the trade below</dd></div>
      </dl>
      {isTauri() && <HotkeyField command="vaal-street" label="Vaal Street panel" bindings={bindings} onChange={onBindings}/>}
      <p className="muted">The box positions follow Exile-UI's PoE 2 layout and scale with the game window. Nothing is read while the panel is closed.</p>
    </section>
    <section>
      <h2>Trade log</h2>
      <TradeLog/>
    </section>
    <section>
      <h2>Rates</h2>
      <RatesSettings/>
    </section>
    <section>
      <h2>Exchange calculator</h2>
      <p className="muted">Pick an item, type how many you sell and the price: you get the whole-number ratio to post and what is left over. The same calculator opens from a price on the market ticker in the bars.</p>
      <ExchangeCalcStandalone/>
    </section>
    <section>
      <h2>Ticker slots</h2>
      <BarPinsPicker/>
    </section>
  </div>;
}
