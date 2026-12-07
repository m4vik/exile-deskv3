import React, {useEffect, useState} from 'react';

type CatalogItem = [id: string, name: string, artPath: string];

type LoadedCatalog = {
  index: Map<string, CatalogItem>;
  atlas: Readonly<Record<string, number>>;
  localArt: Readonly<Record<string, string>>;
};

const CORE_LOCAL_ART: Readonly<Record<string, string>> = {
  divine: '/icons/divine.png',
  'Divine Orb': '/icons/divine.png',
  CurrencyModValues: '/icons/divine.png',
  chaos: '/icons/chaos.png',
  'Chaos Orb': '/icons/chaos.png',
  CurrencyRerollRare: '/icons/chaos.png',
  exalted: '/icons/exalted.png',
  'Exalted Orb': '/icons/exalted.png',
  CurrencyAddModToRare: '/icons/exalted.png',
  alch: '/icons/alch.png',
  alchemy: '/icons/alch.png',
  'Orb of Alchemy': '/icons/alch.png',
  CurrencyUpgradeToRare: '/icons/alch.png',
  chance: '/icons/chance.png',
  'Orb of Chance': '/icons/chance.png',
  CurrencyUpgradeRandomly: '/icons/chance.png',
  vaal: '/icons/vaal.png',
  'Vaal Orb': '/icons/vaal.png',
  CurrencyCorrupt: '/icons/vaal.png',
  artificers: '/icons/artificers.png',
  artificer: '/icons/artificers.png',
  "Artificer's Orb": '/icons/artificers.png',
  CurrencyAddEquipmentSocket: '/icons/artificers.png',
  'greater-jeweller': '/icons/greater-jeweller.png',
  "Greater Jeweller's Orb": '/icons/greater-jeweller.png',
  CurrencyAddSkillGemSocket4: '/icons/greater-jeweller.png',
  'perfect-jeweller': '/icons/perfect-jeweller.png',
  "Perfect Jeweller's Orb": '/icons/perfect-jeweller.png',
  CurrencyAddSkillGemSocket5: '/icons/perfect-jeweller.png',
  whittling: '/icons/whittling.png',
  omen: '/icons/whittling.png',
  'Omen of Whittling': '/icons/whittling.png',
  OmenOnChaosLowestLevelMod: '/icons/whittling.png',
  regal: '/catalog/perfect-regal.png',
  'Regal Orb': '/catalog/perfect-regal.png',
  CurrencyUpgradeMagicToRare: '/catalog/perfect-regal.png',
  transmute: '/catalog/perfect-transmutation.png',
  transmutation: '/catalog/perfect-transmutation.png',
  'Orb of Transmutation': '/catalog/perfect-transmutation.png',
  waystone: '/catalog/catalog-18.png',
  atlas: '/catalog/catalog-18.png',
  map: '/catalog/catalog-18.png',
  'Waystone (Tier 1)': '/catalog/catalog-18.png',
  'Waystone (Tier 15)': '/catalog/catalog-19.png',
  'Waystone (Tier 16)': '/catalog/catalog-20.png',
  'Abyss Tablet': '/catalog/catalog-1.png',
  'Breach Tablet': '/catalog/catalog-2.png',
  'Delirium Tablet': '/catalog/catalog-3.png',
  'Ritual Tablet': '/catalog/catalog-15.png',
  'Expedition Tablet': '/catalog/expedition-tablet.webp',
};

const aliases = new Map<string, string>(Object.entries({
  divine: 'Divine Orb', chaos: 'Chaos Orb', exalted: 'Exalted Orb',
  alch: 'Orb of Alchemy', alchemy: 'Orb of Alchemy', chance: 'Orb of Chance', vaal: 'Vaal Orb',
  'greater-jeweller': "Greater Jeweller's Orb", 'perfect-jeweller': "Perfect Jeweller's Orb",
  whittling: 'Omen of Whittling', omen: 'Omen of Whittling',
  artificers: "Artificer's Orb", artificer: "Artificer's Orb", regal: 'Regal Orb',
  annul: 'Orb of Annulment', annulment: 'Orb of Annulment', mirror: 'Mirror of Kalandra',
  transmute: 'Orb of Transmutation', transmutation: 'Orb of Transmutation',
  augment: 'Orb of Augmentation', augmentation: 'Orb of Augmentation',
  waystone: 'Waystone (Tier 1)', atlas: 'Waystone (Tier 1)', map: 'Waystone (Tier 1)',
  currencymodvalues: 'Divine Orb', currencyrerollrare: 'Chaos Orb',
  currencyaddmodtorare: 'Exalted Orb', currencyremovemod: 'Orb of Annulment',
  currencyupgradetorare: 'Orb of Alchemy', currencyupgrademagictorare: 'Regal Orb',
  currencycorrupt: 'Vaal Orb', currencyupgraderandomly: 'Orb of Chance',
  currencyaddequipmentsocket: "Artificer's Orb",
  currencyaddskillgemsocket4: "Greater Jeweller's Orb",
  currencyaddskillgemsocket5: "Perfect Jeweller's Orb",
  omenonchaoslowestlevelmod: 'Omen of Whittling',
  currencyduplicate: 'Mirror of Kalandra',
  'золото': 'Gold',
}));

const nameKey = (name: string) => name.trim().replace(/’/g, "'").toLowerCase();

let loadedCatalog: LoadedCatalog | null = null;
let catalogPromise: Promise<LoadedCatalog> | null = null;
const listeners = new Set<() => void>();

/**
 * Lazily loads the 536 KB gameItemCatalog + sprite atlas only when a non-core icon is rendered (F2b).
 * Keeps overlay windows (HUD, MiniGuide, HelperBands) completely free of the large static JSON.
 */
function ensureCatalog(): Promise<LoadedCatalog> {
  if (loadedCatalog) return Promise.resolve(loadedCatalog);
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      import('./gameItemCatalog.json'),
      import('./gameItemAtlas.json'),
      import('./poe2Catalog.json'),
    ]).then(([catMod, atlasMod, poe2Mod]) => {
      const idx = new Map<string, CatalogItem>();
      const rawItems = (catMod.items ?? catMod.default?.items ?? []) as CatalogItem[];
      for (const item of rawItems) {
        const [id, name, path] = item;
        for (const key of [id.toLowerCase(), id.split('/').at(-1)!.toLowerCase(), nameKey(name)]) {
          if (!idx.has(key) || (!idx.get(key)![2] && path)) idx.set(key, item);
        }
      }
      loadedCatalog = {
        index: idx,
        atlas: (atlasMod.default ?? atlasMod) as Readonly<Record<string, number>>,
        localArt: (poe2Mod.art ?? poe2Mod.default?.art ?? {}) as Readonly<Record<string, string>>,
      };
      for (const cb of listeners) cb();
      return loadedCatalog;
    });
  }
  return catalogPromise;
}

function lookup(id: string): CatalogItem | undefined {
  if (!loadedCatalog) return undefined;
  const key = nameKey(id).replace(/^metadata\/items\//, '');
  const alias = aliases.get(key);
  return loadedCatalog.index.get(key) ?? (alias ? loadedCatalog.index.get(nameKey(alias)) : undefined);
}

function resolveCoreLocal(id: string, fallbackId?: string): string | undefined {
  const direct = CORE_LOCAL_ART[id] ?? CORE_LOCAL_ART[nameKey(id)];
  if (direct) return direct;
  const alias = aliases.get(nameKey(id).replace(/^metadata\/items\//, ''));
  if (alias && CORE_LOCAL_ART[alias]) return CORE_LOCAL_ART[alias];
  if (fallbackId) {
    const fb = CORE_LOCAL_ART[fallbackId] ?? CORE_LOCAL_ART[nameKey(fallbackId)];
    if (fb) return fb;
    const fbAlias = aliases.get(nameKey(fallbackId).replace(/^metadata\/items\//, ''));
    if (fbAlias && CORE_LOCAL_ART[fbAlias]) return CORE_LOCAL_ART[fbAlias];
  }
  return undefined;
}

/** Loads the item catalog once and re-renders when it arrives, so currencyName() gives real names. */
export function useCurrencyCatalog(): boolean {
  const [ready, setReady] = useState(() => !!loadedCatalog);
  useEffect(() => {
    if (loadedCatalog) return;
    const onLoad = () => setReady(true);
    listeners.add(onLoad);
    void ensureCatalog().catch(() => {});
    return () => { listeners.delete(onLoad); };
  }, []);
  return ready;
}

export function currencyName(id: string): string {
  const cleanKey = nameKey(id).replace(/^metadata\/items\//, '');
  return lookup(id)?.[1] ?? aliases.get(cleanKey) ?? (id.split('/').at(-1) ?? id).replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function currencyShortName(id: string): string {
  return currencyName(id).replace(/^Orb of /, '').replace(/ Orb$/, '').replace(/ of Kalandra$/, '');
}

const externalArt = (path: string) =>
  'https://repoe-fork.github.io/poe2/Art/' + path.split('/').map(encodeURIComponent).join('/') + '.webp';

function GameImage({src, className, size}: {src: string; className: string; size: number}) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className={className} style={{width: size, height: size}} aria-hidden="true"/> :
    <img draggable={false} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={className}
      style={{width: size, height: size}} src={src} alt="" onError={() => setFailed(true)}/>;
}

export function CurrencyIcon({id, fallbackId, size = 24, className = ''}: {
  id: string; fallbackId?: string; size?: number; className?: string;
}) {
  const classes = ('currency-icon ' + className).trim();
  const coreLocal = resolveCoreLocal(id, fallbackId);
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (coreLocal || loadedCatalog) return;
    const onLoad = () => setVersion(v => v + 1);
    listeners.add(onLoad);
    void ensureCatalog().catch(() => {});
    return () => { listeners.delete(onLoad); };
  }, [coreLocal, id, fallbackId]);

  if (coreLocal) return <GameImage key={coreLocal} src={coreLocal} size={size} className={classes}/>;

  if (loadedCatalog) {
    const entry = lookup(id) ?? (fallbackId ? lookup(fallbackId) : undefined);
    const local = loadedCatalog.localArt[id]
      ?? (entry ? loadedCatalog.localArt[entry[1]] : fallbackId ? loadedCatalog.localArt[fallbackId] : undefined);
    if (local) return <GameImage key={local} src={local} size={size} className={classes}/>;
    const path = entry?.[2];
    const slot = path ? loadedCatalog.atlas[path] : undefined;
    if (slot !== undefined) {
      const column = slot % 16;
      const row = Math.floor(slot / 16) % 16;
      return <span aria-hidden="true" className={classes + ' item-art-sprite'} style={{
        width: size, height: size,
        backgroundImage: 'url(/catalog/game-items-' + Math.floor(slot / 256) + '.webp)',
        backgroundPosition: (column / 15 * 100) + '% ' + (row / 15 * 100) + '%',
      }}/>;
    }
    if (path) return <GameImage key={path} src={externalArt(path)} size={size} className={classes}/>;
  }

  return <span className={classes} style={{width: size, height: size}} aria-hidden="true"/>;
}
