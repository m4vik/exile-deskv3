import {
  BUILD_FORMAT, type BuildDropPick, type BuildDropPlan, type BuildGear, type BuildGemAction, type BuildGemPlan, type BuildGuide,
  type BuildLoadout, type BuildSkill, type RegexEntry,
} from './schema.ts';

export type ImportResult = {ok: true; build: BuildGuide; warnings: string[]} | {ok: false; error: string};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const strings = (value: unknown) => Array.isArray(value) ? value.map(str).filter(Boolean) : [];
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'build';

/** Our own format, validated field by field so a bad file can never break the bars. */
function fromNative(raw: Record<string, unknown>): ImportResult {
  const name = str(raw.name);
  if (!name) return {ok: false, error: 'The build has no name.'};
  const warnings: string[] = [];
  const zones: BuildGuide['zones'] = {};
  if (isRecord(raw.zones)) {
    for (const [zone, notes] of Object.entries(raw.zones)) {
      if (!isRecord(notes)) {warnings.push(`Zone "${zone}" skipped: not an object.`); continue;}
      zones[zone] = {gems: strings(notes.gems), notes: strings(notes.notes), regex: regexList(notes.regex)};
    }
  }
  const acts: BuildGuide['acts'] = {};
  if (isRecord(raw.acts)) {
    for (const [act, notes] of Object.entries(raw.acts)) {
      if (isRecord(notes)) acts[act] = {summary: str(notes.summary) || undefined, notes: strings(notes.notes), tree: str(notes.tree) || undefined};
    }
  }
  return {ok: true, warnings, build: {
    format: BUILD_FORMAT,
    id: 'import:' + (str(raw.id) || slug(name)),
    name,
    className: str(raw.className) || undefined,
    ascendancy: str(raw.ascendancy) || undefined,
    author: str(raw.author) || undefined,
    source: str(raw.source) || undefined,
    patch: str(raw.patch) || undefined,
    updated: str(raw.updated) || undefined,
    summary: str(raw.summary) || undefined,
    origin: 'imported',
    zones, acts,
    breakpoints: Array.isArray(raw.breakpoints) ? raw.breakpoints.filter(isRecord).map(b => ({
      text: str(b.text), act: str(b.act) || undefined, minLevel: num(b.minLevel), maxLevel: num(b.maxLevel),
    })).filter(b => b.text) : undefined,
    vendorRegex: regexList(raw.vendorRegex),
    bosses: Array.isArray(raw.bosses) ? raw.bosses.filter(isRecord).map(b => ({boss: str(b.boss), zone: str(b.zone) || undefined, text: str(b.text)})).filter(b => b.boss && b.text) : undefined,
    loadouts: loadouts(raw.loadouts),
    gemPlan: gemPlan(raw.gemPlan),
  }};
}

const GEM_KINDS = ['Skill', 'Support', 'Spirit'] as const;

function gemAction(value: Record<string, unknown>): BuildGemAction | null {
  const gem = str(value.gem);
  if (!gem) return null;
  const kind = GEM_KINDS.find(k => k === value.kind);
  const action: BuildGemAction = {source: str(value.source) || 'Route', gem};
  if (str(value.target)) action.target = str(value.target);
  if (num(value.level) !== undefined) action.level = num(value.level);
  if (kind) action.kind = kind;
  if (str(value.replace)) action.replace = str(value.replace);
  if (str(value.from)) action.from = str(value.from);
  if (num(value.minLevel) !== undefined) action.minLevel = num(value.minLevel);
  return action;
}

function dropPicks(value: unknown): BuildDropPick[] {
  if (!Array.isArray(value)) return [];
  return value.filter(Array.isArray).map(row => {
    const [tier, gem, target, note] = row as unknown[];
    return [num(tier) ?? 0, str(gem), str(target) || undefined, str(note) || undefined] as const;
  }).filter(pick => pick[1]);
}

/** The gem pipeline: route points with actions, and optional random-drop plans per act. */
function gemPlan(value: unknown): BuildGemPlan | undefined {
  if (!isRecord(value)) return undefined;
  const points = Array.isArray(value.points) ? value.points.filter(isRecord).map(point => ({
    zone: str(point.zone),
    ...(str(point.step) ? {step: str(point.step)} : {}),
    actions: Array.isArray(point.actions) ? point.actions.filter(isRecord).map(gemAction).filter((a): a is BuildGemAction => !!a) : [],
  })).filter(point => point.zone && point.actions.length) : [];
  let drops: BuildDropPlan | undefined;
  if (isRecord(value.drops)) {
    const raw = value.drops;
    const plans: BuildDropPlan['plans'] = {};
    if (isRecord(raw.plans)) for (const [act, plan] of Object.entries(raw.plans)) {
      if (isRecord(plan)) plans[act] = {Skill: dropPicks(plan.Skill), Support: dropPicks(plan.Support)};
    }
    const targets: BuildDropPlan['targets'] = {};
    if (isRecord(raw.targets)) for (const [act, links] of Object.entries(raw.targets)) {
      if (Array.isArray(links)) targets[act] = links.filter(Array.isArray).map(strings).filter(link => link.length);
    }
    const swaps: BuildDropPlan['swaps'] = {};
    if (isRecord(raw.swaps)) for (const [act, pair] of Object.entries(raw.swaps)) {
      const [skill, weapon] = strings(pair);
      if (skill) swaps[act] = [skill, weapon ?? ''];
    }
    if (Object.keys(plans).length) drops = {plans, targets, swaps};
  }
  return points.length || drops ? {points, drops} : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function weaponSet(value: unknown): BuildSkill['weaponSet'] {
  return value === 1 || value === 2 || value === 'both' ? value : undefined;
}

/** Skill links and gear per variant. Rows without a name are dropped; a variant with nothing left is dropped. */
function loadouts(value: unknown): BuildLoadout[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.filter(isRecord).map((variant): BuildLoadout => ({
    label: str(variant.label) || 'Loadout',
    act: str(variant.act) || undefined,
    skills: Array.isArray(variant.skills) ? variant.skills.filter(isRecord).map(s => ({
      gem: str(s.gem), supports: strings(s.supports), weaponSet: weaponSet(s.weaponSet), level: num(s.level),
    })).filter(s => s.gem) : [],
    gear: Array.isArray(variant.gear) ? variant.gear.filter(isRecord).map((g): BuildGear => ({
      slot: str(g.slot), item: str(g.item), level: num(g.level), mods: strings(g.mods),
    })).filter(g => g.item) : [],
  })).filter(variant => variant.skills.length + variant.gear.length > 0);
  return list.length ? list : undefined;
}

function regexList(value: unknown): RegexEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map(entry => ({
    label: str(entry.label) || 'Regex', regex: str(entry.regex), act: str(entry.act) || undefined,
    minLevel: num(entry.minLevel), maxLevel: num(entry.maxLevel),
  })).filter(entry => entry.regex && entry.regex.length <= 250);
}

const ACT_IDS = ['act1', 'act2', 'act3', 'act4', 'interlude1', 'interlude2', 'interlude3', 'act5', 'act6'];
const AREA = /areaid([a-z0-9_]+)\s*;;\s*([^()|]+?)(?=\s*(?:\(|\|\||$))/gi;
const titleCase = (text: string) => text.replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Of|The|To|In|And)\b/g, (w, _m, at) => at ? w.toLowerCase() : w);

/** One Exile-UI / CobraWeed line to readable text; `kind` says whether it is a gem line. */
export function cleanExileUiLine(line: string): {text: string; gem: boolean; header: string | null} {
  const header = /^\(color:[^)]*\)\s*([A-Z0-9 '’&+-]+)$/.exec(line.trim());
  if (header) return {text: '', gem: false, header: header[1].trim()};
  const gem = /\(img:(?:skill2?|support2?)\)/i.test(line);
  const text = line
    .replace(AREA, (_m, _id, name: string) => titleCase(name.trim()))
    .replace(/\((?:img|color|quest):[^)]*\)/gi, '')
    .replace(/\(hint\)/gi, '')
    .replace(/arena:/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s*\|\|\s*/g, ' · ')
    .replace(/(?<=\w)_(?=\w)/g, ' ')
    .replace(/^[\s_]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return {text: text && text[0].toUpperCase() + text.slice(1), gem, header: null};
}

/**
 * Exile-UI leveling-tracker guides and CobraWeed's build guides: `[act][step][line]`. The last
 * `areaid` of a step is where it leads; its lines are done in the zone before. Lines under a
 * `(color:…)NAME` header other than GENERAL belong to the build. Without such headers the whole
 * guide is taken as notes, with a warning.
 */
function fromExileUi(raw: unknown, fileName?: string): ImportResult {
  const acts = raw as unknown[][][];
  const warnings: string[] = [];
  const zones: NonNullable<BuildGuide['zones']> = {};
  let buildName = '';
  let anyHeader = false;
  let here = 'G1_1';
  let notes = 0;
  acts.forEach((steps, actIndex) => {
    if (!Array.isArray(steps)) return;
    for (const group of steps) {
      const step = stepLines(group);
      if (!step) continue;
      let section: 'generic' | 'build' = 'generic';
      let leadsTo = '';
      for (const raw of step) {
        if (typeof raw !== 'string') continue;
        for (const match of raw.matchAll(AREA)) leadsTo = match[1];
        const line = cleanExileUiLine(raw);
        if (line.header) {
          anyHeader = true;
          section = /^GENERAL$/i.test(line.header) ? 'generic' : 'build';
          if (section === 'build' && !buildName) buildName = titleCase(line.header.toLowerCase()).replace(/\s+Build$/i, '');
          continue;
        }
        if (!line.text || (anyHeader && section === 'generic')) continue;
        const entry = zones[here.toUpperCase()] ??= {gems: [], notes: []};
        (line.gem ? entry.gems! : entry.notes!).push(line.text);
        notes++;
      }
      if (leadsTo) here = leadsTo;
    }
    if (actIndex >= ACT_IDS.length) warnings.push(`Act group ${actIndex + 1} has no known act id.`);
  });
  if (!anyHeader) warnings.push('No build section found: every guide line was imported as a build note.');
  if (!notes) return {ok: false, error: 'The guide has no lines to import.'};
  const name = buildName || (fileName ?? 'Imported guide').replace(/\.json$/i, '').replace(/^Campaign Guide\s*/i, '');
  return {ok: true, warnings, build: {
    format: BUILD_FORMAT, id: 'import:' + slug(name), name, origin: 'imported',
    source: fileName ? `Imported file: ${fileName}` : 'Imported Exile-UI guide',
    summary: `Imported from an Exile-UI leveling guide (${notes} lines).`,
    zones,
  }};
}

/** A step is a list of lines, or `{condition, lines}` for optional groups (e.g. league-start only). */
const stepLines = (step: unknown): unknown[] | null =>
  Array.isArray(step) ? step : isRecord(step) && Array.isArray(step.lines) ? step.lines : null;

const isExileUiGuide = (raw: unknown) =>
  Array.isArray(raw) && raw.length > 0 && raw.every(act => Array.isArray(act) && act.every(step => stepLines(step)?.every(line => typeof line === 'string')));

export type Importer ={id: string; label: string; detect: (raw: unknown) => boolean; convert: (raw: unknown, fileName?: string) => ImportResult};

export const importers: Importer[] = [
  {id: 'native', label: 'Exile Desk build', detect: raw => isRecord(raw) && raw.format === BUILD_FORMAT, convert: raw => fromNative(raw as Record<string, unknown>)},
  {id: 'exile-ui', label: 'Exile-UI / CobraWeed leveling guide', detect: isExileUiGuide, convert: fromExileUi},
];

/** Reads a build file of any supported format. */
export function importBuild(text: string, fileName?: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return {ok: false, error: 'Not a JSON file.'};
  }
  const importer = importers.find(candidate => candidate.detect(raw));
  if (!importer) return {ok: false, error: `Unknown build format. Supported: ${importers.map(i => i.label).join(', ')}.`};
  try {
    return importer.convert(raw, fileName);
  } catch (error) {
    return {ok: false, error: `Could not read the ${importer.label}: ${error instanceof Error ? error.message : String(error)}`};
  }
}
