import React, {useState} from 'react';
import {call} from './native';

const actions = {
  dashboard: 'Игровой оверлей · быстрый выбор',
  price: 'Прайс-чек предмета (Ctrl+C)',
  split: 'Отметить сплит',
  toggle: 'Показать или скрыть HUD',
  edit: 'Переместить или закрепить HUD',
  'help-bars': 'Инфо-полосы в широком режиме',

  'regex-menu': 'Меню regex',
  'regex-quick': 'Вставить выбранный regex',
  'regex-category-1': 'Меню категории 1',
  'regex-category-2': 'Меню категории 2',
  'regex-category-3': 'Меню категории 3',
};
export type HotkeyCommand = keyof typeof actions;
export type Bindings = Partial<Record<HotkeyCommand | 'widescreen', {key: string; error: string | null}>>;
export const shortcutLabel = (key: string) => key.replace(/Control/gi, 'Ctrl').replace(/Space/gi, 'Пробел');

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
      setMessage('Сохранено');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return <form className="hotkey-field" onSubmit={e => {e.preventDefault();void update(current);}}>
    <label>{label}<input value={current} placeholder="Control+Shift+R" disabled={!binding} onChange={e => setValue(e.target.value)}/></label>
    {value !== undefined && value !== (binding?.key ?? '') && <button disabled={busy || !current.trim()}>Сохранить</button>}
    {!binding && <small>Работает в приложении для Windows</small>}
    {binding?.error && <small role="alert">Не удалось зарегистрировать сочетание.</small>}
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
      setMessage('Сочетание сохранено.');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!regex && <h2>Горячие клавиши</h2>}
      {!regex && bindings.widescreen && <p>
        <kbd>F2</kbd> переключает широкое окно PoE по центру, <kbd>Ctrl</kbd> + <kbd>F2</kbd> — широкое окно у верхнего края
        со свободной полосой снизу. В широком режиме <kbd>Ctrl</kbd> + <kbd>↑ / ↓</kbd> двигает окно,
        а <kbd>Shift</kbd> + <kbd>↑ / ↓</kbd> сдвигает его на один пиксель. Инфо-полосы персонажа и прокачки сами не появляются, их включает <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F7</kbd>.
        {bindings.widescreen.error && <small role="alert"> Не удалось включить Widescreen. {bindings.widescreen.error}</small>}
      </p>}
      {Object.entries(actions).filter(([id]) => id.startsWith('regex-') === regex).map(([id, title]) => {
        const command = id as keyof typeof actions;
        const binding = bindings[command];
        const value = draft[command] ?? binding?.key ?? '';
        return (
          <form
            key={command}
            className="actions"
            onSubmit={e => {
              e.preventDefault();
              void update(command, value);
            }}
          >
            <label>
              {title}
              <input
                value={value}
                placeholder="Control+Shift+F9"
                onChange={e => setDraft({...draft, [command]: e.target.value})}
              />
            </label>
            <button disabled={busy || !binding || !value.trim()}>Применить</button>
            <button type="button" disabled={busy || !binding || (command.startsWith('regex-category-') && !binding.key)}
              onClick={() => void update(command, '')}>
              {command.startsWith('regex-category-') ? 'Снять' : 'По умолчанию'}
            </button>
            {binding?.error && <small>Не удалось зарегистрировать сочетание.</small>}
          </form>
        );
      })}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
