import React, {useEffect, useState} from 'react';
import {stashValue, type Holding} from '../shared/stash';
import type {MaterialQuote, QuoteSource} from '../shared/materialPrices';
import {EmptyState, ItemIcon} from './ui/components';
import {UiIcon} from './ui/icons';

const Div = () => <ItemIcon id="divine" size={15} link={false}/>;
import {loadMaterialMarket, type MaterialCategory} from './materialMarket';

export type BudgetRow = Holding & {quote?: QuoteSource};
const common = ['Orb of Transmutation', 'Orb of Augmentation', 'Regal Orb', 'Exalted Orb', 'Chaos Orb',
  'Orb of Annulment', 'Greater Essence of Abrasion', 'Greater Essence of Opulence',
  'Perfect Exalted Orb', 'Omen of Greater Exaltation', 'Omen of Whittling', 'Vaal Orb', "Artificer's Orb"];
const priceCategories: MaterialCategory[] = ['Currency', 'Essences', 'Ritual', 'Breach'];
const format = (value: number) => value.toLocaleString('en', {maximumFractionDigits: 5});
const key = (value: string) => value.trim().replace(/’/g, "'").toLowerCase();
const LOADING = 'Loading prices…';

export function CraftBudget({rows, onChange, host, token, title}: {
  rows: BudgetRow[]; onChange: (rows: BudgetRow[]) => void; host: string; token: string; title?: string;
}) {
  const [search, setSearch] = useState('');
  const [quotes, setQuotes] = useState<MaterialQuote[]>([]);
  const [marketStatus, setMarketStatus] = useState('');
  const [request, setRequest] = useState(0);
  const [manualName, setManualName] = useState('');
  const [manualCost, setManualCost] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    setMarketStatus(LOADING);
    void Promise.allSettled(priceCategories.map(category => loadMaterialMarket(host, token, category, signal))).then(results => {
      if (controller.signal.aborted) return;
      const available = results.flatMap(result => result.status === 'fulfilled' ? result.value.quotes : []);
      setQuotes(available);
      setMarketStatus(available.length ? '' : 'Prices are unavailable. You can still build the shopping list without them.');
    });
    return () => controller.abort();
  }, [request, host, token]);

  const prices = new Map(quotes.map(quote => [key(quote.name), quote.price]));
  const pricedRows = rows.map(row => ({...row, price: row.price ?? prices.get(key(row.name)) ?? null}));
  const {total, missing} = stashValue(pricedRows);
  const query = key(search);
  const choices = [...new Set([...common, ...quotes.map(quote => quote.name)])]
    .filter(name => !query || key(name).includes(query)).slice(0, query ? 16 : common.length);

  function add(name: string, price: number | null = null) {
    const existing = rows.find(row => key(row.name) === key(name));
    if (existing) {
      if (!Number.isSafeInteger(existing.quantity + 1)) return;
      onChange(rows.map(row => row.id === existing.id ? {...row, quantity: row.quantity + 1, price: price ?? row.price} : row));
    } else {
      onChange([...rows, {id: crypto.randomUUID(), name, quantity: 1, price}]);
    }
    setNotice('');
  }

  function adjust(row: BudgetRow, delta: number) {
    const next = row.quantity + delta;
    if (!Number.isSafeInteger(next)) return;
    onChange(next > 0 ? rows.map(item => item.id === row.id ? {...item, quantity: next} : item) :
      rows.filter(item => item.id !== row.id));
    setNotice('');
  }

  return <section className="catalog">
    <div className="ui-card-head"><div><h2>{title ?? 'Shopping list'}</h2><span className="ui-card-sub">Crafting materials, priced in Divine</span></div>
      <button disabled={marketStatus === LOADING} onClick={() => setRequest(n => n + 1)}><UiIcon name="refresh" size={15}/>Refresh prices</button></div>
    <div className="craft-budget-layout">
      <div>
        <label>Add a consumable<input value={search} placeholder="Find an orb, essence or Omen" onChange={event => setSearch(event.target.value)}/></label>
        <div className="craft-base-grid">{choices.map(name => <button key={name} onClick={() => add(name)} aria-label={'Add ' + name}>
          <ItemIcon id={name} size={34} link={false}/><span><strong>{name}</strong>
            <small className="ui-num">{prices.has(key(name)) ? <>{format(prices.get(key(name))!)} <Div/></> : '＋ Add'}</small></span>
        </button>)}</div>
        {!choices.length && <EmptyState title="Nothing matches" >Try another name, or add your own item below.</EmptyState>}
      </div>
      <article className="catalog-item">
        <h3>Materials <small>· {rows.length}</small></h3>
        {!rows.length && <EmptyState icon="alchemy" title="No materials yet">Pick consumables on the left, or open a list from a ready craft.</EmptyState>}
        {pricedRows.map(row => <div className="budget-material" key={row.id}>
          <ItemIcon id={row.name} size={36}/>
          <div><strong>{row.name}</strong><small className="ui-num">{row.price === null ? 'No price' : <>{format(row.quantity * row.price)} <Div/></>}</small></div>
          <div className="budget-quantity">
            <button aria-label={'Decrease ' + row.name} onClick={() => adjust(row, -1)}>−</button>
            <span>{row.quantity}</span>
            <button aria-label={'Increase ' + row.name} onClick={() => adjust(row, 1)}>+</button>
          </div>
        </div>)}
        {rows.length > 0 && <>
          <div className="ui-stats budget-total">
            <div className="ui-stat"><small>Known cost</small><b>{missing.length === rows.length ? '—' : <>{format(total)} <Div/></>}</b></div>
            {missing.length > 0 && <div className="ui-stat"><small>No price</small><b>{missing.length}</b></div>}
          </div>
          <button className="primary" onClick={() => void navigator.clipboard.writeText(rows.map(row => row.name + ' × ' + row.quantity).join('\n'))
            .then(() => setNotice('List copied')).catch(() => setNotice('Clipboard is unavailable'))}><UiIcon name="copy" size={15}/>Copy list</button>
        </>}
        {(marketStatus || notice) && <p role="status">{notice || marketStatus}</p>}
      </article>
    </div>
    <details className="craft-advanced">
      <summary>Add your own item and price</summary>
      <form className="actions" onSubmit={event => {
        event.preventDefault();
        const value = manualCost.trim() ? Number(manualCost.replace(',', '.')) : null;
        if (!manualName.trim() || (value !== null && (!Number.isFinite(value) || value < 0))) {
          setNotice('Enter a name and a price of zero or more, or leave the price empty.');
          return;
        }
        add(manualName.trim(), value);
        setManualName(''); setManualCost('');
      }}>
        <label>Name<input value={manualName} onChange={event => setManualName(event.target.value)}/></label>
        <label>Price in Divine<input value={manualCost} inputMode="decimal" onChange={event => setManualCost(event.target.value)}/></label>
        <button disabled={!manualName.trim()}>Add</button>
      </form>
    </details>
  </section>;
}
