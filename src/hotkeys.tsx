import React, {useState} from 'react';
import {call} from './native';

const actions = {
  dashboard: 'In-game overlay',
  price: 'Price check item under cursor',
  split: 'Mark split',
  toggle: 'Show or hide HUD',
  edit: 'Move or lock HUD',
  'help-bars': 'Info bars on/off',
  rewards: 'Reward prices on screen',
  'map-mods': 'Read map mods',
  'vaal-street': 'Vaal Street panel',
  reprice: 'Quick reprice a listed item',

  'regex-menu': 'Regex menu',
  'regex-quick': 'Paste selected regex',
  'regex-category-1': 'Category menu 1',
  'regex-category-2': 'Category menu 2',
  'regex-category-3': 'Category menu 3',
};
export type HotkeyCommand = keyof typeof actions;
export type Bindings = Partial<Record<HotkeyCommand | 'widescreen', {key: string; error: string | null}>>;
export const shortcutLabel = (key: string) => key.replace(/Control/gi, 'Ctrl');

/** One global shortcut with its own save button, for places that explain a single command in context. */
export function HotkeyField({command, label, bindings, onChange}: {command: HotkeyCommand; label: string; bindings: Bindings; onChange: (bindings: Bindings) => void}) {
  const binding = bindings[command];
  const [value, setValue] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const current = value ?? binding?.key ?? '';
  async function update(key: string) {
    setBusy(true);
    setMessage('');
    try {
      await call('set_hotkey', {command, key});
      onChange(await call<Bindings>('hotkey_settings'));
      setValue(undefined);
      setMessage('Saved');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return <form className="hotkey-field" onSubmit={e => {e.preventDefault();void update(current);}}>
    <label>{label}<input value={current} placeholder="Control+Shift+R" disabled={!binding} onChange={e => setValue(e.target.value)}/></label>
    {value !== undefined && value !== (binding?.key ?? '') && <button disabled={busy || !current.trim()}>Save</button>}
    {!binding && <small>Works in the Windows app</small>}
    {binding?.error && <small role="alert">Couldn't register this shortcut.</small>}
    {message && <small role="status">{message}</small>}
  </form>;
}

export function HotkeySettings({bindings, onChange, regex = false}: {bindings: Bindings; onChange: (bindings: Bindings) => void; regex?: boolean}) {
  const [draft, setDraft] = useState<Partial<Record<keyof typeof actions, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function update(command: keyof typeof actions, key: string) {
    setBusy(true);
    setMessage('');
    try {
      await call('set_hotkey', {command, key});
      onChange(await call<Bindings>('hotkey_settings'));
      setDraft(previous => ({...previous, [command]: undefined}));
      setMessage('Shortcut saved.');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hotkey-list">
      {!regex && bindings.widescreen?.error && <p className="ui-notice ui-notice-warning" role="alert">F2 wide mode is unavailable: {bindings.widescreen.error}</p>}
      {Object.entries(actions).filter(([id]) => id.startsWith('regex-') === regex).map(([id, title]) => {
        const command = id as keyof typeof actions;
        const binding = bindings[command];
        const value = draft[command] ?? binding?.key ?? '';
        const changed = draft[command] !== undefined && draft[command] !== (binding?.key ?? '');
        return (
          <form
            key={command}
            className="hotkey-row"
            onSubmit={e => {
              e.preventDefault();
              void update(command, value);
            }}
          >
            <span className="hotkey-name">{title}{binding?.error && <small role="alert">Couldn't register</small>}</span>
            <input
              aria-label={title}
              value={value}
              placeholder="Control+Shift+F9"
              onChange={e => setDraft({...draft, [command]: e.target.value})}
            />
            <button className={changed ? 'primary' : ''} disabled={busy || !binding || !value.trim() || !changed}>Apply</button>
            <button type="button" className="ghost" disabled={busy || !binding || (command.startsWith('regex-category-') && !binding.key)}
              onClick={() => void update(command, '')}>
              {command.startsWith('regex-category-') ? 'Clear' : 'Default'}
            </button>
          </form>
        );
      })}
      {message && <small role="status">{message}</small>}
    </div>
  );
}
