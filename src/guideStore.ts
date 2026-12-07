import {useEffect, useState} from 'react';
import {builtinBuilds, starterBuildId} from '../shared/guide/builtinBuilds';
import type {BuildGuide, DecoderData, EntityCatalog, GenericRoute} from '../shared/guide/schema';
import {broadcast, read, subscribe, write} from './native';

/** Storage keys shared by the main window, the helper bars and the decoder window. */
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
  decoderEnabled: boolean;
};
export const DEFAULT_GUIDE_SETTINGS: GuideSettings = {previewModifier: 'shift', barInput: 'interactive', showBuildLayer: true, decoderEnabled: true};

/** A manual zone pick in the bars. It lasts until Client.txt reports the next zone change. */
export type ZonePin = {zone: string; observed: string};

type GuideData = {route: GenericRoute | null; entities: EntityCatalog; decoder: DecoderData | null};

let dataPromise: Promise<GuideData> | null = null;
/** Guide data is bundled as separate chunks and loaded once per window, on first use. */
export function loadGuideData(): Promise<GuideData> {
  dataPromise ??= Promise.all([
    import('../shared/guideData/genericRoute.json').then(m => m.default as unknown as GenericRoute).catch(() => null),
    import('../shared/guideData/entities.json').then(m => m.default as unknown as EntityCatalog).catch(() => ({})),
    import('../shared/guideData/actDecoder.json').then(m => m.default as unknown as DecoderData).catch(() => null),
  ]).then(([route, entities, decoder]) => ({route, entities, decoder}));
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

export async function loadBuilds(): Promise<BuildGuide[]> {
  const imported = await read<BuildGuide[]>(GUIDE_KEYS.importedBuilds, []).catch(() => [] as BuildGuide[]);
  return [...BUILTIN, ...imported.filter(b => b && typeof b.id === 'string').map(b => ({...b, origin: 'imported' as const}))];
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
export function useGuideState(routeStarterId?: string): GuideState {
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
  const fromRoute = !picked && routeStarterId ? state.builds.find(b => b.id === starterBuildId(routeStarterId)) ?? null : null;
  return {builds: state.builds, active: picked ?? fromRoute, explicit: !!picked, settings: state.settings};
}
