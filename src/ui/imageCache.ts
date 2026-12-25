import { ALL_ARTIFACT_IDS, ARTIFACTS } from '../engine/data/artifacts';
import { FACTION_LIST } from '../engine/data/factions';
import { ALL_UNIT_IDS, UNITS } from '../engine/data/units';
import { getFactionBuildingSprites } from './townLayouts';

interface CacheEntry {
  img: HTMLImageElement;
  failed: boolean;
  retries: number;
  retryTimer: number | null;
}

const cache = new Map<string, CacheEntry>();
const listeners = new Set<() => void>();
const MAX_RETRIES = 4;

function notifyListeners(): void {
  for (const fn of listeners) fn();
}

function loadEntry(baseSrc: string, entry: CacheEntry, onDone?: () => void): void {
  const img = new Image();
  entry.img = img;
  entry.failed = false;

  img.onload = () => {
    entry.failed = false;
    entry.retries = 0;
    img.decode?.().catch(() => {});
    notifyListeners();
    onDone?.();
  };

  img.onerror = () => {
    entry.failed = true;
    onDone?.();
    if (entry.retries < MAX_RETRIES) {
      entry.retries += 1;
      const delayMs = entry.retries === 1 ? 450 : entry.retries === 2 ? 1200 : entry.retries === 3 ? 2500 : 5000;
      if (entry.retryTimer !== null) window.clearTimeout(entry.retryTimer);
      entry.retryTimer = window.setTimeout(() => {
        entry.retryTimer = null;
        loadEntry(baseSrc, entry);
      }, delayMs);
    }
  };

  img.src = entry.retries > 0 ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}_r=${entry.retries}` : baseSrc;
}

export function getCachedImage(src: string): HTMLImageElement | null {
  let entry = cache.get(src);
  if (!entry) {
    entry = {
      img: new Image(),
      failed: false,
      retries: 0,
      retryTimer: null,
    };
    cache.set(src, entry);
    loadEntry(src, entry);
  } else if (entry.failed && entry.retryTimer === null && entry.retries >= MAX_RETRIES) {
    // Allow fresh retry if asset is actively requested again later
    entry.retries = 0;
    loadEntry(src, entry);
  }
  return !entry.failed && entry.img.complete && entry.img.naturalWidth > 0 ? entry.img : null;
}

export function subscribeImageLoads(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let preloadStarted = false;

export function preloadCoreAssets(): void {
  if (preloadStarted) return;
  preloadStarted = true;

  const paths = Array.from(
    new Set([
      './assets/castle_knight.png',
      './assets/castle_sorceress.png',
      './assets/castle_warlock.png',
      './assets/castle_necromancer.png',
      './assets/map_hero_knight.png',
      './assets/map_hero_sorceress.png',
      './assets/map_hero_warlock.png',
      './assets/map_hero_necromancer.png',
      './assets/battle_grass.jpg',
      './assets/battle_forest.jpg',
      './assets/battle_volcanic.jpg',
      './assets/battle_cursed.jpg',
      './assets/objects/mine_wood.png',
      './assets/objects/mine_ore.png',
      './assets/objects/mine_rare.png',
      './assets/objects/mine_gold.png',
      './assets/objects/chest.png',
      './assets/objects/windmill.png',
      './assets/objects/magic_well.png',
      './assets/objects/shrine.png',
      './assets/objects/dragon_utopia.png',
      './assets/objects/ancient_crypt.png',
      './assets/objects/watchtower.png',
      './assets/objects/campfire.png',
      './assets/props/tree_oak.png',
      './assets/props/tree_gnarled_oak.png',
      './assets/props/tree_forest_1.png',
      './assets/props/tree_forest_2.png',
      './assets/props/tree_forest_3.png',
      './assets/props/tree_forest_4.png',
      './assets/props/tree_pine.png',
      './assets/props/tree_dead.png',
      './assets/props/mountain_peak.png',
      './assets/props/obs_boulder.png',
      './assets/props/obs_log.png',
      './assets/props/obs_crystal.png',
      './assets/props/obs_pillar.png',
      './assets/resources/gold.png',
      './assets/resources/wood.png',
      './assets/resources/ore.png',
      './assets/resources/mercury.png',
      './assets/resources/sulfur.png',
      './assets/resources/crystal.png',
      './assets/resources/gems.png',
      './assets/resources/relic_pedestal.png',
      './assets/siege/wall_v_intact.png',
      './assets/siege/wall_v_cracked.png',
      './assets/siege/wall_v_breach.png',
      './assets/siege/tower_v_fort.png',
      './assets/siege/tower_v_citadel.png',
      './assets/siege/tower_v.png',
      './assets/siege/catapult.png',
      './assets/towns/town_knight_empty.jpg',
      './assets/towns/town_sorceress_empty.jpg',
      './assets/towns/town_warlock_empty.jpg',
      './assets/towns/town_necromancer_empty.jpg',
      './assets/terrain/grass.jpg',
      './assets/terrain/forest.jpg',
      './assets/terrain/volcanic.jpg',
      './assets/terrain/cursed.jpg',
      './assets/terrain/dirt.jpg',
      './assets/terrain/road.jpg',
      './assets/terrain/water.jpg',
      './assets/terrain/mountain.jpg',
      ...ALL_UNIT_IDS.map((id) => UNITS[id].sprite),
      ...ALL_ARTIFACT_IDS.map((id) => ARTIFACTS[id].sprite),
      ...FACTION_LIST.flatMap((f) => getFactionBuildingSprites(f)),
    ])
  );

  // Load in gentle concurrent batches of 8 so mobile browsers & CDNs never drop requests
  const CONCURRENCY = 8;
  let cursor = 0;

  const pump = () => {
    if (cursor >= paths.length) return;
    const src = paths[cursor++];
    const existing = cache.get(src);
    if (existing) {
      pump();
      return;
    }
    const entry: CacheEntry = {
      img: new Image(),
      failed: false,
      retries: 0,
      retryTimer: null,
    };
    cache.set(src, entry);
    loadEntry(src, entry, pump);
  };

  for (let i = 0; i < CONCURRENCY; i++) pump();
}
