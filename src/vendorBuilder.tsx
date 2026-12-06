import React, {useEffect, useRef, useState} from 'react';
import {
  buildVendorRegex, emptyVendorState, moveSpeeds, vendorClasses, vendorFilters, vendorModTerms, vendorMods,
  vendorPresets, vendorRarities, vendorResists, type Range, type VendorState,
} from '../shared/vendorRegex';
import {CurrencyIcon} from './currencyArt';
import {read, write} from './native';
import {StashRegexCheck} from './stashRegexCheck';

export const vendorSearchLimit = 250;
const STORE = 'vendor-builder-v1';
const toggle = <T,>(list: T[], value: T) => list.includes(value) ? list.filter(item => item !== value) : [...list, value];
const groups = <T extends {group: string}>(list: T[]) => [...new Set(list.map(item => item.group))].map(name => ({name, rows: list.filter(item => item.group === name)}));

function Section({title, hint, count, onClear, children}: {
  title: string; hint?: string; count?: number; onClear?: () => void; children: React.ReactNode;
}) {
  return <section className="vx-section">
    <header>
      <h3>{title}{!!count && <span className="vx-count">{count}</span>}</h3>
      {hint && <small>{hint}</small>}
      {!!count && onClear && <button type="button" className="vx-clear" onClick={onClear}>Clear</button>}
    </header>
    {children}
  </section>;
}

function Chip({on, onClick, children, title}: {on: boolean; onClick: () => void; children: React.ReactNode; title?: string}) {
  return <button type="button" className="vx-chip" aria-pressed={on} title={title} onClick={onClick}>{children}</button>;
}

function LevelInputs({label, value, onChange}: {label: string; value: Range; onChange: (next: Range) => void}) {
  const field = (key: 'min' | 'max', placeholder: string) => <input type="text" inputMode="numeric" placeholder={placeholder}
    aria-label={label + ' ' + placeholder} value={value[key] ?? ''} onChange={event => {
      const digits = event.target.value.replace(/\D/g, '').slice(0, 2);
      onChange({...value, [key]: digits ? Number(digits) : undefined});
    }}/>;
  const bad = value.min !== undefined && value.max !== undefined && value.min > value.max;
  return <label className="vx-level">
    <span>{label}</span>
    <span className="vx-level-inputs">{field('min', 'from')}<i>–</i>{field('max', 'to')}</span>
    {bad && <small role="alert">“From” is greater than “to”</small>}
  </label>;
}

export function VendorBuilder({onUse}: {onUse?: (query: string, title: string) => void}) {
  const [state, setState] = useState<VendorState>(emptyVendorState);
  const [message, setMessage] = useState('');
  const [testing, setTesting] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    void read<Partial<VendorState>>(STORE, {}).then(saved => setState({...emptyVendorState, ...saved})).catch(() => {})
      .finally(() => {loaded.current = true;});
  }, []);
  useEffect(() => {if (loaded.current) void write(STORE, state).catch(() => {});}, [state]);

  const set = (patch: Partial<VendorState>) => {setMessage(''); setState(previous => ({...previous, ...patch}));};
  const query = buildVendorRegex(state);
  const filters = vendorFilters(state);
  const mods = vendorModTerms(state);
  const over = query.length > vendorSearchLimit;
  const dirty = JSON.stringify(state) !== JSON.stringify(emptyVendorState);

  function title() {
    const classes = vendorClasses.filter(item => state.classes.includes(item.id)).map(item => item.label);
    const subject = !classes.length ? 'Vendor' : classes.length > 2 ? classes.slice(0, 2).join(', ') + ' +' + (classes.length - 2) : classes.join(', ');
    const wants = [state.move && 'speed ' + state.move + '%+', state.res.length && 'resists',
      state.mods.length && state.mods.length + (state.mods.length === 1 ? ' mod' : ' mods')].filter(Boolean);
    return [subject, ...wants].join(' · ');
  }
  function applyPreset(patch: Partial<VendorState>) {setMessage(''); setState({...emptyVendorState, ...patch, match: patch.match ?? 'any'});}

  return <div className="vx">
    <div className="vx-main">
      <div className="vx-presets" role="group" aria-label="Presets">
        {vendorPresets.map(preset => <button key={preset.id} type="button" onClick={() => applyPreset(preset.state)}>
          <strong>{preset.label}</strong><small>{preset.hint}</small>
        </button>)}
      </div>

      <Section title="What the vendor sells" hint="Empty — any item" count={state.classes.length} onClear={() => set({classes: []})}>
        {groups(vendorClasses).map(group => <div key={group.name} className="vx-class-group">
          <small>{group.name}</small>
          <div className="vx-classes">{group.rows.map(item => <button key={item.id} type="button" className="vx-class"
            aria-pressed={state.classes.includes(item.id)} onClick={() => set({classes: toggle(state.classes, item.id)})}>
            {item.icon ? <CurrencyIcon id={item.icon} size={30}/> : <span className="vx-class-noart" aria-hidden="true">{item.label[0]}</span>}
            <span>{item.label}</span>
          </button>)}</div>
        </div>)}
      </Section>

      <Section title="Item" hint="These conditions are always required">
        <div className="vx-row">
          <div className="vx-field"><span>Rarity</span><div className="vx-chips">
            {vendorRarities.map(item => <Chip key={item.id} on={state.rarity.includes(item.id)} onClick={() => set({rarity: toggle(state.rarity, item.id)})}>
              <i className="vx-rarity" data-rarity={item.id}/>{item.label}</Chip>)}
          </div></div>
          <div className="vx-field"><span>Properties</span><div className="vx-chips">
            <Chip on={state.quality} onClick={() => set({quality: !state.quality})}>Quality</Chip>
            <Chip on={state.sockets} onClick={() => set({sockets: !state.sockets})}>Sockets</Chip>
          </div></div>
        </div>
        <div className="vx-row">
          <LevelInputs label="Item level" value={state.itemLevel} onChange={itemLevel => set({itemLevel})}/>
          <LevelInputs label="Required character level" value={state.reqLevel} onChange={reqLevel => set({reqLevel})}/>
        </div>
      </Section>

      <Section title="Wanted mods" count={mods.length} onClear={() => set({move: null, res: [], mods: []})}
        hint={state.match === 'any' ? 'Highlights items with at least one of the ticked mods' : 'Highlights only items with all ticked mods'}>
        <div className="segmented vx-match" role="group" aria-label="How to combine mods">
          <button type="button" className="seg" aria-pressed={state.match === 'any'} onClick={() => set({match: 'any'})}>At least one</button>
          <button type="button" className="seg" aria-pressed={state.match === 'all'} onClick={() => set({match: 'all'})}>All of them</button>
        </div>
        <div className="vx-field"><span>Movement Speed, min</span><div className="vx-chips">
          {moveSpeeds.map(value => <Chip key={value} on={state.move === value} onClick={() => set({move: state.move === value ? null : value})}
            title={'Finds ' + value + '% and higher'}>{value}%</Chip>)}
        </div></div>
        <div className="vx-field"><span>Resistances</span><div className="vx-chips">
          {vendorResists.map(item => <Chip key={item.id} on={state.res.includes(item.id)} onClick={() => set({res: toggle(state.res, item.id)})}>
            <i className="vx-dot" data-res={item.id}/>{item.label}</Chip>)}
        </div></div>
        {groups(vendorMods).map(group => <div key={group.name} className="vx-field"><span>{group.name}</span><div className="vx-chips">
          {group.rows.map(mod => <Chip key={mod.id} on={state.mods.includes(mod.id)} onClick={() => set({mods: toggle(state.mods, mod.id)})}>{mod.label}</Chip>)}
        </div></div>)}
      </Section>

      <Section title="Custom text" hint="Appended to the end of the string as is, e.g. &quot;!corrupted&quot;">
        <input className="vx-custom" value={state.custom} placeholder='"ice|frost"' onChange={event => set({custom: event.target.value})}/>
      </Section>
    </div>

    <aside className="vx-result" aria-live="polite">
      <div className="vx-result-head">
        <strong>Search string</strong>
        <span className={over ? 'rx-count over' : 'rx-count'}>{query.length}/{vendorSearchLimit}</span>
      </div>
      <code className={query ? '' : 'rx-placeholder'}>{query || 'Pick an item class or mods on the left'}</code>
      {(filters.length > 0 || mods.length > 0) && <ul className="vx-explain">
        {filters.length > 0 && <li><b>Required:</b> {filters.length} item {filters.length === 1 ? 'condition' : 'conditions'}</li>}
        {mods.length > 0 && <li><b>{state.match === 'any' ? 'At least one' : 'All'}</b> of {mods.length} {mods.length === 1 ? 'mod' : 'mods'}</li>}
      </ul>}
      {over && <small className="atlas-limit-over" role="status">The game accepts up to {vendorSearchLimit} characters — remove {query.length - vendorSearchLimit}.</small>}
      <div className="vx-actions">
        <button type="button" disabled={!query || over}
          onClick={() => void navigator.clipboard.writeText(query).then(() => setMessage('Copied — paste it into the vendor search')).catch(e => setMessage(String(e)))}>Copy</button>
        {onUse && <button type="button" className="primary" disabled={!query || over} onClick={() => onUse(query, title())}>Save to my regex</button>}
      </div>
      <div className="vx-actions">
        <button type="button" className="vx-link" aria-expanded={testing} onClick={() => setTesting(!testing)}>Test on item</button>
        {dirty && <button type="button" className="vx-link" onClick={() => applyPreset({})}>Reset all</button>}
      </div>
      {testing && query && <StashRegexCheck query={query}/>}
      {message && <small role="status">{message}</small>}
    </aside>
  </div>;
}
