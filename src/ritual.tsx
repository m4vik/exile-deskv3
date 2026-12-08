import React, {useEffect, useState} from 'react';
import {bestRitualPlan, type RitualReward} from '../shared/ritual';
import {EmptyState, Help, ItemIcon} from './ui/components';
import {UiIcon} from './ui/icons';

const Div = () => <ItemIcon id="divine" size={14} link={false}/>;
import {loadMaterialMarket} from './materialMarket';

const normalize = (s: string) => s.trim().toLowerCase();
const format = (n: number) => n.toLocaleString('en', {maximumFractionDigits: 6});

const QUICK_RITUAL_ITEMS: Array<{name: string; icon: string; tribute: number; quantity: number; demoPrice: number}> = [
  {name: 'Omen of Whittling', icon: 'whittling', tribute: 4200, quantity: 1, demoPrice: 4.8},
  {name: 'Divine Orb', icon: 'divine', tribute: 2800, quantity: 1, demoPrice: 1},
  {name: "Perfect Jeweller's Orb", icon: 'perfect-jeweller', tribute: 3600, quantity: 1, demoPrice: 3.45},
  {name: 'Orb of Annulment', icon: 'annul', tribute: 1900, quantity: 2, demoPrice: 0.29},
  {name: 'Exalted Orb', icon: 'exalted', tribute: 950, quantity: 10, demoPrice: 0.0085},
  {name: 'Chaos Orb', icon: 'chaos', tribute: 1100, quantity: 5, demoPrice: 0.037},
  {name: 'Orb of Chance', icon: 'chance', tribute: 1450, quantity: 3, demoPrice: 0.15},
  {name: 'Vaal Orb', icon: 'vaal', tribute: 800, quantity: 6, demoPrice: 0.024},
];

export function Ritual({host, token}: {host: string; token: string}) {
  const [items, setItems] = useState<Array<{id: string; name: string; tribute: number | null; quantity: number; price: number | null}>>([]);
  const [raw, setRaw] = useState('');
  const [budget, setBudget] = useState('');
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof loadMaterialMarket>>>();
  const [request, setRequest] = useState(1);
  const [demo, setDemo] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<{rewards: RitualReward[]; plan: ReturnType<typeof bestRitualPlan>; market: boolean}>();

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setSnapshot(undefined);
    setResult(undefined);
    setMessage('Loading prices…');
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    void Promise.allSettled((['Ritual', 'Currency'] as const).map(category => loadMaterialMarket(host, token, category, signal))).then(results => {
      if (controller.signal.aborted) return;
      const loaded = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      if (!loaded.length) {setMessage('Prices unavailable. You can open an example calculation.'); return;}
      setSnapshot({quotes: loaded.flatMap(data => data.quotes), source: loaded[0].source});
      setMessage('');
    });
    return () => controller.abort();
  }, [host, token, request]);

  function addQuickItem(preset: (typeof QUICK_RITUAL_ITEMS)[number]) {
    const next = [...items, {
      id: crypto.randomUUID(), name: preset.name, tribute: demo ? preset.tribute : null,
      quantity: demo ? preset.quantity : 1, price: demo ? preset.demoPrice : null,
    }];
    setItems(next);
    setResult(undefined);
    setMessage('');
  }

  function showExample() {
    setDemo(true);
    setBudget('5000');
    setItems(QUICK_RITUAL_ITEMS.slice(0, 5).map(preset => ({
      id: crypto.randomUUID(), name: preset.name, tribute: preset.tribute, quantity: preset.quantity, price: preset.demoPrice,
    })));
    setResult(undefined);
    setMessage('');
  }

  const marketPrices = new Map(snapshot?.quotes.map(quote => [normalize(quote.name), quote.price]));
  const priceOf = (item: {name: string; price: number | null}) => item.price ?? marketPrices.get(normalize(item.name)) ?? null;

  function calculateFromVisual(sourceItems = items, budgetStr = budget) {
    setMessage('');
    setResult(undefined);
    const budgetNum = Number(budgetStr);
    if (!Number.isSafeInteger(budgetNum) || budgetNum <= 0) {
      setMessage('Enter your available Tribute.');
      return;
    }
    if (!sourceItems.length && raw.trim()) {
      calculateFromRaw();
      return;
    }
    if (!sourceItems.length) {
      setMessage('Click the reward icons above to add altar offers.');
      return;
    }
    if (sourceItems.some(item => item.tribute === null)) {
      setMessage('Enter the Tribute on every offer.');
      return;
    }
    const rewards: RitualReward[] = sourceItems.map(item => ({
      name: item.name,
      tribute: item.tribute!,
      quantity: item.quantity,
      price: priceOf(item),
    }));
    setResult({rewards, plan: bestRitualPlan(rewards, budgetNum), market: !!snapshot});
  }

  function calculateFromRaw() {
    setMessage('');
    setResult(undefined);
    const normalize = (s: string) => s.trim().toLowerCase();
    const quotes = new Map(snapshot?.quotes.map(q => [normalize(q.name), q.price]));
    let market = false;
    try {
      const rewards = raw.split(/\r?\n/).flatMap((line, index) => {
        if (!line.trim()) return [];
        const [name, tributeText, quantityText, priceText, ...rest] = line.split('|').map(s => s.trim());
        const tribute = Number(tributeText);
        const quantity = quantityText ? Number(quantityText) : 1;
        const estimate = quotes.get(normalize(name));
        const price = priceText ? Number(priceText.replace(',', '.')) : estimate ?? null;
        if (
          !name ||
          !tributeText ||
          rest.length ||
          !Number.isSafeInteger(tribute) ||
          tribute < 0 ||
          !Number.isSafeInteger(quantity) ||
          quantity < 1 ||
          (price !== null && (!Number.isFinite(price * quantity) || price < 0))
        ) {
          throw Error('Check the name, Tribute, quantity and price on line ' + (index + 1) + '.');
        }
        if (!priceText && estimate !== undefined) market = true;
        return [{name, tribute, quantity, price}];
      });
      if (!budget.trim() || !rewards.length) throw Error('Enter your available Tribute and add rewards.');
      if (!Number.isFinite(rewards.reduce((sum, r) => sum + (r.price ?? 0) * r.quantity, 0))) {
        throw Error('The price total is too large.');
      }
      setResult({rewards, plan: bestRitualPlan(rewards, Number(budget)), market});
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section>
      <div className="ui-card-head">
        <div>
          <h2 className="ui-row">Altar planner<Help>Add the offers you see on the Ritual altar with their Tribute cost. Prices come from poe.ninja (you can type your own). The planner picks the set with the highest total value you can afford.</Help></h2>
          <span className="ui-card-sub">
            {snapshot ? <>poe.ninja · {snapshot.source.league} · {new Date(snapshot.source.received).toLocaleString('en')}{snapshot.source.stale ? ' · archived snapshot' : ''}</> : 'Pick the best altar offers for your Tribute'}
          </span>
        </div>
        <div className="ui-row">
          {!items.length && <button type="button" className="ghost" onClick={showExample}>Show an example</button>}
          <button type="button" onClick={() => setRequest(n => n + 1)}><UiIcon name="refresh" size={15}/>Refresh prices</button>
        </div>
      </div>

      <ol className="ui-steps steps-3">
        <li className={'ui-step' + (!budget.trim() ? ' ui-step-live' : '')}><span className="ui-step-num">1</span><b>Your Tribute</b><small>Pick or type what you have</small></li>
        <li className={'ui-step' + (budget.trim() && !items.length ? ' ui-step-live' : '')}><span className="ui-step-num">2</span><b>Add offers</b><small>Click what the altar shows</small></li>
        <li className={'ui-step' + (items.length && !result ? ' ui-step-live' : '')}><span className="ui-step-num">3</span><b>Find the best</b><small>Take the ✓ offers</small></li>
      </ol>

      {demo && <p className="ui-notice ui-notice-info" role="status">Example altar: Tribute values and prices are made up.</p>}

      {/* Tribute Budget Presets */}
      <div className="flip-preset-panel">
        <div className="flip-preset-row">
          <span className="ui-label" style={{margin: 0}}>Your Tribute</span>
          <div className="ui-segmented">
            {['2000', '3500', '5000', '7500', '10000'].map(val => (
              <button
                key={val}
                type="button"
                aria-pressed={budget === val}
                onClick={() => {
                  setBudget(val);
                  setResult(undefined);
                }}
              >
                {Number(val).toLocaleString('en')}
              </button>
            ))}
          </div>
          <input
            aria-label="Available Tribute"
            inputMode="numeric"
            placeholder="Other"
            style={{maxWidth: 130}}
            value={budget}
            onChange={e => {
              setBudget(e.target.value);
              setResult(undefined);
            }}
          />
        </div>
      </div>

      {/* Visual Quick-Add Grid */}
      <h3>Add an offer</h3>
      <div className="ritual-quick-grid">
        {QUICK_RITUAL_ITEMS.map(preset => (
          <button
            key={preset.name}
            type="button"
            className="ritual-quick-btn"
            onClick={() => addQuickItem(preset)}
          >
            <ItemIcon id={preset.icon} size={30} link={false}/>
            <span>
              <strong>{preset.name}</strong>
              <small className="ui-num">{marketPrices.has(normalize(preset.name)) ? <>{format(marketPrices.get(normalize(preset.name))!)} <Div/></> : '＋ Add'}</small>
            </span>
          </button>
        ))}
      </div>

      {items.length > 0 && (
        <div className="ritual-basket">
          <div className="sectionhead">
            <h3>Altar offers <span className="ui-badge">{items.length}</span></h3>
            <button type="button" className="danger" onClick={() => {setItems([]); setResult(undefined); setDemo(false);}}>
              Clear
            </button>
          </div>
          <table className="item-differences">
            <thead>
              <tr>
                <th>Reward</th>
                <th>Tribute</th>
                <th>Qty</th>
                <th>Each <Div/></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id}>
                  <td>
                    <ItemIcon id={item.name} size={24} label/>
                  </td>
                  <td>
                    <input
                      aria-label={`Tribute for ${item.name}`}
                      type="number"
                      min="0"
                      style={{maxWidth: 110}}
                      value={item.tribute ?? ''}
                      placeholder="From altar"
                      onChange={e => {
                        const val = e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value) || 0));
                        setItems(prev => prev.map((r, i) => (i === idx ? {...r, tribute: val} : r)));
                        setResult(undefined);
                      }}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Quantity of ${item.name}`}
                      type="number"
                      min="1"
                      style={{maxWidth: 80}}
                      value={item.quantity}
                      onChange={e => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        setItems(prev => prev.map((r, i) => (i === idx ? {...r, quantity: val} : r)));
                        setResult(undefined);
                      }}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Divine price for ${item.name}`}
                      type="number"
                      step="any"
                      min="0"
                      style={{maxWidth: 100}}
                      value={item.price ?? ''}
                      placeholder={priceOf(item) === null ? '—' : format(priceOf(item)!)}
                      onChange={e => {
                        const val = e.target.value === '' ? null : Number(e.target.value);
                        setItems(prev => prev.map((r, i) => (i === idx ? {...r, price: val} : r)));
                        setResult(undefined);
                      }}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="ghost ui-icon-btn"
                      aria-label={`Remove ${item.name}`}
                      title="Remove"
                      onClick={() => {
                        setItems(prev => prev.filter((_, i) => i !== idx));
                        setResult(undefined);
                      }}
                    >
                      <UiIcon name="close" size={15}/>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="actions">
        <button type="button" className="primary" onClick={() => calculateFromVisual()}>
          Find the best purchases
        </button>
      </div>

      {message && <p className="ui-notice ui-notice-warning" role="status">{message}</p>}
      {!items.length && !result && <EmptyState icon="whittling" title="No offers yet">Click the offers your altar shows above.</EmptyState>}

      {result && (
        <div className="flip-result-dashboard">
          <div className="ui-stats">
            <div className="ui-stat"><small>Total value</small><b className="ui-up">{format(result.plan.value)} <Div/></b></div>
            <div className="ui-stat"><small>Tribute spent</small><b>{format(result.plan.tribute)} <small>/ {Number(budget).toLocaleString('en')}</small></b></div>
            <div className="ui-stat"><small>Offers to take</small><b>{result.plan.indices.length} <small>of {result.rewards.length}</small></b></div>
          </div>

          <table className="item-differences">
            <thead>
              <tr>
                <th>Reward</th>
                <th>Tribute</th>
                <th>Value <Div/></th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {result.rewards.map((reward, index) => {
                const picked = result.plan.indices.includes(index);
                return (
                  <tr key={index}>
                    <td>
                      <ItemIcon id={reward.name} size={24} label count={reward.quantity > 1 ? reward.quantity : undefined}/>
                    </td>
                    <td className="mono">{format(reward.tribute)}</td>
                    <td className="mono">
                      {reward.price === null ? 'No estimate' : format(reward.price * reward.quantity)}
                    </td>
                    <td>{picked ? <span className="ui-badge ui-badge-positive">✓ Take</span> : <span className="ui-badge">Skip</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <details style={{marginTop: 14}}>
        <summary>Paste a list instead</summary>
        <label>
          Reward list
          <small>One per line: name | Tribute | quantity | price in Divine</small>
          <textarea
            rows={5}
            placeholder="Omen of Whittling | 4000 | 1"
            value={raw}
            onChange={e => {
              setRaw(e.target.value);
              setResult(undefined);
            }}
          />
        </label>
        <button type="button" onClick={calculateFromRaw}>
          Calculate from text
        </button>
      </details>
    </section>
  );
}
