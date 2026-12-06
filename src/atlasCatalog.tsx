import React, {useEffect, useState} from 'react';
import {buildAtlasSearch, searchLimit, type SearchCondition} from '../shared/searchQuery';
import {encodeTradeQuery, withTradePrice, type TradePriceCurrency} from '../shared/tradeQuery';
import {mapsRegexCategory, relicsRegexCategory, tabletsRegexCategory, unfiledRegex, vendorRegexCategory} from '../shared/regexLibrary';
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
const categories = {tablets: tabletsRegexCategory, waystones: mapsRegexCategory, relics: relicsRegexCategory} as const;
type Category = keyof typeof categories;
type Kind = Category | 'custom' | 'vendor';
const kinds: {id: Kind; label: string; hint: string; icon: string}[] = [
  {id: 'vendor', label: 'Vendors', hint: 'Gear for your build', icon: 'gold'},
  {id: 'waystones', label: 'Waystones', hint: 'Filter out dangerous mods', icon: 'waystone'},
  {id: 'tablets', label: 'Tablets', hint: 'Loot and Atlas mechanics', icon: 'Ritual Tablet'},
  {id: 'relics', label: 'Relics', hint: 'Trial of the Sekhemas', icon: 'chaos'},
  {id: 'custom', label: 'Custom text', hint: 'Any phrases and gems', icon: 'alchemy'},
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
    {id: 'rarity', label: 'Item rarity', pattern: value => 'item rarity: [ +]*' + minimumRoll(value) + '%'},
    {id: 'pack', label: 'Pack size', pattern: value => 'pack size: [ +]*' + minimumRoll(value) + '%'},
    {id: 'drop', label: 'Waystone drop chance', pattern: value => 'drop chance: [ +]*' + minimumRoll(value) + '%'},
  ],
  tablets: [{id: 'rarity', label: 'Item rarity', pattern: value => '^' + minimumRoll(value) + '% increased rarity of items found'}],
  relics: [],
};
const quickStarts: Record<Category, {label: string; pattern: RegExp; mode: SearchCondition}[]> = {
  waystones: [
    {label: 'No curses', pattern: /periodically Cursed/i, mode: 'exclude'},
    {label: 'No extra chaos damage', pattern: /Monsters deal .*Extra Chaos/i, mode: 'exclude'},
    {label: 'No −max resistances', pattern: /maximum Player Resistances/i, mode: 'exclude'},
  ],
  tablets: [
    {label: 'Waystone drops', pattern: /Quantity of Waystones found in Map/i, mode: 'required'},
    {label: 'Item rarity', pattern: /Rarity\] of Items found in Map/i, mode: 'required'},
    {label: 'Farming · any of three', pattern:/Rarity\] of Items found in Map|Pack Size in Map|Quantity of Waystones found in Map/i, mode: 'any'},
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
        <span className="rx-badge" data-side={affix.side}>{affix.side === 'Prefix' ? 'Prefix' : 'Suffix'}</span>
        {affix.name && <small>{affix.name}</small>}
        {affix.perks.map(perk => <span key={perk} className="rx-perk">{perk}</span>)}
      </div>}
    </div>
    <div className="rx-mode-seg" role="group" aria-label={'Condition: ' + mod.text}>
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
    const subject = category === 'waystones' ? (tier ? 'Waystones T' + tier : 'Waystones') : category === 'tablets' ? tablet : 'Relics';
    const wanted = active.filter(mod => mod.mode !== 'exclude').length;
    const avoided = active.filter(mod => mod.mode === 'exclude').length;
    return [subject, wanted && wanted + ' wanted', avoided && avoided + ' avoided'].filter(Boolean).join(' · ');
  }
  async function open(query: object, copy = false) {
    if (!validPrice) return;
    setPending(true);
    setMessage('');
    try {
      const request = withTradePrice(query, priceCurrency, priceText.trim() ? priceAmount : undefined);
      const url = await encodeTradeQuery(tradeLeague, request);
      await call('trade_link', {url, open: !copy});
      if (copy) {await navigator.clipboard.writeText(url); setMessage('Search link copied');}
    } catch (error) {setMessage(String(error));}
    finally {setPending(false);}
  }

  const typeTiles = onUse ? kinds : kinds.filter(item => item.id !== 'custom' && item.id !== 'vendor');
  return <section className="catalog rx-builder">
    <div className="rx-intro">
      <div>
        <h2>{onUse ? 'Build a regex' : 'Gamble · Atlas'}</h2>
        <p>{onUse ? 'Pick what you are looking for and mark mods — the in-game search string builds itself.'
          : 'Mark mods and the Trade search opens with those filters.'}</p>
      </div>
      <small>Prefixes and suffixes: PoE2DB</small>
    </div>

    <Step n={1} title="What are you looking for">
      <div className="rx-type-grid" role="group" aria-label="Item type">
        {typeTiles.map(item => <button key={item.id} type="button" aria-pressed={kind === item.id}
          onClick={() => {if (kind !== item.id) {setKind(item.id); reset();}}}>
          <CurrencyIcon id={item.icon} size={34}/><strong>{item.label}</strong><small>{item.hint}</small>
        </button>)}
      </div>
    </Step>

    {kind === 'vendor' && onUse ? <VendorBuilder onUse={(query, title) => onUse(query, vendorRegexCategory, title)}/> :
     kind === 'custom' && onUse ? <SearchBuilder onUse={query => onUse(query, unfiledRegex)}/> : <>
    {category === 'tablets' && <Step n={2} title="Tablet type" hint="Common mods appear on every tablet; mechanic mods only on their own type">
      <div className="rx-tablet-row" role="group" aria-label="Tablet type">{catalog.tabletBases.map(name =>
        <button key={name} type="button" aria-pressed={tablet === name} onClick={() => {
          if (tablet !== name) {setTablet(name); reset();}
        }}><ItemArt name={name} size={30}/>{name.replace(' Tablet', '')}</button>)}</div>
      <label className="atlas-base-scope">
        <input type="checkbox" checked={tabletScope} onChange={event => setTabletScope(event.target.checked)}/> Highlight only {tablet}, ignore other tablets
      </label>
    </Step>}
    {category === 'waystones' && <Step n={2} title="Waystone tier" hint={onUse ? 'Optional — leave it empty to match any tier' : undefined}>
      <div className="rx-tier-row" role="group" aria-label="Waystone tier">
        {onUse && <button type="button" aria-pressed={tier === 0} onClick={() => setTier(0)}>Any</button>}
        {Array.from({length:16},(_,i)=><button type="button" key={i} aria-pressed={tier === i + 1} onClick={() => setTier(i + 1)}>{i+1}</button>)}
      </div>
      {!onUse && catalog.presets.some(preset => preset.query.type === base) && <details>
        <summary>Ready-made Trade searches for T{tier}</summary>
        <div className="catalog-grid">{catalog.presets.filter(preset => preset.query.type === base).map(preset =>
          <button key={preset.title} disabled={pending || !tradeLeague || !validPrice} onClick={() => void open(preset.query)}><ItemArt name={base}/>{preset.title} ↗</button>)}</div>
      </details>}
    </Step>}

    {rollRows.length > 0 && <Step n={category === 'relics' ? 2 : 3} title="Minimum values" hint="Enter a number — the regex matches it and anything higher">
      <div className="rx-roll-row">{rollRows.map(roll => {
        const value = rollValues[roll.id] ?? '';
        const bad = !!value && !/^[1-9][0-9]{0,2}$/.test(value);
        return <label key={roll.id}>{roll.label}
          <span className="rx-roll-input"><input type="text" inputMode="numeric" placeholder="any" value={value} aria-invalid={bad}
            onChange={event => setRollValues(previous => ({...previous, [roll.id]: event.target.value.trim()}))}/><span>%</span></span>
          {bad && <small role="alert">Whole number from 1 to 999</small>}
        </label>;
      })}</div>
    </Step>}

    <Step n={category === 'relics' ? 2 : rollRows.length ? 4 : 3} title="Mods">
      <div className="rx-mod-toolbar">
        <input aria-label="Search mods" placeholder="English name, mod or mechanic" value={filter} onChange={event => setFilter(event.target.value)}/>
        {category !== 'relics' && <div className="segmented" role="group" aria-label="Modifier type">{[['','All'],['Prefix','Prefixes'],['Suffix','Suffixes']].map(([value,label]) =>
          <button key={value} type="button" className="seg" aria-pressed={side===value} onClick={()=>setSide(value)}>{label}</button>)}</div>}
      </div>
      {quickStarts[category].length > 0 && <div className="rx-quick">
        <small>Quick start:</small>
        {quickStarts[category].map(item => <button key={item.label} type="button" onClick={() => applyPreset(item.pattern, item.mode)}>{item.label}</button>)}
      </div>}
      <p className="rx-legend">
        <span data-mode="required">{modeLabels.required.short}</span> — must be on the item ·{' '}
        <span data-mode="any">{modeLabels.any.short}</span> — any one of the marked mods is enough ·{' '}
        <span data-mode="exclude">{modeLabels.exclude.short}</span> — items with this mod won't highlight
      </p>
      {sections.map(({theme, rows}) => <div key={theme} className="rx-mod-group">
        <h4>{theme === 'mechanic' ? 'Only on ' + tablet : theme}<small>{rows.length}</small></h4>
        {rows.map(mod => <ModRow key={mod.text} mod={mod} group={category} mode={selected[mod.text]} onToggle={mode => toggleCondition(mod.text, mode)}/>)}
      </div>)}
      {!visibleMods.length && <p className="rx-empty">Nothing found. Try another word or clear the Prefixes/Suffixes filter.</p>}
    </Step>

    <div className="rx-result" aria-live="polite">
      {dirty && <div className="rx-chosen" aria-label="Selected mods">
        {active.map(mod => <button key={mod.text} type="button" data-mode={mod.mode} onClick={() => toggleCondition(mod.text, mod.mode)}
          aria-label={'Remove condition: ' + mod.text}><b>{modeLabels[mod.mode].short}</b><i title={mod.text.replace(/[[\]]/g, '')}>{mod.text.replace(/[[\]]/g, '')}</i><span aria-hidden="true">×</span></button>)}
        <button type="button" className="rx-reset" onClick={reset}>Reset all</button>
      </div>}
      <div className="rx-result-main">
        <code className={gameQuery ? '' : 'rx-placeholder'}>{gameQuery || 'Mark mods — the search string appears here'}</code>
        <span className={overLimit ? 'rx-count over' : 'rx-count'}>{gameQuery.length}/{searchLimit}</span>
        <button type="button" disabled={!gameQuery || overLimit}
          onClick={() => void navigator.clipboard.writeText(gameQuery).then(() => setMessage('Copied — paste it into the in-game search (Ctrl+F)')).catch(e => setMessage(String(e)))}>Copy</button>
        {onUse && <button type="button" className="primary" disabled={!gameQuery || overLimit}
          onClick={() => onUse(gameQuery, categories[category], suggestedTitle())}>Save to my regexes</button>}
        {!onUse && category !== 'relics' && <button type="button" className="primary" disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery)}>Trade ↗</button>}
      </div>
      {!onUse && category !== 'relics' && <div className="atlas-trade-budget">
        <label>Trade price up to<input inputMode="decimal" value={priceText} placeholder="No limit"
          aria-invalid={!validPrice} onChange={event => setPriceText(event.target.value)}/></label>
        <div className="segmented" aria-label="Trade price currency">
          {(['exalted', 'chaos', 'divine'] as const).map(currency => <button key={currency} type="button" className="seg"
            aria-pressed={currency === priceCurrency} onClick={() => setPriceCurrency(currency)}>
            <ItemArt name={currency} size={19}/>{currency === 'exalted' ? 'Exalted' : currency === 'chaos' ? 'Chaos' : 'Divine'}
          </button>)}
        </div>
        <div className="actions" aria-label="Quick price limits">
          {(priceCurrency === 'exalted' ? [5, 10, 25, 100] : priceCurrency === 'chaos' ? [1, 5, 10, 25] : [1, 2, 5, 10]).map(amount =>
            <button type="button" key={amount} aria-pressed={priceAmount === amount} onClick={() => setPriceText(priceAmount === amount ? '' : String(amount))}>{amount}</button>)}
        </div>
        <button type="button" disabled={!tradeReady || pending || !tradeLeague || !validPrice} onClick={() => void open(tradeQuery, true)}>Copy link</button>
        {!validPrice && <small role="status" className="delta-neg">Enter a positive price or leave the field empty.</small>}
      </div>}
      {overLimit && <small className="atlas-limit-over" role="status">The game accepts up to {searchLimit} characters — remove {gameQuery.length - searchLimit}.</small>}
      {!onUse && category !== 'relics' && active.length > 0 && !tradeReady && <small>Some selected mods aren’t in the Trade catalog.</small>}
      {message && <small role="status">{message}</small>}
    </div>
    </>}
  </section>;
}
