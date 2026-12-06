import {useEffect, useRef, type KeyboardEvent} from 'react';
import {CurrencyIcon} from './currencyArt';
import {useOverlayFit} from './native';

type Tool = {id: string; icon: string};

/** In-game actions shown as full rows above the section grid. */
const ACTIONS: Record<string, {title: string; hint: string}> = {
  Regex: {title: 'Вставить regex', hint: 'Строка поиска в тайник или у торговца'},
  'Проверка': {title: 'Проверить предмет', hint: 'Скопируй предмет в игре по Ctrl+C'},
};

/** Compact launcher opened at the cursor in game: quick actions first, then every section. */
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
  useOverlayFit(root);
  useEffect(() => root.current?.querySelector<HTMLButtonElement>('[data-launch]')?.focus(), []);
  const actions = tools.filter(tool => ACTIONS[tool.id]);
  const sections = tools.filter(tool => !ACTIONS[tool.id]);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-launch]'));
    const index = options.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const grid = index >= actions.length;
    const step = {ArrowRight: 1, ArrowLeft: -1, ArrowDown: grid ? 3 : 1, ArrowUp: grid ? -3 : -1}[event.key];
    if (!step) return;
    event.preventDefault();
    const next = index + step;
    options[Math.max(0, Math.min(options.length - 1, next < actions.length && grid && step === -3 ? actions.length - 1 : next))]?.focus();
  }

  return (
    <div ref={root} className="ov-panel launcher" role="menu" aria-label="Быстрый выбор" onKeyDown={move}>
      <div className="ov-title">
        <CurrencyIcon id="waystone" size={16} />
        <span>Exile Desk</span>
        <button type="button" className="ov-close" onClick={onClose} aria-label="Закрыть оверлей">Esc</button>
      </div>
      <div className="launcher-actions">
        {actions.map(tool => (
          <button type="button" role="menuitem" data-launch key={tool.id} onClick={() => open(tool.id)}>
            <CurrencyIcon id={tool.icon} size={24} />
            <span>
              <strong>{ACTIONS[tool.id].title}</strong>
              <small>{ACTIONS[tool.id].hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="ov-label">Открыть раздел</div>
      <div className="launcher-grid">
        {sections.map(tool => (
          <button type="button" role="menuitem" data-launch key={tool.id} onClick={() => open(tool.id)}>
            <CurrencyIcon id={tool.icon} size={22} />
            <span>{tool.id}</span>
          </button>
        ))}
        <button type="button" role="menuitem" data-launch onClick={() => open('Инструменты')}>
          <span className="launcher-more" aria-hidden="true">⋯</span>
          <span>Все разделы</span>
        </button>
      </div>
    </div>
  );
}
