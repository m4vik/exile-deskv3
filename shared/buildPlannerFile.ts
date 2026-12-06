/**
 * PoE 2 in-game Build Planner (.build, format v1: pathofexile.com/developer/docs/game).
 *
 * Our build plans are written the easy way: each passive, gem or slot has the level from which it
 * applies, e.g. passive №22 has `level_interval: [14, 100]`. Those ranges overlap.
 *
 * Working guide exports (mobalytics, Fubgun's campaign file, poe2-tools/poe2-build-planner
 * "build profiles") never overlap: they repeat the whole tree for every level range, e.g. every
 * node of the act 1 tree with [1, 14], then the whole act 2 tree again with [15, 28]. With our
 * overlapping ranges the game kept showing the first stage and did not pick up new nodes on level up.
 *
 * `toProgressiveBuild` turns a plan into that snapshot form: for every level range where the plan
 * does not change, it writes every entry that applies there with that exact closed range.
 */
export type LevelInterval = [number, number];
type Leveled = {level_interval?: LevelInterval | number; additional_text?: string};
export type PlannerSupport = Leveled & {id: string};
export type PlannerSkill = Leveled & {id: string; support_skills?: PlannerSupport[]};
export type PlannerPassive = Leveled & {id: string; weapon_set?: number};
export type PlannerSlot = Leveled & {inventory_id: string; unique_name?: string};
export type PlannerBuild = {
  name: string;
  author?: string;
  link?: string;
  description?: string;
  ascendancy?: string;
  passives: (PlannerPassive | string)[];
  skills?: PlannerSkill[];
  inventory_slots?: PlannerSlot[];
};

const MIN_LEVEL = 1;
const MAX_LEVEL = 100;

export function levelSpan(entry: Leveled): LevelInterval {
  const raw = entry.level_interval;
  if (raw === undefined) return [MIN_LEVEL, MAX_LEVEL];
  const [from, to] = typeof raw === 'number' ? [raw, raw] : raw;
  return [Math.max(MIN_LEVEL, from), Math.min(MAX_LEVEL, to)];
}

/** Closed level ranges inside which none of the entries starts or stops applying. */
export function levelStages(entries: Leveled[]): LevelInterval[] {
  const cuts = new Set<number>([MIN_LEVEL]);
  for (const entry of entries) {
    const [from, to] = levelSpan(entry);
    if (from > to) continue;
    cuts.add(from);
    if (to < MAX_LEVEL) cuts.add(to + 1);
  }
  const sorted = [...cuts].sort((a, b) => a - b);
  return sorted.map((from, i) => [from, (sorted[i + 1] ?? MAX_LEVEL + 1) - 1] as LevelInterval);
}

const appliesAt = (entry: Leveled, level: number) => {
  const [from, to] = levelSpan(entry);
  return from <= level && level <= to;
};

function snapshots<T extends Leveled>(entries: T[], extra: (entry: T) => Leveled[] = () => [],
  shape: (entry: T, stage: LevelInterval) => T = (entry, stage) => ({...entry, level_interval: stage})) {
  const stages = levelStages(entries.flatMap(entry => [entry, ...extra(entry)]));
  return stages.flatMap(stage => entries.filter(entry => appliesAt(entry, stage[0])).map(entry => shape(entry, stage)));
}

export function toProgressiveBuild(plan: PlannerBuild): PlannerBuild {
  const passives = plan.passives.map(asPassive);
  const build: PlannerBuild = {...plan, passives: snapshots(passives)};
  if (plan.skills) build.skills = snapshots(plan.skills, skill => skill.support_skills ?? [], (skill, stage) => {
    const next: PlannerSkill = {...skill, level_interval: stage};
    if (skill.support_skills) next.support_skills = skill.support_skills
      .filter(support => appliesAt(support, stage[0]))
      .map(support => ({...support, level_interval: stage}));
    return next;
  });
  if (plan.inventory_slots) build.inventory_slots = snapshots(plan.inventory_slots);
  return build;
}

/** The passives the in-game planner shows at a character level, in plan order. */
export function passivesAtLevel(build: PlannerBuild, level: number) {
  return build.passives.map(asPassive).filter(entry => appliesAt(entry, level));
}

function asPassive(entry: PlannerPassive | string): PlannerPassive {
  return typeof entry === 'string' ? {id: entry} : entry;
}
