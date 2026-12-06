import React, {useEffect, useState} from 'react';
import {distributeBuildHints, stripPobHints, type PobBuildProfile} from '../shared/pobBuild';
import {read, write, type Step} from './native';
import {readPobProfile, SAMPLE_POB_DEMO_XML} from './pob';

const PROFILE_KEY = 'pob-build-profile';
const ACT_LABELS: Record<number, string> = {
  1: 'Акт 1',
  2: 'Акт 2',
  3: 'Акт 3',
  4: 'Акт 4',
  5: 'Интерлюдии / Эндгейм',
};

const fmt = (n: number) => Math.round(n).toLocaleString('ru');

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
      setStatus(`Профиль «${parsed.title}» загружен: ${parsed.gems.length} камней, ${parsed.passiveNodeCount} пассивок.`);
    });
  }

  function applyHintsToRoute() {
    if (!profile) return;
    return runUpdate(async () => {
      const {steps: updated, assignedByAct, unassignedGems} = distributeBuildHints(steps, profile);
      await onApplyRoute(updated);
      const count = Object.values(assignedByAct).flat().length;
      const unassigned = unassignedGems.length ? ` Без подходящего этапа в этом маршруте: ${unassignedGems.join(', ')}.` : '';
      setStatus(`Камней в подсказках: ${count}.${unassigned} Если открыт редактор, сохрани маршрут.`);
    });
  }

  function clearHintsFromRoute() {
    return runUpdate(async () => {
      await onApplyRoute(stripPobHints(steps));
      setStatus('Подсказки PoB2 убраны из маршрута. Если открыт редактор, сохрани изменения.');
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
        <summary>Профиль билда PoB2 и подсказки по актам</summary>
        <p>
          Импортируй код экспорта или XML из Path of Building 2. Exile Desk разберёт класс, восхождение, связки камней и
          покажет список камней по городским этапам кампании. Акт определяется примерно по уровню камня из экспорта.
        </p>

        <label>
          Код экспорта или XML из PoB2
          <textarea
            rows={3}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Вставь код экспорта (base64) или XML из Path of Building 2"
          />
        </label>

        <div className="actions">
          <label className="file">
            Импорт из файла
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
            Загрузить профиль PoB2
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void importBuild(SAMPLE_POB_DEMO_XML)}
          >
            Загрузить пример PoB2 (Deadeye)
          </button>
          {profile && (
            <>
              <button type="button" disabled={busy} onClick={() => void applyHintsToRoute()}>
                Распределить подсказки по актам маршрута
              </button>
              <button type="button" disabled={busy} onClick={() => void clearHintsFromRoute()}>
                Убрать подсказки PoB2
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
                Уровень {profile.level} · Набор оружия #{profile.activeWeaponSet} · Дерево: {profile.treeTitle} ({profile.passiveNodeCount} узлов)
              </small>
            </div>

            {Object.keys(profile.stats).length > 0 && (
              <div className="stat-strip">
                {profile.stats.FullDPS !== undefined && (
                  <div>
                    <small>Полный DPS</small>
                    <strong>{fmt(profile.stats.FullDPS)}</strong>
                  </div>
                )}
                {profile.stats.TotalEHP !== undefined && (
                  <div>
                    <small>Эфф. здоровье (EHP)</small>
                    <strong>{fmt(profile.stats.TotalEHP)}</strong>
                  </div>
                )}
                {profile.stats.Life !== undefined && (
                  <div>
                    <small>Здоровье / ES</small>
                    <strong>
                      {fmt(profile.stats.Life)}
                      {profile.stats.EnergyShield ? ` / ${fmt(profile.stats.EnergyShield)}` : ''}
                    </strong>
                  </div>
                )}
                {(profile.stats.FireResist !== undefined || profile.stats.ColdResist !== undefined) && (
                  <div>
                    <small>Сопротивления F / C / L</small>
                    <strong>
                      {profile.stats.FireResist ?? '—'}% / {profile.stats.ColdResist ?? '—'}% / {profile.stats.LightningResist ?? '—'}%
                    </strong>
                  </div>
                )}
              </div>
            )}

            {gemsByAct.length > 0 && (
              <table className="item-differences">
                <thead>
                  <tr>
                    <th>Ориентировочный этап</th>
                    <th>Камни и поддержки из PoB2</th>
                  </tr>
                </thead>
                <tbody>
                  {gemsByAct.map(group => (
                    <tr key={group.act}>
                      <td>{ACT_LABELS[group.act]}</td>
                      <td>{group.gems.map(g => `${g.name} (ур. ${g.level})`).join(', ')}</td>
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
                Открыть планировщик дерева и Атласа ↗
              </a>
              <a
                className="link-btn"
                href="https://www.pathofexile.com/trade2"
                target="_blank"
                rel="noopener noreferrer"
              >
                Официальный Trade PoE 2 ↗
              </a>
            </div>
          </div>
        )}
      </details>
    </section>
  );
}
