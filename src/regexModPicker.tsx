import {useState} from 'react';
import {canonicalRegexCategory, mapsRegexCategory, relicsRegexCategory, tabletsRegexCategory, type RegexEntry, withRegexRules} from '../shared/regexLibrary';
import type {SearchCondition} from '../shared/searchQuery';
import catalog from './poe2Catalog.json';

const groups: Record<string, 'waystones' | 'tablets' | 'relics'> = {
  [mapsRegexCategory]:'waystones', [tabletsRegexCategory]:'tablets', [relicsRegexCategory]:'relics',
};
const modes = [
  {mode:'required', label:'Required', glyph:'Must'},
  {mode:'any', label:'One of these', glyph:'Any'},
  {mode:'exclude', label:'Exclude', glyph:'Not'},
] as const;

export function RegexModPicker({draft, onChange}: {draft: RegexEntry; onChange: (entry: RegexEntry) => void}) {
  const [filter,setFilter] = useState('');
  const group = groups[canonicalRegexCategory(draft.category)];
  if (!group && !draft.rules?.length) return null;
  const rules = draft.rules ?? [];
  const mods = group ? catalog[group].filter(mod => mod.text.toLowerCase().includes(filter.trim().toLowerCase())) : [];
  function toggle(label: string, pattern: string, mode: SearchCondition) {
    const active = rules.find(rule => rule.pattern === pattern);
    onChange(withRegexRules(draft, [...rules.filter(rule => rule.pattern !== pattern),
      ...(active?.mode === mode ? [] : [{label, pattern, mode}])]));
  }
  return <div className="regex-mod-picker">
    {rules.length > 0 && <div className="actions" aria-label="Selected mods">
      {rules.map(rule => <button key={rule.pattern} type="button" data-mode={rule.mode}
        onClick={() => toggle(rule.label,rule.pattern,rule.mode)} aria-label={'Remove mod: ' + rule.label}>
        {modes.find(item => item.mode === rule.mode)?.glyph} {rule.label} ×
      </button>)}
    </div>}
    {group && <details>
      <summary>Add mods to the string</summary>
      <small>Must — required on the item · Any — one of the ticked mods is enough · Not — exclude</small>
      <input aria-label="Find a mod for the regex" placeholder="Find a mod by its text" value={filter}
        onChange={event => setFilter(event.target.value)}/>
      <div className="regex-mod-rows">
        {mods.slice(0,40).map(mod => <div key={mod.text}>
          <span>{mod.text}</span>{modes.map(({mode,label,glyph}) => <button key={mode} type="button"
            aria-label={label + ': ' + mod.text} data-mode={mode}
            aria-pressed={rules.some(rule => rule.pattern === mod.regex && rule.mode === mode)}
            onClick={() => toggle(mod.text,mod.regex,mode)}>{glyph}</button>)}
        </div>)}
        {!mods.length && <small>No mods found.</small>}
        {mods.length > 40 && <small>Narrow your search to see more mods.</small>}
      </div>
    </details>}
  </div>;
}
