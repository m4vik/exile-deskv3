import React, {useEffect, useState} from 'react';
import {CurrencyIcon, currencyName, currencyShortName} from './currencyArt';
import {read, write} from './native';
import {comparableFlipAmount, type FlipCurrency} from '../shared/market';

export type FlipInputs = {
  pair: string;
  reverse: boolean;
  mode: string;
  values: string[];
  budget: string;
  conversion: string | null;
  origin?: string;
};

export type FlipScenario = {
  inputs: FlipInputs;
  item: string;
  buyCurrency: string;
  sellCurrency: string;
  capital: number;
  profit: number;
  roi: number;
  profitPerGold: number | null;
  filled: number | null;
  cashAfterSale: number | null;
  quantity: number;
  overBudget: boolean;
};

type SavedScenario = FlipScenario & {id: string; updated: number};
const capacity = 3;
const number = (value: number) => value.toLocaleString('ru', {maximumFractionDigits: 4});

export function FlipComparison({storageKey, current, quote, chaosQuote = null, onLoad}: {
  storageKey: string;
  current: FlipScenario | null;
  quote: {rate: number; hour: number} | null;
  /** Exalted per Chaos. */
  chaosQuote?: {rate: number; hour: number} | null;
  onLoad: (input: FlipInputs) => void;
}) {
  const [scenarios, setScenarios] = useState<SavedScenario[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [basis, setBasis] = useState<FlipCurrency | 'native'>('native');
  useEffect(() => {
    let active = true;
    void read<SavedScenario[]>(storageKey, []).then(items => {
      if (active) setScenarios(items.slice(0, capacity));
    }).catch(() => {if (active) setError('Не удалось открыть сохранённые сценарии.');});
    return () => {active = false;};
  }, [storageKey]);

  async function save(next: SavedScenario[]) {
    setSaving(true);
    setError('');
    try {
      await write(storageKey, next);
      setScenarios(next);
    } catch {
      setError('Не удалось сохранить сценарии.');
    } finally {
      setSaving(false);
    }
  }

  const duplicate = current && scenarios?.some(scenario => JSON.stringify(scenario.inputs) === JSON.stringify(current.inputs));
  const amount = (value: number | null, source: string, signed = false) => {
    if (value === null) return '—';
    const converted = basis === 'native' ? value : comparableFlipAmount(value, source, basis, {divine: quote?.rate, chaos: chaosQuote?.rate});
    if (converted === null) return <small>{number(value)} {currencyShortName(source)} · без пересчёта</small>;
    return `${signed && converted > 0 ? '+' : ''}${number(converted)} ${currencyShortName(basis === 'native' ? source : basis)}`;
  };
  return <section className="flip-comparison" aria-label="Сравнение флипов">
    <div className="sectionhead">
      <div><h3>Сравнение флипов</h3><small>{scenarios?.length ?? 0}/{capacity} сценария</small></div>
      <button type="button" disabled={!current || !scenarios || saving || scenarios.length === capacity || !!duplicate}
        onClick={() => current && scenarios && void save([...scenarios, {...current, id: crypto.randomUUID(), updated: Date.now()}])}>
        Добавить к сравнению
      </button>
    </div>
    {!!scenarios?.length && <>
      <div className="flip-comparison-controls">
        <div className="segmented" aria-label="Валюта сравнения">
          {(['native', 'Exalted Orb', 'Chaos Orb', 'Divine Orb'] as const).map(item => <button key={item} type="button"
            className="seg" aria-pressed={basis === item} onClick={() => setBasis(item)}>
            {item === 'native' ? 'Исходная валюта' : <><CurrencyIcon id={item} size={19}/>{currencyShortName(item)}</>}
          </button>)}
        </div>
        {basis !== 'native' && <small>{[
          quote ? `1 Divine = ${number(quote.rate)} Exalted` : 'Курс Exalted / Divine пока недоступен',
          chaosQuote ? `1 Chaos = ${number(chaosQuote.rate)} Exalted` : 'Курс Chaos пока недоступен',
          quote ? new Date(quote.hour * 1000).toLocaleString('ru', {dateStyle: 'short', timeStyle: 'short'}) : '',
        ].filter(Boolean).join(' · ')}</small>}
      </div>
      <div className="flip-comparison-grid">
      {scenarios.map(scenario => <article key={scenario.id} className="flip-scenario">
        <div className="flip-scenario-item"><CurrencyIcon id={scenario.item} size={38}/><div>
          <strong>{currencyName(scenario.item)} ×{number(scenario.quantity)}</strong>
          <small>{scenario.inputs.origin ?? new Date(scenario.updated).toLocaleString('ru', {dateStyle: 'short', timeStyle: 'short'})}</small>
        </div></div>
        <dl>
          <dt>Вложение</dt><dd>{amount(scenario.capital, scenario.buyCurrency)}</dd>
          <dt>Прибыль за всю партию</dt><dd className={scenario.profit >= 0 ? 'delta-pos' : 'delta-neg'}>
            {amount(scenario.profit, scenario.sellCurrency, true)}
          </dd>
          <dt>ROI</dt><dd>{number(scenario.roi * 100)}%</dd>
          <dt>За 10 000 золота на закупку</dt><dd>{amount(scenario.profitPerGold, scenario.sellCurrency)}</dd>
          <dt>Спрос</dt><dd>{scenario.filled === null ? 'Не указан' : `${scenario.filled}/${scenario.quantity} шт.`}</dd>
          {scenario.filled !== null && <>
            <dt>Прибыль проданной части</dt><dd>{amount(scenario.profit * (scenario.filled / scenario.quantity), scenario.sellCurrency, true)}</dd>
            <dt>Баланс после закупки и продажи</dt><dd>{amount(scenario.cashAfterSale, scenario.sellCurrency, true)}</dd>
          </>}
        </dl>
        {scenario.overBudget && <small className="delta-neg">Выше лимита закупки</small>}
        <div className="actions">
          <button type="button" onClick={() => onLoad(scenario.inputs)}>На верстак</button>
          <button type="button" aria-label={'Убрать сценарий ' + currencyName(scenario.item)} disabled={saving}
            onClick={() => void save(scenarios.filter(item => item.id !== scenario.id))}>Убрать</button>
        </div>
      </article>)}
    </div></>}
    {error && <small role="alert" className="delta-neg">{error}</small>}
  </section>;
}
