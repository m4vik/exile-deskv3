import React, {useState} from 'react';
import {actOfZone} from '../shared/characterHelp';
import {buildRegexesFor} from '../shared/guide/resolve';
import {useShownBuild} from './buildNow';

/**
 * In-game search regexes for the HUD. They come from the active build (its zone and campaign regex
 * for the current act), so the list always matches the build the player picked.
 */
export function HudPresets({onLock, editing = true, zone}: {onLock: () => void; editing?: boolean; zone?: string}) {
  const build = useShownBuild();
  const entries = build && zone ? buildRegexesFor(build, zone, actOfZone(zone)) : [];
  const [picked, setPicked] = useState(0);
  const [status, setStatus] = useState('');
  const index = Math.min(picked, Math.max(0, entries.length - 1));
  const current = entries[index];

  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.regex);
      setStatus('Copied. Paste it into the in-game search.');
    } catch (e) {
      setStatus(String(e));
    }
  }

  return <div className="hud-presets">
    {entries.length > 0 ? <label>In-game search<select value={index} onChange={e => {setPicked(Number(e.target.value)); setStatus('');}}>
      {entries.map((entry, i) => <option key={entry.label + i} value={i}>{entry.label}</option>)}
    </select></label>
      : <small>{build ? 'The build has no regex for this zone.' : 'Pick a build on the Builds tab to get its regex.'}</small>}
    <div className="hud-preset-actions">
      <button disabled={!current} onClick={() => void copy()}>Copy</button>
      {editing && <button onClick={onLock}>Lock</button>}
    </div>
    {status && <small role="status">{status}</small>}
  </div>;
}
