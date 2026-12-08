import {craftCategories, craftRecipes, type CraftCategory} from './craftRecipes';
import React, {useEffect, useState} from 'react';
import {ItemArt} from './atlasCatalog';
import {encodeTradeQuery} from '../shared/tradeQuery';
import {call, read} from './native';
import {ItemIcon, openLink} from './ui/components';
import {UiIcon} from './ui/icons';
import {poe2dbUrl} from '../shared/itemInfo';
import './craft.css';

const RARITY_LABEL = {normal: 'Normal', magic: 'Magic', rare: 'Rare'} as const;

/** Icon of an item or currency with its name on hover; falls back to the name only where no art exists. */
function Tool({name, size = 30}: {name: string; size?: number}) {
  return <span className="rc-tool"><ItemIcon id={name} size={size} link={false}/></span>;
}

export function ReadyCrafts({onBudget}: {onBudget: (title: string, items: {name: string; quantity: number}[]) => void}) {
  const [selected, setSelected] = useState(0);
  const [category, setCategory] = useState<CraftCategory>('weapons');
  const [position, setPosition] = useState(0);
  const [league, setLeague] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {void read('league', 'Standard').then(setLeague).catch(e => setMessage(String(e)));}, []);
  const recipe = craftRecipes[selected];
  const materials = new Map<string, number>();
  for (const stage of recipe.steps) {
    for (const name of [stage.item, ...(stage.extra ?? [])]) if (name !== recipe.base || !materials.has(name)) materials.set(name, (materials.get(name) ?? 0) + 1);
  }
  const openBase = async () => {
    try {await call('trade_link', {url: await encodeTradeQuery(league, {status: {option: 'securable'}, type: recipe.base,
      filters: {type_filters: {filters: {rarity: {option: recipe.baseRarity ?? 'magic'}}},
        misc_filters: {filters: {corrupted: {option: 'false'}, ...(recipe.minItemLevel || recipe.maxItemLevel ? {ilvl: {min: recipe.minItemLevel, max: recipe.maxItemLevel}} : {})}}}}), open: true});}
    catch (error) {setMessage(String(error));}
  };
  const pick = (index: number) => {setSelected(index); setPosition(0); setMessage('');};
  const rarity = recipe.baseRarity ?? 'magic';
  // Step 0 is the base item itself; the target mods are what the later steps add.
  const targetMods = recipe.steps.slice(1).map((stage, index) => ({mod: stage.mod, stepIndex: index + 1}));
  const itemLevel = recipe.minItemLevel ? `${recipe.minItemLevel}${recipe.maxItemLevel ? '–' + recipe.maxItemLevel : '+'}` : null;
  const last = recipe.steps.length - 1;

  return <section className="catalog rc">
    <div className="sectionhead"><h2>Ready crafts</h2><small>{craftRecipes.length} {craftRecipes.length === 1 ? 'recipe' : 'recipes'} · up to 1.0</small></div>

    <div className="craft-category-grid" aria-label="Ready craft categories">
      {craftCategories.map(group => <button key={group.id} aria-pressed={category === group.id} onClick={() => {
        if (group.id === category) return;
        setCategory(group.id);
        pick(craftRecipes.findIndex(item => item.category === group.id));
      }}>
        <ItemArt name={group.icon} size={38}/><span><strong>{group.label}</strong><small>{craftRecipes.filter(item => item.category === group.id).length}</small></span>
      </button>)}
    </div>

    <div className="rc-picker" role="listbox" aria-label="Recipes">{craftRecipes.map((item, index) => item.category === category &&
      <button key={item.title} role="option" aria-selected={selected === index} aria-pressed={selected === index} onClick={() => pick(index)}>
        <ItemArt name={item.base} size={36}/><span><strong>{item.title}</strong><small>{item.base}</small></span>
      </button>)}</div>

    <div className="rc-layout">
      {/* What we craft: the finished item, filled in as the steps go. */}
      <article className="rc-item" aria-label="Target item">
        <div className={`rc-item-head rc-${rarity}`}>
          <strong>{recipe.title}</strong>
          <span>{recipe.base}</span>
        </div>
        <div className="rc-item-art"><ItemArt name={recipe.base} size={96}/></div>
        <dl className="rc-item-props">
          <div><dt>Rarity</dt><dd className={`rc-${rarity}`}>{RARITY_LABEL[rarity]}</dd></div>
          {itemLevel && <div><dt>Item level</dt><dd>{itemLevel}</dd></div>}
        </dl>
        <p className="rc-item-req">{recipe.requirement}</p>
        {recipe.base === 'Solar Amulet' && <p className="rc-implicit">+(10–15) to Spirit</p>}
        <ul className="rc-mods" aria-label="Target modifiers">
          {targetMods.map(({mod, stepIndex}) => {
            const state = stepIndex < position ? 'done' : stepIndex === position ? 'now' : 'todo';
            return <li key={stepIndex} className={`rc-mod rc-mod-${state}`}>
              <button type="button" onClick={() => setPosition(stepIndex)} title={`Step ${stepIndex + 1}`}>
                <span className="rc-mod-mark" aria-hidden="true">{state === 'done' ? '✓' : state === 'now' ? '+' : '·'}</span>{mod}
              </button>
            </li>;
          })}
        </ul>
        <footer className="rc-item-actions">
          <button disabled={!league} onClick={() => void openBase()}>Base on Trade <UiIcon name="external" size={14}/></button>
          <button type="button" className="ghost" onClick={() => openLink(poe2dbUrl(recipe.base))}>Mods on poe2db <UiIcon name="external" size={14}/></button>
          <button className="primary" onClick={() => onBudget(recipe.title, [...materials].map(([name, quantity]) => ({name, quantity})))}>Shopping list →</button>
        </footer>
      </article>

      {/* How we craft: every step in order; the current one is open. */}
      <article className="rc-steps" aria-label="Craft steps">
        <div className="rc-steps-head">
          <h3>Step {position + 1} of {recipe.steps.length}</h3>
          <div className="rc-progress" aria-hidden="true"><span style={{width: `${(position / Math.max(1, last)) * 100}%`}}/></div>
        </div>
        <ol className="rc-step-list">
          {recipe.steps.map((stage, index) => {
            const state = index < position ? 'done' : index === position ? 'now' : 'todo';
            const tools = [stage.item, ...(stage.extra ?? [])];
            return <li key={index} className={`rc-step rc-step-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
              <button type="button" className="rc-step-row" onClick={() => setPosition(index)} aria-expanded={state === 'now'}>
                <span className="rc-step-n">{state === 'done' ? '✓' : index + 1}</span>
                <span className="rc-step-tools">{tools.map(tool => <Tool key={tool} name={tool} size={state === 'now' ? 34 : 26}/>)}</span>
                <span className="rc-step-title">{index === 0 ? 'Get the base' : stage.mod}</span>
              </button>
              {state === 'now' && <div className="rc-step-body">
                <div className="rc-step-use">
                  <small>Use</small>
                  <span>{tools.map(tool => <span key={tool} className="rc-use-chip"><ItemIcon id={tool} size={22} label/></span>)}</span>
                </div>
                <p className="rc-step-text">{stage.text}</p>
                {index > 0 && <p className="rc-step-result"><small>Expected result</small><span>+ {stage.mod}</span></p>}
              </div>}
            </li>;
          })}
        </ol>
        <div className="rc-nav">
          <button disabled={!position} onClick={() => setPosition(position - 1)}>← Back</button>
          <button className="primary" disabled={position === last} onClick={() => setPosition(position + 1)}>Next step →</button>
        </div>
      </article>
    </div>

    <div className="rc-shopping">
      <strong>You need</strong>
      <div className="rc-shopping-icons">
        {[...materials].map(([name, count]) => <ItemIcon key={name} id={name} size={32} count={count}/>)}
      </div>
    </div>
    {message && <small role="status">{message}</small>}
  </section>;
}
