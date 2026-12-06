import {RandomGemPlan} from './randomGemPlan';
import React, {useState} from 'react';
import {applyCampaignStarter, campaignStarters} from '../shared/campaignStarters';
import {iceNovaBuildFilename, iceNovaStages, iceNovaTreeUrl, type LevelingStage} from '../shared/iceNovaLeveling';
import {monkBuildFilename, monkGuideUrl, monkStages} from '../shared/monkLeveling';
import {toProgressiveBuild, type PlannerBuild} from '../shared/buildPlannerFile';
import type {Step} from './native';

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
  </section>;
}

type LevelingGuide = {title: string; stages: LevelingStage[]; buildFile: string; storageKey: string; treeUrl?: string; treeNote?: string};
const guides: Record<string, LevelingGuide> = {
  'ice-nova-stormweaver': {title: 'Ice Nova Stormweaver', stages: iceNovaStages, buildFile: iceNovaBuildFilename, storageKey: 'ice-nova-guide', treeUrl: iceNovaTreeUrl},
  'glacial-cascade-monk': {title: 'Glacial Cascade Monk', stages: monkStages, buildFile: monkBuildFilename, storageKey: 'monk-guide',
    treeUrl: monkGuideUrl,
    treeNote: 'Tree from the mobalytics exports: levels 1–14, 15–28 and final (29+). Weapon set I/II nodes are marked separately in the planner.'},
};

/** Downloads the plan as a .build whose level ranges don't overlap, so the in-game planner follows the character level. */
async function downloadPlanner(file: string) {
  const response = await fetch(import.meta.env.BASE_URL + file);
  if (!response.ok) throw new Error(`Could not read ${file}: ${response.status}`);
  const build = toProgressiveBuild(await response.json() as PlannerBuild);
  const url = URL.createObjectURL(new Blob([JSON.stringify(build, null, 1)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function StarterLeveling({guide}: {guide: LevelingGuide}) {
  const [stageIndex, setStageIndex] = useState(0);
  const [error, setError] = useState('');
  const stage = guide.stages[stageIndex];
  const starterId = Object.keys(guides).find(id => guides[id] === guide)!;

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
      <button type="button" onClick={() => { setError(''); downloadPlanner(guide.buildFile).catch(e => setError(String(e))); }}>Download .build for PoE 2</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {guide.treeNote && <p className="muted">{guide.treeNote}</p>}
    <p className="muted">Put the file in <code>Documents\My Games\Path of Exile 2\BuildPlanner</code> (replace any old file with the same name), relog your character and pick the build in the Build Planner on the passive tree (P). Nodes and links in the file are split into non-overlapping level ranges, so the planner shows the next nodes as you level. The allocation order is in the hover tooltip.</p>
  </section>;
}
