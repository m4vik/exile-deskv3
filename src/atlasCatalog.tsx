import React, {useEffect, useState} from 'react';
import {buildAtlasSearch, searchLimit, type SearchCondition} from '../shared/searchQuery';
import {encodeTradeQuery, withTradePrice, type TradePriceCurrency} from '../shared/tradeQuery';
import {unfiledRegex} from '../shared/regexLibrary';
import {CurrencyIcon} from './currencyArt';
import {call, read} from './native';
import catalog from './poe2Catalog.json';
import {affixFor, modeLabels, modTheme, themeOrder} from './regexData';
import {SearchBuilder} from './searchBuilder';
import {VendorBuilder} from './vendorBuilder';
import './atlasCatalog.css';

// Match the minimum, higher digits at the first differing position, or any longer number.
export function minimumRoll(value:number) {
  const digits=String(value);
  const variants=[digits];
  for(let i=0;i<digits.length;i++) {
    const next=Number(digits[i])+1;
    if(next>9) continue;
    variants.push(digits.slice(0,i)+(next===9?'9':'['+next+'-9]')+'[0-9]'.repeat(digits.length-i-1));
  }
  variants.push('[1-9][0-9]{'+digits.length+',}');
  return '('+variants.join('|')+')';
}

type Mod = {text: string; regex: string; tags: string[]; tradeId?: string};
const categories = {tablets: 'Таблетки', waystones: 'Карты', relics: 'Реликвии'} as const;
type Category = keyof typeof categories;
type Kind = Category | 'custom' | 'vendor';
const kinds: {id: Kind; label: string; hint: string; icon: string}[] = [
  {id: 'vendor', label: 'Торговцы', hint: 'Шмот под билд', icon: 'gold'},
  {id: 'waystones', label: 'Карты', hint: 'Отсеять опасные моды', icon: 'waystone'},
  {id: 'tablets', label: 'Таблетки', hint: 'Лут и механики атласа', icon: 'Ritual Tablet'},
  {id: 'relics', label: 'Реликвии', hint: 'Испытание Сехем', icon: 'chaos'},
  {id: 'custom', label: 'Свой текст', hint: 'Любые фразы и гемы', icon: 'alchemy'},
];
const tabletTags: Record<string, string> = {
  'Abyss Tablet': 'abyss', 'Breach Tablet': 'breach', 'Delirium Tablet': 'delirium',
  'Expedition Tablet': 'expedition', 'Irradiated Tablet': 'irradiated',
  'Overseer Tablet': 'map_boss', 'Ritual Tablet': 'ritual', 'Temple Tablet': 'incursion',
};
const modes = ['required', 'any', 'exclude'] as const;
type Roll = {id: string; label: string; pattern: (value: number) => string};
const rolls: Record<Category, Roll[]> = {
  waystones: [
    {id: 'rarity', label: 'Редкость предметов', pattern: value => 'item rarity: [ +]*' + minimumRoll(value) + '%'},
    {id: 'pack', label: 'Размер групп', pattern: value => 'pack size: [ +]*' + minimumRoll(value) + '%'},
    {id: 'drop', label: 'Шанс вейстоунов', pattern: value => 'drop chance: [ +]*' + minimumRoll(value) + '%'},
  ],
  tablets: [{id: 'rarity', label: 'Редкость предметов', pattern: value => '^' + minimumRoll(value) + '% increased rarity of items found'}],
  relics: [],
};
const quickStarts: Record<Category, {label: string; pattern: RegExp; mode: SearchCondition}[]> = {
  waystones: [
    {label: 'Без проклятий', pattern: /periodically Cursed/i, mode: 'exclude'},
    {label: 'Без доп. урона хаосом', pattern: /Monsters deal .*Extra Chaos/i, mode: 'exclude'},
    {label: 'Без −макс. сопротивлений', pattern: /maximum Player Resistances/i, mode: 'exclude'},
  ],
  tablets: [
    {label: 'Дроп вейстоунов', pattern: /Quantity of Waystones found in Map/i, mode: 'required'},
    {label: 'Редкость предметов', pattern: /Rarity\] of Items found in Map/i, mode: 'required'},
    {label: 'Фарм · любой из трёх', pattern: /Rarity\] of Items found in Map|Pack Size in Map|Quantity of Waystones found in Map/i, mode: 'any'},
  ],
  relics: [],
};

export function ItemArt({name, size = 40}: {name: string; size?: number}) {
  return <CurrencyIcon id={name} size={size}/>;
}

function Step({n, title, hint, children}: {n: number; title: string; hint?: string; children: React.ReactNode}) {
  return <div className="rx-step">
    <div className="rx-step-head"><span className="rx-step-n">{n}</span><h3>{title}</h3>{hint && <small>{hint}</small>}</div>
    {children}
  </div>;
}

function ModRow({mod, group, mode, onToggle}: {mod: Mod; group: Category; mode?: SearchCondition; onToggle: (mode: SearchCondition) => void}) {
  const affix = affixFor(group, mod.text);
  return <div className="rx-mod" data-mode={mode ?? ''}>
    <div className="rx-mod-text">
      <span>{mod.text.replace(/[[\]]/g, '')}</span>
      {affix && <div className="rx-mod-meta">
        <span className="rx-badge" data-side={affix.side}>{affix.side === 'Prefix' ? 'Префикс' : 'Суффикс'}</span>
        {affix.name && <small>{affix.name}</small>}
        {affix.perks.map(perk => <span key={perk} className="rx-perk">{perk}</span>)}
      </div>}
    </div>
    <div className="rx-mode-seg" role="group" aria-label={'Условие: ' + mod.text}>
      {modes.map(item => <button key={item} type="button" data-mode={item} title={modeLabels[item].long}
        aria-label={modeLabels[item].long + ': ' + mod.text} aria-pressed={mode === item}
        onClick={() => onToggle(item)}>{modeLabels[item].short}</button>)}
    </div>
  </div>;
}

export function AtlasCatalog({onUse, initial = 'tablets', leagueOverride}: {
  onUse?: (query: string, category?: string, title?: string) => void; initial?: Kind; leagueOverride?: string;
}) {
  const [kind, setKind] = useState<Kind>(initial);
  const category: Category = kind === 'custom' || kind === 'vendor' ? 'tablets' : kind;
  const [tablet, setTablet] = useState(catalog.tabletBases[0]);
  const [rollValues,setRollValues] = useState<Record<string,string>>({});
  const [tier, setTier] = useState(onUse ? 0 : 15);
  const [side,setSide]=useState('');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Partial<Record<string, SearchCondition>>>({});
  const [tabletScope, setTabletScope] = useState(false);
  const [league, setLeague] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [priceCurrency, setPriceCurrency] = useState<TradePriceCurrency>('exalted');
  const [priceLimits, setPriceLimits] = useState<Record<TradePriceCurrency, string>>({exalted: '', chaos: '', divine: ''});
  useEffect(() => {void read('league', 'Standard').then(setLeague).catch(e => setMessage(String(e)));}, []);
  const mods: Mod[] = catalog[category].filter(mod => category !== 'tablets' ||
    mod.tags.includes('default') || mod.tags.includes(tabletTags[tablet]));
  const active = mods.flatMap(mod => {
    const mode = selected[mod.text];
    return mode ? [{...mod, mode}] : [];
  });
  const basePattern = category === 'waystones' && tier ? 'tier ' + tier + '\\)' :
    category === 'tablets' && tabletScope ? '^' + tablet.toLowerCase() + '$' : undefined;
  const {query: modQuery, tradeReady, stats} = buildAtlasSearch(active, basePattern);
  const rollRows = onUse ? rolls[category] : [];
  const invalidRoll = rollRows.some(roll => rollValues[roll.id] && !/^[1-9][0-9]{0,2}$/.test(rollValues[roll.id]));
  const rollQueries = rollRows.flatMap(roll => rollValues[roll.id] ? ['"' + roll.pattern(Number(rollValues[roll.id])) + '"'] : []);
  const gameQuery = invalidRoll ? '' : [modQuery, ...rollQueries].filter(Boolean).join(' ');
  const overLimit = gameQuery.length > searchLimit;
  const needle = filter.trim().toLowerCase();
  const visibleMods = mods.filter(mod => (!side || affixFor(category,mod.text)?.side===side) && [mod.text, ...mod.tags, modTheme(category,mod.text,mod.tags), category === "tablets" ? tablet : ""].join(" ").toLowerCase().includes(needle));
  const sections = themeOrder.map(theme => ({theme, rows: visibleMods.filter(mod => modTheme(category, mod.text, mod.tags) === theme)}))
    .filter(section => section.rows.length);
  const base = category === 'waystones' ? 'Waystone (Tier ' + tier + ')' : tablet;
  const tradeLeague = leagueOverride || league;
  const priceText = priceLimits[priceCurrency];
  const priceAmount = Number(priceText.trim().replace(',', '.'));
  const validPrice = !priceText.trim() || (/^\d+(?:[.,]\d+)?$/.test(priceText.trim()) && Number.isFinite(priceAmount) && priceAmount > 0);
  const setPriceText = (value: string) => setPriceLimits(previous => ({...previous, [priceCurrency]: value}));
  const tradeQuery = {
    status: {option: 'securable'},
    type: base,
    stats,
    ...(category === 'waystones' ? {filters: {map_filters: {filters: {map_tier: {min: tier, max: tier}}}}} : {}),
  };
  const dirty = active.length > 0 || Object.values(rollValues).some(Boolean) || !!side || !!filter;

  function applyPreset(pattern: RegExp, mode: SearchCondition) {
    setFilter('');
    setMessage('');
    setSelected(previous => {
      const next = {...previous};
      for (const {text} of mods) if (!next[text] && pattern.test(text)) next[text] = mode;
      return next;
    });
  }

  function toggleCondition(text: string, mode: SearchCondition) {
    setMessage('');
    setSelected(previous => ({...previous, [text]: previous[text] === mode ? undefined : mode}));
  }

  function reset() {setSide('');setRollValues({});setSelected({}); setFilter(''); setMessage('');}
  function suggestedTitle() {
    const subject = category === 'waystones' ? (tier ? 'Карты T' + tier : 'Карты') : category === 'tablets' ? tablet : 'Реликвии';
    const wanted = active.filter(mod => mod.mode !== 'exclude').length;
    const avoided = active.filter(mod => mod.mode === 'exclude').length;
    return [subject, wanted && wanted + ' нужн.', avoided && 'без ' + avoided].filter(Boolean).join(' · ');
  }
  async function open(query: object, copy = false) {
    if (!validPrice) return;
    setPending(true);
    setMessage('');
    try {
      const request = withTradePrice(query, priceCurrency, priceText.trim() ? priceAmount : undefined);
      const url = await encodeTradeQuery(tradeLeague, request);
      await call('trade_link', {url, open: !copy});
      if (copy) {await navigator.clipboard.writeText(url); setMessage('Ссылка на поиск скопирована');}
    } catch (error) {setMessage(String(error));}
    finally {setPending(false);}
  }

  const typeTiles = onUse ? kinds : kinds.filter(item => item.id !== 'custom' && item.id !== 'vendor');
  return <section className="catalog rx-builder">
    <div className="rx-intro">
      <div>
        <h2>{onUse ? 'Собрать regex' : 'Gamble · атлас'}</h2>
        <p>{onUse ? 'Выбери, что ищешь, и отметь моды — строка для поиска в игре соберётся сама.'
          : 'Отметь моды, и поиск на Trade откроется с этими фильтрами.'}</p>
      </div>
      <small>Префиксы и суффиксы: PoE2DB</small>
    </div>

    <Step n={1} title="Что ищем">
      <div className="rx-type-grid" role="group" aria-label="Тип предмета">
        {typeTiles.map(item => <button key={item.id} type="button" aria-pressed={kind === item.id}
          onClick={() => {if (kind !== item.id) {setKind(item.id); reset();}}}>
          <CurrencyIcon id={item.icon} size={34}/><strong>{item.label}</strong><small>{item.hint}</small>
        </button>)}
      </div>
    </Step>

    {kind === 'vendor' && onUse ? <VendorBuilder onUse={(query, title) => onUse(query, 'Вендоры', title)}/> :
     kind === 'custom' && onUse ? <SearchBuilder onUse={query => onUse(query, unfiledRegex)}/> : <>
    {category === 'tablets' && <Step n={2} title="Тип таблетки" hint="Общие моды есть на всех таблетках, а моды механики — только на своём типе">
      <div className="rx-tablet-row" role="group" aria-label="Тип таблетки">{catalog.tabletBases.map(name =>
        <button key={name} type="button" aria-pressed={tablet === name} onClick={() => {
          if (tablet !== name) {setTablet(name); reset();}
        }}><ItemArt name={name} size={30}/>{name.replace(' Tablet', '')}</button>)}</div>
      <label className="atlas-base-scope">
        <input type="checkbox" checked={tabletScope} onChange={event => setTabletScope(event.target.checked)}/> Подсвечивать только {tablet}, остальные таблетки игнорировать
      </label>
    </Step>}
    {category === 'waystones' && <Step n={2} title="Тир карты" hint={onUse ? 'Можно не указывать — тогда подойдёт любой тир' : undefined}>
      <div className="rx-tier-row" role="group" aria-label="Тир карты">
        {onUse && <button type="button" aria-pressed={tier === 0} onClick={() => setTier(0)}>Любой</button>}
        {Array.from({length:16},(_,i)=><button type="button" key={i} aria-pressed={tier === i + 1} onClick={() => setTier(i + 1)}>{i+1}</button>)}
      </div>
      {!onUse && catalog.presets.some(preset => preset.query.type === base) && <details>
        <summary>Готовые поиски Trade для T{tier}</summary>
        <div className="catalog-grid">{catalog.presets.filter(preset => preset.query.type === base).map(preset =>
          <button key={preset.title} disabled={pending || !tradeLeague || !validPrice} onClick={() => void open(preset.query)}><ItemArt name={base}/>{preset.title} ↗</button>)}</div>
      </details>}
    </Step>}

    {rollRows.length > 0 && <Step n={category === 'relics' ? 2 : 3} title="Минимальные значения" hint="Впиши число — regex найдёт его и всё, что выше">
      <div className="rx-roll-row">{rollRows.map(roll => {
        const value = rollValues[roll.id] ?? '';
        const bad = !!value && !/^[1-9][0-9]{0,2}$/.test(value);
        return <label key={roll.id}>{roll.label}
          <span className="rx-roll-input"><input type="text" inputMode="numeric" placeholder="любая" value={value} aria-invalid={bad}
            onChange={event => setRollValues(previous => ({...previous, [roll.id]: event.target.value.trim()}))}/><span>%</span></span>
          {bad && <small role="alert">Целое число от 1 до 999</small>}
        </label>;
      })}</div>
    </Step>}

    <Step n={category === 'relics' ? 2 : rollRows.length ? 4 : 3} title="Моды">
      <div className="rx-mod-toolbar">
        <input aria-label="Поиск модов" placeholder="Английское название, мод или механика" value={filter} onChange={event => setFilter(event.target.value)}/>
        {category !== 'relics' && <div className="segmented" role="group" aria-label="Тип модификатора">{[['','Все'],['Prefix','Префиксы'],['Suffix','Суффиксы']].map(([value,label]) =>
          <button key={value} type="button" className="seg" aria-pressed={side===value} onClick={()=>setSide(value)}>{label}</button>)}</div>}
      </div>
      {quickStarts[category].length > 0 && <div className="rx-quick">
        <small>Быстрый старт:</small>
        {quickStarts[category].map(item => <button key={item.label} type="button" onClick={() => applyPreset(item.pattern, item.mode)}>{item.label}</button>)}
      </div>}
      <p className="rx-legend">
        <span data-mode="required">Нужен</span> — обязательно на предмете ·{' '}
        <span data-mode="any">Любой</span> — хватит одного из отмеченных ·{' '}
        <span data-mode="exclude">Без</span> — предмет с этим модом не подсветится
      </p>
      {sections.map(({theme, rows}) => <div key={theme} className="rx-mod-group">
        <h4>{theme === 'mechanic' ? 'Только на ' + tablet : theme}<small>{rows.length}</small></h4>
        {rows.map(mod => <ModRow key={mod.text} mod={mod} group={category} mode={selected[mod.text]} onToggle={mode => toggleCondition(mod.text, mode)}/>)}
      </div>)}
      {!visibleMods.length && <p className="rx-empty">Ничего не найдено. Попробуй другое слово или сбрось фильтр «Префиксы/Суффиксы».</p>}
    </Step>

    <div className="rx-result" aria-live="polite">
      {dirty && <div className="rx-chosen" aria-label="Выбранные моды">
        {active.map(mod => <button key={mod.text} type="button" data-mode={mod.mode} onClick={() => toggleCondition(mod.text, mod.mode)}
          aria-label={'Убрать условие: ' + mod.text}><b>{modeLabels[mod.mode].short}</b><i title={mod.text.replace(/[[\]]/g, '')}>{mod.text.replace(/[[\]]/g, '')}</i><span aria-hidden="true">×</span></button>)}
        <button type="button" className="rx-reset" onClick={reset}>Сбросить всё</button>
      </div>}
      <div className="rx-result-main">
        <code className={gameQuery ? '' : 'rx-placeholder'}>{gameQuery || 'Отметь моды — здесь появится строка'}</code>
        <span className={overLimit ? 'rx-count over' : 'rx-count'}>{gameQuery.length}/{searchLimit}</span>
        <button type="button" disabled={!gameQuery || overLimit}
          onClick={() => void navigator.clipboard.writeText(gameQuery).then(() => setMessage('Скопировано — вставь в поиск в игре (Ctrl+F)')).catch(e => setMessage(String(e)))}>Копировать</button>
        {onUse && <button type="button" className="primary" disabled={!gameQuery || overLimit}
          onClick={() => onUse(gameQuery, categories[category], suggestedTitle())}>Сохранить в мои regex</button>}
        {!onUse && category !== 'relics' && <button type="button" className="primary" disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery)}>Trade ↗</button>}
      </div>
      {!onUse && category !== 'relics' && <div className="atlas-trade-budget">
        <label>Цена на Trade до<input inputMode="decimal" value={priceText} placeholder="Без лимита"
          aria-invalid={!validPrice} onChange={event => setPriceText(event.target.value)}/></label>
        <div className="segmented" aria-label="Валюта цены на Trade">
          {(['exalted', 'chaos', 'divine'] as const).map(currency => <button key={currency} type="button" className="seg"
            aria-pressed={currency === priceCurrency} onClick={() => setPriceCurrency(currency)}>
            <ItemArt name={currency} size={19}/>{currency === 'exalted' ? 'Exalted' : currency === 'chaos' ? 'Chaos' : 'Divine'}
          </button>)}
        </div>
        <div className="actions" aria-label="Быстрые лимиты цены">
          {(priceCurrency === 'exalted' ? [5, 10, 25, 100] : priceCurrency === 'chaos' ? [1, 5, 10, 25] : [1, 2, 5, 10]).map(amount =>
            <button type="button" key={amount} aria-pressed={priceAmount === amount} onClick={() => setPriceText(priceAmount === amount ? '' : String(amount))}>{amount}</button>)}
        </div>
        <button type="button" disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery, true)}>Копировать ссылку</button>
        {!validPrice && <small role="status" className="delta-neg">Укажи положительную цену или оставь поле пустым.</small>}
      </div>}
      {overLimit && <small className="atlas-limit-over" role="status">Игра принимает до {searchLimit} символов — убери {gameQuery.length - searchLimit}.</small>}
      {!onUse && category !== 'relics' && active.length > 0 && !tradeReady && <small>Часть выбранных модов не найдена в каталоге Trade.</small>}
      {message && <small role="status">{message}</small>}
    </div>
    </>}
  </section>;
}
