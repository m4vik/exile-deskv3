import {useEffect, useRef, useState, type KeyboardEvent} from 'react';
import {CurrencyIcon} from './currencyArt';
import {subscribe, useOverlayFit} from './native';

type Tool = {id: string; icon: string};

/** In-game actions shown as full rows above the section grid. */
const ACTIONS: Record<string, {title: string; key?: string}> = {
  Regex: {title: 'Paste regex'},
  'Price check': {title: 'Price check', key: 'Ctrl+D'},
};

/**
 * Quick pick opened at the cursor in game. Tap the hotkey: it stays open. Hold the hotkey: aim at
 * an entry and let go to open it (letting go over nothing closes the pick).
 */
export function QuickWheel({
  tools,
  open,
  onClose,
}: {
  tools: readonly Tool[];
  open: (page: string) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const aimed = useRef<string | null>(null);
  // The first entry is focused on open; that focus is not an aim until the arrows are used.
  const usedKeys = useRef(false);
  const [aim, setAim] = useState<string | null>(null);
  const [held, setHeld] = useState(false);
  useOverlayFit(root);
  useEffect(() => root.current?.querySelector<HTMLButtonElement>('[data-launch]')?.focus(), []);
  const actions = tools.filter(tool => ACTIONS[tool.id]);
  const sections = tools.filter(tool => !ACTIONS[tool.id]);

  useEffect(() => {
    const subs = [
      subscribe('overlay-hold', () => setHeld(true)),
      subscribe('overlay-release', () => {
        setHeld(false);
        const target = aimed.current;
        if (target) open(target); else onClose();
      }),
    ];
    return () => {for (const sub of subs) void sub.then(stop => stop());};
  }, [open, onClose]);

  const point = (id: string | null) => {aimed.current = id; setAim(id);};

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-launch]'));
    const index = options.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const grid = index >= actions.length;
    const step = {ArrowRight: 1, ArrowLeft: -1, ArrowDown: grid ? 3 : 1, ArrowUp: grid ? -3 : -1}[event.key];
    if (!step) return;
    usedKeys.current = true;
    event.preventDefault();
    const next = index + step;
    options[Math.max(0, Math.min(options.length - 1, next < actions.length && grid && step === -3 ? actions.length - 1 : next))]?.focus();
  }

  const entry = (id: string) => ({
    'data-launch': '', role: 'menuitem', type: 'button' as const, onClick: () => open(id),
    className: aim === id ? 'is-aimed' : undefined,
    onMouseEnter: () => point(id), onFocus: () => {if (usedKeys.current) point(id);},
  });

  return (
    <div ref={root} className={'ov-panel launcher' + (held ? ' is-held' : '')} role="menu" aria-label="Quick pick" onKeyDown={move}
      onMouseLeave={() => point(null)}>
      <div className="ov-title">
        <CurrencyIcon id="waystone" size={16} />
        <span>Exile Desk</span>
        <button type="button" className="ov-close" onClick={onClose} aria-label="Close overlay">Esc</button>
      </div>
      <div className="launcher-actions">
        {actions.map(tool => (
          <button key={tool.id} {...entry(tool.id)}>
            <CurrencyIcon id={tool.icon} size={24} />
            <strong>{ACTIONS[tool.id].title}</strong>
            {ACTIONS[tool.id].key ? <kbd>{ACTIONS[tool.id].key}</kbd> : <span/>}
          </button>
        ))}
      </div>
      <div className="ov-label">Sections</div>
      <div className="launcher-grid">
        {sections.map(tool => (
          <button key={tool.id} {...entry(tool.id)}>
            <CurrencyIcon id={tool.icon} size={24} />
            <span>{tool.id}</span>
          </button>
        ))}
        <button {...entry('Tools')}>
          <span className="launcher-more" aria-hidden="true">⋯</span>
          <span>All</span>
        </button>
      </div>
      {held && <div className="launcher-hold" role="status">Release to open</div>}
    </div>
  );
}
