import {useEffect, useRef, useState} from 'react';
import {
  assignRegexShortcut, initialRegexLibrary, organizeRegexLibrary, regexCategories, regexCategoryCommands, regexCategoryForShortcut,
  regexLibraryKey, removeRegexEntry, saveRegexEntry, standardRegexCategories, unfiledRegex, withRegexRules,
  type RegexEntry, type RegexLibrary,
} from '../shared/regexLibrary';
import {searchLimit} from '../shared/searchQuery';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {broadcast, call, isTauri, read, subscribe, useOverlayFit} from './native';
import {CurrencyIcon} from './currencyArt';
import {RegexModPicker} from './regexModPicker';
import vendorPresets from './vendor-presets.json';
import './regex.css';

const changed = 'regex-library-changed';
type Update = (edit: (library: RegexLibrary) => RegexLibrary) => Promise<void>;
export type BuilderKind = 'waystones' | 'tablets' | 'relics' | 'custom' | 'vendor';
const blank = (category = unfiledRegex): RegexEntry => ({id: '', title: '', category, query: ''});
const icons: Record<string,string> = {'Вендоры':'gold','Карты':'waystone','Таблетки':'Ritual Tablet','Реликвии':'chaos'};
const categoryIcon = (category: string) => icons[category] ?? 'alchemy';
const folderHints: Record<string,string> = {
  'Вендоры': 'Строки для поиска у торговцев: шмот под билд по ходу кампании',
  'Карты': 'Отсеять вейстоуны с опасными модами или найти выгодные',
  'Таблетки': 'Таблетки атласа с нужным лутом или механикой',
  'Реликвии': 'Реликвии для Испытания Сехем',
  [unfiledRegex]: 'Запросы, которым не выбрана папка',
};
const builderFor: Record<string,BuilderKind> = {'Вендоры':'vendor','Карты':'waystones','Таблетки':'tablets','Реликвии':'relics'};
const lines = (n: number) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'строка' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'строки' : 'строк');
const folders = (library: RegexLibrary) => [...new Set([...standardRegexCategories,...regexCategories(library)])];

function ShortcutButton({value, onChange, label, empty = 'Назначить'}: {value?:string; onChange:(value:string)=>void; label:string; empty?: string}) {
  const [recording,setRecording] = useState(false);
  return <span className="regex-shortcut-picker">
    <button type="button" aria-label={label} aria-pressed={recording} data-empty={!value} onBlur={() => setRecording(false)}
      title="Цифра или F-клавиша, либо сочетание с Ctrl / Alt / Shift"
      onClick={() => setRecording(current => !current)} onKeyDown={event => {
        if (!recording || event.key === 'Tab') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') {setRecording(false);return;}
        const key = event.code.replace(/^(?:Key|Digit)/,'');
        if (!/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space)$/.test(key) || event.metaKey) return;
        if (!event.ctrlKey && !event.altKey && !event.shiftKey && !/^(?:\d|F\d+)$/.test(key)) return;
        onChange([event.ctrlKey && 'Ctrl',event.altKey && 'Alt',event.shiftKey && 'Shift',key].filter(Boolean).join('+'));
        setRecording(false);
      }}><kbd>{recording ? 'Нажми клавишу…' : value || empty}</kbd></button>
    {!!value && <button type="button" className="regex-shortcut-clear" aria-label={'Снять: ' + label} onClick={() => onChange('')}>×</button>}
  </span>;
}

async function loadLibrary() {
  const raw = await call<string | null>('data_get', {key:regexLibraryKey});
  const library = raw === null ? initialRegexLibrary(vendorPresets, await read('presets', {})) : JSON.parse(raw) as RegexLibrary;
  return {raw, library: organizeRegexLibrary(library,vendorPresets)};
}

export function useRegexLibrary() {
  const [library, setLibrary] = useState(() => organizeRegexLibrary(initialRegexLibrary(vendorPresets, {}),vendorPresets));
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      try {
        const {library} = await loadLibrary();
        if (active && request === sequence) {setLibrary(library);setError('');}
      } catch (issue) {if (active && request === sequence) setError(String(issue));}
    };
    const event = subscribe(changed, refresh);
    void event.then(refresh).catch(issue => { if (active) setError(String(issue)); });
    return () => {active = false;void event.then(stop => stop()).catch(() => undefined);};
  }, []);

  const update: Update = async edit => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const {raw, library} = await loadLibrary();
      const next = edit(library);
      if (await call<boolean>('compare_set_regex_library', {expected:raw, value:JSON.stringify(next)})) {
        setLibrary(next);
        await broadcast(changed);
        return;
      }
    }
    throw Error('Библиотека изменилась в другом окне. Повтори сохранение.');
  };
  return {library, update, error};
}

function CategorySelect({library, value, onChange, blankLabel = 'Все папки'}: {
  library: RegexLibrary; value: string; onChange: (value: string) => void; blankLabel?: string;
}) {
  const categories = [...new Set([...folders(library),unfiledRegex])];
  if (value && !categories.includes(value)) categories.push(value);
  return <select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{blankLabel}</option>
    {categories.map(category => <option key={category}>{category}</option>)}
  </select>;
}

export function RegexEditor({library, update, draft, setDraft, inputRef, onBuild}: {
  library: RegexLibrary; update: Update; draft: RegexEntry; setDraft: (entry: RegexEntry) => void;
  inputRef: React.Ref<HTMLTextAreaElement>; onBuild?: (kind: BuilderKind) => void;
}) {
  const [category, setCategory] = useState(draft.query ? draft.category : 'Вендоры');
  const [editing,setEditing] = useState(false);
  const [bulk,setBulk] = useState(false);
  const [addingCategory,setAddingCategory] = useState(false);
  const [newCategory,setNewCategory] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [filter,setFilter] = useState('');
  const categories = folders(library);
  const needle = filter.trim().toLowerCase();
  const visible = library.entries.filter(entry => (!category || entry.category === category) &&
    (!needle || `${entry.title} ${entry.description ?? ''} ${entry.query}`.toLowerCase().includes(needle)));
  const open = editing || !!draft.query || !!draft.id;
  async function perform(task: () => Promise<void>, success: string) {
    setBusy(true);
    try { await task();setMessage(success); }
    catch (issue) {setMessage(String(issue));}
    finally {setBusy(false);}
  }
  function choose(name: string) {setCategory(name);setEditing(false);setBulk(false);setDraft(blank());setMessage('');}
  const count = (name: string) => library.entries.filter(entry => entry.category === name).length;
  const build = builderFor[category] ?? (category === 'Вендоры' || !category ? 'custom' : undefined);

  return <div className="rx-lib">
    <nav className="rx-folders" aria-label="Папки regex">
      <small className="rx-folders-title">Папки</small>
      <button type="button" aria-pressed={!category} onClick={() => choose('')}>
        <span className="rx-folder-icon">☰</span><span>Все</span><small>{library.entries.length}</small>
      </button>
      {[...categories, ...(count(unfiledRegex) && !categories.includes(unfiledRegex) ? [unfiledRegex] : [])].map(name =>
        <button key={name} type="button" aria-pressed={category === name} onClick={() => choose(name)}>
          <CurrencyIcon id={categoryIcon(name)} size={20}/><span>{name}</span>
          {library.categoryKeys?.[name] && <kbd title="Клавиша папки в игре">{library.categoryKeys[name]}</kbd>}
          <small>{count(name)}</small>
        </button>)}
      {addingCategory ? <form className="rx-new-folder" onSubmit={event => {
        event.preventDefault();
        const name = newCategory.trim();
        if (!name) return;
        void perform(async () => {
          await update(current => ({...current,customCategories:[...new Set([...(current.customCategories ?? []),name])]}));
          choose(name);setNewCategory('');setAddingCategory(false);
        }, 'Папка добавлена.');
      }}>
        <input autoFocus aria-label="Название папки" placeholder="Название папки" value={newCategory}
          onChange={event => setNewCategory(event.target.value)} maxLength={70}
          onKeyDown={event => {if (event.key === 'Escape') setAddingCategory(false);}}/>
        <button disabled={!newCategory.trim() || busy}>OK</button>
      </form> : <button type="button" className="rx-add-folder" onClick={() => setAddingCategory(true)}>＋ Новая папка</button>}
    </nav>

    <div className="rx-lib-main">
      {open ? <EntryEditor library={library} update={update} draft={draft} setDraft={setDraft} inputRef={inputRef} categories={categories}
        busy={busy} perform={perform} onClose={saved => {setEditing(false);setDraft(blank());if (saved) setCategory(saved);}}/> : <>
      <div className="rx-folder-head">
        <div>
          <h2>{category || 'Все regex'}</h2>
          <p>{category ? folderHints[category] ?? 'Твоя папка' : 'Все сохранённые строки поиска'}</p>
        </div>
        {visible.length > 0 && <div className="actions">
          {onBuild && build && <button type="button" onClick={() => onBuild(build)}>Собрать в конструкторе</button>}
          <button className="primary" type="button" onClick={() => {setBulk(false);setDraft(blank(category || undefined));setEditing(true);}}>＋ Вставить свой regex</button>
        </div>}
      </div>

      {!!category && count(category) > 0 && <div className="rx-hotkey-strip">
        <span><b>В игре:</b> открыть меню этой папки клавишей</span>
        <ShortcutButton label={'Клавиша папки: ' + category} value={library.categoryKeys?.[category]}
          onChange={key => void perform(() => update(current => assignRegexShortcut(current,'category',category,key)), 'Клавиша папки сохранена.')}/>
        <small>Нажми её при открытом поиске в сундуке или у торговца — появится список, откуда выбрать строку.</small>
      </div>}

      {bulk ? <BulkRegexEditor key={category} category={category} library={library} update={update} onClose={() => setBulk(false)}/> : <>
        {(visible.length > 4 || needle) && <input className="rx-filter" aria-label="Найти regex" placeholder="Найти по названию или строке"
          value={filter} onChange={event => setFilter(event.target.value)}/>}
        <ul className="rx-entries">
          {visible.map(entry => <li key={entry.id} className="rx-entry">
            <button type="button" className="rx-entry-body" onClick={() => {setDraft(entry);setEditing(true);}} title="Открыть и изменить">
              <span className="rx-entry-title">
                <strong>{entry.title}</strong>
                {!category && <small className="rx-entry-folder">{entry.category}</small>}
                {library.quickId === entry.id && <span className="rx-tag">Быстрая вставка</span>}
              </span>
              {entry.description && <small>{entry.description}</small>}
              <code>{entry.query}</code>
            </button>
            <div className="rx-entry-actions">
              <ShortcutButton label={'Клавиша regex: ' + entry.title} value={library.favoriteKeys?.[entry.id]} empty="Клавиша"
                onChange={key => void perform(() => update(current => {
                  const next = assignRegexShortcut(current,'favorite',entry.id,key);
                  return key ? {...next,entries:next.entries.map(item => item.id === entry.id ? {...item,favorite:true} : item)} : next;
                }), key ? 'Клавиша сохранена: в игре она сразу вставит эту строку.' : 'Клавиша снята.')}/>
              <button type="button" onClick={() => void perform(() => navigator.clipboard.writeText(entry.query), 'Скопировано.')}>Копировать</button>
            </div>
          </li>)}
        </ul>
        {!visible.length && <div className="rx-empty-state">
          <CurrencyIcon id={categoryIcon(category)} size={44}/>
          <strong>{needle ? 'Ничего не найдено' : category ? `В папке «${category}» пока пусто` : 'Сохранённых regex пока нет'}</strong>
          {!needle && <p>Собери строку в конструкторе — отметь нужные моды — или вставь готовую, например с poe2.re.</p>}
          {!needle && <div className="actions">
            {onBuild && build && <button type="button" className="primary" onClick={() => onBuild(build)}>Собрать regex{category ? ' для: ' + category.toLowerCase() : ''}</button>}
            <button type="button" onClick={() => {setDraft(blank(category || undefined));setEditing(true);}}>Вставить свой</button>
          </div>}
        </div>}
        {visible.length > 1 && <button type="button" className="rx-bulk-toggle" onClick={() => setBulk(true)}>Править всю папку списком</button>}
      </>}
      </>}
      {message && <small role="status" className="rx-message">{message}</small>}
    </div>
  </div>;
}

function EntryEditor({library, update, draft, setDraft, inputRef, categories, busy, perform, onClose}: {
  library: RegexLibrary; update: Update; draft: RegexEntry; setDraft: (entry: RegexEntry) => void;
  inputRef: React.Ref<HTMLTextAreaElement>; categories: string[]; busy: boolean;
  perform: (task: () => Promise<void>, success: string) => Promise<void>; onClose: (saved?: string) => void;
}) {
  const [quick,setQuick] = useState(!!draft.id && library.quickId === draft.id);
  const options = draft.category && !categories.includes(draft.category) ? [...categories, draft.category] : categories;
  return <div className="rx-edit">
    <div className="rx-folder-head">
      <div><h2>{draft.id ? 'Изменить regex' : 'Новый regex'}</h2><p>Строка сохранится в папку и появится в меню оверлея.</p></div>
      <button type="button" onClick={() => onClose()} aria-label="Закрыть без сохранения">Отмена</button>
    </div>
    <div className="fields">
      <label>Название<input autoFocus value={draft.title} placeholder="Например: Карты T15 без проклятий" onChange={event => setDraft({...draft,title:event.target.value})}/></label>
      <label>Папка<select value={draft.category} onChange={event => setDraft({...draft,category:event.target.value})}>
        {[...new Set([...options, unfiledRegex])].map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <label>Подсказка · видна в оверлее под названием
      <input value={draft.description ?? ''} placeholder="Что подсвечивает эта строка" onChange={event => setDraft({...draft,description:event.target.value})}/></label>
    <label>Строка для поиска в игре
      <textarea ref={inputRef} rows={2} className="rx-query" spellCheck={false} value={draft.query} readOnly={!!draft.rules?.length}
        placeholder="Вставь строку, например с poe2.re" onChange={event => setDraft({...draft,query:event.target.value.replace(/[\r\n]+/g,' '),baseQuery:event.target.value})}/></label>
    <small className={draft.query.length > searchLimit ? 'delta-neg' : 'muted'}>{draft.query.length} / {searchLimit} символов{draft.query.length > searchLimit ? ' — игра не примет такую длинную строку' : ''}</small>
    <RegexModPicker key={draft.id || draft.category} draft={draft} onChange={setDraft}/>
    {!!draft.rules?.length && <details><summary>Изменить основу строки вручную</summary><label>Основа без модов
      <input value={draft.baseQuery ?? ''} onChange={event => setDraft(withRegexRules({...draft,baseQuery:event.target.value},draft.rules ?? []))}/>
    </label></details>}
    <label className="rx-check"><input type="checkbox" checked={quick} onChange={event => setQuick(event.target.checked)}/>
      <span><b>Быстрая вставка</b> — эта строка вставится в игре одним сочетанием, без меню</span></label>
    <div className="actions rx-edit-actions">
      <button className="primary" type="button" disabled={busy || !draft.title.trim() || !draft.query.trim()} onClick={() => {
        const next = {...draft, id:draft.id || crypto.randomUUID()};
        void perform(async () => {
          await update(current => {
            const saved = saveRegexEntry(current, {...next, favorite:current.entries.find(entry => entry.id === next.id)?.favorite ?? next.favorite});
            return {...saved, quickId: quick ? next.id : saved.quickId === next.id ? '' : saved.quickId};
          });
          onClose(next.category.trim() || unfiledRegex);
        }, 'Regex сохранён.');
      }}>Сохранить</button>
      <button type="button" disabled={busy || !draft.query} onClick={() => void perform(() => navigator.clipboard.writeText(draft.query), 'Скопировано.')}>Копировать</button>
      {draft.id && <button type="button" className="rx-danger" disabled={busy} onClick={() => void perform(async () => {
        await update(current => removeRegexEntry(current, draft.id));
        onClose();
      }, 'Regex удалён.')}>Удалить</button>}
    </div>
  </div>;
}

export function RegexSettings({library, update, bindings, onBindings, compact = false}: {
  library: RegexLibrary; update: Update; bindings: Bindings; onBindings: (value: Bindings) => void; compact?: boolean;
}) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function change(edit: Parameters<Update>[0], success = 'Сохранено.') {
    setMessage('');
    setBusy(true);
    try {await update(edit);setMessage(success);}
    catch (issue) {setMessage(String(issue));}
    finally {setBusy(false);}
  }
  const quick = library.entries.find(entry => entry.id === library.quickId);
  const menuKey = bindings['regex-menu']?.key;
  const body = <div className="rx-keys">
    <ol className="rx-how">
      <li><b>Открой сундук или окно с поиском</b><small>Выбор regex открывает поиск и заменяет предыдущий запрос</small></li>
      <li><b>Нажми клавишу</b><small>Появится меню regex или строка вставится сразу</small></li>
      <li><b>Выбери строку</b><small>Exile Desk вставит её в поле поиска сам</small></li>
    </ol>
    <fieldset disabled={busy} className="rx-key-cards">
      <article className="rx-key-card">
        <header><CurrencyIcon id="alchemy" size={26}/><div><h3>Меню всех regex</h3><small>Список папок, внутри — строки. Подходит, когда запросов много.</small></div></header>
        <HotkeyField command="regex-menu" label="Сочетание" bindings={bindings} onChange={onBindings}/>
        <label>Сразу открывать папку<CategorySelect library={library} value={library.menuCategory} blankLabel="Нет — показать все папки"
          onChange={menuCategory => void change(current => ({...current,menuCategory}))}/></label>
      </article>
      <article className="rx-key-card">
        <header><CurrencyIcon id="gold" size={26}/><div><h3>Папка по своей клавише</h3><small>Одна клавиша — сразу нужная папка. Работает, пока открыта игра.</small></div></header>
        <ul className="rx-key-list">{folders(library).map(name => <li key={name}>
          <CurrencyIcon id={categoryIcon(name)} size={18}/><span>{name}</span>
          <ShortcutButton label={'Клавиша папки: ' + name} value={library.categoryKeys?.[name]}
            onChange={key => void change(current => assignRegexShortcut(current,'category',name,key), 'Клавиша папки сохранена.')}/>
        </li>)}</ul>
      </article>
      <article className="rx-key-card">
        <header><CurrencyIcon id="divine" size={26}/><div><h3>Быстрая вставка</h3><small>Одна строка, которую нужно чаще всего, — без меню.</small></div></header>
        <label>Строка<select value={library.quickId} onChange={event => {
          const quickId = event.target.value;
          void change(current => ({...current,quickId}));
        }}>
          <option value="">Не выбрана</option>
          {library.entries.map(entry => <option key={entry.id} value={entry.id}>{entry.category} · {entry.title}</option>)}
        </select></label>
        <HotkeyField command="regex-quick" label="Сочетание" bindings={bindings} onChange={onBindings}/>
        <div className="rx-inline-key"><span>Короткая клавиша в игре</span>
          <ShortcutButton label="Клавиша быстрой вставки" value={library.quickKey}
            onChange={key => void change(current => assignRegexShortcut(current,'main','',key), 'Клавиша сохранена.')}/></div>
        {!quick && <small className="muted">Отметь «Быстрая вставка» в любой строке или выбери её здесь.</small>}
      </article>
    </fieldset>
    <details className="rx-advanced">
      <summary>Дополнительно: глобальные сочетания для папок</summary>
      <p>Эти сочетания работают везде, даже вне игры. Обычно хватает клавиш папок выше.</p>
      {regexCategoryCommands.map((command,index) => <div key={command} className="rx-advanced-row">
        <HotkeyField command={command} label={`Сочетание ${index + 1}`} bindings={bindings} onChange={onBindings}/>
        <label>Открывает папку<CategorySelect library={library} value={library.categoriesByShortcut[command] ?? ''} blankLabel="Все папки"
          onChange={category => void change(current => ({...current,categoriesByShortcut:{...current.categoriesByShortcut,[command]:category}}))}/></label>
      </div>)}
    </details>
    {message && <small role="status">{message}</small>}
  </div>;
  if (compact) return <details>
    <summary>Regex в игре{menuKey ? ` · меню ${shortcutLabel(menuKey)}` : ''}</summary>{body}
  </details>;
  return body;
}

function BulkRegexEditor({category, library, update, onClose}: {
  category: string; library: RegexLibrary; update: Update; onClose: () => void;
}) {
  const selected = category || unfiledRegex;
  const makeRow = () => ({...blank(selected),id:crypto.randomUUID()});
  const [original] = useState(() => new Map(library.entries.filter(entry => !category || entry.category === selected).map(entry => [entry.id,entry])));
  const [rows,setRows] = useState(() => [...original.values(), ...Array.from({length:original.size ? 1 : 3}, makeRow)]);
  const [removed,setRemoved] = useState<string[]>([]);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const edit = (index:number, key:'title'|'query'|'description', value:string) =>
    setRows(current => current.map((item, i) => i === index ? {...item,[key]:value} : item));

  async function save() {
    setError('');setPending(true);
    try {
      await update(current => {
        let next = current;
        for (const id of removed) next = removeRegexEntry(next,id);
        for (const row of rows) {
          const before = original.get(row.id);
          if (!before && !row.title.trim() && !row.query.trim() && !row.description?.trim()) continue;
          if (before && row.title === before.title && row.query === before.query && row.description === before.description) continue;
          const stored = next.entries.find(entry => entry.id === row.id) ?? row;
          if (before && stored === row) throw Error('Запись удалили из другого окна. Открой список заново.');
          next = saveRegexEntry(next, {...stored,title:row.title,description:row.description,query:row.query,
            ...(row.query !== before?.query ? {rules:undefined,baseQuery:undefined} : {})});
        }
        return next;
      });
      onClose();
    } catch (issue) {setError(String(issue));}
    finally {setPending(false);}
  }
  return <form className="regex-bulk" onSubmit={event => {event.preventDefault();void save();}}>
    <p className="muted">Правь названия и строки прямо в таблице. Пустые новые строки не сохранятся.</p>
    {rows.map((entry,index) => <fieldset disabled={pending} className="regex-bulk-row" key={entry.id}>
      <input placeholder="Название" aria-label={'Название ' + (index+1)} value={entry.title} onChange={event => edit(index,'title',event.target.value)}/>
      <input placeholder="Подсказка" aria-label={'Описание ' + (index+1)} value={entry.description ?? ''} onChange={event => edit(index,'description',event.target.value)}/>
      <input placeholder="Строка поиска" aria-label={'Regex ' + (index+1)} value={entry.query} onChange={event => edit(index,'query',event.target.value)}/>
      <button type="button" aria-label={'Убрать строку ' + (index+1)} onClick={() => {
        setRows(current => current.filter(row => row.id !== entry.id));
        if (original.has(entry.id)) setRemoved(current => [...current,entry.id]);
      }}>×</button>
    </fieldset>)}
    <div className="actions">
      <button type="button" disabled={pending} onClick={() => setRows(current => [...current,makeRow()])}>＋ Строка</button>
      <button type="submit" className="primary" disabled={pending}>Сохранить</button>
      <button type="button" disabled={pending} onClick={onClose}>Отмена</button>
    </div>
    {error && <small role="alert">{error}</small>}
  </form>;
}

export function RegexMenu({library, update, command, onClose, onEdit, onPasteStart, onPasteEnd}: {
  library: RegexLibrary; update: Update; command: string; onClose: () => void; onEdit: () => void;
  onPasteStart?: () => void; onPasteEnd?: () => void;
}) {
  const [category,setCategory] = useState(() => regexCategoryForShortcut(library, command));
  const [filter,setFilter] = useState('');
  const [error,setError] = useState('');
  const [editing,setEditing] = useState(false);
  const [selecting,setSelecting] = useState(false);
  const initial = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useOverlayFit(panel);
  useEffect(() => {
    const preferred = regexCategoryForShortcut(library, command);
    if (!initial.current && preferred) {setCategory(preferred);initial.current = true;}
  }, [library, command]);
  const query = filter.trim().toLowerCase();
  const entries = library.entries.filter(entry => (!category || entry.category === category) &&
    (!query || `${entry.title} ${entry.description ?? ''} ${entry.query}`.toLowerCase().includes(query)))
    .sort((a,b) => Number(b.id === library.quickId) - Number(a.id === library.quickId) || Number(!!b.favorite)-Number(!!a.favorite));

  async function select(entry: RegexEntry, copyOnly = false) {
    if (selecting) return;
    setSelecting(true);
    setError('');
    const pasting = isTauri() && !copyOnly;
    if (pasting) onPasteStart?.();
    try {
      if (pasting) {
        await call('paste_overlay_regex', {query:entry.query});
      } else {
        await navigator.clipboard.writeText(entry.query);
        onClose();
      }
    } catch (issue) {setError(String(issue));}
    finally {
      setSelecting(false);
      if (pasting) onPasteEnd?.();
    }
  }
  const folderList = regexCategories(library).filter(name=>library.entries.some(entry=>entry.category===name));
  const browsing = !category && !query && !editing;
  const back = () => {initial.current=true;setCategory('');setFilter('');setEditing(false);search.current?.focus();};
  return <div ref={panel} className="ov-panel rxo" role="region" aria-label="Быстрое меню regex">
    <div className="rxo-bar">
      {category ? <button type="button" className="rxo-crumb" onClick={back} title="Назад к папкам (⌫)">
        <span aria-hidden="true">‹</span>{category}</button>
        : <CurrencyIcon id="alchemy" size={18}/>}
      {!editing && <input ref={search} autoFocus className="rxo-search" aria-label="Найти regex" placeholder={category ? 'Поиск в папке' : 'Поиск по всем regex'} value={filter}
        onChange={event => setFilter(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key === 'Backspace' && !filter && category) {event.preventDefault();back();return;}
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            results.current?.querySelector<HTMLButtonElement>('[data-regex-option]')?.focus();
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!browsing && entries[0]) void select(entries[0]);
            else if (browsing && folderList[0]) results.current?.querySelector<HTMLButtonElement>('[data-regex-option]')?.click();
          }
        }}/>}
      {editing && <span className="rxo-editing">Правка списком</span>}
      {category && <button type="button" className="rxo-icon" onClick={() => setEditing(!editing)} aria-pressed={editing} title="Править папку списком" aria-label="Править папку списком">✎</button>}
      <button type="button" className="rxo-icon" onClick={onEdit} title="Открыть библиотеку в приложении" aria-label="Открыть библиотеку">⚙</button>
    </div>
    {editing ? <BulkRegexEditor key={category} category={category} library={library} update={update} onClose={() => setEditing(false)}/> : <>
    <div className="rxo-list" ref={results} onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if ((event.key === 'Backspace' || event.key === 'ArrowLeft') && category) {event.preventDefault();back();return;}
      if (event.key === 'ArrowRight' && browsing) {(event.target as HTMLElement).click?.();event.preventDefault();return;}
      const step = {ArrowDown:1, ArrowUp:-1}[event.key];
      if (!step) return;
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-regex-option]'));
      const index = options.findIndex(option => option === event.target);
      if (index < 0) return;
      event.preventDefault();
      const next = index + step;
      if (next < 0) search.current?.focus();
      else options[Math.min(next, options.length - 1)]?.focus();
    }}>
      {browsing && entries.filter(entry => entry.favorite || entry.id === library.quickId).map(entry =>
        <button key={entry.id} data-regex-option type="button" className="rxo-folder" disabled={selecting}
          title={entry.query} onClick={() => void select(entry)}><strong>★ {entry.title}</strong>
          {library.favoriteKeys?.[entry.id] && <kbd>{library.favoriteKeys[entry.id]}</kbd>}</button>)}
      {browsing && folderList.map(name=><button type="button" data-regex-option className="rxo-folder" key={name}
        onClick={()=>{initial.current=true;setCategory(name);search.current?.focus();}}>
        <CurrencyIcon id={categoryIcon(name)} size={20}/>
        <strong>{name}</strong>
        {library.categoryKeys?.[name] && <kbd>{library.categoryKeys[name]}</kbd>}
        <small>{library.entries.filter(item=>item.category===name).length}</small>
      </button>)}
      {!browsing && entries.map(entry => <div key={entry.id} className={library.quickId === entry.id ? 'rxo-row quick' : 'rxo-row'}>
        <button type="button" data-regex-option disabled={selecting} onClick={() => void select(entry)} title={entry.query}>
          <strong>{entry.title}</strong>
          {entry.description ? <small>{entry.description}</small> : <code>{entry.query}</code>}
          {!category && <small className="rxo-folder-name">{entry.category}</small>}
        </button>
        {library.favoriteKeys?.[entry.id] && <kbd>{library.favoriteKeys[entry.id]}</kbd>}
        <span className="rxo-row-tools">
          <button type="button" className="rxo-icon" disabled={selecting} onClick={() => void select(entry,true)}
            aria-label={'Скопировать: ' + entry.title} title="Только скопировать">⧉</button>
          <button type="button" className="rxo-icon rxo-star" onClick={() => void update(current => ({...current,quickId:current.quickId === entry.id ? '' : entry.id})).catch(issue => setError(String(issue)))}
            aria-label={'Быстрая вставка: ' + entry.title} aria-pressed={library.quickId === entry.id} title="Быстрая вставка одной клавишей">
            {library.quickId === entry.id ? '★' : '☆'}
          </button>
        </span>
      </div>)}
      {!browsing && !entries.length && <p className="rxo-empty">{query ? 'Ничего не найдено' : 'В папке пока пусто'}</p>}
      {browsing && !folderList.length && <p className="rxo-empty">Сохранённых regex пока нет.<br/>Нажми ⚙, чтобы собрать первый.</p>}
    </div>
    <div className="rxo-hint">{browsing
      ? <><span><kbd>↑↓</kbd> выбор</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span></>
      : <><span><kbd>Enter</kbd> {isTauri() ? 'вставить' : 'копировать'}</span><span><kbd>⌫</kbd> назад</span><span><kbd>Esc</kbd> закрыть</span></>}</div></>}
    {error && <small role="alert" className="rxo-error">{error}</small>}
  </div>;
}
