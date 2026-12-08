import {useState} from 'react';
import {importBuild} from '../shared/guide/importers';
import type {BuildGuide} from '../shared/guide/schema';
import {displayZone} from './actOneRoute';
import {BuildLoadoutView} from './buildLoadout';
import {saveImportedBuilds, setActiveBuild, useGuideData, useGuideState} from './guideStore';
import {HintText, HintTooltipLayer} from './hintText';
import {Help} from './ui/components';
import './buildsPage.css';

/**
 * Builds tab: pick the build whose notes are mixed into the bars, import Exile-UI / CobraWeed /
 * Exile Desk build files, and read a build's notes by act and zone.
 */
export function BuildsPage() {
  const state = useGuideState();
  const data = useGuideData();
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [paste, setPaste] = useState('');
  const shown = state.builds.find(b => b.id === (selected ?? state.active?.id)) ?? state.builds[0];

  async function addFile(text: string, fileName?: string) {
    const result = importBuild(text, fileName);
    if (!result.ok) {setMessage(result.error); return;}
    const imported = state.builds.filter(b => b.origin === 'imported' && b.id !== result.build.id);
    await saveImportedBuilds([...imported, result.build]);
    setSelected(result.build.id);
    setPaste('');
    setMessage(`Imported “${result.build.name}”.${result.warnings.length ? ' ' + result.warnings.join(' ') : ''}`);
  }

  async function remove(build: BuildGuide) {
    await saveImportedBuilds(state.builds.filter(b => b.origin === 'imported' && b.id !== build.id));
    if (state.explicit && state.active?.id === build.id) await setActiveBuild(null);
    setSelected(null);
  }

  return <div className="builds">
    <section>
      <div className="ui-card-head"><h2 className="ui-row">Active build <Help><p>The active build adds its gems, regex, breakpoints and notes to the info bars, under the generic route.</p><p>Without a pick, the bars show the campaign hints only: no starter gems or tips.</p></Help></h2>
        <button aria-pressed={!state.explicit} onClick={() => void setActiveBuild(null)} title="Bars show the campaign hints only: no starter gems or tips">Generic only</button>
      </div>
      <ul className="build-list">
        {state.builds.map(build => {
          const active = state.active?.id === build.id;
          return <li key={build.id} className={(build.id === shown?.id ? 'on ' : '') + (active ? 'active' : '')}>
            <button type="button" className="build-pick" onClick={() => setSelected(build.id)}>
              <b>{build.name}</b>
              <small>{[build.ascendancy ?? build.className, build.author, build.patch && `patch ${build.patch}`, build.origin === 'imported' ? 'imported' : 'built-in'].filter(Boolean).join(' · ')}</small>
            </button>
            {active ? <span className="ui-badge ui-badge-accent">{state.explicit ? 'Active' : 'From route'}</span>
              : <button type="button" onClick={() => void setActiveBuild(build.id)}>Use</button>}
          </li>;
        })}
      </ul>
    </section>

    <section>
      <h2 className="ui-row">Import a build <Help><p>Exile-UI leveling guides, CobraWeed build guides (Exile-UI format) and Exile Desk build files.</p><p>Lines under the build's own header go to the bars; the GENERAL part is skipped because the generic route covers it.</p></Help></h2>
      <div className="ui-row">
        <label className="file">Open a JSON file<input type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void file.text().then(text => addFile(text, file.name)).catch(err => setMessage(String(err)));
        }}/></label>
      </div>
      <textarea rows={3} placeholder="…or paste the guide JSON here" value={paste} onChange={e => setPaste(e.target.value)}/>
      <div className="ui-row builds-paste-actions"><button className={paste.trim() ? 'primary' : ''} disabled={!paste.trim()} onClick={() => void addFile(paste)}>Import pasted JSON</button></div>
      {message && <p className="ui-notice" role="status">{message}</p>}
    </section>

    {shown && <HintTooltipLayer entities={data?.entities ?? {}} modifier={state.settings.previewModifier}>
      <BuildDetail build={shown} onRemove={shown.origin === 'imported' ? () => void remove(shown) : undefined}/>
    </HintTooltipLayer>}
  </div>;
}

function BuildDetail({build, onRemove}: {build: BuildGuide; onRemove?: () => void}) {
  const acts = Object.entries(build.acts ?? {});
  const zones = Object.entries(build.zones ?? {}).filter(([, z]) => (z.notes?.length ?? 0) + (z.gems?.length ?? 0) + (z.regex?.length ?? 0) > 0);
  return <section className="build-detail">
    <div className="ui-card-head"><h2>{build.name}</h2>
      <div className="ui-row">
        {build.source?.startsWith('http') && <a href={build.source} target="_blank" rel="noreferrer">Source ↗</a>}
        {onRemove && <button className="danger" onClick={onRemove}>Remove</button>}
      </div>
    </div>
    {build.summary && <p>{build.summary}</p>}
    {build.loadouts && <BuildLoadoutView loadouts={build.loadouts}/>}
    {acts.map(([act, notes]) => <details key={act} open={acts.length <= 2}>
      <summary>{act.replace(/^act(\d)/, 'Act $1').replace(/^interlude/, 'Interlude ')}{notes.summary ? ` — ${notes.summary}` : ''}</summary>
      <ul>{notes.notes?.map((line, i) => <li key={i}><HintText text={line}/></li>)}</ul>
      {notes.tree && <p className="muted">Tree: {notes.tree}</p>}
    </details>)}
    {(build.vendorRegex?.length ?? 0) > 0 && <><h3>Vendor regex</h3><ul>{build.vendorRegex!.map((r, i) => <li key={i}><b>{r.label}</b> <code>{r.regex}</code></li>)}</ul></>}
    {zones.length > 0 && <details open={!acts.length}>
      <summary>Zone notes ({zones.length} zones)</summary>
      <dl className="zone-notes">{zones.map(([zone, z]) => <div key={zone}>
        <dt>{displayZone(zone)}</dt>
        {[...(z.gems ?? []).map(g => '◇ ' + g), ...(z.notes ?? [])].map((line, i) => <dd key={i}><HintText text={line}/></dd>)}
      </div>)}</dl>
    </details>}
  </section>;
}

