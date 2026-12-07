/**
 * One data model for Campaign + Builds + Hints + Act-Decoder.
 *
 * - The Generic layer is the campaign route itself (`GenericRoute`): what to do in each zone, on any build.
 * - A Build layer (`BuildGuide`) only adds to it: gems, supports, weapon/resist breakpoints, vendor regex,
 *   boss notes. It never replaces the route, so a build with notes for three zones still gets the
 *   full generic guide everywhere else.
 * - Hint text may carry entity markup (`[[item:lesser-jewel|Lesser Jewel]]`, see tokens.ts). Entities are
 *   described once in an `EntityCatalog` and every UI gets tooltips/previews from there.
 * - Zone keys are whatever Client.txt reports: the English area name ("The Grelwood") or the generated
 *   area id ("G1_5"). `zoneMatches` treats both as the same place.
 */

/** Campaign part. Open-ended so a new act or interlude needs no code change. */
export type GuideActId = 'act1' | 'act2' | 'act3' | 'act4' | 'act5' | 'act6' | 'interlude1' | 'interlude2' | 'interlude3' | (string & {});

export type RewardKind = 'skill' | 'spirit' | 'resist' | 'ascendancy' | 'life' | 'charm' | 'weapon-set' | 'other';

export type ZoneReward = {kind: RewardKind; text: string};

export type ZoneGuide = {
  /** Client.txt area name or id; `a|b` lists aliases. */
  zone: string;
  /** Generated area id from Client.txt ("G1_2"), language-independent; preferred for matching. */
  areaId?: string;
  /** A number or a range like "2–3". */
  areaLevel?: number | string;
  town?: boolean;
  /** Visual layout cues: how to read the map in this zone. Markup allowed. */
  cues?: string[];
  /** Ordered objectives in this zone. Markup allowed. */
  steps: string[];
  /** Permanent rewards earned here (skill points, spirit, resists, ascendancy…). */
  rewards?: ZoneReward[];
  /** Where the route goes next (area name). */
  next?: string;
};

export type GuideAct = {id: GuideActId; name: string; zones: ZoneGuide[]};

export type GenericRoute = {patch: string; sources?: string[]; acts: GuideAct[]};

export type GuideEntity = {
  id: string;
  kind: string;
  name: string;
  /** One-line answer: what it is and why you care. */
  summary: string;
  /** Where to find it / what drops it (a sentence or a list of places). */
  where?: string | string[];
  /** What it gives. */
  gives?: string;
  /** In-game look (icon or screenshot). Local path under /public or an https URL. */
  image?: string | null;
  /** Where it sits on the zone map, when known. */
  mapImage?: string | null;
  source?: string;
  /** False when the facts could not be checked against the current patch. */
  verified?: boolean;
};

export type EntityCatalog = Record<string, GuideEntity>;

export type RegexEntry = {label: string; regex: string; act?: GuideActId; minLevel?: number; maxLevel?: number};

export type BuildZoneNotes = {
  /** Gem to take or socket here, e.g. "Uncut Skill Gem (Lv 3) → Ice Nova". */
  gems?: string[];
  notes?: string[];
  regex?: RegexEntry[];
};

export type BuildActNotes = {summary?: string; notes?: string[]; tree?: string};

export type Breakpoint = {text: string; act?: GuideActId; minLevel?: number; maxLevel?: number};

export type BossNote = {boss: string; zone?: string; text: string};

export const BUILD_FORMAT = 'exile-desk-build/1';

export type BuildGuide = {
  format: typeof BUILD_FORMAT;
  id: string;
  name: string;
  className?: string;
  ascendancy?: string;
  author?: string;
  /** Where the build came from (guide page, repository file). */
  source?: string;
  patch?: string;
  /** ISO date of the source data. */
  updated?: string;
  summary?: string;
  /** Built-in builds ship with the app; imported ones live in user storage and can be removed. */
  origin?: 'builtin' | 'imported';
  zones?: Record<string, BuildZoneNotes>;
  acts?: Record<string, BuildActNotes>;
  breakpoints?: Breakpoint[];
  vendorRegex?: RegexEntry[];
  bosses?: BossNote[];
  /** Exile-UI / CobraWeed gem lists, kept for the Builds tab: level → gems. */
  gemsByLevel?: {level: number; gems: string[]}[];
};

export type HintLayer = 'generic' | 'build';
export type HintKind = 'step' | 'gem' | 'note' | 'regex' | 'breakpoint' | 'boss' | 'reward';

export type Hint = {
  layer: HintLayer;
  kind: HintKind;
  /** Markup allowed. */
  text: string;
  /** For regex hints: the string copied to the clipboard. */
  regex?: string;
};

/** Act-Decoder: how much a picture helps in each zone (see docs/team/research). */
export type DecoderMode = 'layouts' | 'rule' | 'none';

export type DecoderLayout = {id: string; image: string};

/** An identifier (minimap shape near the entrance) with the exact layouts it leads to, or one example layout. */
export type DecoderVariant = {id: string; label: string; image?: string | null; hint: string; layouts?: DecoderLayout[]};

export type DecoderZone = {
  mode: DecoderMode;
  areaId?: string;
  /** decoder: identifiers lead to exact layouts; examples: rough example layouts only. */
  variantKind?: 'decoder' | 'examples';
  rule?: string;
  variants?: DecoderVariant[];
  source?: string;
};

export type DecoderData = {patch: string; zones: Record<string, DecoderZone>};
