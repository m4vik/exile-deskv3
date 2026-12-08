import {detectStepAct, type ActId} from './campaignTracker.ts';
import {campaignStarters, splitCampaignHint} from './campaignStarters.ts';

/** Numbers the player copies from the character sheet (C). Resistances are the values the sheet shows, penalty included. */
export type CharacterStats = {
  fire?: number; cold?: number; lightning?: number; chaos?: number;
  life?: number; es?: number; armour?: number; evasion?: number;
  /** Character level when the numbers were entered, to show how stale they are. */
  level?: number;
  /** 'sheet' when read off the character sheet by OCR, otherwise typed in. */
  source?: 'sheet' | 'manual';
  /** When the numbers were saved (ms). */
  at?: number;
};

export type Defence = 'evasion' | 'armour' | 'es';

export function actOfZone(zone: string): ActId {
  return zone ? detectStepAct({name: '', zone, hint: ''}, 'custom') : 'custom';
}

/** Campaign rule of thumb: get ahead of the −10% per act penalty, cap (75%) before maps. */
const RESIST: Record<ActId, {elemental: number; chaos: number}> = {
  act1: {elemental: 20, chaos: 0},
  act2: {elemental: 35, chaos: 0},
  act3: {elemental: 50, chaos: 0},
  act4: {elemental: 65, chaos: 0},
  interlude: {elemental: 75, chaos: 0},
  act56: {elemental: 75, chaos: 0},
  custom: {elemental: 75, chaos: 0},
};

/** Elemental resistance penalty the sheet already includes once an act is finished (poe2wiki, 0.5). */
export const RESIST_PENALTY: Record<ActId, number> = {act1: 0, act2: -10, act3: -20, act4: -30, interlude: -40, act56: -50, custom: -60};

export function resistTarget(act: ActId) {
  return RESIST[act];
}

/** [level, target] points; values between them are interpolated. */
const POOL: [number, number][] = [[1, 60], [10, 250], [20, 500], [30, 800], [40, 1200], [50, 1700], [60, 2300], [70, 3000], [80, 3800]];
const DEFENCE: Record<Defence, [number, number][]> = {
  evasion: [[1, 30], [10, 150], [20, 400], [30, 800], [40, 1300], [50, 2000], [60, 3000], [70, 4500], [80, 6000]],
  armour: [[1, 30], [10, 150], [20, 400], [30, 800], [40, 1300], [50, 2000], [60, 3000], [70, 4500], [80, 6000]],
  es: [[1, 20], [10, 80], [20, 200], [30, 400], [40, 700], [50, 1100], [60, 1600], [70, 2300], [80, 3000]],
};

function curve(points: [number, number][], level: number) {
  if (level <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [l1, v1] = points[i - 1], [l2, v2] = points[i];
    if (level <= l2) return Math.round((v1 + (v2 - v1) * (level - l1) / (l2 - l1)) / 10) * 10;
  }
  return points[points.length - 1][1];
}

/** Life + energy shield the character should have around this level. */
export function poolTarget(level: number) {
  return curve(POOL, level);
}

export function defenceTarget(defence: Defence, level: number) {
  return curve(DEFENCE[defence], level);
}

export type Verdict = 'good' | 'close' | 'low' | 'unknown';
export function verdict(value: number | undefined, target: number): Verdict {
  if (value === undefined || !Number.isFinite(value)) return 'unknown';
  if (value >= target) return 'good';
  // Resist targets can be 0, so "close" is measured in absolute points for small targets.
  return value >= target - Math.max(10, target * 0.15) ? 'close' : 'low';
}

/** Experience multiplier from the area level, same curve as PoE: no penalty inside 3 + level/16. */
export function experience(player: number, area: number) {
  const safe = Math.floor(3 + player / 16);
  const over = Math.max(Math.abs(player - area) - safe, 0);
  const factor = over ? Math.pow((safe + 5) / (safe + 5 + Math.pow(over, 2.5)), 1.5) : 1;
  return {delta: player - area, safe, percent: Math.max(1, Math.round(factor * 100))};
}

export type StarterInfo = {id: string; title: string; defence: Defence};
const DEFENCES: Record<string, Defence> = {
  'glacial-cascade-monk': 'evasion',
  'ice-shot': 'evasion',
  'grenades': 'evasion',
  'ice-nova-stormweaver': 'es',
  'witch-minions': 'es',
};

/** The starter whose hints were applied to the route, if any. */
export function routeStarter(steps: readonly {hint: string}[]): StarterInfo | undefined {
  const found = campaignStarters.find(starter => steps.some(step => starter.checkpoints.some(c => c.tip === splitCampaignHint(step.hint).starter)));
  return found && {id: found.id, title: found.title, defence: DEFENCES[found.id] ?? 'evasion'};
}

/** The starter a picked build belongs to (its id is `builtin:<starter id>`). */
export function starterOfBuild(buildId: string): StarterInfo | undefined {
  const found = campaignStarters.find(starter => 'builtin:' + starter.id === buildId);
  return found && {id: found.id, title: found.title, defence: DEFENCES[found.id] ?? 'evasion'};
}

export type VendorCheck = {id: string; level: number; act?: ActId; title: string; detail: string};

const martial = (bases: {early: string; l11: string; l16: string; l33: string; late: string; l11Level?: number}): VendorCheck[] => [
  {id: 'red-vale', level: 5, act: 'act1', title: `New base: ${bases.early}`, detail: 'The Red Vale: open all the Refined Arms — one always has a weapon for your class. Transmute/Augment the new base.'},
  {id: 'rust-king', level: 6, act: 'act1', title: 'Vendor after the Rust King', detail: 'Magic weapon with added damage or % physical damage (lightning is best). No magic one — buy a white base.'},
  {id: 'l11', level: bases.l11Level ?? 11, act: 'act1', title: `Vendor: ${bases.l11}`, detail: 'New base from this level. Transmute and Augment until you hit high flat damage or % physical damage.'},
  {id: 'l16', level: 16, act: 'act2', title: `Vendor: ${bases.l16}`, detail: 'Look for a magic one with high damage (15–25 fire, 2–40 lightning, 65–84% phys). None — level up and check again. Then essence/regal → exalt up to 3 prefixes → Storm Rune.'},
  {id: 'l33', level: 33, act: 'act3', title: `Vendor: ${bases.l33}`, detail: 'Same craft as in Act 2, but regular essences instead of Lesser. No good base — check after every level.'},
  {id: 'late', level: 45, act: 'act4', title: `Next: ${bases.late}`, detail: 'Keep your current base until vendors stock this one. Greater Rune — from The Blind Beast on Isle of Kin.'},
];

/** GuyThatDies, "How To: Campaign Martial Weapons" (mobalytics, 0.5.5), with the base names for each starter. */
const VENDOR_CHECKS: Record<string, VendorCheck[]> = {
  'ice-shot': martial({early: 'Shortbow', l11: 'Warden Bow', l16: 'Recurve Bow', l33: 'Cultist Bow', late: 'Artillery Bow'}),
  'grenades': martial({early: 'Tense Crossbow', l11: 'Sturdy Crossbow', l11Level: 10, l16: 'Varnished Crossbow', l33: 'Bombard Crossbow', late: 'Cannonade Crossbow'}),
  'glacial-cascade-monk': [
    {id: 'staff-4', level: 4, act: 'act1', title: 'Vendor: Long Quarterstaff', detail: 'Stronger than the starting staff. Magic with added damage or % physical damage.'},
    {id: 'staff-11', level: 11, act: 'act1', title: 'Vendor: Gothic Quarterstaff', detail: 'Only if you haven’t taken Hollow Palm Technique yet. After it you remove the weapon — damage comes from unarmed attacks.'},
    {id: 'palm', level: 15, act: 'act2', title: 'Hollow Palm: no weapon needed', detail: 'Check vendors for armour with resistances and Evasion, movement speed boots and rings with resistances.'},
  ],
  'ice-nova-stormweaver': [
    {id: 'caster-1', level: 6, act: 'act1', title: 'Vendor: wand or staff', detail: 'Look for +levels to cold or spell skills and % spell damage. Skill levels matter more than anything else.'},
    {id: 'caster-16', level: 16, act: 'act2', title: 'Vendor: staff / wand lvl 16+', detail: 'Check +skill levels again. A good magic one — Regal and Exalt while you have currency.'},
    {id: 'caster-33', level: 33, act: 'act3', title: 'Vendor: weapon lvl 33+', detail: '+skill levels and Energy Shield on the focus. Check after every level.'},
  ],
};

const COMMON: VendorCheck[] = [
  {id: 'boots', level: 8, act: 'act1', title: 'Movement speed boots', detail: 'Every town visit until you have +10% movement speed.'},
  {id: 'resists-a2', level: 20, act: 'act2', title: 'Resistances for Act 3', detail: 'Rings, belt and armour with resistances: after Act 2 there is a −20% penalty.'},
];

export function vendorChecks(starterId?: string): VendorCheck[] {
  return [...(VENDOR_CHECKS[starterId ?? ''] ?? []), ...COMMON].sort((a, b) => a.level - b.level);
}

const ACT_ORDER: Record<ActId, number> = {act1: 1, act2: 2, act3: 3, act4: 4, interlude: 5, act56: 6, custom: 0};

/** The check to do now (reached and not ticked off) and the next one ahead. */
export function vendorStatus(checks: VendorCheck[], level: number, act: ActId, done: readonly string[]) {
  const actNo = ACT_ORDER[act] || 99;
  const reached = (c: VendorCheck) => level >= c.level && (!c.act || actNo >= ACT_ORDER[c.act]);
  // The latest reached check replaces older ones: at level 12 the level-11 base matters, not the level-4 one.
  const now = [...checks].reverse().find(c => reached(c) && !done.includes(c.id));
  const next = checks.find(c => !reached(c) && !done.includes(c.id));
  return {now, next};
}

export type StatAdvice = {
  id: string;
  severity: 'low' | 'close';
  text: string;
  regex: string;
  regexLabel: string;
};

/** Actionable 1-line character hints with ready-to-paste PoE 2 English search regex (A2). */
export function characterAdvice(
  stats: CharacterStats,
  act: ActId,
  level: number,
  mode: 'campaign' | 'endgame' = 'campaign',
): StatAdvice[] {
  const targets = resistTarget(mode === 'endgame' ? 'custom' : act);
  const advice: (StatAdvice & {gap: number})[] = [];

  const eleDefs: {key: 'fire' | 'cold' | 'lightning'; labelRu: string; term: string; short: string; slot: string}[] = [
    {key: 'fire', labelRu: 'Fire', term: 'fire resistance', short: 'Fire Res', slot: 'a ring or belt'},
    {key: 'cold', labelRu: 'Cold', term: 'cold resistance', short: 'Cold Res', slot: 'a ring or boots'},
    {key: 'lightning', labelRu: 'Lightning', term: 'lightning resistance', short: 'Light Res', slot: 'a ring or gloves'},
  ];

  const lowEle = eleDefs.filter(item => verdict(stats[item.key], targets.elemental) === 'low');
  if (lowEle.length >= 2) {
    const names = lowEle.map(item => `${item.labelRu} ${stats[item.key]}%`).join(', ');
    const maxGap = Math.max(...lowEle.map(item => targets.elemental - (stats[item.key] ?? 0)));
    advice.push({
      id: 'res-multi',
      severity: 'low',
      gap: maxGap + 15,
      text: `${names} < ${targets.elemental}% · add resistances on rings or socket a Rune`,
      regex: `"${lowEle.map(item => item.term).join('|')}"`,
      regexLabel: 'Resist regex',
    });
  } else {
    for (const item of eleDefs) {
      const val = stats[item.key];
      const state = verdict(val, targets.elemental);
      if (state === 'low' || state === 'close') {
        advice.push({
          id: `res-${item.key}`,
          severity: state,
          gap: targets.elemental - (val ?? 0),
          text: `${item.labelRu} ${val}% < ${targets.elemental}% · add ${item.short} on ${item.slot}`,
          regex: `"${item.term}"`,
          regexLabel: item.short,
        });
      }
    }
  }

  const chaosState = verdict(stats.chaos, targets.chaos);
  if (chaosState === 'low') {
    advice.push({
      id: 'res-chaos',
      severity: 'low',
      gap: targets.chaos - (stats.chaos ?? 0),
      text: `Chaos ${stats.chaos}% < ${targets.chaos}% · look for Chaos Resistance on rings or an amulet`,
      regex: '"chaos resistance"',
      regexLabel: 'Chaos Res',
    });
  }

  const hasPool = stats.life !== undefined || stats.es !== undefined;
  if (hasPool) {
    const pool = (stats.life ?? 0) + (stats.es ?? 0);
    const target = poolTarget(level);
    const poolState = verdict(pool, target);
    if (poolState === 'low' || poolState === 'close') {
      advice.push({
        id: 'pool-low',
        severity: poolState,
        gap: Math.round(((target - pool) / Math.max(1, target)) * 100),
        text: `Pool ${pool} < ${target} · add Maximum Life or Energy Shield`,
        regex: '"maximum life|energy shield"',
        regexLabel: 'Life / ES',
      });
    }
  }

  return advice
    .sort((a, b) => (a.severity === b.severity ? b.gap - a.gap : a.severity === 'low' ? -1 : 1))
    .slice(0, 3)
    .map(({gap: _gap, ...rest}) => rest);
}

