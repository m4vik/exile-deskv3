import {useRef, useState} from 'react';
import type {LongIdea, ShortIdea} from '../shared/flipIdeas';
import {VS_CURRENCIES, type VsCurrency} from '../shared/vaalStreet';
import {CurrencyIcon, currencyName, useCurrencyCatalog} from './currencyArt';
import {broadcast, call, isTauri, write} from './native';
import {useFlipIdeas, VS_IDEA_EVENT, VS_IDEA_KEY, type VsIdea} from './vaalStreetData';
import {useVaalWindow} from './vaalWindow';
import './vaalStreetPanel.css';

const fmt = (value: number) => (value >= 100 ? String(Math.round(value)) : value >= 10 ? value.toFixed(1).replace(/\.0$/, '') : value.toFixed(3).replace(/\.?0+$/, ''));
const SIGNAL: Record<ShortIdea['signal'], string> = {buy: 'buy now', sell: 'sell now', wait: 'wait'};
const KIND: Record<LongIdea['kind'], string> = {rising: 'rising', dip: 'dip', falling: 'falling'};

function pick(idea: VsIdea) {
  void write(VS_IDEA_KEY, idea).then(() => broadcast(VS_IDEA_EVENT)).catch(() => {});
}

/**
 * Flip ideas from the market archive. "Today": items whose hourly price swings between a low and a
 * high band with trades every hour: buy near the low, sell near the high. "This week": steady moves
 * and dips. Clicking an idea fills the panel's flip row.
 */
export function FlipIdeasList({embedded = false}: {embedded?: boolean}) {
  useCurrencyCatalog();
  const [quote, setQuote] = useState<VsCurrency>('chaos');
  const [tab, setTab] = useState<'short' | 'long'>('short');
  const {ideas, loading, problem, reload} = useFlipIdeas(quote);
  const unit = <CurrencyIcon id={quote} size={12}/>;
  const list = tab === 'short' ? ideas?.short ?? [] : ideas?.long ?? [];
  const hours = ideas?.latest ? Math.max(0, Math.round((Date.now() / 1000 - ideas.latest) / 3600)) : null;
  return <>
    <div className="vsi-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'short'} className={tab === 'short' ? 'vsp-on' : ''} onClick={() => setTab('short')}
        title="Prices that swing during the day: buy near the low, sell near the high, within a day">Today</button>
      <button type="button" role="tab" aria-selected={tab === 'long'} className={tab === 'long' ? 'vsp-on' : ''} onClick={() => setTab('long')}
        title="Steady moves over the week: buy and hold risers and dips, sell fallers">This week</button>
      {VS_CURRENCIES.map(option => <button key={option} type="button" className={option === quote ? 'vsp-on' : ''} aria-pressed={option === quote}
        onClick={() => setQuote(option)} title={`Items traded for ${option}`} style={{flex: 'none'}}><CurrencyIcon id={option} size={14}/></button>)}
      <button type="button" onClick={reload} disabled={loading} title="Load again" aria-label="Load again" style={{flex: 'none'}}>↻</button>
    </div>
    <div className="vsi-body">
      {problem && <p className="vsi-note vsp-error">{problem}</p>}
      {loading && !ideas && <p className="vsi-note">Loading…</p>}
      {ideas && !problem && list.length === 0 && <p className="vsi-note">{tab === 'short' ? 'No item swings back and forth enough today with steady trades.' : (ideas.days ?? 0) < 5 ? `The archive has ${ideas.days ?? 0} day(s) of this week; weekly ideas need 5. The market service adds every hour while Exile Desk runs.` : 'No steady moves this week.'}</p>}
      {tab === 'short' && (list as ShortIdea[]).map(idea => {
        const name = currencyName(idea.item);
        return <button key={idea.item} type="button" className="vsi-row" title={`Click: buy ${fmt(idea.buyAt)}, sell ${fmt(idea.sellAt)} in the panel's flip row`}
          onClick={() => pick({item: idea.item, name, buy: idea.buyAt, sell: idea.sellAt, currency: quote, at: Date.now()})}>
          <CurrencyIcon id={idea.item} size={24}/>
          <span className="vsi-name">{name}</span>
          <span className={'vsi-badge vsi-badge-' + idea.signal}>{SIGNAL[idea.signal]}</span>
          <span className="vsi-sub">buy ≤ {fmt(idea.buyAt)} {unit} · sell ≥ {fmt(idea.sellAt)} {unit} · <b className="vsp-up">+{idea.marginPct}%</b> · now {fmt(idea.now)} · {idea.unitsPerDay}/day</span>
        </button>;
      })}
      {tab === 'long' && (list as LongIdea[]).map(idea => {
        const name = currencyName(idea.item);
        return <button key={idea.item} type="button" className="vsi-row"
          title={idea.kind === 'falling' ? 'Falling all week: sell what you hold, do not buy to hold' : `Click: buy at ${fmt(idea.now)}${idea.kind === 'dip' ? `, sell back near ${fmt(idea.weekAvg)}` : ''}`}
          onClick={() => pick({item: idea.item, name, buy: idea.now, sell: idea.kind === 'dip' ? idea.weekAvg : idea.kind === 'rising' ? idea.high : null, currency: quote, at: Date.now()})}>
          <CurrencyIcon id={idea.item} size={24}/>
          <span className="vsi-name">{name}</span>
          <span className={'vsi-badge vsi-badge-' + idea.kind}>{KIND[idea.kind]}</span>
          <span className="vsi-sub">
            <b className={idea.changePct > 0 ? 'vsp-up' : 'vsp-down'}>{idea.changePct > 0 ? '+' : ''}{idea.changePct}%</b> in {idea.days} days · now {fmt(idea.now)} {unit} · week {fmt(idea.low)}–{fmt(idea.high)} · {idea.steadiness >= 0.8 ? 'steady' : 'choppy'} · {idea.unitsPerDay}/day
          </span>
        </button>;
      })}
      {ideas && <p className="vsi-note">From the GGG exchange archive (hourly trades{hours !== null ? `, latest ${hours === 0 ? 'this hour' : `${hours} h ago`}` : ''}). Check the live prices with Alt+R before placing orders.{embedded ? '' : ' Click an idea to fill the flip row.'}</p>}
    </div>
  </>;
}

/** The ideas window (`?vaalideas`) opened from the panel's Ideas button. */
export function VaalIdeasWindow() {
  const root = useRef<HTMLDivElement>(null);
  const dragProps = useVaalWindow(root, 'vaal-ideas-position');
  return <div ref={root} className="vsi" role="region" aria-label="Flip ideas">
    <header className="vsp-head" {...dragProps} title="Drag to move">
      <span className="vsp-grip" aria-hidden="true">⠿</span>
      <span className="vsp-tag">Flip ideas</span>
      <span className="vsp-tools" style={{marginLeft: 'auto'}}>
        <button type="button" onClick={() => isTauri() && void call('vaal_ideas_toggle').catch(() => {})} aria-label="Close flip ideas">✕</button>
      </span>
    </header>
    <FlipIdeasList/>
  </div>;
}
