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
      {!!count && onClear && <button type="button" className="vx-clear" onClick={onClear}>Очистить</button>}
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
    <span className="vx-level-inputs">{field('min', 'от')}<i>–</i>{field('max', 'до')}</span>
    {bad && <small role="alert">«От» больше, чем «до»</small>}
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
    const subject = !classes.length ? 'Торговец' : classes.length > 2 ? classes.slice(0, 2).join(', ') + ' +' + (classes.length - 2) : classes.join(', ');
    const wants = [state.move && 'скорость ' + state.move + '%+', state.res.length && 'резисты',
      state.mods.length && state.mods.length + ' мод.'].filter(Boolean);
    return [subject, ...wants].join(' · ');
  }
  function applyPreset(patch: Partial<VendorState>) {setMessage(''); setState({...emptyVendorState, ...patch, match: patch.match ?? 'any'});}

  return <div className="vx">
    <div className="vx-main">
      <div className="vx-presets" role="group" aria-label="Готовые наборы">
        {vendorPresets.map(preset => <button key={preset.id} type="button" onClick={() => applyPreset(preset.state)}>
          <strong>{preset.label}</strong><small>{preset.hint}</small>
        </button>)}
      </div>

      <Section title="Что продаёт торговец" hint="Пусто — любой предмет" count={state.classes.length} onClear={() => set({classes: []})}>
        {groups(vendorClasses).map(group => <div key={group.name} className="vx-class-group">
          <small>{group.name}</small>
          <div className="vx-classes">{group.rows.map(item => <button key={item.id} type="button" className="vx-class"
            aria-pressed={state.classes.includes(item.id)} onClick={() => set({classes: toggle(state.classes, item.id)})}>
            {item.icon ? <CurrencyIcon id={item.icon} size={30}/> : <span className="vx-class-noart" aria-hidden="true">{item.label[0]}</span>}
            <span>{item.label}</span>
          </button>)}</div>
        </div>)}
      </Section>

      <Section title="Предмет" hint="Эти условия обязательны всегда">
        <div className="vx-row">
          <div className="vx-field"><span>Редкость</span><div className="vx-chips">
            {vendorRarities.map(item => <Chip key={item.id} on={state.rarity.includes(item.id)} onClick={() => set({rarity: toggle(state.rarity, item.id)})}>
              <i className="vx-rarity" data-rarity={item.id}/>{item.label}</Chip>)}
          </div></div>
          <div className="vx-field"><span>Свойства</span><div className="vx-chips">
            <Chip on={state.quality} onClick={() => set({quality: !state.quality})}>Quality</Chip>
            <Chip on={state.sockets} onClick={() => set({sockets: !state.sockets})}>Sockets</Chip>
          </div></div>
        </div>
        <div className="vx-row">
          <LevelInputs label="Уровень предмета" value={state.itemLevel} onChange={itemLevel => set({itemLevel})}/>
          <LevelInputs label="Требуемый уровень персонажа" value={state.reqLevel} onChange={reqLevel => set({reqLevel})}/>
        </div>
      </Section>

      <Section title="Нужные моды" count={mods.length} onClear={() => set({move: null, res: [], mods: []})}
        hint={state.match === 'any' ? 'Подсветится предмет, где есть хотя бы один из отмеченных' : 'Подсветится только предмет, где есть все отмеченные'}>
        <div className="segmented vx-match" role="group" aria-label="Как сочетать моды">
          <button type="button" className="seg" aria-pressed={state.match === 'any'} onClick={() => set({match: 'any'})}>Хотя бы один</button>
          <button type="button" className="seg" aria-pressed={state.match === 'all'} onClick={() => set({match: 'all'})}>Все сразу</button>
        </div>
        <div className="vx-field"><span>Movement Speed, от</span><div className="vx-chips">
          {moveSpeeds.map(value => <Chip key={value} on={state.move === value} onClick={() => set({move: state.move === value ? null : value})}
            title={'Найдёт ' + value + '% и выше'}>{value}%</Chip>)}
        </div></div>
        <div className="vx-field"><span>Resistances</span><div className="vx-chips">
          {vendorResists.map(item => <Chip key={item.id} on={state.res.includes(item.id)} onClick={() => set({res: toggle(state.res, item.id)})}>
            <i className="vx-dot" data-res={item.id}/>{item.label}</Chip>)}
        </div></div>
        {groups(vendorMods).map(group => <div key={group.name} className="vx-field"><span>{group.name}</span><div className="vx-chips">
          {group.rows.map(mod => <Chip key={mod.id} on={state.mods.includes(mod.id)} onClick={() => set({mods: toggle(state.mods, mod.id)})}>{mod.label}</Chip>)}
        </div></div>)}
      </Section>

      <Section title="Свой текст" hint="Добавится в конец строки как есть, например &quot;!corrupted&quot;">
        <input className="vx-custom" value={state.custom} placeholder='"ice|frost"' onChange={event => set({custom: event.target.value})}/>
      </Section>
    </div>

    <aside className="vx-result" aria-live="polite">
      <div className="vx-result-head">
        <strong>Строка поиска</strong>
        <span className={over ? 'rx-count over' : 'rx-count'}>{query.length}/{vendorSearchLimit}</span>
      </div>
      <code className={query ? '' : 'rx-placeholder'}>{query || 'Выбери класс или моды слева'}</code>
      {(filters.length > 0 || mods.length > 0) && <ul className="vx-explain">
        {filters.length > 0 && <li><b>Обязательно:</b> {filters.length} {filters.length === 1 ? 'условие' : 'условия'} о предмете</li>}
        {mods.length > 0 && <li><b>{state.match === 'any' ? 'Хотя бы один' : 'Все'}</b> из {mods.length} {mods.length === 1 ? 'мода' : 'модов'}</li>}
      </ul>}
      {over && <small className="atlas-limit-over" role="status">Игра принимает до {vendorSearchLimit} символов — убери {query.length - vendorSearchLimit}.</small>}
      <div className="vx-actions">
        <button type="button" disabled={!query || over}
          onClick={() => void navigator.clipboard.writeText(query).then(() => setMessage('Скопировано — вставь в поиск у торговца')).catch(e => setMessage(String(e)))}>Копировать</button>
        {onUse && <button type="button" className="primary" disabled={!query || over} onClick={() => onUse(query, title())}>Сохранить в мои regex</button>}
      </div>
      <div className="vx-actions">
        <button type="button" className="vx-link" aria-expanded={testing} onClick={() => setTesting(!testing)}>Проверить на предмете</button>
        {dirty && <button type="button" className="vx-link" onClick={() => applyPreset({})}>Сбросить всё</button>}
      </div>
      {testing && query && <StashRegexCheck query={query}/>}
      {message && <small role="status">{message}</small>}
    </aside>
  </div>;
}
