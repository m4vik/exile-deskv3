import React, {useEffect, useMemo, useState} from 'react';
import {openingLiquidityTrial, investmentDay, investmentDays, projectInvestment, rankInvestments, investmentMinTurnover, type InvestmentQuote, type InvestmentTimeline, type MarketServerStatus} from '../shared/investments';
import {CurrencyIcon, currencyName} from './currencyArt';

const presets = [
  {label: 'Д1 → Д3', buy: 1, sell: 3}, {label: 'Д1 → Д5', buy: 1, sell: 5},
  {label: 'Д2 → Д7', buy: 2, sell: 7}, {label: 'Д1 → Д14', buy: 1, sell: 14},
  {label: 'Д2 → Д30', buy: 2, sell: 30}, {label: 'Д7 → Д45', buy: 7, sell: 45},
];
const watchlist = ['CurrencyRerollRare', 'OmenOnChaosLowestLevelMod', 'OmenOnAnnulRemoveAbyssMod',
  'OmenOnAnnulRemovePrefixes', 'OmenOnAnnulRemoveSuffixes', 'OmenOnAbyssAddSuffixes', 'OmenOnAbyssAddPrefixes'];
const itemCode = (id: string) => id.split('/').at(-1) ?? id;
const format = (value: number, digits = 4) => value.toLocaleString('ru', {maximumFractionDigits: digits});
const growth = (value: number) => (value > 0 ? '+' : '') + format(value * 100, 1) + '%';
const groups = [
  {label: 'Лучшие по истории', icon: 'divine', filter: () => true},
  {label: 'Омэны и Abyss', icon: 'whittling', filter: (id: string) => /omen|abyss|jawbone|preserved rib/i.test(id + currencyName(id))},
  {label: 'Сферы', icon: 'chaos', filter: (id: string) => /orb|whetstone|scrap|jeweller/i.test(currencyName(id))},
  {label: 'Эссенции', icon: 'Greater Essence of Abrasion', filter: (id: string) => /essence/i.test(id + currencyName(id))},
];

const QUOTE_NAME: Record<InvestmentQuote, string> = {exalted: 'Exalted', chaos: 'Chaos', divine: 'Divine'};
const BUDGET_PRESETS: Record<InvestmentQuote, number[]> = {exalted: [25, 100, 500, 2000], chaos: [10, 25, 100, 500], divine: [1, 5, 20, 50]};

export function Investments({host, token, league: activeLeague, demo, onFlip, availableLeagues}: {
  host: string; token: string; league: string; demo: boolean;
  onFlip: (id: string, quote: InvestmentQuote, buy: number, sell: number, period: string, quantity?: number, budget?: number) => void;
  availableLeagues: string[];
}) {
  const [league, onLeague] = useState(activeLeague);
  const [quote, setQuote] = useState<InvestmentQuote>('exalted');
  const [buy, setBuy] = useState(1);
  const [sell, setSell] = useState(5);
  const [group, setGroup] = useState(0);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [other, setOther] = useState<InvestmentTimeline>();
  const [otherStatus, setOtherStatus] = useState<'loading' | 'failed'>();
  const [report, setReport] = useState<InvestmentTimeline>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [budgets, setBudgets] = useState<Record<InvestmentQuote,string>>({exalted: '', chaos: '', divine: ''});
  const [limitVolume, setLimitVolume] = useState(false);
  const otherLeague = league === 'Forbidden Rites' ? 'Runes of Aldur' : league === 'Runes of Aldur' ? 'Forbidden Rites' : '';
  const quoteName = QUOTE_NAME[quote];

  useEffect(() => {
    if (activeLeague && !league) onLeague(activeLeague);
  }, [activeLeague, league]);

  // Background history backfill progress; results are re-read quietly as new days arrive.
  const [status, setStatus] = useState<MarketServerStatus>();
  const [quietRevision, setQuietRevision] = useState(0);
  const historyLoading = !!status && status.history.saved < status.history.total;
  useEffect(() => {
    if (demo) return;
    let live = true;
    let lastSaved = -1;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const response = await fetch(host + '/v1/status', {
          signal: AbortSignal.timeout(5000), headers: token ? {Authorization: 'Bearer ' + token} : {},
        });
        if (!response.ok) return; // older server without /v1/status
        const next = await response.json() as MarketServerStatus;
        if (!live) return;
        setStatus(next);
        if (lastSaved >= 0 && next.history.saved !== lastSaved) setQuietRevision(value => value + 1);
        lastSaved = next.history.saved;
        if (next.history.saved < next.history.total) timer = window.setTimeout(() => void poll(), 20_000);
      } catch {
        if (live) timer = window.setTimeout(() => void poll(), 60_000);
      }
    };
    void poll();
    return () => {live = false; if (timer !== undefined) window.clearTimeout(timer);};
  }, [host, token, demo]);

  useEffect(() => {
    if (!league || demo) return;
    const controller = new AbortController();
    const params = new URLSearchParams({league, quote});
    setBusy(true);
    setError('');
    setReport(undefined);
    void fetch(host + '/v1/investments/timeline?' + params, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      headers: token ? {Authorization: 'Bearer ' + token} : {},
    }).then(async response => {
      if (response.status === 404) throw Error('Этой версии рыночного сервера нужна перезагрузка с обновлённым кодом.');
      if (!response.ok) throw Error('Рыночный сервер · HTTP ' + response.status);
      const data = await response.json() as InvestmentTimeline;
      if (!controller.signal.aborted) setReport(data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        const msg = error instanceof Error ? error.message : String(error);
        setError(
          /failed to fetch|networkerror|load failed/i.test(msg)
            ? 'Локальный сервер рынка не отвечает (проверь, запущен ли он, и нажми «Обновить историю»).'
            : msg,
        );
      }
    }).finally(() => {if (!controller.signal.aborted) setBusy(false);});
    return () => controller.abort();
  }, [host, token, league, demo, quote, revision]);

  useEffect(() => {
    if (!quietRevision || !league || demo) return;
    const controller = new AbortController();
    const load = (name: string) => fetch(host + '/v1/investments/timeline?' + new URLSearchParams({league: name, quote}), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      headers: token ? {Authorization: 'Bearer ' + token} : {},
    }).then(response => response.ok ? response.json() as Promise<InvestmentTimeline> : undefined);
    void load(league).then(data => {if (data && !controller.signal.aborted) setReport(data);}).catch(() => {});
    if (repeat && otherLeague) void load(otherLeague).then(data => {
      if (data && !controller.signal.aborted) {setOther(data); setOtherStatus(undefined);}
    }).catch(() => {});
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quietRevision]);

  useEffect(() => {
    setOther(undefined);
    setOtherStatus(undefined);
    if (!repeat || !otherLeague || demo) return;
    setOtherStatus('loading');
    const controller = new AbortController();
    const params = new URLSearchParams({league: otherLeague, quote});
    void fetch(host + '/v1/investments/timeline?' + params, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      headers: token ? {Authorization: 'Bearer ' + token} : {},
    }).then(async response => {
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const data = await response.json() as InvestmentTimeline;
      if (!controller.signal.aborted) {setOther(data); setOtherStatus(undefined);}
    }).catch(() => {if (!controller.signal.aborted) setOtherStatus('failed');});
    return () => controller.abort();
  }, [host, token, quote, otherLeague, demo, repeat, revision]);

  const ranking = useMemo(() => rankInvestments(report?.rows ?? [], buy, sell, quote), [report, buy, sell, quote]);
  const query = search.trim().toLowerCase();
  const otherRanking = useMemo(() => new Map(rankInvestments(other?.rows ?? [], buy, sell, quote)
    .map(row => [itemCode(row.item), row])), [other, buy, sell, quote]);
  const candidates = ranking.filter(row => groups[group].filter(row.item) && currencyName(row.item).toLowerCase().includes(query));
  const filtered = group === 0 && !query ? candidates.filter(row => row.liquid && row.gain > 0) : candidates;
  const compareLeagues = repeat && !!otherLeague;
  const rankedVisible = compareLeagues ? filtered.filter(row => {
    const reference = otherRanking.get(itemCode(row.item));
    return row.liquid && row.gain > 0 && reference?.liquid && reference.gain > 0;
  }).sort((a,b) => Math.min(b.score, otherRanking.get(itemCode(b.item))!.score) -
    Math.min(a.score, otherRanking.get(itemCode(a.item))!.score)) : filtered;
  const budget = Number(budgets[quote].trim().replace(',', '.'));
  const budgetActive = Number.isFinite(budget) && budget > 0;
  const planFor = (row: Pick<(typeof ranking)[number], 'buy' | 'sell'>) =>
    budgetActive ? projectInvestment(row.buy, row.sell, budget, limitVolume ? 0.01 : 1) : null;
  const visible = budgetActive ? rankedVisible.flatMap(row => {
    const plan = planFor(row);
    const otherRow = compareLeagues ? otherRanking.get(itemCode(row.item)) : undefined;
    const otherPlan = otherRow && planFor(otherRow);
    if (!plan?.quantity || (compareLeagues && !otherPlan?.quantity)) return [];
    return [{row, profit: otherPlan ? Math.min(plan.profit, otherPlan.profit) : plan.profit}];
  }).sort((a,b) => b.profit - a.profit).map(entry => entry.row) : rankedVisible;
  const tracked = watchlist.flatMap(code => {
    const row = report?.rows.find(row => itemCode(row.item) === code);
    return row ? [row] : [];
  });
  const selectedRow = report?.rows.find(row => row.item === selected) ?? visible[0] ?? tracked[0];
  const comparison = selectedRow && ranking.find(row => row.item === selectedRow.item);
  const reference = selectedRow && compareLeagues ? otherRanking.get(itemCode(selectedRow.item)) : undefined;
  const plan = comparison && planFor(comparison);
  const referencePlan = reference && planFor(reference);
  const referencePoints = selectedRow && compareLeagues
    ? other?.rows.find(row => itemCode(row.item) === itemCode(selectedRow.item))?.points : undefined;
  const referenceBuyHours = referencePoints?.find(point => point.day === buy)?.hours ?? 0;
  const referenceSellHours = referencePoints?.find(point => point.day === sell)?.hours ?? 0;
  const pointFor = (day: number) => selectedRow?.points.find(point => point.day === day);
  const coverage = (day: number) => report?.days.find(point => point.day === day)?.hours ?? 0;
  const chartDays = investmentDays.filter(day => day <= Math.max(sell, 7));
  const chartMax = Math.max(0, ...chartDays.map(day => pointFor(day)?.price ?? 0));
  const archive = report?.anchor === 'archive';
  const archiveWindow = (day: number) => report?.start && new Date((report.start + (day - 1) * investmentDay) * 1000)
    .toLocaleString('ru', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});

  return <section className="catalog investment-page">
    <div className="sectionhead">
      <div><h2>{archive ? 'Инвестиции по архиву' : 'Инвестиции на старте'}</h2><small>{league || 'Выбери лигу'}</small></div>
      <button disabled={busy || demo || !league} onClick={() => setRevision(value => value + 1)}>Обновить историю</button>
    </div>
    {demo ? <p>Выбери реальную лигу для сравнения исполненных обменов.</p> : <>
      {[report,other].map(history => {
        if (!history) return null;
        const trial = openingLiquidityTrial(history);
        return trial && <details key={history.league}><summary>{history.league} · проверка лидера оборота первого дня</summary>
          <p>Выбор по обороту Д1 среди предметов с данными за 3 часа и более. Вход по средней цене Д2, выход по средней цене Д7.</p>
          <p>{currencyName(trial.item)} · {trial.gain === null ? "Недостаточно данных" : growth(trial.gain)} · {quoteName}</p>
          <small>Д1 {format(trial.first.price)} · Д2 {trial.buy ? format(trial.buy.price) : "—"} · Д7 {trial.sell ? format(trial.sell.price) : "—"}</small></details>;
      })}
      <div className="investment-controls">
        <div className="actions" aria-label="История стартов лиг">
          {['Forbidden Rites', 'Runes of Aldur', 'Conquerors of Wraeclast'].filter(name => availableLeagues.includes(name)).map(name =>
            <button key={name} type="button" aria-pressed={name === league} onClick={() => {onLeague(name); setSelected('');}}>{name}</button>)}
        </div>
        {!archive && <div className="actions" aria-label="Готовые периоды">{presets.map(preset => <button key={preset.label}
          aria-pressed={preset.buy === buy && preset.sell === sell} onClick={() => {setBuy(preset.buy); setSell(preset.sell);}}>
          {preset.label}
        </button>)}</div>}
        <div className="actions">
          <label>День покупки<select value={buy} onChange={event => {
            const day = Number(event.target.value);
            setBuy(day);
            if (sell <= day) setSell(investmentDays.find(next => next > day)!);
          }}>{investmentDays.slice(0, -1).map(day => <option key={day} value={day}>{archive ? archiveWindow(day) : `День ${day}`}</option>)}</select></label>
          <label>День продажи<select value={sell} onChange={event => setSell(Number(event.target.value))}>
            {investmentDays.filter(day => day > buy).map(day => <option key={day} value={day}>{archive ? archiveWindow(day) : `День ${day}`}</option>)}
          </select></label>
          <div className="actions" aria-label="Валюта расчёта">{(['exalted','chaos','divine'] as const).map(id => <button key={id}
            aria-pressed={quote === id} onClick={() => setQuote(id)}>
            <CurrencyIcon id={id} size={25}/> {QUOTE_NAME[id]}
          </button>)}</div>
        </div>
        {otherLeague && <div className="actions"><button aria-pressed={repeat} onClick={() => {setRepeat(value => !value); setSelected('');}}>Рост в обеих лигах</button>
          {repeat && <small>{league} · {otherLeague}</small>}</div>}
        {report?.start && <small>{report.anchor === 'launch' ? 'От старта лиги' : 'От первой записи в архиве GGG'} · {new Date(report.start * 1000).toLocaleString('ru')}
          {' · '}покрытие Д{buy} {coverage(buy)}/24 ч, Д{sell} {coverage(sell)}/24 ч</small>}
        {archive && <small>Окна начинаются с первой доступной записи. При догрузке более ранних обменов даты окон могут сдвинуться.</small>}
      </div>
      {historyLoading && status && <p role="status" className="investment-history-progress">
        Догружаю историю стартов лиг из архива GGG: {status.history.saved} из {status.history.total} часов
        {' '}({Math.round(status.history.saved / Math.max(1, status.history.total) * 100)}%). Сначала по 3 часа на каждый день,
        потом остальные. Результаты обновятся сами.{status.history.error ? ` Последняя ошибка: ${status.history.error}` : ''}
        <progress max={status.history.total} value={status.history.saved}/>
      </p>}
      {busy && <p role="status">Загружаю историю Currency Exchange…</p>}
      {error && <p role="alert">{error}</p>}
      {report && <>
        <div className="investment-budget">
          <label>Бюджет в {quoteName}<input inputMode="decimal" value={budgets[quote]} placeholder="Без бюджета"
            onChange={event => {setBudgets(values => ({...values, [quote]: event.target.value})); setSelected('');}}/></label>
          <div className="actions" aria-label="Пресеты бюджета">
            {BUDGET_PRESETS[quote].map(value =>
              <button key={value} type="button" aria-pressed={budget === value} onClick={() => {
                setBudgets(values => ({...values, [quote]: budget === value ? '' : String(value)})); setSelected('');
              }}>{format(value)} {quoteName}</button>)}
          </div>
          <label className="investment-budget-limit"><input type="checkbox" checked={limitVolume} disabled={!budgetActive}
            onChange={event => {setLimitVolume(event.target.checked); setSelected('');}}/> До 1% наблюдаемого объёма</label>
          {budgets[quote].trim() && !budgetActive && <small role="status">Укажи положительный бюджет.</small>}
        </div>
        {!!tracked.length && <div className="investment-watch actions" aria-label="Предметы для наблюдения">
          {tracked.map(row => {
            const result = ranking.find(entry => entry.item === row.item);
            return <button key={row.item} aria-pressed={row.item === selectedRow?.item} onClick={() => setSelected(row.item)}>
              <CurrencyIcon id={row.item} size={27}/><span>{currencyName(row.item)}</span>
              <small className={result && result.gain >= 0 ? 'delta-pos' : 'muted'}>{result ? growth(result.gain) : '—'}</small>
            </button>;
          })}
        </div>}
        <div className="investment-layout">
          <div>
            <div className="actions">{groups.map((item, index) => <button key={item.label} aria-pressed={index === group} onClick={() => {setGroup(index); setSelected('');}}>
              <CurrencyIcon id={item.icon} size={23}/> {item.label}
            </button>)}</div>
            <input aria-label="Найти инвестицию" placeholder="Например, Chaos Orb" value={search} onChange={event => {setSearch(event.target.value); setSelected('');}}/>
            <div className="investment-ranking">
              {visible.slice(0, 20).map(row => {
                const projection = planFor(row);
                return <button key={row.item} aria-pressed={row.item === selectedRow?.item} onClick={() => setSelected(row.item)}>
                <CurrencyIcon id={row.item} size={33}/><span><strong>{currencyName(row.item)}</strong>
                  <small>{format(row.buy.price)} → {format(row.sell.price)} {quoteName}</small></span>
                <span className={row.gain >= 0 ? 'delta-pos' : 'delta-neg'}>
                  <strong>{projection ? `${projection.profit > 0 ? '+' : ''}${format(projection.profit)} ${quoteName}` : growth(row.gain)}</strong>
                  {projection && <small>{growth(row.gain)}</small>}
                </span>
              </button>;})}
              {!visible.length && <p>{coverage(buy) < 3 || coverage(sell) < 3 ?
                'Пока мало сделок в выбранных окнах. Архив пополняется при работе рыночного сервера.' :
                compareLeagues && !other ? otherStatus === 'loading' ? 'Загружаю вторую лигу…' : 'Данные второй лиги пока недоступны.' : budgetActive && rankedVisible.length ?
                  'Нет целых предметов в рамках бюджета и лимита объёма.' : 'Нет подходящих позиций с достаточным оборотом в выбранном периоде.'}</p>}
            </div>
            {budgetActive && <small>Порядок по расчётной прибыли{compareLeagues && ' по более слабому результату двух лиг'}.</small>}
            <small>В топе положительная динамика с оборотом от {investmentMinTurnover[quote]} {quoteName} в обоих окнах и минимум тремя часами торгов предметом в каждом.</small>
          </div>
          {selectedRow && <article className="catalog-item investment-detail">
            <div className="instil-summary"><CurrencyIcon id={selectedRow.item} size={55}/><div>
              <h3>{currencyName(selectedRow.item)}</h3>
              <small>{comparison ? growth(comparison.gain) + ' · Д' + buy + ' → Д' + sell : 'Не хватает прямых обменов для сравнения'}</small>
            </div></div>
            <div className="investment-chart" aria-label={'Цены по дням в ' + quoteName}>
              {chartDays.map(day => {
                const point = pointFor(day);
                return <div key={day} className={day === buy || day === sell ? 'investment-checkpoint' : ''}>
                  <span title={archive ? archiveWindow(day) || undefined : undefined}>Д{day}</span><div className="investment-bar">
                    {point && <i style={{width: Math.max(1, point.price / chartMax * 100) + '%'}}/>}
                  </div><strong>{point ? format(point.price) : '—'}</strong>
                  <small>{point ? point.hours + ' ч · ' + format(point.turnover,1) + ' ' + quoteName : '—'}</small>
                </div>;
              })}
            </div>
            <small>Цена за 1 в {quoteName} · взвешена по объёму прямых обменов. Часы справа показывают покрытие.</small>
            {compareLeagues && <p>{otherLeague} · {reference ? <><strong>{growth(reference.gain)}</strong> за тот же период</> :
              other ? `мало обменов · Д${buy} ${referenceBuyHours} ч / Д${sell} ${referenceSellHours} ч` :
                otherStatus === 'failed' ? 'история недоступна' : 'загрузка истории'}</p>}
            {comparison && <p>Оборот Д{buy} / Д{sell} · {format(comparison.buy.turnover,1)} / {format(comparison.sell.turnover,1)} {quoteName}</p>}
            {plan && <div className="investment-budget-result">
              {plan.quantity ? <>
                <strong>{format(plan.quantity, 0)} шт. · {plan.profit > 0 ? '+' : ''}{format(plan.profit)} {quoteName}</strong>
                <small>Вложение {format(plan.spent)} → возврат {format(plan.proceeds)} {quoteName}</small>
                <small>Доля в обменах Д{buy} / Д{sell} · {format(plan.buyShare * 100, 2)}% / {format(plan.sellShare * 100, 2)}%</small>
                {referencePlan && <small>{otherLeague} · расчёт на {format(referencePlan.quantity, 0)} шт. · {referencePlan.profit > 0 ? '+' : ''}{format(referencePlan.profit)} {quoteName}</small>}
                <small>{plan.limitedByVolume ? 'Размер ограничен наблюдаемым объёмом. ' : ''}Расчёт по историческим средним ценам без расходов сделки.</small>
              </> : <strong>Бюджета или лимита объёма не хватает на одну штуку.</strong>}
            </div>}
            {comparison && <button disabled={league !== activeLeague || (!!plan && !plan.quantity)} title={league !== activeLeague ? "Расчёт сделки доступен в выбранной лиге приложения" : undefined} onClick={() => onFlip(selectedRow.item, quote,
              comparison.buy.price, comparison.sell.price,
              `${league} · ${archive ? `${archiveWindow(buy)} → ${archiveWindow(sell)}` : `Д${buy} → Д${sell}`} · Исторические цены`,
              plan?.quantity, budgetActive ? budget : undefined)}>Посчитать сценарий во флипе →</button>}
          </article>}
        </div>
      </>}
    </>}
  </section>;
}
