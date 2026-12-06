import React, {useEffect, useRef, useState} from 'react';
import {
  analyzeCraftGoal,
  canRollAlchemy,
  craftOutcomes,
  readAffixes,
  rollAlchemy,
  rollCraft,
  type CraftItem,
  type Entry,
  type Modifier,
  type Operation,
  type Rarity,
  type Side,
} from '../shared/craftSimulation';
import {BUILTIN_CRAFT_POOLS} from '../shared/craftPresets';
import {readCraftPool, type CraftPool} from '../shared/craftPool';
import {
  CRAFT_MECHANICS_VERSION, MAX_CRAFT_EXPORT_BYTES, findCraftRecipeStep, readCraftProject, sameCraftRecipeStep, writeCraftProject,
  type CraftLibrary, type CraftProject, type CraftRecipeStep, type CraftStep, type SavedCraftProject,
} from '../shared/craftProject';
import basePools from './craftBasePools.json';
import {CurrencyIcon} from './currencyArt';
import {call, read} from './native';

const LIBRARY_KEY = 'craft-project-library-v1';

const catalogSource = 'Пул модов MultiTool / RePoE';
const catalogBases = basePools.map(({entries, ...base}) => ({...base, entries: entries as Entry[]}));
const catalogPool = (base: (typeof catalogBases)[number]): CraftPool => ({
  base: base.base, patch: '0.5.5', source: catalogSource, entries: base.entries, weightsVerified: false,
});
const initialBase = catalogBases[0];
const rarityTitle = {normal: 'Обычный', magic: 'Магический', rare: 'Редкий'} as const;

const OPERATION_ICONS: Record<Operation, {icon: string; short: string}> = {
  transmute: {icon: 'transmute', short: 'Transmute'},
  alchemy: {icon: 'alch', short: 'Alchemy'},
  augment: {icon: 'augment', short: 'Augment'},
  regal: {icon: 'regal', short: 'Regal'},
  exalt: {icon: 'exalted', short: 'Exalted'},
  annul: {icon: 'annul', short: 'Annul'},
  chaos: {icon: 'chaos', short: 'Chaos'},
  omen_whittling: {icon: 'whittling', short: 'Whittling'},
  omen_sinistral_exalt: {icon: 'Omen of Sinistral Exaltation', short: '+Префикс'},
  omen_dextral_exalt: {icon: 'Omen of Dextral Exaltation', short: '+Суффикс'},
  omen_sinistral_annul: {icon: 'Omen of Sinistral Annulment', short: '−Префикс'},
  omen_dextral_annul: {icon: 'Omen of Dextral Annulment', short: '−Суффикс'},
  essence: {icon: 'Greater Essence of Abrasion', short: 'Essence'},
  perfect_essence: {icon: 'Perfect Essence of Abrasion', short: 'Perfect Essence'},
  artificer: {icon: 'artificers', short: 'Artificer'},
  vaal: {icon: 'vaal', short: 'Vaal Orb'},
};

async function loadLibrary(): Promise<{state: CraftLibrary; raw: string | null}> {
  const raw = await call<string | null>('data_get', {key: LIBRARY_KEY});
  if (raw !== null) return {raw, state: JSON.parse(raw) as CraftLibrary};
  const legacy = await read<CraftProject | null>('craft-simulator', null);
  const projects = legacy ? [{
    id: 'migrated', title: legacy.branches[0]?.steps[0]?.item.name ?? 'Предыдущий проект',
    project: {...legacy, mechanicsVersion: CRAFT_MECHANICS_VERSION},
  }] : [];
  return {raw, state: {active: projects[0]?.id ?? '', projects}};
}

const OPERATIONS: Record<Operation, string> = {
  transmute: 'Orb of Transmutation (Normal → Magic)',
  alchemy: 'Orb of Alchemy (Normal / Magic → Rare, 4 мода)',
  augment: 'Orb of Augmentation (Magic +1)',
  regal: 'Regal Orb (Magic → Rare +1)',
  exalt: 'Exalted Orb (Rare +1)',
  annul: 'Orb of Annulment (−1 мод)',
  chaos: 'Chaos Orb (−1 / +1 мод)',
  omen_whittling: 'Omen of Whittling + Chaos (удалить мин. уровень)',
  omen_sinistral_exalt: 'Omen of Sinistral Exaltation (+Префикс)',
  omen_dextral_exalt: 'Omen of Dextral Exaltation (+Суффикс)',
  omen_sinistral_annul: 'Omen of Sinistral Annulment (−Префикс)',
  omen_dextral_annul: 'Omen of Dextral Annulment (−Суффикс)',
  essence: 'Lesser / Normal / Greater Essence (Magic → Rare)',
  perfect_essence: 'Perfect Essence (Rare · замена мода)',
  artificer: "Artificer's Orb (+1 гнездо)",
  vaal: 'Vaal Orb (запись исхода осквернения)',
};

const fmtNum = (n: number, digits = 2) => n.toLocaleString('ru', {maximumFractionDigits: digits});
const fmtPct = (p: number) => p.toLocaleString('ru', {style: 'percent', maximumFractionDigits: 2});

export function CraftSimulator({recipe, jump}: {recipe?: CraftRecipeStep; jump?: CraftRecipeStep}) {
  const [library, setLibrary] = useState<CraftLibrary>({active: '', projects: []});
  const rawLibrary = useRef<string | null>(null);
  const saving = useRef(false);
  const simulator = useRef<HTMLElement>(null);
  const handledJump = useRef<CraftRecipeStep>(undefined);
  const entry = library.projects.find(project => project.id === library.active);
  const project = entry?.project;
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [presetId, setPresetId] = useState(BUILTIN_CRAFT_POOLS[0].id);
  const [base, setBase] = useState(initialBase.base);
  const [level, setLevel] = useState(String(initialBase.defaultItemLevel));
  const [imported, setImported] = useState<CraftPool | undefined>(() => catalogPool(initialBase));
  const [pickedMods, setPickedMods] = useState<Modifier[]>([]);
  const [modSearch, setModSearch] = useState('');
  const [kind, setKind] = useState('normal');
  const [mods, setMods] = useState('');
  const [pool, setPool] = useState('');
  const [operation, setOperation] = useState<Operation>('exalt');
  const [side, setSide] = useState<Side | ''>('');
  const [essenceGroup, setEssenceGroup] = useState('');
  const [goalGroups, setGoalGroups] = useState<string[]>([]);
  const [attemptCost, setAttemptCost] = useState('');
  const [socketLimit, setSocketLimit] = useState<0 | 1 | 2>(initialBase.socketLimit as 0 | 1 | 2);
  const [sockets, setSockets] = useState('0');
  const [vaalOutcome, setVaalOutcome] = useState('');

  useEffect(() => {
    let live = true;
    void loadLibrary().then(
      ({state,raw}) => {
        if (live) {
          rawLibrary.current = raw;
          setLibrary(state);
          setReady(true);
        }
      },
      e => {
        if (live) setError(String(e));
      },
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {setTitle(entry?.title ?? '');}, [entry?.id, entry?.title]);

  useEffect(() => {
    if (!ready || busy || !jump || handledJump.current === jump) return;
    handledJump.current = jump;
    simulator.current?.scrollIntoView({block: 'start'});
    const found = findCraftRecipeStep(library, jump);
    if (!found) {
      setError('');
      setMessage('С этим шагом рецепта пока не связано состояние предмета.');
      return;
    }
    if (found.id === library.active && found.branch === project?.branch && found.step === project?.step) {
      setMessage('Открыто связанное состояние предмета.');
      return;
    }
    const projects = library.projects.map(row => row.id === found.id
      ? {...row, project: {...row.project, branch: found.branch, step: found.step}}
      : row);
    void saveLibrary({active: found.id, projects}, 'Открыто связанное состояние предмета.');
  }, [jump, ready, busy, library]);

  async function saveLibrary(next: CraftLibrary, success = '') {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const value = JSON.stringify(next);
      if (!await call<boolean>('compare_set_craft_library', {expected: rawLibrary.current, value})) {
        const latest = await loadLibrary();
        rawLibrary.current = latest.raw;
        setLibrary(latest.state);
        throw Error('Библиотека изменилась в другом окне. Загружена актуальная версия. Повтори действие.');
      }
      rawLibrary.current = value;
      setLibrary(next);
      setMessage(success);
    } catch (e) {
      setError(String(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function save(next: CraftProject, success?: string) {
    if (!entry) return;
    void saveLibrary({...library, projects: library.projects.map(row =>
      row.id === entry.id ? {...row, project: next} : row)}, success);
  }

  function add(next: Omit<SavedCraftProject, 'id'>, action: string) {
    const id = crypto.randomUUID();
    return saveLibrary({active: id, projects: [{...next, id}, ...library.projects]}, action);
  }

  async function importProject(file: File) {
    const expected = rawLibrary.current;
    try {
      if (file.size > MAX_CRAFT_EXPORT_BYTES) throw Error('Файл проекта должен быть не больше 8 МБ.');
      const importedProject = readCraftProject(await file.text());
      if (rawLibrary.current !== expected) throw Error('Библиотека изменилась во время импорта. Открой файл ещё раз.');
      await add(importedProject, 'Проект импортирован отдельной записью.');
    } catch (error) {
      setMessage('');
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  function downloadProject() {
    if (!entry) return;
    const data = new Blob([writeCraftProject(entry)], {type: 'application/json'});
    if (data.size > MAX_CRAFT_EXPORT_BYTES) {
      setError('Проект превышает лимит импорта 8 МБ.');
      return;
    }
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = (entry.title.replace(/[^\p{L}\p{N}_ -]/gu, '_').slice(0, 60).trim() || 'exile-desk-craft') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const isCatalogPool = imported?.source === catalogSource;
  function chooseBase(chosen: (typeof catalogBases)[number]) {
    setImported(catalogPool(chosen));
    setBase(chosen.base);
    setLevel(String(chosen.defaultItemLevel));
    setKind('normal');
    setSocketLimit(chosen.socketLimit as 0 | 1 | 2);
    setSockets('0');
    setPickedMods([]);
    setModSearch('');
    setError('');
  }

  function toggleStartingMod(entry: Entry) {
    setPickedMods(previous => previous.includes(entry) ? previous.filter(mod => mod !== entry) :
      [...previous.filter(mod => mod.group !== entry.group), entry]);
  }

  function loadBuiltinPool(id: string) {
    const chosen = BUILTIN_CRAFT_POOLS.find(p => p.id === id);
    if (!chosen) return;
    setPresetId(id);
    setImported({
      base: chosen.base,
      patch: chosen.patch,
      source: chosen.source,
      entries: chosen.entries,
    });
    setBase(chosen.base);
    setLevel(String(chosen.defaultItemLevel));
    setKind(chosen.kind);
    setSocketLimit(chosen.id === 'bow-055' ? 2 : chosen.id === 'boots-055' ? 1 : 0);
    setSockets('0');
    setError('');
  }

  function create() {
    try {
      const rarity: Rarity = kind === 'normal' ? 'normal' : kind.startsWith('magic') ? 'magic' : 'rare';
      const rareLimit = kind.endsWith('jewel') ? 2 : 3;
      const limit = rarity === 'normal' ? 0 : rarity === 'magic' ? 1 : rareLimit;
      const affixes = rarity === 'normal' ? [] : isCatalogPool ? pickedMods : readAffixes(mods, false);
      const name = imported?.base ?? base.trim();
      if (!name) throw Error('Укажи название базы.');
      const itemLevel = level.trim() ? Number(level) : undefined;
      const currentSockets = Number(sockets);
      if (socketLimit && (!sockets.trim() || !Number.isInteger(currentSockets) || currentSockets < 0 || currentSockets > socketLimit)) {
        throw Error('Укажи текущее число гнёзд от 0 до лимита базы.');
      }
      if (
        (imported && itemLevel === undefined) ||
        (itemLevel !== undefined && (!Number.isSafeInteger(itemLevel) || itemLevel < 1 || itemLevel > 100))
      ) {
        throw Error('Укажи уровень предмета от 1 до 100.');
      }
      if (
        new Set(affixes.map(mod => mod.group)).size !== affixes.length ||
        (['prefix', 'suffix'] as const).some(s => affixes.filter(mod => mod.side === s).length > limit)
      ) {
        throw Error('Проверь лимиты слотов и уникальность групп.');
      }
      const initial: CraftStep = {
        item: {name, rarity, limit, rareLimit, level: itemLevel, mods: affixes,
          socketLimit, sockets: socketLimit ? currentSockets : 0},
        label: 'Исходный предмет',
      };
      const poolInfo = imported ? {base: imported.base, patch: imported.patch, source: imported.source,
        weightsVerified: imported.weightsVerified} : undefined;
      const entries = imported?.entries ?? readAffixes(pool, true);
      setGoalGroups([]);
      setVaalOutcome('');
      setAttemptCost('');
      setOperation(rarity === 'normal' ? 'transmute' : rarity === 'magic' ? 'augment' : 'exalt');
      void add({title: name, project: {
        mechanicsVersion: CRAFT_MECHANICS_VERSION,
        pool: entries,
        poolInfo,
        branches: [{name: 'Основная ветка', steps: [initial]}],
        branch: 0,
        step: 0,
      }}, 'Новый проект сохранён.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const branch = project?.branches[project.branch];
  const step = branch && project ? branch.steps[project.step] : undefined;
  const poolGroups = project ? [...new Set(project.pool.map(e => e.group))] : [];
  const activeEssence = poolGroups.includes(essenceGroup) ? essenceGroup : poolGroups[0] || '';
  const isEssence = operation === 'essence' || operation === 'perfect_essence';
  const readOnly = Boolean(project?.mechanicsVersion && project.mechanicsVersion !== CRAFT_MECHANICS_VERSION);
  const outcomes = step && !readOnly
    ? craftOutcomes(
        step.item,
        operation,
        project!.pool,
        side || undefined,
        isEssence ? activeEssence : undefined,
      )
    : [];
  const total = outcomes.reduce((sum, entry) => sum + entry.weight, 0);
  const unknownWeightEntries = project?.pool.filter(e => e.weightUnknown) ?? [];

  const parsedCost = attemptCost.trim() ? Number(attemptCost.replace(',', '.')) : undefined;
  const validCost = parsedCost === undefined || (Number.isFinite(parsedCost) && parsedCost >= 0);
  const knownWeights = !readOnly && project?.poolInfo?.weightsVerified === true && !unknownWeightEntries.length && !side &&
    ['transmute', 'augment', 'regal', 'exalt', 'omen_sinistral_exalt', 'omen_dextral_exalt'].includes(operation);
  const canApply = !readOnly && (operation === 'alchemy'
    ? Boolean(step && project && canRollAlchemy(step.item, project.pool))
    : operation === 'vaal'
      ? outcomes.some(outcome => outcome.mod.group === vaalOutcome)
      : outcomes.length > 0 && Number.isFinite(total));
  const costHistory = branch?.steps.slice(1, (project?.step ?? 0) + 1) ?? [];
  const recordedCost = costHistory.reduce((total, entry) => total + (entry.cost ?? 0), 0);
  const unknownCosts = costHistory.filter(entry => entry.cost === undefined).length;
  const goalAnalysis =
    step && knownWeights && goalGroups.length > 0
      ? analyzeCraftGoal(outcomes, goalGroups, parsedCost, project?.pool)
      : null;

  function roll() {
    if (!project || !branch || !step || !validCost || !canApply) return;
    const result = operation === 'alchemy'
      ? rollAlchemy(step.item, project.pool, Math.random)
      : operation === 'vaal'
        ? outcomes.find(outcome => outcome.mod.group === vaalOutcome)
        : rollCraft(outcomes, Math.random());
    if (!result) return;
    const change = result.removed ? `− ${result.removed.name} / + ${result.mod.name}` : result.mod.name;
    const steps = [...branch.steps.slice(0, project.step + 1),
      {item: result.item, label: `${OPERATIONS[operation].split(' (')[0]} · ${change}`, cost: parsedCost}];
    const diverged = project.step < branch.steps.length - 1;
    const branches = diverged
      ? [...project.branches, {name: 'Вариант ' + (project.branches.length + 1), steps}]
      : project.branches.map((b, i) => (i === project.branch ? {...b, steps} : b));
    void save({...project, branches, branch: diverged ? branches.length - 1 : project.branch, step: steps.length - 1});
  }

  function toggleGoalGroup(group: string) {
    setGoalGroups(prev => (prev.includes(group) ? prev.filter(g => g !== group) : [...prev, group]));
  }

  function linkRecipe() {
    if (!project || !branch || !step || !recipe) return;
    const steps = branch.steps.map((entry, index) => index === project.step ? {...entry, recipe} : entry);
    const branches = project.branches.map((entry, index) => index === project.branch ? {...entry, steps} : entry);
    save({...project, branches}, 'Состояние предмета привязано к шагу рецепта.');
  }

  return (
    <section ref={simulator}>
      <details open>
        <summary>Тренировка крафта</summary>
        <p>
          Выбери базу, добавь стартовые моды и попробуй сферы на виртуальном предмете.
        </p>

        <fieldset disabled={!ready || busy} style={{border: 0, padding: 0, margin: 0}}>
          <div className="fields">
            <label>
              Проект крафта
              <select value={library.active} disabled={!library.projects.length} onChange={event => {
                setGoalGroups([]);
                setAttemptCost('');
                setVaalOutcome('');
                void saveLibrary({...library, active: event.target.value});
              }}>
                {!library.projects.length && <option value="">Пока нет проектов</option>}
                {library.projects.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
              </select>
            </label>
            {entry && <label>Название проекта<input value={title} onChange={event => setTitle(event.target.value)} /></label>}
          </div>
          <div className="actions">
            {entry && <>
              <button type="button" disabled={!title.trim() || title.trim() === entry.title}
                onClick={() => void saveLibrary({...library, projects: library.projects.map(row =>
                  row.id === entry.id ? {...row, title: title.trim()} : row)}, 'Название сохранено.')}>Сохранить название</button>
              <button type="button" onClick={downloadProject}>Экспортировать проект</button>
            </>}
            <label className="file">Импорт проекта JSON<input type="file" accept=".json,application/json" onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importProject(file);
            }}/></label>
          </div>
          {message && <p role="status">{message}</p>}
          <details open={!project}>
            <summary>Новая заготовка</summary>

            <div className="craft-base-grid" aria-label="Базы из игры">
              {catalogBases.map(item => <button key={item.id} type="button" onClick={() => chooseBase(item)}
                aria-pressed={isCatalogPool && imported?.base === item.base}>
                <CurrencyIcon id={item.id} size={48}/><span><strong>{item.base}</strong><small>{item.label}</small></span>
              </button>)}
            </div>

            <details className="craft-advanced">
              <summary>Импорт и ручная настройка пула</summary>
            <div className="actions">
              <select
                aria-label="Встроенный пул PoE 2"
                value={presetId}
                onChange={e => setPresetId(e.target.value)}
              >
                {BUILTIN_CRAFT_POOLS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => loadBuiltinPool(presetId)}>
                Загрузить встроенный пул
              </button>
              <label className="file">
                Импорт пула JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file)
                      void file
                        .text()
                        .then(text => {
                          setImported(readCraftPool(text));
                          setSocketLimit(0);
                          setSockets('0');
                          setError('');
                        })
                        .catch(err => setError(err instanceof Error ? err.message : String(err)));
                  }}
                />
              </label>
              {imported && (
                <button type="button" onClick={() => setImported(undefined)}>
                  Ручной пул
                </button>
              )}
            </div>
            </details>

            {imported && (
              <p>
                <strong>{imported.base}</strong> · {imported.entries.length}{' '}
                модификаторов
              </p>
            )}

            <div className="fields">
              <label>
                Лимит гнёзд базы
                <select value={socketLimit} onChange={event => {
                  setSocketLimit(Number(event.target.value) as 0 | 1 | 2);
                  setSockets('0');
                }}>
                  <option value={0}>Гнёзда не заданы</option>
                  <option value={1}>1 гнездо</option>
                  <option value={2}>2 гнезда</option>
                </select>
              </label>
              {socketLimit > 0 && <label>
                Текущие гнёзда
                <input type="number" min={0} max={socketLimit} value={sockets} onChange={event => setSockets(event.target.value)} />
              </label>}
              {!imported && <label>База<input value={base} onChange={e => setBase(e.target.value)}/></label>}
              <label>
                Уровень предмета (ilvl)
                <input type="number" min={1} max={100} value={level} onChange={e => {setLevel(e.target.value); setPickedMods([]);}} />
              </label>
              <label>
                Редкость и слоты
                <select value={kind} onChange={e => {setKind(e.target.value); setPickedMods([]);}}>
                  <option value="normal">Обычная база (Normal · 0 модов)</option>
                  <option value="magic">Магическая экипировка · 1 + 1</option>
                  <option value="rare">Редкая экипировка · 3 + 3</option>
                  {!isCatalogPool && <option value="magic-jewel">Магический самоцвет · 1 + 1</option>}
                  {!isCatalogPool && <option value="jewel">Редкий самоцвет · 2 + 2</option>}
                </select>
              </label>
            </div>

            {kind !== 'normal' && isCatalogPool && <div className="craft-mod-picker">
              <label>Стартовые моды <input placeholder="Найти мод · Life, Cold Resistance…" value={modSearch} onChange={e => setModSearch(e.target.value)}/></label>
              <div className="actions">{pickedMods.map(mod => <button key={mod.group} type="button"
                onClick={() => setPickedMods(previous => previous.filter(entry => entry !== mod))}>{mod.name} ×</button>)}</div>
              <div className="craft-affix-columns">
                {(['prefix','suffix'] as const).map(side => {
                  const picked = pickedMods.filter(mod => mod.side === side).length;
                  const limit = kind.startsWith('magic') ? 1 : kind.endsWith('jewel') ? 2 : 3;
                  const entries = (imported?.entries ?? []).filter(entry => entry.side === side && (entry.minLevel ?? 1) <= Number(level) &&
                    entry.name.toLowerCase().includes(modSearch.trim().toLowerCase())).sort((a,b) => (b.minLevel ?? 0) - (a.minLevel ?? 0));
                  return <div key={side}>
                    <h3>{side === 'prefix' ? 'Префиксы' : 'Суффиксы'} <small>{picked} / {limit}</small></h3>
                    <div className="craft-mod-options">{entries.map((entry, index) => <button
                      type="button" key={entry.group + ':' + index} aria-pressed={pickedMods.includes(entry)}
                      disabled={picked >= limit && !pickedMods.some(mod => mod.group === entry.group)}
                      onClick={() => toggleStartingMod(entry)}>{entry.name}<small>ilvl {entry.minLevel}</small></button>)}</div>
                    {!entries.length && <small>Подходящих модов нет</small>}
                  </div>;
                })}
              </div>
            </div>}
            {kind !== 'normal' && !isCatalogPool && (
              <label>
                Стартовые модификаторы · сторона | группа | название | minLevel | lock
                <textarea
                  rows={3}
                  placeholder="prefix | life | +100 to Maximum Life"
                  value={mods}
                  onChange={e => setMods(e.target.value)}
                />
              </label>
            )}

            {!imported && (
              <label>
                Пул добавления · сторона | группа | название | вес
                <textarea
                  rows={4}
                  placeholder="suffix | cold_res | Cold Resistance | 1000"
                  value={pool}
                  onChange={e => setPool(e.target.value)}
                />
              </label>
            )}

            <details>
              <summary>Формат своего пула JSON</summary>
              <pre>
                {JSON.stringify(
                  {
                    format: 'exile-desk-craft-pool-v1',
                    base: 'Expert Boots',
                    patch: '0.5.5',
                    source: 'Источник весов',
                    weightsVerified: false,
                    entries: [{side: 'prefix', group: 'movement_speed', name: '35% Movement Speed', weight: 500, minLevel: 82}],
                  },
                  null,
                  2,
                )}
              </pre>
            </details>

            <button
              className="primary"
              type="button"
              onClick={create}
            >
              Начать тренировку
            </button>
          </details>

          {project && branch && step && (
            <div className="craft-workspace">
              <div className="sectionhead">
                <div>
                  <h2 className={'craft-item-title rarity-' + step.item.rarity}>
                    <CurrencyIcon id={step.item.name} size={52}/> {step.item.name}
                  </h2>
                  <small>
                    {step.item.level !== undefined ? `ilvl ${step.item.level}` : 'ilvl не указан'}
                    {project.mechanicsVersion ? ` · механики ${project.mechanicsVersion}` : ''}
                    {project.poolInfo ? ` · пул ${project.poolInfo.patch} · ${project.poolInfo.source}` : ''}
                    {' · '}Префиксы {step.item.mods.filter(m => m.side === 'prefix').length}/{step.item.limit} · Суффиксы{' '}
                    {step.item.mods.filter(m => m.side === 'suffix').length}/{step.item.limit}
                  </small>
                </div>
              </div>
              {readOnly && <p>История доступна для просмотра. Для новых операций нужны механики {project.mechanicsVersion}.</p>}
              {step.recipe && <p>Рецепт «{step.recipe.title}», шаг {step.recipe.position + 1} · {step.recipe.text}</p>}
              {recipe && !sameCraftRecipeStep(step.recipe, recipe) && <button type="button" onClick={linkRecipe}>
                Связать со шагом {recipe.position + 1} рецепта «{recipe.title}»
              </button>}

              {unknownWeightEntries.length > 0 && (
                <p role="status">
                  Неподтверждённые веса в пуле: {unknownWeightEntries.map(e => e.name).join(', ')}.
                </p>
              )}

              {step.item.implicit && <p>Имплицит: <strong>{step.item.implicit}</strong></p>}
              {step.item.socketLimit ? <p>Гнёзда для усилителей · {step.item.sockets ?? 0}/{step.item.socketLimit}</p> : null}
              {step.item.extraSocket && <p>Осквернение · добавлено гнездо</p>}
              {costHistory.length > 0 && <p>Расход до этого шага · {fmtNum(recordedCost, 3)} Divine учтено
                {unknownCosts > 0 ? ` · шагов без цены: ${unknownCosts}` : ''}</p>}

              <div className="craft-affix-columns">
                {(['prefix','suffix'] as const).map(side => {
                  const affixes = step.item.mods.filter(mod => mod.side === side);
                  return <div key={side} className="craft-affix-panel">
                    <h3>{side === 'prefix' ? 'Префиксы' : 'Суффиксы'} <small>{affixes.length} / {step.item.limit}</small></h3>
                    {affixes.map(mod => <p key={mod.group}>{mod.name}{mod.protected && <small> · защищён</small>}</p>)}
                    {!affixes.length && <small>{step.item.limit ? 'Свободно' : 'Обычная база'}</small>}
                  </div>;
                })}
              </div>
              {step.item.rarity === 'normal' && <p>Выбери сферу превращения или алхимии, чтобы добавить первые моды.</p>}
              {project.poolInfo?.source === catalogSource && <small>Тренировочная модель. Реальные веса выпадения не подтверждены.</small>}

              <div className="orb-bench" role="radiogroup" aria-label="Выбор валюты для крафта">
                {(Object.entries(OPERATIONS) as Array<[Operation, string]>).map(([id, label]) => {
                  const meta = OPERATION_ICONS[id];
                  const activeOp = operation === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={activeOp}
                      title={label}
                      className={`orb-btn ${activeOp ? 'on' : ''}`}
                      onClick={() => {
                        setOperation(id);
                        setAttemptCost('');
                        setVaalOutcome('');
                        setSide('');
                      }}
                    >
                      <CurrencyIcon id={meta.icon} size={30} />
                      <span>{meta.short}</span>
                    </button>
                  );
                })}
              </div>
              <small className="muted">{OPERATIONS[operation]}</small>

              <div className="fields">
                <label>
                  Ветка истории
                  <select
                    value={project.branch}
                    onChange={e => {
                      const n = Number(e.target.value);
                      void save({...project, branch: n, step: project.branches[n].steps.length - 1});
                    }}
                  >
                    {project.branches.map((b, i) => (
                      <option key={i} value={i}>
                        {b.name} ({b.steps.length})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Шаг (откат / ветвление)
                  <select
                    value={project.step}
                    onChange={e => void save({...project, step: Number(e.target.value)})}
                  >
                    {branch.steps.map((s, i) => (
                      <option key={i} value={i}>
                        {i} · {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                {isEssence ? (
                  <label>
                    Целевая группа Essence
                    <select value={activeEssence} onChange={e => setEssenceGroup(e.target.value)}>
                      {poolGroups.map(grp => (
                        <option key={grp} value={grp}>
                          {project.pool.find(entry => entry.group === grp)?.name ?? grp}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : operation === 'vaal' ? (
                  <label>
                    Фактический исход осквернения
                    <select value={vaalOutcome} onChange={event => setVaalOutcome(event.target.value)}>
                      <option value="">Выбери исход</option>
                      {outcomes.map(outcome => <option key={outcome.mod.group} value={outcome.mod.group}>{outcome.mod.name}</option>)}
                    </select>
                  </label>
                ) : ['exalt','transmute','augment','regal','chaos','annul'].includes(operation) ? (
                  <label>
                    {operation === 'chaos' ? 'Сторона удаления' : 'Ограничение стороны'}
                    <select value={side} onChange={e => setSide(e.target.value as Side | '')}>
                      <option value="">Обе стороны</option>
                      <option value="prefix">Только префиксы</option>
                      <option value="suffix">Только суффиксы</option>
                    </select>
                  </label>
                ) : null}
                <label>
                  Стоимость операции, Divine
                  <input inputMode="decimal" value={attemptCost} onChange={e => setAttemptCost(e.target.value)}
                    aria-invalid={!validCost} placeholder="Необязательно" />
                </label>
              </div>

              <div className="actions">
                <button
                  className="primary"
                  type="button"
                  disabled={!canApply || !validCost}
                  onClick={roll}
                >
                  {project.step < branch.steps.length - 1
                    ? 'Применить и создать новую ветку'
                    : 'Применить операцию'}
                </button>
              </div>

              {operation === 'alchemy' && canApply && <p>Модель последовательно выбирает четыре мода из пула. Вероятность комбинаций в игре пока не рассчитана.</p>}
              {operation === 'vaal' && outcomes.length > 0 && <p>Запиши наблюдаемый исход. Вес и точные значения осквернения зависят от базы.</p>}
              {!canApply && (operation !== 'vaal' || !outcomes.length) && (
                <p>{operation === 'omen_whittling'
                  ? 'Для Whittling нужны известные уровни всех снимаемых модов и допустимые замены.'
                  : 'Для текущего предмета и пула нет доступного исхода.'}</p>
              )}

              {outcomes.length > 0 && operation !== 'vaal' && (
                <details>
                  <summary>Исходы в выбранной модели · {outcomes.length}</summary>
                  <table className="item-differences">
                    <thead>
                      <tr>
                        <th>Исход</th>
                        <th>Примечание</th>
                        {knownWeights && <th>Шанс в пуле</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {outcomes.map(({mod, removed, note, weight}, i) => (
                        <tr key={i}>
                          <td>
                            {removed ? `− ${removed.name} / + ` : ''}
                            {mod.name}
                          </td>
                          <td>{note ?? '—'}</td>
                          {knownWeights && <td>{fmtPct(weight / total)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}

              {knownWeights && <details open>
                <summary>Калькулятор цели и ожидаемого бюджета</summary>
                <p>Отметь целевые группы модов, чтобы рассчитать шанс попадания за 1 попытку, среднее число попыток и бюджет.</p>
                <div className="segmented">
                  {poolGroups.map(grp => (
                    <button
                      key={grp}
                      type="button"
                      className={goalGroups.includes(grp) ? 'seg on' : 'seg'}
                      onClick={() => toggleGoalGroup(grp)}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
                {goalAnalysis && (
                  <div className="stat-strip">
                    <div>
                      <small>Шанс за 1 попытку</small>
                      <strong>{fmtPct(goalAnalysis.probability)}</strong>
                    </div>
                    <div>
                      <small>Среднее попыток</small>
                      <strong>
                        {goalAnalysis.expectedAttempts ? `~${fmtNum(goalAnalysis.expectedAttempts, 1)}` : '—'}
                      </strong>
                    </div>
                    <div>
                      <small>50% / 90% уверенности</small>
                      <strong>
                        {goalAnalysis.attemptsFor50 ?? '—'} / {goalAnalysis.attemptsFor90 ?? '—'}
                      </strong>
                    </div>
                    <div>
                      <small>Ожидаемый бюджет</small>
                      <strong>
                        {goalAnalysis.expectedCost !== null ? `${fmtNum(goalAnalysis.expectedCost, 3)} Divine` : '—'}
                      </strong>
                    </div>
                  </div>
                )}
              </details>}
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </details>
    </section>
  );
}
