import {useEffect, useRef, useState} from 'react';
import {
  assignRegexShortcut, initialRegexLibrary, mapsRegexCategory, organizeRegexLibrary, regexCategories, regexCategoryCommands, regexCategoryForShortcut,
  regexLibraryKey, relicsRegexCategory, removeRegexEntry, saveRegexEntry, standardRegexCategories, tabletsRegexCategory, unfiledRegex,
  vendorRegexCategory, withRegexRules,
  type RegexEntry, type RegexLibrary,
} from '../shared/regexLibrary';
import {searchLimit} from '../shared/searchQuery';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {broadcast, call, isTauri, read, subscribe, useOverlayFit} from './native';
import {Help} from './ui/components';
import {CurrencyIcon} from './currencyArt';
import {RegexModPicker} from './regexModPicker';
import vendorPresets from './vendor-presets.json';
import './regex.css';

const changed = 'regex-library-changed';
type Update = (edit: (library: RegexLibrary) => RegexLibrary) => Promise<void>;
export type BuilderKind = 'waystones' | 'tablets' | 'relics' | 'custom' | 'vendor';
const blank = (category = unfiledRegex): RegexEntry => ({id: '', title: '', category, query: ''});
const icons: Record<string,string> = {[vendorRegexCategory]:'gold',[mapsRegexCategory]:'waystone',[tabletsRegexCategory]:'Ritual Tablet',[relicsRegexCategory]:'chaos'};
const categoryIcon = (category: string) => icons[category] ?? 'alchemy';
const folderHints: Record<string,string> = {
  [vendorRegexCategory]: 'Vendor search strings: gear for your build while levelling through the campaign',
  [mapsRegexCategory]: 'Filter out Waystones with dangerous mods or find the profitable ones',
  [tabletsRegexCategory]: 'Atlas Tablets with the loot or mechanic you want',
  [relicsRegexCategory]: 'Relics for the Trial of the Sekhemas',
  [unfiledRegex]: 'Searches without a folder',
};
const builderFor: Record<string,BuilderKind> = {[vendorRegexCategory]:'vendor',[mapsRegexCategory]:'waystones',[tabletsRegexCategory]:'tablets',[relicsRegexCategory]:'relics'};
const folders = (library: RegexLibrary) => [...new Set([...standardRegexCategories,...regexCategories(library)])];

function ShortcutButton({value, onChange, label, empty = 'Assign'}: {value?:string; onChange:(value:string)=>void; label:string; empty?: string}) {
  const [recording,setRecording] = useState(false);
  return <span className="regex-shortcut-picker">
    <button type="button" aria-label={label} aria-pressed={recording} data-empty={!value} onBlur={() => setRecording(false)}
      title="A digit or F-key, or a combination with Ctrl / Alt / Shift"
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
      }}><kbd>{recording ? 'Press a key…' : value || empty}</kbd></button>
    {!!value && <button type="button" className="regex-shortcut-clear" aria-label={'Clear: ' + label} onClick={() => onChange('')}>×</button>}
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
    throw Error('The library was changed in another window. Save again.');
  };
  return {library, update, error};
}

function CategorySelect({library, value, onChange, blankLabel = 'All folders'}: {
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
  const [category, setCategory] = useState(draft.query ? draft.category : vendorRegexCategory);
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
  const build = builderFor[category] ?? (category === vendorRegexCategory || !category ? 'custom' : undefined);

  return <div className="rx-lib">
    <nav className="rx-folders" aria-label="Regex folders">
      <small className="rx-folders-title">Folders</small>
      <button type="button" aria-pressed={!category} onClick={() => choose('')}>
        <span className="rx-folder-icon">☰</span><span>All</span><small>{library.entries.length}</small>
      </button>
      {[...categories, ...(count(unfiledRegex) && !categories.includes(unfiledRegex) ? [unfiledRegex] : [])].map(name =>
        <button key={name} type="button" aria-pressed={category === name} onClick={() => choose(name)}>
          <CurrencyIcon id={categoryIcon(name)} size={20}/><span>{name}</span>
          {library.categoryKeys?.[name] && <kbd title="In-game folder key">{library.categoryKeys[name]}</kbd>}
          <small>{count(name)}</small>
        </button>)}
      {addingCategory ? <form className="rx-new-folder" onSubmit={event => {
        event.preventDefault();
        const name = newCategory.trim();
        if (!name) return;
        void perform(async () => {
          await update(current => ({...current,customCategories:[...new Set([...(current.customCategories ?? []),name])]}));
          choose(name);setNewCategory('');setAddingCategory(false);
        }, 'Folder added.');
      }}>
        <input autoFocus aria-label="Folder name" placeholder="Folder name" value={newCategory}
          onChange={event => setNewCategory(event.target.value)} maxLength={70}
          onKeyDown={event => {if (event.key === 'Escape') setAddingCategory(false);}}/>
        <button disabled={!newCategory.trim() || busy}>OK</button>
      </form> : <button type="button" className="rx-add-folder" onClick={() => setAddingCategory(true)}>＋ New folder</button>}
    </nav>

    <div className="rx-lib-main">
      {open ? <EntryEditor library={library} update={update} draft={draft} setDraft={setDraft} inputRef={inputRef} categories={categories}
        busy={busy} perform={perform} onClose={saved => {setEditing(false);setDraft(blank());if (saved) setCategory(saved);}}/> : <>
      <div className="rx-folder-head">
        <div>
          <h2>{category || 'All regex'}</h2>
          <p>{category ? folderHints[category] ?? 'Your folder' : 'All saved search strings'}</p>
        </div>
        {visible.length > 0 && <div className="actions">
          {onBuild && build && <button type="button" onClick={() => onBuild(build)}>Open in builder</button>}
          <button className="primary" type="button" onClick={() => {setBulk(false);setDraft(blank(category || undefined));setEditing(true);}}>＋ Paste your own regex</button>
        </div>}
      </div>

      {!!category && count(category) > 0 && <div className="rx-hotkey-strip">
        <span className="ui-row" style={{gap: 6}}><b>Folder hotkey</b><Help>Press it in game with the stash or vendor search open: a list of this folder's strings appears to pick from.</Help></span>
        <ShortcutButton label={'Folder key: ' + category} value={library.categoryKeys?.[category]}
          onChange={key => void perform(() => update(current => assignRegexShortcut(current,'category',category,key)), 'Folder key saved.')}/>
      </div>}

      {bulk ? <BulkRegexEditor key={category} category={category} library={library} update={update} onClose={() => setBulk(false)}/> : <>
        {(visible.length > 4 || needle) && <input className="rx-filter" aria-label="Find regex" placeholder="Find by name or string"
          value={filter} onChange={event => setFilter(event.target.value)}/>}
        <ul className="rx-entries">
          {visible.map(entry => <li key={entry.id} className="rx-entry">
            <button type="button" className="rx-entry-body" onClick={() => {setDraft(entry);setEditing(true);}} title="Open and edit">
              <span className="rx-entry-title">
                <strong>{entry.title}</strong>
                {!category && <small className="rx-entry-folder">{entry.category}</small>}
                {library.quickId === entry.id && <span className="rx-tag">Quick paste</span>}
              </span>
              {entry.description && <small>{entry.description}</small>}
              <code>{entry.query}</code>
            </button>
            <div className="rx-entry-actions">
              <ShortcutButton label={'Regex key: ' + entry.title} value={library.favoriteKeys?.[entry.id]} empty="Key"
                onChange={key => void perform(() => update(current => {
                  const next = assignRegexShortcut(current,'favorite',entry.id,key);
                  return key ? {...next,entries:next.entries.map(item => item.id === entry.id ? {...item,favorite:true} : item)} : next;
                }), key ? 'Key saved: in game it pastes this string right away.' : 'Key cleared.')}/>
              <button type="button" onClick={() => void perform(() => navigator.clipboard.writeText(entry.query), 'Copied.')}>Copy</button>
            </div>
          </li>)}
        </ul>
        {!visible.length && <div className="rx-empty-state">
          <CurrencyIcon id={categoryIcon(category)} size={44}/>
          <strong>{needle ? 'Nothing found' : category ? `The “${category}” folder is empty` : 'No saved regex yet'}</strong>
          {!needle && <p>Build a string in the builder by ticking the mods you want, or paste a ready one, e.g. from poe2.re.</p>}
          {!needle && <div className="actions">
            {onBuild && build && <button type="button" className="primary" onClick={() => onBuild(build)}>Build regex{category ? ' for: ' + category.toLowerCase() : ''}</button>}
            <button type="button" onClick={() => {setDraft(blank(category || undefined));setEditing(true);}}>Paste your own</button>
          </div>}
        </div>}
        {visible.length > 1 && <button type="button" className="rx-bulk-toggle" onClick={() => setBulk(true)}>Edit the whole folder as a list</button>}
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
      <div><h2>{draft.id ? 'Edit regex' : 'New regex'}</h2><p>The string is saved to a folder and shows up in the overlay menu.</p></div>
      <button type="button" onClick={() => onClose()} aria-label="Close without saving">Cancel</button>
    </div>
    <div className="fields">
      <label>Name<input autoFocus value={draft.title} placeholder="E.g. T15 maps without curses" onChange={event => setDraft({...draft,title:event.target.value})}/></label>
      <label>Folder<select value={draft.category} onChange={event => setDraft({...draft,category:event.target.value})}>
        {[...new Set([...options, unfiledRegex])].map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <label>Hint · shown in the overlay under the name
      <input value={draft.description ?? ''} placeholder="What this string highlights" onChange={event => setDraft({...draft,description:event.target.value})}/></label>
    <label>In-game search string
      <textarea ref={inputRef} rows={2} className="rx-query" spellCheck={false} value={draft.query} readOnly={!!draft.rules?.length}
        placeholder="Paste a string, e.g. from poe2.re" onChange={event => setDraft({...draft,query:event.target.value.replace(/[\r\n]+/g,' '),baseQuery:event.target.value})}/></label>
    <small className={draft.query.length > searchLimit ? 'delta-neg' : 'muted'}>{draft.query.length} / {searchLimit} characters{draft.query.length > searchLimit ? ' — the game will not accept a string this long' : ''}</small>
    <RegexModPicker key={draft.id || draft.category} draft={draft} onChange={setDraft}/>
    {!!draft.rules?.length && <details><summary>Edit the base string manually</summary><label>Base without mods
      <input value={draft.baseQuery ?? ''} onChange={event => setDraft(withRegexRules({...draft,baseQuery:event.target.value},draft.rules ?? []))}/>
    </label></details>}
    <label className="rx-check"><input type="checkbox" checked={quick} onChange={event => setQuick(event.target.checked)}/>
      <span><b>Quick paste</b> — this string is pasted in game with one shortcut, no menu</span></label>
    <div className="actions rx-edit-actions">
      <button className="primary" type="button" disabled={busy || !draft.title.trim() || !draft.query.trim()} onClick={() => {
        const next = {...draft, id:draft.id || crypto.randomUUID()};
        void perform(async () => {
          await update(current => {
            const saved = saveRegexEntry(current, {...next, favorite:current.entries.find(entry => entry.id === next.id)?.favorite ?? next.favorite});
            return {...saved, quickId: quick ? next.id : saved.quickId === next.id ? '' : saved.quickId};
          });
          onClose(next.category.trim() || unfiledRegex);
        }, 'Regex saved.');
      }}>Save</button>
      <button type="button" disabled={busy || !draft.query} onClick={() => void perform(() => navigator.clipboard.writeText(draft.query), 'Copied.')}>Copy</button>
      {draft.id && <button type="button" className="rx-danger" disabled={busy} onClick={() => void perform(async () => {
        await update(current => removeRegexEntry(current, draft.id));
        onClose();
      }, 'Regex deleted.')}>Delete</button>}
    </div>
  </div>;
}

export function RegexSettings({library, update, bindings, onBindings, compact = false}: {
  library: RegexLibrary; update: Update; bindings: Bindings; onBindings: (value: Bindings) => void; compact?: boolean;
}) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function change(edit: Parameters<Update>[0], success = 'Saved.') {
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
      <li><b>Open your stash or a window with search</b><small>Picking a regex opens the search and replaces the previous query</small></li>
      <li><b>Press the key</b><small>The regex menu appears, or the string is pasted right away</small></li>
      <li><b>Pick a string</b><small>Exile Desk pastes it into the search field for you</small></li>
    </ol>
    <fieldset disabled={busy} className="rx-key-cards">
      <article className="rx-key-card">
        <header><CurrencyIcon id="alchemy" size={26}/><div><h3>Menu of all regex</h3><small>A list of folders with strings inside. Good when you have many searches.</small></div></header>
        <HotkeyField command="regex-menu" label="Shortcut" bindings={bindings} onChange={onBindings}/>
        <label>Open folder directly<CategorySelect library={library} value={library.menuCategory} blankLabel="No — show all folders"
          onChange={menuCategory => void change(current => ({...current,menuCategory}))}/></label>
      </article>
      <article className="rx-key-card">
        <header><CurrencyIcon id="gold" size={26}/><div><h3>Folder on its own key</h3><small>One key opens the folder you need. Works while the game is open.</small></div></header>
        <ul className="rx-key-list">{folders(library).map(name => <li key={name}>
          <CurrencyIcon id={categoryIcon(name)} size={18}/><span>{name}</span>
          <ShortcutButton label={'Folder key: ' + name} value={library.categoryKeys?.[name]}
            onChange={key => void change(current => assignRegexShortcut(current,'category',name,key), 'Folder key saved.')}/>
        </li>)}</ul>
      </article>
      <article className="rx-key-card">
        <header><CurrencyIcon id="divine" size={26}/><div><h3>Quick paste</h3><small>The one string you need most often — no menu.</small></div></header>
        <label>String<select value={library.quickId} onChange={event => {
          const quickId = event.target.value;
          void change(current => ({...current,quickId}));
        }}>
          <option value="">Not selected</option>
          {library.entries.map(entry => <option key={entry.id} value={entry.id}>{entry.category} · {entry.title}</option>)}
        </select></label>
        <HotkeyField command="regex-quick" label="Shortcut" bindings={bindings} onChange={onBindings}/>
        <div className="rx-inline-key"><span>Short in-game key</span>
          <ShortcutButton label="Quick paste key" value={library.quickKey}
            onChange={key => void change(current => assignRegexShortcut(current,'main','',key), 'Key saved.')}/></div>
        {!quick && <small className="muted">Tick “Quick paste” on any string or pick it here.</small>}
      </article>
    </fieldset>
    <details className="rx-advanced">
      <summary>Advanced: global shortcuts for folders</summary>
      <p>These shortcuts work everywhere, even outside the game. The folder keys above are usually enough.</p>
      {regexCategoryCommands.map((command,index) => <div key={command} className="rx-advanced-row">
        <HotkeyField command={command} label={`Shortcut ${index + 1}`} bindings={bindings} onChange={onBindings}/>
        <label>Opens folder<CategorySelect library={library} value={library.categoriesByShortcut[command] ?? ''} blankLabel="All folders"
          onChange={category => void change(current => ({...current,categoriesByShortcut:{...current.categoriesByShortcut,[command]:category}}))}/></label>
      </div>)}
    </details>
    {message && <small role="status">{message}</small>}
  </div>;
  if (compact) return <details>
    <summary>In-game regex{menuKey ? ` · menu ${shortcutLabel(menuKey)}` : ''}</summary>{body}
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
          if (before && stored === row) throw Error('This entry was deleted in another window. Reopen the list.');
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
    <p className="muted">Edit names and strings right in the table. Empty new rows are not saved.</p>
    {rows.map((entry,index) => <fieldset disabled={pending} className="regex-bulk-row" key={entry.id}>
      <input placeholder="Name" aria-label={'Name ' + (index+1)} value={entry.title} onChange={event => edit(index,'title',event.target.value)}/>
      <input placeholder="Hint" aria-label={'Description ' + (index+1)} value={entry.description ?? ''} onChange={event => edit(index,'description',event.target.value)}/>
      <input placeholder="Search string" aria-label={'Regex ' + (index+1)} value={entry.query} onChange={event => edit(index,'query',event.target.value)}/>
      <button type="button" aria-label={'Remove row ' + (index+1)} onClick={() => {
        setRows(current => current.filter(row => row.id !== entry.id));
        if (original.has(entry.id)) setRemoved(current => [...current,entry.id]);
      }}>×</button>
    </fieldset>)}
    <div className="actions">
      <button type="button" disabled={pending} onClick={() => setRows(current => [...current,makeRow()])}>＋ Row</button>
      <button type="submit" className="primary" disabled={pending}>Save</button>
      <button type="button" disabled={pending} onClick={onClose}>Cancel</button>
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
  return <div ref={panel} className="ov-panel rxo" role="region" aria-label="Quick regex menu">
    <div className="rxo-bar">
      {category ? <button type="button" className="rxo-crumb" onClick={back} title="Back to folders (⌫)">
        <span aria-hidden="true">‹</span>{category}</button>
        : <CurrencyIcon id="alchemy" size={18}/>}
      {!editing && <input ref={search} autoFocus className="rxo-search" aria-label="Find regex" placeholder={category ? 'Search in folder' : 'Search all regex'} value={filter}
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
      {editing && <span className="rxo-editing">List editing</span>}
      {category && <button type="button" className="rxo-icon" onClick={() => setEditing(!editing)} aria-pressed={editing} title="Edit folder as a list" aria-label="Edit folder as a list">✎</button>}
      <button type="button" className="rxo-icon" onClick={onEdit} title="Open the library in the app" aria-label="Open library">⚙</button>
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
            aria-label={'Copy: ' + entry.title} title="Copy only">⧉</button>
          <button type="button" className="rxo-icon rxo-star" onClick={() => void update(current => ({...current,quickId:current.quickId === entry.id ? '' : entry.id})).catch(issue => setError(String(issue)))}
            aria-label={'Quick paste: ' + entry.title} aria-pressed={library.quickId === entry.id} title="Quick paste with one key">
            {library.quickId === entry.id ? '★' : '☆'}
          </button>
        </span>
      </div>)}
      {!browsing && !entries.length && <p className="rxo-empty">{query ? 'Nothing found' : 'This folder is empty'}</p>}
      {browsing && !folderList.length && <p className="rxo-empty">No saved regex yet.<br/>Press ⚙ to build your first one.</p>}
    </div>
    <div className="rxo-hint">{browsing
      ? <><span><kbd>↑↓</kbd> select</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></>
      : <><span><kbd>Enter</kbd> {isTauri() ? 'paste' : 'copy'}</span><span><kbd>⌫</kbd> back</span><span><kbd>Esc</kbd> close</span></>}</div></>}
    {error && <small role="alert" className="rxo-error">{error}</small>}
  </div>;
}
