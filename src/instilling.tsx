import React, {useEffect, useMemo, useState} from 'react';
import {emotionName, instillingShopping} from '../shared/instilling';
import type {Holding} from '../shared/stash';
import {CurrencyIcon} from './currencyArt';
import {EmptyState, ItemIcon} from './ui/components';
import {loadMaterialMarket} from './materialMarket';
import {read} from './native';
import recipes from './instillingRecipes.json';

type Recipe = typeof recipes[number];
const format = (n: number) => n.toLocaleString('en', {maximumFractionDigits: 5});
const starterNames = ['Heavy Buffer', 'Acceleration', 'Conservative Casting', 'Piercing Shot',
  'Fortified Aegis', 'Breath of Ice', 'Endurance', 'Meat Recycling'];
const groups = [
  {name: 'Picks', match: (recipe: Recipe) => starterNames.includes(recipe.name)},
  {name: 'Defence', match: (recipe: Recipe) => /life|energy shield|resistance|armour|evasion|deflect/i.test(recipe.stats.join(' '))},
  {name: 'Attacks', match: (recipe: Recipe) => /attack|projectile|melee|bow/i.test(recipe.stats.join(' '))},
  {name: 'Spells', match: (recipe: Recipe) => /spell|casting|cast speed|mana/i.test(recipe.stats.join(' '))},
  {name: 'Minions', match: (recipe: Recipe) => /minion/i.test(recipe.stats.join(' '))},
  {name: 'All', match: () => true},
];
const LOADING = 'Loading prices…';

function NotableArt({recipe, size = 34}: {recipe: Recipe; size?: number}) {
  const spriteSize = {width: 1029, height: 1508};
  if (!recipe.frame) return <CurrencyIcon id="Solar Amulet" size={size}/>;
  const [x, y, width, height] = recipe.frame;
  return <span className="currency-icon notable-art" aria-hidden="true" style={{
    width: size, height: size,
    backgroundImage: 'url(/catalog/passives.webp)',
    backgroundSize: (spriteSize.width / width * 100) + '% ' + (spriteSize.height / height * 100) + '%',
    backgroundPosition: (x / (spriteSize.width - width) * 100) + '% ' + (y / (spriteSize.height - height) * 100) + '%',
  }}/>;
}

export function Instilling({host, token}: {host: string; token: string}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(0);
  const [limit, setLimit] = useState(16);
  const [selected, setSelected] = useState<Recipe>(() => recipes.find(r => r.name === starterNames[0]) ?? recipes[0]);
  const [stash, setStash] = useState<Holding[]>([]);
  const [league, setLeague] = useState('');
  const [request, setRequest] = useState(0);
  const [status, setStatus] = useState('');
  const [notice, setNotice] = useState('');
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof loadMaterialMarket>>>();

  useEffect(() => {
    let active = true;
    void read('league', 'Standard').then(async current => {
      const items = await read<Holding[]>('stash-divine:' + current, []);
      if (active) {setLeague(current); setStash(items);}
    }).catch(() => {if (active) setStatus('League stash unavailable. Recipes still work without it.');});
    return () => {active = false;};
  }, []);

  useEffect(() => {
    if (!league) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(10000);
    setSnapshot(undefined);
    setStatus(LOADING);
    void loadMaterialMarket(host, token, 'Delirium', AbortSignal.any([controller.signal, timeout])).then(data => {
      if (controller.signal.aborted) return;
      if (data.source.league !== league) {setStatus('The league changed. Reopen this section.'); return;}
      setSnapshot(data);
      setStatus('');
    }, () => {if (!controller.signal.aborted) setStatus('Prices unavailable. You can still copy the material list.');});
    return () => controller.abort();
  }, [host, token, request, league]);

  const query = search.trim().toLowerCase();
  const matches = useMemo(() => recipes.filter(recipe =>
    (query ? [recipe.name, ...recipe.stats].join(' ').toLowerCase().includes(query) : groups[category].match(recipe))
  ).sort((a, b) => a.name.localeCompare(b.name)), [category, query]);
  const estimate = instillingShopping(selected.recipe, stash, snapshot?.quotes ?? []);
  const missing = estimate.rows.filter(row => row.missing > 0);
  async function copyList() {
    try {
      await navigator.clipboard.writeText(missing.map(row => row.name + ' × ' + row.missing).join('\n'));
      setNotice('Shopping list copied');
    } catch {setNotice('Clipboard unavailable');}
  }

  return <section className="catalog instil-workspace">
    <div className="instil-summary">
      <CurrencyIcon id="Solar Amulet" size={68}/>
      <div><h2>Amulet passive</h2><span className="ui-card-sub">Pick an effect to get its three Liquid Emotions in order</span></div>
    </div>
    <div className="instil-layout">
      <div className="instil-picker">
        <label>Find a passive by name or effect<input value={search}
          placeholder="For example, Energy Shield" onChange={event => {setSearch(event.target.value); setLimit(16);}}/></label>
        <div className="actions">{groups.map((group, index) => <button key={group.name}
          aria-pressed={!query && category === index} onClick={() => {setSearch(''); setCategory(index); setLimit(16);}}>{group.name}</button>)}</div>
        <div className="instil-results">{matches.slice(0, limit).map(recipe => <button key={recipe.id}
          aria-pressed={selected.id === recipe.id} onClick={() => {setSelected(recipe); setNotice('');}}>
          <NotableArt recipe={recipe}/><span><strong>{recipe.name}</strong><small>{recipe.stats[0]}</small></span>
        </button>)}</div>
        {matches.length > limit && <button className="more-pairs" onClick={() => setLimit(limit + 16)}>Show more · {matches.length - limit}</button>}
        {!matches.length && <EmptyState title="No passives match">Try another word from the effect.</EmptyState>}
      </div>
      <article className="catalog-item instil-recipe">
        <div className="instil-summary"><NotableArt key={selected.id} recipe={selected} size={52}/><div>
          <h3>{selected.name}</h3>
          {selected.stats.map(stat => <small className="instil-stat" key={stat}>{stat}</small>)}
        </div></div>
        <h4>Order in the Instilling window</h4>
        <ol className="instil-slots">{selected.recipe.map((id, index) => <li key={index}>
          <span className="instil-slot-index">{index + 1}</span><ItemIcon id={emotionName(id)} size={49} link={false}/>
          <strong>{emotionName(id)}</strong>
        </li>)}</ol>
        <div className="instil-shopping">
          <h4>What to buy {league && <small> · {league}</small>}</h4>
          {estimate.rows.map(row => <div key={row.name}>
            <ItemIcon id={row.name} size={27} label/>
            <strong>{row.missing ? '×' + row.missing : 'Have'}</strong>
            <small>{row.unitPrice === undefined ? '—' : <>{format(row.unitPrice)} <ItemIcon id="divine" size={13} link={false}/> each</>}</small>
          </div>)}
        </div>
        {!missing.length ? <p>You have every material in your stash.</p> :
          snapshot && <p>{estimate.unpriced === 0 ? 'To buy' : 'Known cost'} <strong className="ui-num">{format(estimate.total)} <ItemIcon id="divine" size={15} link={false}/></strong>
            {estimate.unpriced > 0 && <small> · unpriced: {estimate.unpriced}</small>}</p>}
        <div className="actions">
          <button className="primary" disabled={!missing.length} onClick={() => void copyList()}>Copy shopping list</button>
          <button disabled={!league || status === LOADING} onClick={() => setRequest(n => n + 1)}>Refresh prices</button>
        </div>
        {snapshot && <small>poe.ninja · {new Date(snapshot.source.received).toLocaleString('en')}{snapshot.source.stale ? ' · archived' : ''}</small>}
        {(status || notice) && <p role="status">{notice || status}</p>}
      </article>
    </div>
  </section>;
}
