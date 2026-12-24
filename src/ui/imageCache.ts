import { ALL_ARTIFACT_IDS, ARTIFACTS } from '../engine/data/artifacts';
import { FACTION_LIST } from '../engine/data/factions';
import { ALL_UNIT_IDS, UNITS } from '../engine/data/units';
import { getFactionBuildingSprites } from './townLayouts';

const cache = new Map<string, HTMLImageElement>();
const listeners = new Set<() => void>();

export function getCachedImage(src: string): HTMLImageElement | null {
  let img = cache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    img.onload = () => {
      img?.decode?.().catch(() => {});
      for (const fn of listeners) fn();
    };
    cache.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function subscribeImageLoads(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function preloadCoreAssets(): void {
  const paths = [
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
  ];
  for (const p of paths) getCachedImage(p);
}
