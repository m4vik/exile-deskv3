import {useEffect, useMemo, useState, type ReactNode} from 'react';
import builtIn from './farmStrategies.json';
import {CurrencyIcon} from './currencyArt';
import {read, write} from './native';
import {
  EMPTY_FARM_STORE,
  FARM_MECHANICS,
  budgetLabelRu,
  farmCategory,
  farmDifficulty,
  farmOverview,
  farmProfit,
  farmTier,
  filterFarmStrategies,
  highlightFarmText,
  normalizeFarmBudget,
  normalizeFarmStore,
  parseFarmContent,
  removeCustomFarm,
  removeFarmCategory,
  upsertCustomFarm,
  type CustomFarm,
  type CustomFarmStore,
  type FarmBudget,
  type FarmStrategyEntry,
} from '../shared/farmFilter';
import './farm.css';

const STORE_KEY = 'farm-custom';
type Farm = FarmStrategyEntry & {id?: string; custom?: true; tier?: string; difficulty?: number};
const keyOf = (farm: Farm) => (farm.custom ? 'custom:' + farm.id : 'built:' + farm.name);

const MECHANIC_ART: Record<string, {icon: string; tone: string; label: string}> = {
  Abyss: {icon: 'Abyss Tablet', tone: '#86d6a4', label: 'Abyss'},
  Delirium: {icon: 'Delirium Tablet', tone: '#cfc6e8', label: 'Delirium'},
  Breach: {icon: 'Breach Tablet', tone: '#c99af2', label: 'Breach'},
  Ritual: {icon: 'Ritual Tablet', tone: '#f0907e', label: 'Ritual'},
  Expedition: {icon: 'Expedition Tablet', tone: '#e8bd72', label: 'Expedition'},
  Tablets: {icon: 'Waystone (Tier 15)', tone: '#8fc0ef', label: 'Tablets'},
};
const artOf = (category: string) => MECHANIC_ART[category] ?? {icon: 'waystone', tone: 'var(--mint)', label: category};

// ---------- small visual pieces ----------

function Rich({text}: {text: string}) {
  return <>{highlightFarmText(text).map((token, i) =>
    token.tone ? <span key={i} className={'fm-hl fm-hl-' + token.tone}>{token.text}</span> : <span key={i}>{token.text}</span>)}</>;
}

function Pips({value, max = 5, label, kind}: {value: number; max?: number; label: string; kind: 'budget' | 'difficulty'}) {
  return <span className={'fm-pips fm-pips-' + kind} role="img" aria-label={`${label}: ${value} из ${max}`} title={`${label}: ${value} из ${max}`}>
    {Array.from({length: max}, (_, i) => <i key={i} className={i < value ? 'on' : ''}/>)}
  </span>;
}

const BUDGET_LEVEL = {low: 1, medium: 3, high: 5} as const;

function TierBadge({tier}: {tier?: string}) {
  if (!tier) return null;
  return <span className={'fm-tier fm-tier-' + tier.toLowerCase()} title={`${tier} Tier`}>{tier}</span>;
}

/** Inline glyphs for guide sections that have no matching game item art. */
function Glyph({name}: {name: 'compass' | 'play' | 'warn' | 'target' | 'list' | 'spark'}) {
  const paths: Record<typeof name, ReactNode> = {
    compass: <><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></>,
    play: <><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/></>,
    warn: <><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17h.01"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/></>,
    list: <><path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/></>,
    spark: <path d="M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>,
  };
  return <svg className="fm-glyph" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function SectionIcon({title, category}: {title: string; category: string}) {
  const t = title.toLowerCase();
  if (/warn|mistake|skip|downside|avoid|risk/.test(t)) return <Glyph name="warn"/>;
  if (/tablet/.test(t)) return <CurrencyIcon id={artOf(category).icon} fallbackId="Abyss Tablet" size={20}/>;
  if (/waystone|map|corrupt|tier 16/.test(t)) return <CurrencyIcon id="Waystone (Tier 15)" size={20}/>;
  if (/profit|value|trade|loot|reward|market|sell|outcome|drops/.test(t)) return <CurrencyIcon id="divine" size={20}/>;
  if (/atlas|master|node|tree|jado|doryani/.test(t)) return <Glyph name="compass"/>;
  if (/how to|run|process|method|pathing|start|order|step/.test(t)) return <Glyph name="play"/>;
  if (/goal|target|requirement|rule/.test(t)) return <Glyph name="target"/>;
  if (/summary|note|tip|advice|idea/.test(t)) return <Glyph name="spark"/>;
  return <Glyph name="list"/>;
}

function Blocks({content}: {content: string}) {
  return <>{parseFarmContent(content).map((block, i) => {
    if (block.kind === 'list') return <ul key={i} className="fm-list">{block.items.map((item, j) => <li key={j}><Rich text={item}/></li>)}</ul>;
    if (block.kind === 'text') return <p key={i} className="fm-text"><Rich text={block.text}/></p>;
    return <div key={i} className="fm-table-wrap"><table className="fm-table">
      {block.rows.length > 0 && <thead><tr>{block.head.map((cell, j) => <th key={j}>{cell}</th>)}</tr></thead>}
      <tbody>{(block.rows.length ? block.rows : [block.head]).map((row, j) =>
        <tr key={j}>{row.map((cell, k) => k === 0 ? <th key={k} scope="row">{cell}</th> : <td key={k}><Rich text={cell}/></td>)}</tr>)}</tbody>
    </table></div>;
  })}</>;
}

// ---------- list card ----------

function FarmCard({farm, active, onSelect}: {farm: Farm; active: boolean; onSelect: () => void}) {
  const category = farmCategory(farm);
  const difficulty = farmDifficulty(farm);
  const profit = farmProfit(farm);
  const budget = normalizeFarmBudget(farm.investment);
  return <button type="button" className={'fm-card' + (active ? ' on' : '')} aria-pressed={active} onClick={onSelect}
    style={{'--fm-tone': artOf(category).tone} as React.CSSProperties}>
    <CurrencyIcon id={artOf(category).icon} fallbackId="waystone" size={34} className="fm-card-icon"/>
    <span className="fm-card-body">
      <span className="fm-card-title"><strong>{farm.name}</strong><TierBadge tier={farmTier(farm)}/>{farm.custom && <span className="fm-own">мой</span>}</span>
      <span className="fm-card-meta">
        <span title={`Бюджет: ${budgetLabelRu(budget)}`}><span className="fm-meta-label">Бюджет</span><Pips value={BUDGET_LEVEL[budget]} label="Бюджет" kind="budget"/></span>
        {difficulty && <span><span className="fm-meta-label">Сложность</span><Pips value={difficulty} label="Сложность" kind="difficulty"/></span>}
      </span>
      {profit && <span className="fm-card-profit"><CurrencyIcon id="divine" size={14}/>{profit}</span>}
    </span>
  </button>;
}

// ---------- detail ----------

const LEAD = /^(core idea|main goal|суть|цель)$/i;

function FarmDetail({farm, onEdit, onDelete}: {farm: Farm; onEdit?: () => void; onDelete?: () => void}) {
  const category = farmCategory(farm);
  const art = artOf(category);
  const stats = farmOverview(farm).filter(stat => !/^(tier|difficulty|investment)$/i.test(stat.label));
  const difficulty = farmDifficulty(farm);
  const budget = normalizeFarmBudget(farm.investment);
  const profit = farmProfit(farm);
  const lead = farm.sections.filter(part => LEAD.test(part.title));
  const rest = farm.sections.filter(part => !LEAD.test(part.title) && !/overview/i.test(part.title));
  const [confirming, setConfirming] = useState(false);

  return <article className="fm-detail" style={{'--fm-tone': art.tone} as React.CSSProperties}>
    <header className="fm-hero">
      <CurrencyIcon id={art.icon} fallbackId="waystone" size={56} className="fm-hero-icon"/>
      <div className="fm-hero-text">
        <span className="fm-kicker">{art.label}{farm.custom ? ' · свой фарм' : ''}</span>
        <h2>{farm.name} <TierBadge tier={farmTier(farm)}/></h2>
        <div className="fm-hero-facts">
          <span><span className="fm-meta-label">Бюджет</span><Pips value={BUDGET_LEVEL[budget]} label="Бюджет" kind="budget"/>
            <b className={'fm-budget-' + budget}>{farm.investment && !/[✦✧]/.test(farm.investment) && !/^(low|medium|high)$/i.test(farm.investment) ? farm.investment : budgetLabelRu(budget)}</b></span>
          {difficulty && <span><span className="fm-meta-label">Сложность</span><Pips value={difficulty} label="Сложность" kind="difficulty"/></span>}
          {profit && <span className="fm-hero-profit"><CurrencyIcon id="divine" size={16}/><span><Rich text={profit}/></span></span>}
        </div>
      </div>
      <div className="fm-hero-actions">
        {farm.atlas && <a className="link-btn" target="_blank" rel="noreferrer" href={farm.atlas}><Glyph name="compass"/>Атлас</a>}
        {farm.video && <a className="link-btn" target="_blank" rel="noreferrer" href={farm.video}><Glyph name="play"/>Видео</a>}
        {onEdit && <button type="button" onClick={onEdit}>Изменить</button>}
        {onDelete && (confirming
          ? <span className="fm-confirm">Удалить?<button type="button" className="fm-danger" onClick={onDelete}>Да</button><button type="button" onClick={() => setConfirming(false)}>Нет</button></span>
          : <button type="button" onClick={() => setConfirming(true)}>Удалить</button>)}
      </div>
    </header>

    {stats.length > 0 && <dl className="fm-stats">
      {stats.map(stat => <div key={stat.label} className="fm-stat"><dt>{stat.label}</dt><dd><Rich text={stat.value}/></dd></div>)}
    </dl>}

    {lead.length > 0 && <div className="fm-lead">
      {lead.map(part => <div key={part.title}><h3>{/goal|цель/i.test(part.title) ? "Цель" : "Суть"}</h3><Blocks content={part.content}/></div>)}
    </div>}

    {rest.length > 0 && <div className="fm-sections">
      {rest.map((part, i) => {
        const warn = /warn|mistake|skip|downside|avoid|risk/i.test(part.title);
        return <section key={i} className={'fm-section' + (warn ? ' fm-section-warn' : '')}>
          <h3><SectionIcon title={part.title} category={category}/>{part.title}</h3>
          <Blocks content={part.content}/>
        </section>;
      })}
    </div>}

    {!farm.custom && <small className="fm-source">Патч {farm.patch} · проверено {farm.verifiedAt}{farm.source ? <> · <a target="_blank" rel="noreferrer" href={farm.source}>источник</a></> : null} · доход и затраты по условиям исходного гайда</small>}
  </article>;
}

// ---------- editor ----------

type Draft = {
  id?: string; name: string; category: string; newCategory: string; investment: string; tier: string; difficulty: string;
  atlas: string; video: string; stats: {label: string; value: string}[]; sections: {title: string; content: string}[];
};

const blankDraft = (category: string): Draft => ({
  name: '', category, newCategory: '', investment: 'Medium', tier: '', difficulty: '', atlas: '', video: '',
  stats: [{label: 'Atlas Master', value: ''}, {label: 'Waystone', value: ''}, {label: 'Доход', value: ''}],
  sections: [{title: 'Суть', content: ''}, {title: 'Как бегать', content: ''}],
});

const draftOf = (farm: CustomFarm): Draft => ({
  id: farm.id, name: farm.name, category: farm.category, newCategory: '', investment: farm.investment ?? 'Medium',
  tier: farm.tier ?? '', difficulty: farm.difficulty ? String(farm.difficulty) : '', atlas: farm.atlas ?? '', video: farm.video ?? '',
  stats: farm.stats?.length ? farm.stats : [{label: '', value: ''}],
  sections: farm.sections.length ? farm.sections : [{title: 'Суть', content: ''}],
});

const NEW_CATEGORY = '__new__';

function FarmEditor({initial, categories, onSave, onCancel}: {
  initial: Draft; categories: string[]; onSave: (farm: CustomFarm) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const set = (patch: Partial<Draft>) => setDraft(current => ({...current, ...patch}));
  const category = draft.category === NEW_CATEGORY ? draft.newCategory.trim() : draft.category;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return setError('Дай фарму название.');
    if (!category) return setError('Выбери категорию или впиши новую.');
    onSave({
      id: draft.id ?? 'farm-' + Date.now().toString(36),
      custom: true,
      name: draft.name.trim(),
      category,
      investment: draft.investment,
      tier: draft.tier || undefined,
      difficulty: draft.difficulty ? Number(draft.difficulty) : undefined,
      atlas: draft.atlas.trim() || null,
      video: draft.video.trim() || null,
      stats: draft.stats,
      sections: draft.sections,
      verifiedAt: new Date().toISOString().slice(0, 10),
    });
  }

  return <form className="fm-editor" onSubmit={submit} onKeyDown={e => {if (e.key === 'Escape') onCancel();}}>
    <header><h2>{draft.id ? 'Изменить фарм' : 'Новый фарм'}</h2><small>Сохраняется только у тебя, рядом со встроенными стратегиями</small></header>
    <div className="fm-form-grid">
      <label className="fm-span-2">Название<input autoFocus value={draft.name} placeholder="Например: T16 Breach + Ritual" onChange={e => set({name: e.target.value})}/></label>
      <label>Категория
        <select value={draft.category} onChange={e => set({category: e.target.value})}>
          {categories.map(item => <option key={item} value={item}>{item}</option>)}
          <option value={NEW_CATEGORY}>+ Новая категория…</option>
        </select>
      </label>
      {draft.category === NEW_CATEGORY && <label>Новая категория<input value={draft.newCategory} placeholder="Например: Боссы" onChange={e => set({newCategory: e.target.value})}/></label>}
      <label>Бюджет
        <select value={draft.investment} onChange={e => set({investment: e.target.value})}>
          <option value="Low">Низкий</option><option value="Medium">Средний</option><option value="High">Высокий</option>
        </select>
      </label>
      <label>Тир
        <select value={draft.tier} onChange={e => set({tier: e.target.value})}>
          <option value="">—</option>{['S', 'A', 'B', 'C'].map(t => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label>Сложность
        <select value={draft.difficulty} onChange={e => set({difficulty: e.target.value})}>
          <option value="">—</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{'★'.repeat(n) + '☆'.repeat(5 - n)}</option>)}
        </select>
      </label>
      <label>Атлас (ссылка)<input type="url" value={draft.atlas} placeholder="https://maxroll.gg/poe2/atlas-tree/…" onChange={e => set({atlas: e.target.value})}/></label>
      <label>Видео (ссылка)<input type="url" value={draft.video} placeholder="https://www.youtube.com/…" onChange={e => set({video: e.target.value})}/></label>
    </div>

    <fieldset className="fm-fieldset">
      <legend>Ключевые цифры</legend>
      {draft.stats.map((stat, i) => <div className="fm-row" key={i}>
        <input aria-label="Параметр" placeholder="Параметр" value={stat.label} onChange={e => set({stats: draft.stats.map((s, j) => j === i ? {...s, label: e.target.value} : s)})}/>
        <input aria-label="Значение" placeholder="Значение, например 20 Div/hour" value={stat.value} onChange={e => set({stats: draft.stats.map((s, j) => j === i ? {...s, value: e.target.value} : s)})}/>
        <button type="button" aria-label="Убрать строку" onClick={() => set({stats: draft.stats.filter((_, j) => j !== i)})}>×</button>
      </div>)}
      <button type="button" onClick={() => set({stats: [...draft.stats, {label: '', value: ''}]})}>+ Строка</button>
    </fieldset>

    <fieldset className="fm-fieldset">
      <legend>Разделы</legend>
      <small className="muted">Строки с «- » станут списком, строки вида «| Tablet | Mods |» — таблицей.</small>
      {draft.sections.map((part, i) => <div className="fm-section-edit" key={i}>
        <div className="fm-row">
          <input aria-label="Заголовок раздела" placeholder="Заголовок, например Tablet setup" value={part.title} onChange={e => set({sections: draft.sections.map((s, j) => j === i ? {...s, title: e.target.value} : s)})}/>
          <button type="button" aria-label="Убрать раздел" onClick={() => set({sections: draft.sections.filter((_, j) => j !== i)})}>×</button>
        </div>
        <textarea rows={4} aria-label="Текст раздела" value={part.content} onChange={e => set({sections: draft.sections.map((s, j) => j === i ? {...s, content: e.target.value} : s)})}/>
      </div>)}
      <button type="button" onClick={() => set({sections: [...draft.sections, {title: '', content: ''}]})}>+ Раздел</button>
    </fieldset>

    {error && <p role="alert">{error}</p>}
    <div className="actions"><button className="primary">Сохранить</button><button type="button" onClick={onCancel}>Отмена</button></div>
  </form>;
}

// ---------- page ----------

export function FarmStrategies() {
  const [store, setStore] = useState<CustomFarmStore>(EMPTY_FARM_STORE);
  const [mechanic, setMechanic] = useState('All');
  const [budget, setBudget] = useState<FarmBudget>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('built:' + (builtIn[0]?.name ?? ''));
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    read<unknown>(STORE_KEY, EMPTY_FARM_STORE).then(raw => {if (live) setStore(normalizeFarmStore(raw));}).catch(e => setError(String(e)));
    return () => {live = false;};
  }, []);

  async function persist(next: CustomFarmStore) {
    setStore(next);
    try {
      await write(STORE_KEY, next);
    } catch (e) {
      setError('Не удалось сохранить: ' + String(e));
    }
  }

  const all: Farm[] = useMemo(() => [...(builtIn as Farm[]), ...store.farms], [store]);
  const mechanicNames = FARM_MECHANICS.filter(item => item !== 'All') as string[];
  const categories = useMemo(() => [...mechanicNames, ...store.categories.filter(item => !mechanicNames.some(m => m.toLowerCase() === item.toLowerCase()))], [store]);
  // A farm touching several mechanics shows under each chip; the list groups it under its main one.
  const counts = useMemo(() => new Map(categories.map(name =>
    [name, filterFarmStrategies(all, {mechanic: name, budget: 'all', query: ''}).length] as const)), [all, categories]);
  const filtered = useMemo(() => filterFarmStrategies(all, {mechanic, budget, query}), [all, mechanic, budget, query]);
  const groups = useMemo(() => mechanic !== 'All' ? [{name: mechanic, farms: filtered}]
    : categories.map(name => ({name, farms: filtered.filter(farm => farmCategory(farm).toLowerCase() === name.toLowerCase())}))
      .filter(group => group.farms.length), [categories, filtered, mechanic]);
  const farm = filtered.find(item => keyOf(item) === selected) ?? filtered[0] ?? null;
  const customCategories = store.categories.filter(item => !mechanicNames.includes(item));

  function save(next: CustomFarm) {
    void persist(upsertCustomFarm(store, next));
    setSelected('custom:' + next.id);
    setEditing(null);
    if (mechanic !== 'All' && mechanic.toLowerCase() !== next.category.toLowerCase()) setMechanic('All');
  }

  return <section className="fm-page">
    <div className="fm-head">
      <div>
        <h2>Фарм-стратегии</h2>
        <small>PoE 2 · патч {builtIn[0]?.patch ?? '0.5.5'} · {builtIn.length} встроенных{store.farms.length ? ` · ${store.farms.length} своих` : ''}</small>
      </div>
      <button type="button" className="primary" onClick={() => setEditing(blankDraft(mechanic !== 'All' ? mechanic : customCategories[0] ?? 'Мои фармы'))}>+ Свой фарм</button>
    </div>

    <div className="fm-toolbar" role="region" aria-label="Фильтры фарм-стратегий">
      <div className="fm-chips" role="group" aria-label="Категория">
        <button type="button" className={'fm-chip' + (mechanic === 'All' ? ' on' : '')} aria-pressed={mechanic === 'All'} onClick={() => setMechanic('All')}>
          Все <span className="fm-count">{all.length}</span>
        </button>
        {categories.map(name => {
          const own = customCategories.includes(name);
          return <span key={name} className="fm-chip-wrap">
            <button type="button" className={'fm-chip' + (mechanic === name ? ' on' : '')} aria-pressed={mechanic === name}
              style={{'--fm-tone': artOf(name).tone} as React.CSSProperties} onClick={() => setMechanic(name)}>
              <CurrencyIcon id={artOf(name).icon} fallbackId="waystone" size={18}/>{name}<span className="fm-count">{counts.get(name) ?? 0}</span>
            </button>
            {own && mechanic === name && <button type="button" className="fm-chip-x" title={`Удалить категорию «${name}» (фармы перейдут в «Мои фармы»)`}
              aria-label={`Удалить категорию ${name}`} onClick={() => {void persist(removeFarmCategory(store, name)); setMechanic('All');}}>×</button>}
          </span>;
        })}
      </div>
      <div className="fm-controls">
        <label>Бюджет
          <select value={budget} onChange={e => setBudget(e.target.value as FarmBudget)}>
            <option value="all">Любой</option><option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Высокий</option>
          </select>
        </label>
        <label className="fm-search">Поиск
          <input type="search" value={query} placeholder="Simulacrum, Jado, T15…" onChange={e => setQuery(e.target.value)}/>
        </label>
      </div>
    </div>

    {error && <p role="alert">{error}</p>}

    {editing ? <FarmEditor key={editing.id ?? 'new'} initial={editing} categories={[...new Set([...categories, 'Мои фармы'])]}
      onSave={save} onCancel={() => setEditing(null)}/>
    : filtered.length === 0 ? <div className="fm-empty">
      <p>По выбранным фильтрам ничего нет.</p>
      <button type="button" onClick={() => {setMechanic('All'); setBudget('all'); setQuery('');}}>Сбросить фильтры</button>
    </div>
    : <div className="fm-layout">
      <nav className="fm-list" aria-label="Список стратегий">
        {groups.map(group => <div key={group.name} className="fm-group">
          <h3 className="fm-group-title" style={{'--fm-tone': artOf(group.name).tone} as React.CSSProperties}>{group.name}<span>{group.farms.length}</span></h3>
          {group.farms.map(item => <FarmCard key={keyOf(item)} farm={item} active={farm ? keyOf(farm) === keyOf(item) : false} onSelect={() => setSelected(keyOf(item))}/>)}
        </div>)}
      </nav>
      {farm && <FarmDetail key={keyOf(farm)} farm={farm}
        onEdit={farm.custom ? () => setEditing(draftOf(farm as CustomFarm)) : undefined}
        onDelete={farm.custom ? () => void persist(removeCustomFarm(store, farm.id!)) : undefined}/>}
    </div>}
  </section>;
}
