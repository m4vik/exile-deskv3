import {useEffect, useState} from 'react';
import {importBuild} from '../shared/guide/importers';
import type {BuildGuide} from '../shared/guide/schema';
import {displayZone} from './actOneRoute';
import {DEFAULT_GUIDE_SETTINGS, saveGuideSettings, saveImportedBuilds, setActiveBuild, useGuideData, useGuideState, type GuideSettings} from './guideStore';
import {HintText, HintTooltipLayer} from './hintText';
import {DecoderMatchSettings} from './actDecoderSettings';
import {call, isTauri} from './native';
import './buildsPage.css';

const DECODER_KEYS: {code: number; label: string}[] = [
  ...Array.from({length: 10}, (_, i) => ({code: 0x72 + i, label: `F${i + 3}`})),
  {code: 0x05, label: 'Mouse back (side button 1)'},
  {code: 0x06, label: 'Mouse forward (side button 2)'},
  {code: 0xC0, label: '` (backquote)'},
];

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
      <div className="sectionhead"><h2>Builds</h2>
        <button className={!state.explicit ? 'primary' : ''} onClick={() => void setActiveBuild(null)} title="Bars show the generic route, plus the starter picked on the Campaign tab if any">Generic only</button>
      </div>
      <p className="muted">The active build adds its gems, regex, breakpoints and notes to the info bars under the generic route. Without a pick, the starter chosen on the Campaign tab is used.</p>
      <ul className="build-list">
        {state.builds.map(build => {
          const active = state.active?.id === build.id;
          return <li key={build.id} className={(build.id === shown?.id ? 'on ' : '') + (active ? 'active' : '')}>
            <button type="button" className="build-pick" onClick={() => setSelected(build.id)}>
              <b>{build.name}</b>
              <small>{[build.ascendancy ?? build.className, build.author, build.patch && `patch ${build.patch}`, build.origin === 'imported' ? 'imported' : 'built-in'].filter(Boolean).join(' · ')}</small>
            </button>
            {active ? <span className="build-badge">{state.explicit ? 'Active' : 'From route'}</span>
              : <button type="button" onClick={() => void setActiveBuild(build.id)}>Use</button>}
          </li>;
        })}
      </ul>
    </section>

    <section>
      <h2>Import a build</h2>
      <p className="muted">Exile-UI leveling guides, CobraWeed build guides (Exile-UI format) and Exile Desk build files. Lines under the build's own header go to the bars; the GENERAL part is skipped because the generic route already covers it.</p>
      <div className="actions">
        <label className="file">Open a JSON file<input type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void file.text().then(text => addFile(text, file.name)).catch(err => setMessage(String(err)));
        }}/></label>
      </div>
      <textarea rows={3} placeholder="…or paste the guide JSON here" value={paste} onChange={e => setPaste(e.target.value)}/>
      <div className="actions"><button disabled={!paste.trim()} onClick={() => void addFile(paste)}>Import pasted JSON</button></div>
      {message && <p role="status">{message}</p>}
    </section>

    {shown && <HintTooltipLayer entities={data?.entities ?? {}} modifier={state.settings.previewModifier}>
      <BuildDetail build={shown} onRemove={shown.origin === 'imported' ? () => void remove(shown) : undefined}/>
    </HintTooltipLayer>}
    <GuideSettingsPanel settings={state.settings}/>
  </div>;
}

function BuildDetail({build, onRemove}: {build: BuildGuide; onRemove?: () => void}) {
  const acts = Object.entries(build.acts ?? {});
  const zones = Object.entries(build.zones ?? {}).filter(([, z]) => (z.notes?.length ?? 0) + (z.gems?.length ?? 0) + (z.regex?.length ?? 0) > 0);
  return <section className="build-detail">
    <div className="sectionhead"><h2>{build.name}</h2>
      {build.source?.startsWith('http') && <a href={build.source} target="_blank" rel="noreferrer">Source ↗</a>}
      {onRemove && <button onClick={onRemove}>Remove</button>}
    </div>
    {build.summary && <p>{build.summary}</p>}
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

type DecoderSettings = {enabled: boolean; key: number; window: boolean};

function GuideSettingsPanel({settings}: {settings: GuideSettings}) {
  const [decoder, setDecoder] = useState<DecoderSettings | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (isTauri()) void call<DecoderSettings>('decoder_settings').then(setDecoder).catch(e => setError(String(e)));
  }, []);
  const update = (patch: Partial<GuideSettings>) => void saveGuideSettings({...DEFAULT_GUIDE_SETTINGS, ...settings, ...patch});
  const saveDecoder = (next: DecoderSettings) => {
    setError('');
    void call('set_decoder', {enabled: next.enabled, key: next.key}).then(() => setDecoder(next)).catch(e => setError(String(e)));
  };
  return <section className="guide-settings">
    <h2>Hints and decoder</h2>
    <label>Show a picture while holding
      <select value={settings.previewModifier} onChange={e => update({previewModifier: e.target.value as GuideSettings['previewModifier']})}>
        <option value="shift">Shift</option><option value="ctrl">Ctrl</option><option value="alt">Alt (may not register while the game has focus)</option>
      </select>
    </label>
    <label>Info bars and the mouse
      <select value={settings.barInput} onChange={e => update({barInput: e.target.value as GuideSettings['barInput']})}>
        <option value="interactive">Hover and click, never take the keyboard (recommended)</option>
        <option value="click-through">Click-through: display only</option>
      </select>
    </label>
    <label><input type="checkbox" checked={settings.showBuildLayer} onChange={e => update({showBuildLayer: e.target.checked})}/> Mix the active build's notes into the bars</label>
    <h3>Act-Decoder</h3>
    {!isTauri() ? <p className="muted">The decoder runs in the Windows app: press the key in game to show layout pictures for the current zone.</p>
      : decoder && <>
        <label><input type="checkbox" checked={decoder.enabled} onChange={e => saveDecoder({...decoder, enabled: e.target.checked})}/> Act-Decoder on</label>
        <label>Key (works only while PoE 2 is in front)
          <select value={decoder.key} disabled={!decoder.enabled} onChange={e => saveDecoder({...decoder, key: Number(e.target.value)})}>
            {DECODER_KEYS.map(k => <option key={k.code} value={k.code}>{k.label}</option>)}
          </select>
        </label>
        <p className="muted">Hold the key: the panel shows while held; meanwhile 1 / 2 pick a picture, 3 shows the next pair, Q resets the zone. Tap the key: pin the panel (click = pick, right-click = discard, ⇋ / ⟳ flip and rotate, wheel = zoom, hold the middle button for the legend). Alt+key: lock it (click-through, see-through). Drag the title to move it.{decoder.enabled && !decoder.window ? ' Restart Exile Desk to create the decoder window.' : ''}</p>
        <DecoderMatchSettings/>
      </>}
    <p className="muted">Layout pictures: Exile-UI (Lailloken), bundled for offline use. Route notes: domistae/poe2-leveling. Zone guides: CobraWeed. Data is for patch 0.5.5; re-check after 1.0 (11 Dec 2026).</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
