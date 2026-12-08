import {RandomGemPlan} from './randomGemPlan';
import React, {useEffect, useState} from 'react';
import {frozenTipperGear, frozenTipperGuideUrl, frozenTipperStages, gemName} from '../shared/frozenTipperMonk';
import {applyCampaignStarter, campaignStarters} from '../shared/campaignStarters';
import {iceNovaBuildFilename, iceNovaStages, iceNovaTreeUrl, type LevelingStage} from '../shared/iceNovaLeveling';
import {monkBuildFilename, monkGuideUrl, monkStages, monkVariants, type GuideVariant} from '../shared/monkLeveling';
import {toProgressiveBuild, type PlannerBuild} from '../shared/buildPlannerFile';
import {zipStore} from '../shared/zipStore';
import {monkEndgameGuideUrl, monkEndgameVariants} from '../shared/monkEndgame';
import type {Step} from './native';
import {Help, ItemIcon} from './ui/components';

/** Main gem with its name, supports as icons; names are in the hover cards. */
function GemGroups({groups}: {groups: {main: string; supports: string[]}[]}) {
  return <ul className="gem-groups">{groups.map(group => <li key={group.main}>
    <ItemIcon id={group.main} label size={26}/>
    {group.supports.length > 0 && <span className="item-row">{group.supports.map(name => <ItemIcon key={name} id={name} size={22}/>)}</span>}
  </li>)}</ul>;
}

export function CampaignPrep() {
  return <section>
    <details>
      <summary>Run prep</summary>
      <h3>Before the start</h3>
      <ul>
        <li>Check Quick Assign for attributes and that your weapon is on the right weapon set.</li>
        <li>Check your gem cutting and socketing settings. Apply a leveling filter and set up a stash tab.</li>
        <li>Review your build's shopping list. In one town visit, turn in quests, check boots for movement speed and swap weapons when you need a new base.</li>
      </ul>
      <h3>On the route</h3>
      <ul>
        <li>If you fall behind on level, pick up experience from blue packs along the way.</li>
        <li>After a dead-end objective, compare walking back with returning to the nearest checkpoint.</li>
        <li>Plan the Trial of Chaos for the end of the campaign if you don't need the second ascendancy for leveling.</li>
      </ul>
    </details>
  </section>;
}

export function StarterHints({steps, onApply, editing}: {
  steps: Step[];
  onApply: (steps: Step[]) => Promise<void>;
  editing: boolean;
}) {
  const [selected, setSelected] = useState(campaignStarters[0].id);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const starter = campaignStarters.find(entry => entry.id === selected)!;
  const preview = applyCampaignStarter(steps, starter);

  async function change(keep: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await onApply(keep ? preview.steps : applyCampaignStarter(steps).steps);
      setMessage((keep ? `Hints added to ${preview.placed} steps.` : 'Starter hints removed.') +
        (editing ? ' Save the route in the editor.' : ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <details>
      <summary>Starter builds · 0.5.5 practice</summary>
      <p>Hints show up in the overlay before the listed transitions. They are added to the route and work together with PoB2.</p>
      <label>
        Starter build
        <select value={selected} disabled={busy} onChange={event => {
          setSelected(event.target.value);
          setMessage('');
          setError('');
        }}>
          {campaignStarters.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select>
      </label>
      <p>Matched steps on this route: {preview.placed} of {starter.checkpoints.length}.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !preview.placed} onClick={() => void change(true)}>Add starter hints</button>
        <button type="button" disabled={busy} onClick={() => void change(false)}>Remove starter hints</button>
        <a className="link-btn" href={starter.url} target="_blank" rel="noopener noreferrer">{starter.author} guide ↗</a>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {guides[starter.id] && <StarterLeveling key={starter.id} guide={guides[starter.id]} />}
    </details>
    <details>
      <summary>Endgame · Martial Artist monk (WHIRLING)</summary>
      <EndgameGuide />
    </details>
    <details>
      <summary>Leveling · Frozen Tipper monk (1–90)</summary>
      <FrozenTipperLeveling />
    </details>
  </section>;
}

function FrozenTipperLeveling() {
  const [index, setIndex] = useState(0);
  const [gems, setGems] = useState<{main: string; supports: string[]}[]>([]);
  const [error, setError] = useState('');
  const stage = frozenTipperStages[index];

  useEffect(() => {
    let cancelled = false;
    setGems([]);
    setError('');
    readText(stage.file).then(text => {
      if (cancelled) return;
      const build = JSON.parse(text) as PlannerBuild;
      setGems((build.skills ?? []).map(skill => ({
        main: gemName(skill.id),
        supports: (skill.support_skills ?? []).map(support => gemName(support.id)),
      })));
    }).catch(e => { if (!cancelled) setError(String(e)); });
    return () => { cancelled = true; };
  }, [stage.file]);

  const run = (task: () => Promise<void>) => { setError(''); task().catch(e => setError(String(e))); };

  return <section>
    <label>
      Leveling stage
      <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {frozenTipperStages.map((entry, i) => <option key={entry.file} value={i}>{entry.title}</option>)}
      </select>
    </label>
    <p><strong>{stage.summary}</strong></p>
    <ul>{stage.actions.map(action => <li key={action}>{action}</li>)}</ul>
    <GemGroups groups={gems}/>
    <div className="actions">
      <button type="button" className="primary" onClick={() => run(() => downloadVariant(stage.file))}>Download {stage.title} .build</button>
      <button type="button" onClick={() => run(() => downloadBundle(frozenTipperStages.map(entry => entry.file), 'ExileDesk_FrozenTipperMonk_0.5.5.zip'))}>Download all four (.zip)</button>
      <a className="link-btn" href={frozenTipperGuideUrl} target="_blank" rel="noopener noreferrer">Guide ↗</a>
    </div>
    {error && <p role="alert">{error}</p>}
    <p className="muted">Gear priorities from the guide:</p>
    <ul>{frozenTipperGear.map(line => <li key={line}>{line}</li>)}</ul>
  </section>;
}

function EndgameGuide() {
  const [index, setIndex] = useState(0);
  const variant = monkEndgameVariants[index];
  const [error, setError] = useState('');
  const run = (task: () => Promise<void>) => { setError(''); task().catch(e => setError(String(e))); };

  return <section>
    <label>
      Endgame version
      <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {monkEndgameVariants.map((entry, i) => <option key={entry.title} value={i}>{entry.title}</option>)}
      </select>
    </label>
    <p><strong>{variant.summary}</strong></p>
    <GemGroups groups={variant.gems}/>
    <ul>{variant.gear.map(line => <li key={line}>{line}</li>)}</ul>
    <p><strong>Tree.</strong> {variant.tree}</p>
    <p><strong>How it plays.</strong> {variant.howToPlay}</p>
    <div className="actions">
      <button type="button" className="primary" onClick={() => run(() => downloadVariant(variant.buildFile))}>Download {variant.title} .build</button>
      <button type="button" onClick={() => run(() => downloadBundle(monkEndgameVariants.map(entry => entry.buildFile), 'ExileDesk_WhirlingMonk_Endgame_0.5.5.zip'))}>Download all four (.zip)</button>
      <a className="link-btn" href={monkEndgameGuideUrl} target="_blank" rel="noopener noreferrer">Guide ↗</a>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}

type LevelingGuide = {title: string; stages: LevelingStage[]; buildFile: string; storageKey: string; treeUrl?: string; treeNote?: string;
  /** One static .build per variant; the in-game planner doesn't switch files by level. */
  variants?: GuideVariant[]};
const guides: Record<string, LevelingGuide> = {
  'ice-nova-stormweaver': {title: 'Ice Nova Stormweaver', stages: iceNovaStages, buildFile: iceNovaBuildFilename, storageKey: 'ice-nova-guide', treeUrl: iceNovaTreeUrl},
  'glacial-cascade-monk': {title: 'Glacial Cascade Monk', stages: monkStages, buildFile: monkBuildFilename, storageKey: 'monk-guide',
    treeUrl: monkGuideUrl,
    variants: monkVariants,
    treeNote: 'One file per variant, the same split as the Build Variants on mobalytics: Level 1–14, 15–28 and 58. Weapon set I/II nodes are marked separately in the planner.'},
};

async function readPlan(file: string): Promise<PlannerBuild> {
  const response = await fetch(import.meta.env.BASE_URL + file);
  if (!response.ok) throw new Error(`Could not read ${file}: ${response.status}`);
  return await response.json() as PlannerBuild;
}

function saveDownload(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function readText(file: string): Promise<string> {
  const response = await fetch(import.meta.env.BASE_URL + file);
  if (!response.ok) throw new Error(`Could not read ${file}: ${response.status}`);
  return await response.text();
}

/** One variant as its own .build, exactly as exported from the guide's "Download Build File". */
async function downloadVariant(file: string) {
  saveDownload(file, new Blob([await readText(file)], {type: 'application/json'}));
}

/** All variants in one .zip, the same kind of archive Mobalytics downloads for a guide. */
async function downloadBundle(files: string[], zipName: string) {
  const entries = await Promise.all(files.map(async file => ({name: file, text: await readText(file)})));
  saveDownload(zipName, new Blob([zipStore(entries)], {type: 'application/zip'}));
}

/** Guides without variants: the plan as one .build whose level ranges don't overlap, so the planner follows the level. */
async function downloadPlanner(file: string) {
  const build = toProgressiveBuild(await readPlan(file));
  saveDownload(file, new Blob([JSON.stringify(build, null, 1)], {type: 'application/json'}));
}

function StarterLeveling({guide}: {guide: LevelingGuide}) {
  const [stageIndex, setStageIndex] = useState(0);
  const [error, setError] = useState('');
  const stage = guide.stages[stageIndex];
  const starterId = Object.keys(guides).find(id => guides[id] === guide)!;
  const stageVariant = guide.variants?.find(variant => variant.level === stage.variantLevel);
  const run = (task: () => Promise<void>) => { setError(''); task().catch(e => setError(String(e))); };

  return <section>
    <h3>Leveling {guide.title}</h3>
    <label>
      Campaign stage
      <select value={stageIndex} onChange={event => setStageIndex(Number(event.target.value))}>
        {guide.stages.map((entry, index) => <option key={entry.title} value={index}>{entry.title}</option>)}
      </select>
    </label>
    <p><strong>{stage.summary}</strong></p>
    <RandomGemPlan key={stageIndex} build={guide.storageKey} starter={starterId} act={stage.act} />
    <ol>{stage.actions.map(action => <li key={action}>{action}</li>)}</ol>
    <p><strong>Tree.</strong> {stage.tree}</p>
    <div className="actions">
      {guide.treeUrl && <a className="link-btn" href={guide.treeUrl} target="_blank" rel="noopener noreferrer">Node order ↗</a>}
      {guide.variants ? <>
        {stageVariant && <button type="button" className="primary" onClick={() => run(() => downloadVariant(stageVariant.file))}>Download {stageVariant.label} .build</button>}
        <button type="button" onClick={() => run(() => downloadBundle((guide.variants ?? []).map(variant => variant.file), guide.buildFile.replace(/\.build$/, '.zip')))}>Download all versions (.zip)</button>
      </> : <button type="button" onClick={() => run(() => downloadPlanner(guide.buildFile))}>Download .build for PoE 2</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {guide.treeNote && <p className="muted">{guide.treeNote}</p>}
    <div className="ui-row"><small>How to install the .build</small>{guide.variants ? <Help label="How to install the .build"><p>Unzip into <code>Documents\My Games\Path of Exile 2\BuildPlanner</code>, replacing old files with the same name.</p><p>Relog, open the Build Planner on the passive tree (P) and pick the file for your level. Swap files at level 15 and 29.</p></Help>
    : <Help label="How to install the .build"><p>Put the file in <code>Documents\My Games\Path of Exile 2\BuildPlanner</code>, replacing an old file with the same name.</p><p>Relog and pick the build in the Build Planner on the passive tree (P); it shows the next nodes as you level.</p></Help>}</div>
  </section>;
}
