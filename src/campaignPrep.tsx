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
      <summary>Подготовка к забегу</summary>
      <h3>До старта</h3>
      <ul>
        <li>Проверь Quick Assign для атрибутов и назначение оружия на нужный набор.</li>
        <li>Проверь настройки вырезания и установки камней. Примени фильтр для прокачки и подготовь вкладку сундука.</li>
        <li>Сверь покупки по билду. В одном визите в город сдавай задания, проверяй обувь на скорость и меняй оружие, когда нужна новая база.</li>
      </ul>
      <h3>На маршруте</h3>
      <ul>
        <li>Если уровень просел, добирай опыт на синих паках по пути.</li>
        <li>После цели в тупике сравни путь назад с возвратом к ближайшему чекпоинту.</li>
        <li>Запланируй Trial of Chaos на конец кампании, если вторая награда восхождения не нужна для прокачки.</li>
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
      setMessage((keep ? `Подсказки добавлены на ${preview.placed} этапах.` : 'Подсказки стартера убраны.') +
        (editing ? ' Сохрани маршрут в редакторе.' : ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <details>
      <summary>Стартовые билды · тренировка 0.5.5</summary>
      <p>Подсказки появятся в оверлее перед указанными переходами. Они добавляются к маршруту и могут использоваться вместе с PoB2.</p>
      <label>
        Стартовый билд
        <select value={selected} disabled={busy} onChange={event => {
          setSelected(event.target.value);
          setMessage('');
          setError('');
        }}>
          {campaignStarters.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
        </select>
      </label>
      <p>Совпало этапов в этом маршруте: {preview.placed} из {starter.checkpoints.length}.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !preview.placed} onClick={() => void change(true)}>Добавить подсказки стартера</button>
        <button type="button" disabled={busy} onClick={() => void change(false)}>Убрать подсказки стартера</button>
        <a className="link-btn" href={starter.url} target="_blank" rel="noopener noreferrer">Гайд {starter.author} ↗</a>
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
    treeNote: 'Дерево — из экспортов mobalytics: ур. 1–14, 15–28 и финал (с 29-го). Узлы наборов оружия I/II отмечены в планере отдельно.'},
};

/** Downloads the plan as a .build whose level ranges don't overlap, so the in-game planner follows the character level. */
async function downloadPlanner(file: string) {
  const response = await fetch(import.meta.env.BASE_URL + file);
  if (!response.ok) throw new Error(`Не удалось прочитать ${file}: ${response.status}`);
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
    <h3>Прокачка {guide.title}</h3>
    <label>
      Этап кампании
      <select value={stageIndex} onChange={event => setStageIndex(Number(event.target.value))}>
        {guide.stages.map((entry, index) => <option key={entry.title} value={index}>{entry.title}</option>)}
      </select>
    </label>
    <p><strong>{stage.summary}</strong></p>
    <RandomGemPlan key={stageIndex} build={guide.storageKey} starter={starterId} act={stage.act} />
    <ol>{stage.actions.map(action => <li key={action}>{action}</li>)}</ol>
    <p><strong>Дерево.</strong> {stage.tree}</p>
    <div className="actions">
      {guide.treeUrl && <a className="link-btn" href={guide.treeUrl} target="_blank" rel="noopener noreferrer">Порядок узлов ↗</a>}
      <button type="button" onClick={() => { setError(''); downloadPlanner(guide.buildFile).catch(e => setError(String(e))); }}>Скачать .build для PoE 2</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {guide.treeNote && <p className="muted">{guide.treeNote}</p>}
    <p className="muted">Положи файл в <code>Documents\My Games\Path of Exile 2\BuildPlanner</code> (старый с тем же именем замени), перезайди персонажем и выбери билд в Build Planner на дереве (P). Узлы и связки в файле разбиты на непересекающиеся диапазоны уровней, поэтому с каждым уровнем планер показывает следующие узлы. Порядок вложения — в подсказке при наведении.</p>
  </section>;
}
