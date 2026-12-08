import React, {useEffect, useState} from 'react';
import {Help, ItemIcon} from './ui/components';
import {distributeBuildHints, stripPobHints, type PobBuildProfile} from '../shared/pobBuild';
import {read, write, type Step} from './native';
import {readPobProfile, SAMPLE_POB_DEMO_XML} from './pob';

const PROFILE_KEY = 'pob-build-profile';
const ACT_LABELS: Record<number, string> = {
  1: 'Act 1',
  2: 'Act 2',
  3: 'Act 3',
  4: 'Act 4',
  5: 'Interludes / Endgame',
};

const fmt = (n: number) => Math.round(n).toLocaleString('en');

export function BuildProfilePanel({
  steps,
  onApplyRoute,
}: {
  steps: Step[];
  onApplyRoute: (nextSteps: Step[]) => Promise<void>;
}) {
  const [input, setInput] = useState('');
  const [profile, setProfile] = useState<PobBuildProfile | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void read<PobBuildProfile | null>(PROFILE_KEY, null).then(
      saved => {
        if (live && saved) setProfile(saved);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  async function runUpdate(update: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await update();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function importBuild(source: string | File) {
    return runUpdate(async () => {
      const parsed = await readPobProfile(typeof source === 'string' ? source : await source.text());
      await write(PROFILE_KEY, parsed);
      setProfile(parsed);
      setInput('');
      setStatus(`Profile “${parsed.title}” loaded: ${parsed.gems.length} gems, ${parsed.passiveNodeCount} passives.`);
    });
  }

  function applyHintsToRoute() {
    if (!profile) return;
    return runUpdate(async () => {
      const {steps: updated, assignedByAct, unassignedGems} = distributeBuildHints(steps, profile);
      await onApplyRoute(updated);
      const count = Object.values(assignedByAct).flat().length;
      const unassigned = unassignedGems.length ? ` No matching stage in this route: ${unassignedGems.join(', ')}.` : '';
      setStatus(`Gems in hints: ${count}.${unassigned} If the editor is open, save the route.`);
    });
  }

  function clearHintsFromRoute() {
    return runUpdate(async () => {
      await onApplyRoute(stripPobHints(steps));
      setStatus('PoB2 hints removed from the route. If the editor is open, save your changes.');
    });
  }

  const gemsByAct = profile
    ? [1, 2, 3, 4, 5]
        .map(act => ({act, gems: profile.gems.filter(g => g.requiredAct === act)}))
        .filter(group => group.gems.length > 0)
    : [];

  return (
    <section>
      <details open={!!profile}>
        <summary>PoB2 build profile and per-act hints</summary>
        <div className="ui-row pob-intro"><small>Paste a Path of Building 2 export to get gem hints per act</small>
          <Help><p>Exile Desk reads the class, ascendancy and gem links and lists gems by campaign town stage.</p><p>The act is estimated from each gem’s level in the export.</p></Help>
        </div>

        <label>
          PoB2 export code or XML
          <textarea
            rows={3}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Paste an export code (base64) or XML from Path of Building 2"
          />
        </label>

        <div className="actions">
          <label className="file">
            Import from file
            <input type="file" accept=".xml,.txt,.pob" disabled={busy} onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importBuild(file);
            }} />
          </label>
          <button
            className="primary"
            disabled={busy || !input.trim()}
            onClick={() => void importBuild(input)}
          >
            Load PoB2 profile
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void importBuild(SAMPLE_POB_DEMO_XML)}
          >
            Load PoB2 sample (Deadeye)
          </button>
          {profile && (
            <>
              <button type="button" disabled={busy} onClick={() => void applyHintsToRoute()}>
                Spread hints across route acts
              </button>
              <button type="button" disabled={busy} onClick={() => void clearHintsFromRoute()}>
                Remove PoB2 hints
              </button>
            </>
          )}
        </div>

        {error && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}

        {profile && (
          <div className="profile-summary">
            <div className="sectionhead">
              <h3>{profile.title}</h3>
              <small>
                Level {profile.level} · Weapon set #{profile.activeWeaponSet} · Tree: {profile.treeTitle} ({profile.passiveNodeCount} nodes)
              </small>
            </div>

            {Object.keys(profile.stats).length > 0 && (
              <div className="ui-stats">
                {profile.stats.FullDPS !== undefined && (
                  <div className="ui-stat">
                    <small>Full DPS</small>
                    <b>{fmt(profile.stats.FullDPS)}</b>
                  </div>
                )}
                {profile.stats.TotalEHP !== undefined && (
                  <div className="ui-stat">
                    <small>Effective HP</small>
                    <b>{fmt(profile.stats.TotalEHP)}</b>
                  </div>
                )}
                {profile.stats.Life !== undefined && (
                  <div className="ui-stat">
                    <small>Life / ES</small>
                    <b>
                      {fmt(profile.stats.Life)}
                      {profile.stats.EnergyShield ? ` / ${fmt(profile.stats.EnergyShield)}` : ''}
                    </b>
                  </div>
                )}
                {(profile.stats.FireResist !== undefined || profile.stats.ColdResist !== undefined) && (
                  <div className="ui-stat">
                    <small>Fire / Cold / Light.</small>
                    <b>
                      {profile.stats.FireResist ?? '—'} / {profile.stats.ColdResist ?? '—'} / {profile.stats.LightningResist ?? '—'}
                    </b>
                  </div>
                )}
              </div>
            )}

            {gemsByAct.length > 0 && (
              <table className="item-differences">
                <thead>
                  <tr>
                    <th>Estimated stage</th>
                    <th>Gems (level on the icon)</th>
                  </tr>
                </thead>
                <tbody>
                  {gemsByAct.map(group => (
                    <tr key={group.act}>
                      <td>{ACT_LABELS[group.act]}</td>
                      <td><span className="item-row">{group.gems.map((g, i) => <ItemIcon key={g.name + i} id={g.name} count={g.level} size={28} note={`Level ${g.level} in the export`}/>)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="actions">
              <a
                className="link-btn"
                href="https://maxroll.gg/poe2/planner/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open tree and Atlas planner ↗
              </a>
              <a
                className="link-btn"
                href="https://www.pathofexile.com/trade2"
                target="_blank"
                rel="noopener noreferrer"
              >
                Official PoE 2 Trade ↗
              </a>
            </div>
          </div>
        )}
      </details>
    </section>
  );
}
