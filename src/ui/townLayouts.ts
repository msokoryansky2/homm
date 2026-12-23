import { BuildingId, FactionId } from '../engine/types';

export interface TownBuildingPlacement {
  /** Bottom-center X coordinate on the 1280x720 town landscape */
  x: number;
  /** Bottom-center Y coordinate on the 1280x720 town landscape (also drives 2.5D depth sorting!) */
  y: number;
  /** Rendered pixel width in 1280x720 stage coordinates */
  width: number;
  /** Optional explicit z-index nudge */
  zOffset?: number;
}

export const TOWN_EMPTY_BACKDROPS: Record<FactionId, string> = {
  knight: './assets/towns/town_knight_empty.jpg',
  sorceress: './assets/towns/town_sorceress_empty.jpg',
  warlock: './assets/towns/town_warlock_empty.jpg',
  necromancer: './assets/towns/town_necromancer_empty.jpg',
};

export function getTownBuildingSprite(faction: FactionId, buildingId: BuildingId): string {
  return `./assets/towns/${faction}/${buildingId}.png`;
}

export function getFactionBuildingSprites(faction: FactionId): string[] {
  return (Object.keys(TOWN_BUILDING_LAYOUTS[faction]) as BuildingId[]).map((id) =>
    getTownBuildingSprite(faction, id)
  );
}

/**
 * Hand-tuned architectural placement coordinates on each faction's 1280x720 empty landscape.
 * Buildings anchor by bottom-center (x, y) and depth-sort automatically by y so foreground
 * structures naturally overlap background structures in 2.5D perspective!
 */
export const TOWN_BUILDING_LAYOUTS: Record<FactionId, Record<BuildingId, TownBuildingPlacement>> = {
  knight: {
    // Central sunlit hilltop plateau (solid grass x=520..760, y=370..392)
    fort: { x: 635, y: 382, width: 185 },
    citadel: { x: 635, y: 384, width: 215 },
    castle: { x: 635, y: 386, width: 250 },
    // Western sunlit ridge & eastern hillside (safely off cliff edge & north of river!)
    dwelling_6: { x: 375, y: 422, width: 132 }, // Cathedral
    mage_guild_1: { x: 915, y: 452, width: 92 },
    mage_guild_2: { x: 915, y: 452, width: 108 },
    mage_guild_3: { x: 915, y: 454, width: 126 },
    // Midground green slopes & far eastern riverbank
    dwelling_2: { x: 230, y: 482, width: 128 }, // Archery Range
    town_hall: { x: 565, y: 468, width: 146 },
    city_hall: { x: 565, y: 470, width: 174 },
    dwelling_4: { x: 735, y: 505, width: 142 }, // Barracks on dry meadow above river bend
    dwelling_3: { x: 1095, y: 558, width: 148 }, // Armory on dry eastern riverbank
    // Foreground meadows west & east of river (zero water overlap!)
    tavern: { x: 345, y: 538, width: 146 }, // Beside curving dirt road
    dwelling_1: { x: 175, y: 568, width: 124 }, // Guardhouse
    marketplace: { x: 520, y: 568, width: 158 }, // Broad green meadow overlooking river
    dwelling_5: { x: 1015, y: 618, width: 152 }, // Jousting Arena on sunlit right bank
  },

  sorceress: {
    // Perched solidly atop the sunlit golden cliff peak above the waterfall!
    dwelling_6: { x: 516, y: 198, width: 100 }, // Phoenix Perch
    // Upper-right sunlit meadow overlooking the lagoon (dry grass x=680..1120)
    fort: { x: 840, y: 425, width: 182 },
    citadel: { x: 840, y: 427, width: 212 },
    castle: { x: 840, y: 429, width: 248 },
    mage_guild_1: { x: 1055, y: 455, width: 90 },
    mage_guild_2: { x: 1055, y: 455, width: 106 },
    mage_guild_3: { x: 1055, y: 457, width: 124 },
    // Left forest ledge & central emerald glade (safely south of lagoon!)
    dwelling_1: { x: 195, y: 458, width: 142 }, // Sprite Treehouse in left oaks
    town_hall: { x: 655, y: 502, width: 146 },
    city_hall: { x: 655, y: 504, width: 174 },
    dwelling_4: { x: 445, y: 505, width: 136 }, // Stonehenge on dry meadow by lagoon shore
    dwelling_3: { x: 945, y: 522, width: 146 }, // Elven Homestead on upper-right shelf
    // Foreground grassy clearings
    dwelling_2: { x: 245, y: 572, width: 138 }, // Dwarven Cottage in mossy hillside
    tavern: { x: 465, y: 590, width: 148 },
    dwelling_5: { x: 695, y: 588, width: 144 }, // Unicorn Glade
    marketplace: { x: 965, y: 595, width: 156 },
  },

  warlock: {
    // Dead-center on the flat obsidian mesa summit (x=450..670, y=275..302)!
    fort: { x: 560, y: 292, width: 178 },
    citadel: { x: 560, y: 294, width: 208 },
    castle: { x: 560, y: 296, width: 242 },
    // High obsidian ridges on both flanks
    dwelling_3: { x: 345, y: 358, width: 106 }, // Griffin Tower on stepped left shelf
    dwelling_6: { x: 1055, y: 412, width: 162 }, // Dragon Cave in eastern mountain
    // Midground flat basalt plateaus (well clear of the lava canyon!)
    dwelling_1: { x: 245, y: 428, width: 136 }, // Centaur Cave
    town_hall: { x: 445, y: 432, width: 146 },
    city_hall: { x: 445, y: 434, width: 174 },
    mage_guild_1: { x: 745, y: 452, width: 92 }, // Basalt ledge overlooking lava
    mage_guild_2: { x: 745, y: 452, width: 108 },
    mage_guild_3: { x: 745, y: 454, width: 126 },
    dwelling_2: { x: 1075, y: 505, width: 142 }, // Crypt of Gargoyles on eastern cliff
    // Broad lower basalt terraces
    dwelling_4: { x: 615, y: 526, width: 154 }, // Minotaur Labyrinth
    tavern: { x: 395, y: 528, width: 142 },
    dwelling_5: { x: 965, y: 572, width: 150 }, // Hydra Pond on eastern canyon shelf
    marketplace: { x: 445, y: 598, width: 156 }, // Broad lower basalt floor
  },

  necromancer: {
    // Commanding central flat rocky plateau beneath the giant full moon (x=490..895)!
    fort: { x: 675, y: 390, width: 182 },
    citadel: { x: 675, y: 392, width: 212 },
    castle: { x: 675, y: 394, width: 248 },
    dwelling_6: { x: 475, y: 396, width: 124 }, // Bone Spire on western plateau edge
    mage_guild_1: { x: 885, y: 396, width: 90 }, // Eastern plateau spire beside moon
    mage_guild_2: { x: 885, y: 396, width: 106 },
    mage_guild_3: { x: 885, y: 398, width: 124 },
    // Midground dry haunted moorland slopes (strictly north/west of misty tarn!)
    town_hall: { x: 280, y: 472, width: 146 },
    city_hall: { x: 280, y: 474, width: 174 },
    dwelling_4: { x: 1025, y: 492, width: 152 }, // Vampire Mansion on dry eastern ridge
    dwelling_3: { x: 465, y: 505, width: 132 }, // Cursed Pyramid
    dwelling_5: { x: 785, y: 520, width: 146 }, // Lich Mausoleum overlooking misty tarn
    // Dry foreground trail & far-right dry hillside (zero water overlap!)
    dwelling_2: { x: 1085, y: 548, width: 144 }, // Graveyard under gnarled right tree
    dwelling_1: { x: 205, y: 572, width: 140 }, // Bone Excavation
    marketplace: { x: 595, y: 576, width: 152 }, // Dry clearing west of tarn shore
    tavern: { x: 405, y: 582, width: 148 }, // Haunted Inn beside dirt trail
  },
};

/**
 * Given the list of constructed building IDs in a town, returns the visible skyline buildings
 * (automatically replacing upgrade predecessors: town_hall->city_hall, fort->citadel->castle,
 * mage_guild_1->2->3) sorted back-to-front by bottom-anchor Y for true 2.5D overlap!
 */
export function getVisibleTownBuildings(
  faction: FactionId,
  builtIds: BuildingId[]
): Array<{ id: BuildingId; placement: TownBuildingPlacement; sprite: string }> {
  const builtSet = new Set(builtIds);
  const layout = TOWN_BUILDING_LAYOUTS[faction];
  const visible: Array<{ id: BuildingId; placement: TownBuildingPlacement; sprite: string }> = [];

  for (const id of builtIds) {
    if (id === 'town_hall' && builtSet.has('city_hall')) continue;
    if (id === 'fort' && (builtSet.has('citadel') || builtSet.has('castle'))) continue;
    if (id === 'citadel' && builtSet.has('castle')) continue;
    if (id === 'mage_guild_1' && (builtSet.has('mage_guild_2') || builtSet.has('mage_guild_3'))) continue;
    if (id === 'mage_guild_2' && builtSet.has('mage_guild_3')) continue;

    const placement = layout[id];
    if (!placement) continue;
    visible.push({
      id,
      placement,
      sprite: getTownBuildingSprite(faction, id),
    });
  }

  visible.sort((a, b) => a.placement.y - b.placement.y);
  return visible;
}
