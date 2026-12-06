import {craftCategories, craftRecipes, type CraftCategory} from './craftRecipes';
import React, {useEffect, useState} from 'react';
import {ItemArt} from './atlasCatalog';
import {encodeTradeQuery} from '../shared/tradeQuery';
import {call, read} from './native';


export function ReadyCrafts({onBudget}: {onBudget: (title: string, items: {name: string; quantity: number}[]) => void}) {
  const [selected, setSelected] = useState(0);
  const [category, setCategory] = useState<CraftCategory>('weapons');
  const [position, setPosition] = useState(0);
  const [league, setLeague] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {void read('league', 'Standard').then(setLeague).catch(e => setMessage(String(e)));}, []);
  const recipe = craftRecipes[selected];
  const step = recipe.steps[position];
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
  return <section className="catalog">
    <div className="sectionhead"><h2>Ready crafts</h2><small>{craftRecipes.length} {craftRecipes.length === 1 ? 'recipe' : 'recipes'} · up to 1.0</small></div>
    <div className="craft-category-grid" aria-label="Ready craft categories">
      {craftCategories.map(group => <button key={group.id} aria-pressed={category === group.id} onClick={() => {
        if (group.id === category) return;
        setCategory(group.id);
        setSelected(craftRecipes.findIndex(item => item.category === group.id));
        setPosition(0);
        setMessage('');
      }}>
        <ItemArt name={group.icon} size={38}/><span><strong>{group.label}</strong><small>{craftRecipes.filter(recipe => recipe.category === group.id).length}</small></span>
      </button>)}
    </div>
    <div className="catalog-grid">{craftRecipes.map((item, index) => item.category === category &&
      <button key={item.title} aria-pressed={selected === index} onClick={() => {setSelected(index); setPosition(0); setMessage('');}}>
        <ItemArt name={item.base} size={56}/><strong>{item.title}</strong><small>{item.base}</small>
      </button>)}</div>
    <div className="ready-craft-layout">
      <article className="catalog-item craft-recipe-card">
        <div className="craft-base-art"><ItemArt name={recipe.base} size={110}/></div><h3>{recipe.base}</h3><div className="craft-recipe-name">{recipe.title}</div><small>{recipe.requirement}</small>
        <details open><summary>Recipe goal</summary>{recipe.base === "Solar Amulet" && <p>Implicit · +(10–15) to Spirit</p>}<ul>{recipe.steps.map((stage,i) => <li key={i}>{stage.mod}</li>)}</ul></details>
        <div className="actions">
          <button disabled={!league} onClick={() => void openBase()}>Base on Trade ↗</button>
          <a href={'https://poe2db.tw/us/' + recipe.base.replaceAll(' ', '_')} target="_blank" rel="noreferrer">Base and modifiers ↗</a>
        </div>
        <button onClick={() => onBudget(recipe.title, [...materials].map(([name,quantity]) => ({name,quantity})))}>Open shopping list →</button>
      </article>
      <article className="catalog-item craft-recipe-card">
        <div className="craft-timeline" aria-label="Craft step">{recipe.steps.map((item, index) =>
          <button key={index} aria-label={item.item} aria-current={position === index ? 'step' : undefined}
            aria-pressed={position === index} onClick={() => setPosition(index)}><ItemArt name={item.item} size={33}/><small>Step {index + 1}</small></button>)}</div>
        <div className="actions">{[step.item, ...(step.extra ?? [])].map(item =>
          <span key={item}><ItemArt name={item} size={30}/> {item}</span>)}</div>
        <p>{step.text}</p><details open><summary>Before the operation · plan</summary><p>{recipe.requirement}</p>{recipe.steps.slice(0,position).map((prior,i) => <p key={i}>{prior.mod}</p>)}</details>
        <div className="catalog-item"><strong>After the operation · target outcome</strong><p>{recipe.base}</p>{recipe.steps.slice(0,position).map((prior,i) => <p key={i}>{prior.mod}</p>)}<p className="craft-affix">+ {step.mod}</p></div><small>Check the result on the item before the next step.</small>
        <div className="actions">
          <button disabled={!position} onClick={() => setPosition(position - 1)}>← Back</button>
          <button className="primary" disabled={position === recipe.steps.length - 1} onClick={() => setPosition(position + 1)}>Next →</button>
        </div>
      </article>
    </div>
    <div className="craft-shopping-strip">
      <div><strong>Base materials list</strong><div className="craft-shopping-icons">
        {[...materials].map(([name, count]) => <span key={name} title={name + ' × ' + count}><ItemArt name={name} size={35}/><small>×{count}</small></span>)}
      </div></div>

    </div>
    {message && <small role="status">{message}</small>}
  </section>;
}
