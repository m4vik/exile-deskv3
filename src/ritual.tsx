import React, {useEffect, useState} from 'react';
import {bestRitualPlan, type RitualReward} from '../shared/ritual';
import {CurrencyIcon} from './currencyArt';
import {loadMaterialMarket} from './materialMarket';

const normalize = (s: string) => s.trim().toLowerCase();
const format = (n: number) => n.toLocaleString('ru', {maximumFractionDigits: 6});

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
    setMessage('Загрузка цен…');
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    void Promise.allSettled((['Ritual', 'Currency'] as const).map(category => loadMaterialMarket(host, token, category, signal))).then(results => {
      if (controller.signal.aborted) return;
      const loaded = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      if (!loaded.length) {setMessage('Цены недоступны. Можно открыть пример расчёта.'); return;}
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
      setMessage('Укажи доступный Tribute.');
      return;
    }
    if (!sourceItems.length && raw.trim()) {
      calculateFromRaw();
      return;
    }
    if (!sourceItems.length) {
      setMessage('Нажми на иконки наград выше, чтобы добавить лоты алтаря.');
      return;
    }
    if (sourceItems.some(item => item.tribute === null)) {
      setMessage('Укажи Tribute на карточке каждого лота.');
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
          throw Error('Проверь название, Tribute, количество и цену в строке ' + (index + 1) + '.');
        }
        if (!priceText && estimate !== undefined) market = true;
        return [{name, tribute, quantity, price}];
      });
      if (!budget.trim() || !rewards.length) throw Error('Укажи доступный Tribute и добавь награды.');
      if (!Number.isFinite(rewards.reduce((sum, r) => sum + (r.price ?? 0) * r.quantity, 0))) {
        throw Error('Сумма цен слишком велика.');
      }
      setResult({rewards, plan: bestRitualPlan(rewards, Number(budget)), market});
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section>
      <div className="sectionhead">
        <div>
          <h2>Алтарь Ritual · подбор покупок</h2>
          <small>Выбери награды с алтаря и укажи их Tribute. Расчёт подберёт лоты с наибольшей суммарной оценкой.</small>
        </div>
        <button type="button" onClick={() => setRequest(n => n + 1)}>
          Обновить цены poe.ninja
        </button>
      </div>

      {!items.length && <div className="actions"><button type="button" onClick={showExample}>Показать пример алтаря</button></div>}
      {demo && <p role="status">Пример · значения Tribute и цены условные.</p>}
      {snapshot && (
        <small className="muted">
          poe.ninja · {snapshot.source.league} · {new Date(snapshot.source.received).toLocaleString('ru')}
          {snapshot.source.stale ? ' · архивная сводка' : ''}
        </small>
      )}

      {/* Tribute Budget Presets */}
      <div className="flip-preset-panel">
        <div className="flip-preset-row">
          <span className="flip-preset-label">Доступный Tribute</span>
          <div className="segmented" style={{margin: 0}}>
            {['2000', '3500', '5000', '7500', '10000'].map(val => (
              <button
                key={val}
                type="button"
                className={`seg ${budget === val ? 'on' : ''}`}
                onClick={() => {
                  setBudget(val);
                  setResult(undefined);
                }}
              >
                {Number(val).toLocaleString('ru')}
              </button>
            ))}
          </div>
          <input
            aria-label="Доступный Tribute"
            inputMode="numeric"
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
      <h3>Добавить лот с алтаря</h3>
      <div className="ritual-quick-grid">
        {QUICK_RITUAL_ITEMS.map(preset => (
          <button
            key={preset.name}
            type="button"
            className="ritual-quick-btn"
            onClick={() => addQuickItem(preset)}
          >
            <CurrencyIcon id={preset.icon} size={30} />
            <span>
              <strong>{preset.name}</strong>
              <small className="mono">{marketPrices.has(normalize(preset.name)) ? format(marketPrices.get(normalize(preset.name))!) + ' Divine' : '＋ Добавить лот'}</small>
            </span>
          </button>
        ))}
      </div>

      {items.length > 0 && (
        <div className="ritual-basket">
          <div className="sectionhead">
            <h3>Лоты на алтаре ({items.length})</h3>
            <button type="button" onClick={() => {setItems([]); setResult(undefined); setDemo(false);}}>
              Очистить
            </button>
          </div>
          <table className="item-differences">
            <thead>
              <tr>
                <th>Награда</th>
                <th>Tribute</th>
                <th>Кол-во</th>
                <th>Цена / шт., Div</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id}>
                  <td>
                    <span className="currency-pair">
                      <CurrencyIcon id={item.name} size={22} />
                      <span>{item.name}</span>
                    </span>
                  </td>
                  <td>
                    <input
                      aria-label={`Tribute для ${item.name}`}
                      type="number"
                      min="0"
                      style={{maxWidth: 110}}
                      value={item.tribute ?? ''}
                      placeholder="С алтаря"
                      onChange={e => {
                        const val = e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value) || 0));
                        setItems(prev => prev.map((r, i) => (i === idx ? {...r, tribute: val} : r)));
                        setResult(undefined);
                      }}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Количество ${item.name}`}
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
                      aria-label={`Цена Divine для ${item.name}`}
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
                      aria-label={`Удалить ${item.name}`}
                      onClick={() => {
                        setItems(prev => prev.filter((_, i) => i !== idx));
                        setResult(undefined);
                      }}
                    >
                      ×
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
          Подобрать лучшие покупки
        </button>
      </div>

      {message && <p role="status">{message}</p>}

      {result && (
        <div className="flip-result-dashboard">
          <div className="market-results">
            <div className="res-good">
              <small>Итоговая ценность</small>
              <strong className="mono">{format(result.plan.value)} Divine</strong>
            </div>
            <div>
              <small>Потрачено Tribute</small>
              <strong className="mono">
                {format(result.plan.tribute)} / {Number(budget).toLocaleString('ru')}
              </strong>
            </div>
            <div>
              <small>Взять лотов</small>
              <strong className="mono">
                {result.plan.indices.length} из {result.rewards.length}
              </strong>
            </div>
          </div>

          <table className="item-differences">
            <thead>
              <tr>
                <th>Награда</th>
                <th>Tribute</th>
                <th>Стоимость, Divine</th>
                <th>Решение</th>
              </tr>
            </thead>
            <tbody>
              {result.rewards.map((reward, index) => {
                const picked = result.plan.indices.includes(index);
                return (
                  <tr key={index}>
                    <td>
                      <span className="currency-pair">
                        <CurrencyIcon id={reward.name} size={22} />
                        <strong>{reward.name} × {reward.quantity}</strong>
                      </span>
                    </td>
                    <td className="mono">{format(reward.tribute)}</td>
                    <td className="mono">
                      {reward.price === null ? 'Нет оценки' : format(reward.price * reward.quantity)}
                    </td>
                    <td className={picked ? 'delta-pos' : 'muted'}>{picked ? '✓ Забрать' : 'Пропустить'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <details style={{marginTop: 14}}>
        <summary>Текстовый ввод списком (для копирования)</summary>
        <p>Формат строки: «имя | Tribute за лот | количество | цена в Divine».</p>
        <label>
          Список наград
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
          Рассчитать из текста
        </button>
      </details>
    </section>
  );
}
