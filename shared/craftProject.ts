import type {CraftPool} from './craftPool.ts';
import type {CraftItem, Entry} from './craftSimulation.ts';

export type CraftRecipeStep = {title: string; position: number; text: string};
export type CraftStep = {item: CraftItem; label: string; cost?: number; recipe?: CraftRecipeStep};
export type CraftProject = {
  mechanicsVersion?: string;
  pool: Entry[];
  poolInfo?: Omit<CraftPool, 'entries'>;
  branches: {name: string; steps: CraftStep[]}[];
  branch: number;
  step: number;
};
export type SavedCraftProject = {id: string; title: string; project: CraftProject};
export type CraftLibrary = {active: string; projects: SavedCraftProject[]};

const FORMAT = 'exile-desk-craft-project-v1';
export const MAX_CRAFT_EXPORT_BYTES = 8 * 1024 * 1024;
export const CRAFT_MECHANICS_VERSION = '0.5.5';
const bad = (path: string): never => {throw Error('Некорректный проект крафта · ' + path + '.');};
const object = (value: unknown, path: string) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : bad(path);
const array = (value: unknown, path: string) => Array.isArray(value) ? value : bad(path);
const string = (value: unknown, path: string) => typeof value === 'string' && value.trim() ? value : bad(path);
const bool = (value: unknown, path: string) => value === undefined || typeof value === 'boolean' ? value : bad(path);
const number = (value: unknown, path: string) => typeof value === 'number' && Number.isFinite(value) ? value : bad(path);
const integer = (value: unknown, min: number, max: number, path: string) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max ? value : bad(path);

function modifier(value: unknown, path: string): CraftItem['mods'][number] {
  const mod = object(value, path);
  return {
    name: string(mod.name, path + '.name'), group: string(mod.group, path + '.group'),
    side: mod.side === 'prefix' || mod.side === 'suffix' ? mod.side : bad(path + '.side'),
    protected: bool(mod.protected, path + '.protected'),
    minLevel: mod.minLevel === undefined ? undefined : integer(mod.minLevel, 1, 100, path + '.minLevel'),
  };
}

function craftItem(value: unknown, path: string): CraftItem {
  const row = object(value, path);
  const {rarity} = row;
  if (rarity !== 'normal' && rarity !== 'magic' && rarity !== 'rare') return bad(path + '.rarity');
  const limit = integer(row.limit, 0, 3, path + '.limit');
  const rareLimit = row.rareLimit === undefined ? undefined : integer(row.rareLimit, 2, 3, path + '.rareLimit');
  if (limit !== (rarity === 'normal' ? 0 : rarity === 'magic' ? 1 : rareLimit ?? limit) ||
      (rarity === 'rare' && limit < 2)) return bad(path + '.limit');
  const mods = array(row.mods, path + '.mods').map((mod, i) => modifier(mod, path + '.mods[' + i + ']'));
  if (new Set(mods.map(mod => mod.group)).size !== mods.length ||
      ['prefix','suffix'].some(side => mods.filter(mod => mod.side === side).length > limit)) return bad(path + '.mods');
  const corrupted = bool(row.corrupted, path + '.corrupted');
  const extraSocket = bool(row.extraSocket, path + '.extraSocket');
  const socketLimit = row.socketLimit === undefined ? undefined : integer(row.socketLimit, 0, 2, path + '.socketLimit') as 0 | 1 | 2;
  const sockets = row.sockets === undefined ? undefined :
    integer(row.sockets, 0, socketLimit === undefined ? 3 : socketLimit + (corrupted && extraSocket ? 1 : 0), path + '.sockets');
  return {
    name: string(row.name, path + '.name'), rarity, limit, rareLimit, mods, corrupted, extraSocket, socketLimit, sockets,
    level: row.level === undefined ? undefined : integer(row.level, 1, 100, path + '.level'),
    implicit: row.implicit === undefined ? undefined : string(row.implicit, path + '.implicit'),
  };
}

export function readCraftProject(text: string): Omit<SavedCraftProject, 'id'> {
  const data = object(JSON.parse(text.replace(/^\uFEFF/, '')), 'файл');
  if (data.format !== FORMAT) return bad('ожидается ' + FORMAT);
  const src = object(data.project, 'project');
  const pool = array(src.pool, 'pool').map((raw, i) => {
    const path = 'pool[' + i + ']';
    const row = object(raw, path);
    const weight = number(row.weight, path + '.weight');
    if (weight <= 0) return bad(path + '.weight');
    return {...modifier(row, path), weight, weightUnknown: bool(row.weightUnknown, path + '.weightUnknown')};
  });
  const info = src.poolInfo === undefined ? undefined : object(src.poolInfo, 'poolInfo');
  const poolInfo = info && {
    base: string(info.base, 'poolInfo.base'), source: string(info.source, 'poolInfo.source'),
    patch: string(info.patch, 'poolInfo.patch'), weightsVerified: bool(info.weightsVerified, 'poolInfo.weightsVerified'),
  };
  const branches = array(src.branches, 'branches').map((raw, i) => {
    const path = 'branches[' + i + ']';
    const row = object(raw, path);
    const steps = array(row.steps, path + '.steps').map((entry, n) => {
      const stepPath = path + '.steps[' + n + ']';
      const step = object(entry, stepPath);
      const cost = step.cost === undefined ? undefined : number(step.cost, stepPath + '.cost');
      if (cost !== undefined && cost < 0) return bad(stepPath + '.cost');
      const recipe = step.recipe === undefined ? undefined : object(step.recipe, stepPath + '.recipe');
      return {
        item: craftItem(step.item, stepPath + '.item'), label: string(step.label, stepPath + '.label'), cost,
        recipe: recipe && {
          title: string(recipe.title, stepPath + '.recipe.title'),
          position: integer(recipe.position, 0, Number.MAX_SAFE_INTEGER, stepPath + '.recipe.position'),
          text: string(recipe.text, stepPath + '.recipe.text'),
        },
      };
    });
    if (!steps.length) return bad(path + '.steps');
    return {name: string(row.name, path + '.name'), steps};
  });
  const branch = integer(src.branch, 0, branches.length - 1, 'branch');
  const step = integer(src.step, 0, branches[branch].steps.length - 1, 'step');
  const mechanicsVersion = src.mechanicsVersion === undefined ? undefined : string(src.mechanicsVersion, 'mechanicsVersion');
  return {title: string(data.title, 'title'), project: {mechanicsVersion, pool, poolInfo, branches, branch, step}};
}

export function sameCraftRecipeStep(left: CraftRecipeStep | undefined, right: CraftRecipeStep) {
  return left?.title === right.title && left.position === right.position && left.text === right.text;
}

export function findCraftRecipeStep(library: CraftLibrary, recipe: CraftRecipeStep) {
  const active = library.projects.find(project => project.id === library.active);
  const projects = active ? [active, ...library.projects.filter(project => project !== active)] : library.projects;
  for (const {id, project} of projects) {
    const current = project.branches[project.branch]?.steps[project.step];
    if (sameCraftRecipeStep(current?.recipe, recipe)) return {id, branch: project.branch, step: project.step};
    for (const [branch, history] of project.branches.entries()) {
      const step = history.steps.findIndex(entry => sameCraftRecipeStep(entry.recipe, recipe));
      if (step >= 0) return {id, branch, step};
    }
  }
  return undefined;
}

export function writeCraftProject(entry: Omit<SavedCraftProject, 'id'>) {
  return JSON.stringify({format: FORMAT, title: entry.title, project: entry.project}, null, 2);
}
