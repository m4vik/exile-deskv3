import {useEffect, useState} from 'react';
import {starterOfBuild} from '../shared/characterHelp';
import {builtinBuilds} from '../shared/guide/builtinBuilds';
import {importBuild} from '../shared/guide/importers';
import type {BuildGuide, EntityCatalog, GenericRoute} from '../shared/guide/schema';
import {broadcast, read, subscribe, write} from './native';

/** Storage keys shared by the main window and the helper bars. */
export const GUIDE_KEYS = {
  activeBuild: 'guide-active-build',
  importedBuilds: 'guide-builds',
  settings: 'guide-settings',
  zonePin: 'guide-zone-pin',
} as const;
export const GUIDE_EVENT = 'guide-changed';

export type PreviewModifier = 'shift' | 'ctrl' | 'alt';
export type GuideSettings = {
  /** Key held while hovering a highlighted word to see its picture. */
  previewModifier: PreviewModifier;
  /** Bars react to the mouse (tooltips, buttons) but never take the keyboard; click-through ignores the mouse. */
  barInput: 'interactive' | 'click-through';
  /** Hints of the active build in the bars. */
  showBuildLayer: boolean;
};
export const DEFAULT_GUIDE_SETTINGS: GuideSettings = {previewModifier: 'shift', barInput: 'interactive', showBuildLayer: true};

/** A manual zone pick in the bars. It lasts until Client.txt reports the next zone change. */
export type ZonePin = {zone: string; observed: string};

type GuideData = {route: GenericRoute | null; entities: EntityCatalog};

let dataPromise: Promise<GuideData> | null = null;
/** Guide data is bundled as separate chunks and loaded once per window, on first use. */
export function loadGuideData(): Promise<GuideData> {
  dataPromise ??= Promise.all([
    import('../shared/guideData/genericRoute.json').then(m => m.default as unknown as GenericRoute).catch(() => null),
    import('../shared/guideData/entities.json').then(m => m.default as unknown as EntityCatalog).catch(() => ({})),
  ]).then(([route, entities]) => ({route, entities}));
  return dataPromise;
}

export function useGuideData(): GuideData | null {
  const [data, setData] = useState<GuideData | null>(null);
  useEffect(() => {
    let live = true;
    void loadGuideData().then(value => {if (live) setData(value);});
    return () => {live = false;};
  }, []);
  return data;
}

const BUILTIN = builtinBuilds();

/** CobraWeed's per-zone build guides (Exile-UI format), converted once per window on first use. */
const GUIDE_FILES: {file: string; load: () => Promise<{default: unknown}>; name: string; id?: string; author?: string; source?: string; patch?: string}[] = [
  {file: 'Campaign Guide Monk Build.json', name: 'Glacial Cascade Monk · zone guide', load: () => import('../shared/guideData/builds/cobraweed-monk.json')},
  {file: 'Campaign Guide Ice Shot Build.json', name: 'Ice Shot Deadeye · zone guide', load: () => import('../shared/guideData/builds/cobraweed-ice-shot.json')},
  {file: 'pohx-permafrost-witchhunter.json', id: 'builtin:pohx-permafrost-witchhunter', name: "Pohx's Permafrost SSF Witchhunter / Shatter Tactician",
    author: 'Pohx', source: 'https://mobalytics.gg/poe-2/builds/pohx-shatter-tactician', patch: '0.5.5',
    load: () => import('../shared/guideData/builds/pohx-permafrost-witchhunter.json')},
];
let guideBuilds: Promise<BuildGuide[]> | null = null;
function loadGuideBuilds(): Promise<BuildGuide[]> {
  guideBuilds ??= Promise.all(GUIDE_FILES.map(async entry => {
    const result = importBuild(JSON.stringify((await entry.load()).default), entry.file);
    if (!result.ok) return null;
    const id = entry.id ?? 'builtin:cobraweed-' + result.build.id.replace(/^import:/, '');
    return {...result.build, id, name: entry.name, origin: 'builtin' as const, author: entry.author ?? 'CobraWeed', patch: entry.patch ?? '0.5',
      source: entry.source ?? 'https://github.com/CobraWeed/POE2LevelingGuides'};
  })).then(list => list.filter((b): b is NonNullable<typeof b> => b !== null)).catch(() => []);
  return guideBuilds;
}

export async function loadBuilds(): Promise<BuildGuide[]> {
  const [imported, guides] = await Promise.all([
    read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]),
    loadGuideBuilds(),
  ]);
  return [...BUILTIN, ...guides, ...imported.filter(b => b && typeof b.id === 'string').map(b => ({...b, origin: 'imported' as const}))];
}

export async function saveImportedBuilds(builds: BuildGuide[]) {
  await write(GUIDE_KEYS.importedBuilds, builds.filter(b => b.origin !== 'builtin'));
  await broadcast(GUIDE_EVENT);
}

export async function setActiveBuild(id: string | null) {
  await write(GUIDE_KEYS.activeBuild, id);
  await broadcast(GUIDE_EVENT);
}

export async function saveGuideSettings(settings: GuideSettings) {
  await write(GUIDE_KEYS.settings, settings);
  await broadcast(GUIDE_EVENT);
}

export type GuideState = {
  builds: BuildGuide[];
  /** The build chosen on the Builds tab, else the starter picked on the route, else none (generic only). */
  active: BuildGuide | null;
  /** True when `active` came from an explicit pick on the Builds tab. */
  explicit: boolean;
  settings: GuideSettings;
};

/** Builds, the active build and guide settings, kept in sync across windows. */
/** True when a starter build is picked on the Builds tab: only then its tips and gems show. */
export const starterPicked = (guide: GuideState) => guide.explicit && !!guide.active && starterOfBuild(guide.active.id) !== undefined;

export function useGuideState(): GuideState {
  const [state, setState] = useState<{builds: BuildGuide[]; activeId: string | null; settings: GuideSettings}>({
    builds: BUILTIN, activeId: null, settings: DEFAULT_GUIDE_SETTINGS,
  });
  useEffect(() => {
    let live = true;
    const load = () => Promise.all([
      loadBuilds(),
      read<string | null>(GUIDE_KEYS.activeBuild, null).catch(() => null),
      read<Partial<GuideSettings>>(GUIDE_KEYS.settings, {}).catch(() => ({})),
    ]).then(([builds, activeId, settings]) => {
      if (live) setState({builds, activeId, settings: {...DEFAULT_GUIDE_SETTINGS, ...settings}});
    });
    const sub = subscribe(GUIDE_EVENT, () => void load());
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const picked = state.activeId ? state.builds.find(b => b.id === state.activeId) ?? null : null;
  return {builds: state.builds, active: picked, explicit: !!picked, settings: state.settings};
}
