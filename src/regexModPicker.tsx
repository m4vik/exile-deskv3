import {useState} from 'react';
import {type RegexEntry, withRegexRules} from '../shared/regexLibrary';
import type {SearchCondition} from '../shared/searchQuery';
import catalog from './poe2Catalog.json';

const groups = {'Карты':'waystones', 'Таблетки':'tablets', 'Реликвии':'relics'} as const;
const modes = [
  {mode:'required', label:'Обязательный', glyph:'Нужен'},
  {mode:'any', label:'Один из вариантов', glyph:'Любой'},
  {mode:'exclude', label:'Исключить', glyph:'Без'},
] as const;

export function RegexModPicker({draft, onChange}: {draft: RegexEntry; onChange: (entry: RegexEntry) => void}) {
  const [filter,setFilter] = useState('');
  const group = groups[draft.category as keyof typeof groups];
  if (!group && !draft.rules?.length) return null;
  const rules = draft.rules ?? [];
  const mods = group ? catalog[group].filter(mod => mod.text.toLowerCase().includes(filter.trim().toLowerCase())) : [];
  function toggle(label: string, pattern: string, mode: SearchCondition) {
    const active = rules.find(rule => rule.pattern === pattern);
    onChange(withRegexRules(draft, [...rules.filter(rule => rule.pattern !== pattern),
      ...(active?.mode === mode ? [] : [{label, pattern, mode}])]));
  }
  return <div className="regex-mod-picker">
    {rules.length > 0 && <div className="actions" aria-label="Выбранные моды">
      {rules.map(rule => <button key={rule.pattern} type="button" data-mode={rule.mode}
        onClick={() => toggle(rule.label,rule.pattern,rule.mode)} aria-label={'Убрать мод: ' + rule.label}>
        {modes.find(item => item.mode === rule.mode)?.glyph} {rule.label} ×
      </button>)}
    </div>}
    {group && <details>
      <summary>Добавить моды к строке</summary>
      <small>Нужен — обязательно на предмете · Любой — хватит одного из отмеченных · Без — исключить</small>
      <input aria-label="Найти мод для regex" placeholder="Найти мод по английскому тексту" value={filter}
        onChange={event => setFilter(event.target.value)}/>
      <div className="regex-mod-rows">
        {mods.slice(0,40).map(mod => <div key={mod.text}>
          <span>{mod.text}</span>{modes.map(({mode,label,glyph}) => <button key={mode} type="button"
            aria-label={label + ': ' + mod.text} data-mode={mode}
            aria-pressed={rules.some(rule => rule.pattern === mod.regex && rule.mode === mode)}
            onClick={() => toggle(mod.text,mod.regex,mode)}>{glyph}</button>)}
        </div>)}
        {!mods.length && <small>Моды не найдены.</small>}
        {mods.length > 40 && <small>Уточни поиск, чтобы увидеть остальные моды.</small>}
      </div>
    </details>}
  </div>;
}
