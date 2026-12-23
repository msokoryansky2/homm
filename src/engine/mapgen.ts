import { MAJOR_ARTIFACTS, MINOR_ARTIFACTS, RELIC_ARTIFACTS } from './data/artifacts';
import { FACTIONS, FACTION_LIST } from './data/factions';
import { SPELLS, SPELLS_BY_LEVEL } from './data/spells';
import { FACTION_UNITS, UNITS } from './data/units';
import { getDifficultyProfile } from './difficulty';
import { getHeroEffectiveStats } from './helpers';
import { SeededRNG } from './rng';
import {
  BuildingId,
  DifficultyOption,
  FactionId,
  GameState,
  Hero,
  MapObject,
  MapSizeOption,
  MapTile,
  NewGameConfig,
  Player,
  PlayerColor,
  ResourceType,
  SpellId,
  TerrainType,
  Town,
} from './types';

const PLAYER_COLORS: Array<{ color: PlayerColor; hex: string }> = [
  { color: 'blue', hex: '#3b82f6' },
  { color: 'red', hex: '#ef4444' },
  { color: 'emerald', hex: '#10b981' },
  { color: 'purple', hex: '#a855f7' },
];

export const WEEK_FLAVORS = [
  'Week of the Griffin — All realms stir with ambition.',
  'Week of the Phoenix — Fortunes favor the bold!',
  'Week of the Cavalier — Roads rumble with marching hooves.',
  'Week of the Dragon — Ancient magic surges across the realm.',
  'Week of the Paladin — Banners rise over the sunlit hills.',
  'Week of the Unicorn — Mystical energy blesses the glades.',
];

function getMapDimensions(size: MapSizeOption): { width: number; height: number } {
  // Standard strategy map sizes (S / M / L / XL)
  if (size === 'small') return { width: 36, height: 36 };
  if (size === 'medium') return { width: 72, height: 72 };
  if (size === 'large') return { width: 108, height: 108 };
  return { width: 144, height: 144 };
}

function getStartingResources(difficulty: DifficultyOption, isAI: boolean) {
  const prof = getDifficultyProfile(difficulty);
  return { ...(isAI ? prof.aiStartResources : prof.humanStartResources) };
}

function createMageGuildSpells(rng: SeededRNG): SpellId[] {
  const lv1 = rng.shuffle([...SPELLS_BY_LEVEL[1]]).slice(0, 4);
  const lv2 = rng.shuffle([...SPELLS_BY_LEVEL[2]]).slice(0, 3);
  const lv3 = [...SPELLS_BY_LEVEL[3]];
  return [...lv1, ...lv2, ...lv3];
}

function createTown(
  id: string,
  faction: FactionId,
  ownerId: string | null,
  x: number,
  y: number,
  rng: SeededRNG,
  usedNames: Set<string>,
  starterBuildings: BuildingId[]
): Town {
  const f = FACTIONS[faction];
  const namePool = f.townNames.filter((n) => !usedNames.has(n));
  const name = namePool.length > 0 ? rng.pick(namePool) : `${f.name} Keep`;
  usedNames.add(name);

  const unitIds = FACTION_UNITS[faction];
  const availableUnits: Record<string, number> = {};
  for (let i = 0; i < unitIds.length; i++) {
    const u = UNITS[unitIds[i]];
    const dwId = `dwelling_${i + 1}` as BuildingId;
    availableUnits[u.id] = starterBuildings.includes(dwId) ? u.growth : 0;
  }

  return {
    id,
    name,
    faction,
    ownerId,
    x,
    y,
    buildings: [...starterBuildings],
    builtToday: false,
    availableUnits,
    garrison: [null, null, null, null, null, null, null],
    visitingHeroId: null,
    mageGuildSpells: createMageGuildSpells(rng),
  };
}

export function createHeroFromTemplate(
  id: string,
  faction: FactionId,
  templateId: string,
  ownerId: string,
  x: number,
  y: number,
  starterArmy = true
): Hero {
  const f = FACTIONS[faction];
  const tpl = f.heroTemplates.find((t) => t.id === templateId) ?? f.heroTemplates[0];
  const u1 = FACTION_UNITS[faction][0];
  const u2 = FACTION_UNITS[faction][1];

  const hero: Hero = {
    id,
    templateId: tpl.id,
    name: tpl.name,
    title: tpl.title,
    faction,
    ownerId,
    portrait: tpl.portrait,
    x,
    y,
    facing: 'right',
    level: 1,
    xp: 0,
    attack: f.startingStats.attack,
    defense: f.startingStats.defense,
    spellPower: f.startingStats.spellPower,
    knowledge: f.startingStats.knowledge,
    mana: f.startingStats.knowledge * 10,
    maxMana: f.startingStats.knowledge * 10,
    movement: 16,
    maxMovement: 16,
    skills: { [tpl.startingSkill]: 1 },
    spells: ['magic_arrow', tpl.startingSpell].filter((v, i, a) => a.indexOf(v) === i) as SpellId[],
    army: starterArmy
      ? [
          { unitId: u1, count: Math.round(UNITS[u1].growth * 1.35) },
          { unitId: u2, count: Math.round(UNITS[u2].growth * 0.75) },
          null,
          null,
          null,
          null,
          null,
        ]
      : [{ unitId: u1, count: Math.round(UNITS[u1].growth * 0.8) }, null, null, null, null, null, null],
    artifacts: {},
    backpack: [],
    visitedObjects: [],
    tempMoraleBonus: 0,
    tempLuckBonus: 0,
    inTownId: null,
  };

  const eff = getHeroEffectiveStats(hero);
  hero.maxMana = eff.maxMana;
  hero.mana = eff.maxMana;
  hero.maxMovement = eff.maxMovement;
  hero.movement = eff.maxMovement;
  return hero;
}

export function revealFogAround(state: GameState, player: Player, cx: number, cy: number, radius: number): void {
  const r2 = radius * radius;
  const minX = Math.max(0, cx - radius);
  const maxX = Math.min(state.width - 1, cx + radius);
  const minY = Math.max(0, cy - radius);
  const maxY = Math.min(state.height - 1, cy + radius);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2 + 1) {
        player.explored[y * state.width + x] = 1;
      }
    }
  }
}

// ================= DETERMINISTIC 2D VALUE NOISE & fBM =================

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2D(ix, iy, seed);
  const v10 = hash2D(ix + 1, iy, seed);
  const v01 = hash2D(ix, iy + 1, seed);
  const v11 = hash2D(ix + 1, iy + 1, seed);
  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return (top + (bot - top) * fy) * 2 - 1; // [-1, 1]
}

function fbm2D(x: number, y: number, scale: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1 / Math.max(1, scale);
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2D(x * freq, y * freq, seed + o * 7919) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

interface ZoneSeed {
  id: number;
  kind: 'player' | 'neutral_town' | 'treasure';
  x: number;
  y: number;
  terrain: TerrainType;
  faction?: FactionId;
  playerIndex?: number;
}

// ================= PROCEDURAL RANDOM MAP GENERATOR =================

export function generateNewGame(config: NewGameConfig): GameState {
  const rng = new SeededRNG(config.seed);
  const { width, height } = getMapDimensions(config.mapSize);
  const totalPlayers = 1 + config.aiCount;
  const isSmall = config.mapSize === 'small';
  const isMedium = config.mapSize === 'medium';
  const isLarge = config.mapSize === 'large';
  const isHuge = config.mapSize === 'huge';
  const richness = config.richness ?? 'normal';
  const richMult = richness === 'poor' ? 0.55 : richness === 'rich' ? 1.55 : 1.0;
  const pileMult = richness === 'poor' ? 0.75 : richness === 'rich' ? 1.35 : 1.0;
  const scaleCount = (base: number, minVal = 1) => Math.max(minVal, Math.round(base * richMult));

  // Assign distinct factions to players
  const remainingFactions = rng.shuffle(FACTION_LIST.filter((f) => f !== config.playerFaction));
  const playerFactions: FactionId[] = [config.playerFaction, ...remainingFactions.slice(0, config.aiCount)];

  const players: Player[] = playerFactions.map((fac, idx) => {
    const c = PLAYER_COLORS[idx];
    const isAI = idx > 0;
    const fDef = FACTIONS[fac];
    return {
      id: `player_${idx}`,
      name: isAI ? `${fDef.name} Lord (AI)` : config.playerName || 'Commander',
      faction: fac,
      color: c.color,
      hexColor: c.hex,
      isAI,
      eliminated: false,
      daysWithoutTown: 0,
      resources: getStartingResources(config.difficulty, isAI),
      explored: new Array(width * height).fill(0),
      tavernHeroPool: fDef.heroTemplates.map((h) => h.id),
    };
  });

  // =========================================================================
  // PHASE 1: TRULY RANDOMIZED, FAIR ZONE PLACEMENT (ZERO FIXED CORNERS/CENTER)
  // =========================================================================
  const margin = Math.max(5, Math.round(width * 0.095));
  const minPlayerDist =
    totalPlayers === 2
      ? width * 0.44
      : totalPlayers === 3
        ? width * 0.39
        : width * 0.35;

  // Sample many random full-map player layouts, filter by strict fairness heuristics,
  // then pick RANDOMLY from the fair pool so starts vary wildly (inland, coastal, rotated, asymmetric)!
  const fairPlayerLayouts: Array<{ pts: Array<{ x: number; y: number }>; score: number }> = [];
  for (let trial = 0; trial < 220; trial++) {
    const pts: Array<{ x: number; y: number }> = [];
    let ok = true;
    for (let i = 0; i < totalPlayers; i++) {
      let placed: { x: number; y: number } | null = null;
      for (let a = 0; a < 45; a++) {
        const x = rng.int(margin, width - 1 - margin);
        const y = rng.int(margin, height - 1 - margin);
        let tooClose = false;
        for (const p of pts) {
          if (Math.hypot(x - p.x, y - p.y) < minPlayerDist) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          placed = { x, y };
          break;
        }
      }
      if (!placed) {
        ok = false;
        break;
      }
      pts.push(placed);
    }
    if (!ok) continue;

    // Fairness metric: check each player's nearest rival distance so nobody is unfairly sandwiched
    const nearestDists: number[] = pts.map((p, i) => {
      let best = Infinity;
      for (let j = 0; j < pts.length; j++) {
        if (i === j) continue;
        best = Math.min(best, Math.hypot(p.x - pts[j].x, p.y - pts[j].y));
      }
      return best;
    });
    const minNearest = Math.min(...nearestDists);
    const maxNearest = Math.max(...nearestDists);
    const spreadRatio = maxNearest / Math.max(1, minNearest);
    // Reject lopsided layouts where one player is 2x closer to a neighbor than another
    if (spreadRatio > 1.58) continue;

    const score = minNearest - (maxNearest - minNearest) * 0.85;
    fairPlayerLayouts.push({ pts, score });
  }

  let playerTownCoords: Array<{ x: number; y: number }>;
  if (fairPlayerLayouts.length > 0) {
    // Sort by fairness, then pick RANDOMLY from the top 45% fair layouts so positions never converge to corners!
    fairPlayerLayouts.sort((a, b) => b.score - a.score);
    const poolSize = Math.max(1, Math.min(fairPlayerLayouts.length, Math.ceil(fairPlayerLayouts.length * 0.45)));
    playerTownCoords = rng.shuffle([...fairPlayerLayouts[rng.int(0, poolSize - 1)].pts]);
  } else {
    // Guaranteed fallback: randomly rotated & jittered polygon (still zero fixed corners!)
    const baseAngle = rng.next() * Math.PI * 2;
    const rad = width * 0.34;
    playerTownCoords = rng.shuffle(
      Array.from({ length: totalPlayers }, (_, i) => {
        const ang = baseAngle + (i * Math.PI * 2) / totalPlayers + (rng.next() - 0.5) * 0.35;
        const r = rad * (0.85 + rng.next() * 0.25);
        return {
          x: Math.max(margin, Math.min(width - 1 - margin, Math.round(width / 2 + Math.cos(ang) * r))),
          y: Math.max(margin, Math.min(height - 1 - margin, Math.round(height / 2 + Math.sin(ang) * r))),
        };
      })
    );
  }

  const zones: ZoneSeed[] = [];
  for (let i = 0; i < totalPlayers; i++) {
    zones.push({
      id: zones.length,
      kind: 'player',
      x: playerTownCoords[i].x,
      y: playerTownCoords[i].y,
      terrain: FACTIONS[playerFactions[i]].nativeTerrain,
      faction: playerFactions[i],
      playerIndex: i,
    });
  }

  // Place 1–2 randomized High-Value Treasure Zones (NEVER hardcoded to dead center!)
  // Fairness heuristic: keep treasure zones far enough from every player start, and avoid dropping
  // the sole treasure zone right next to one player's doorstep.
  const treasureZoneCount = isHuge ? 2 : isLarge && rng.next() < 0.5 ? 2 : 1;
  const treasureZones: ZoneSeed[] = [];
  const treasureMargin = Math.max(7, Math.round(width * 0.14));
  const minTreasureFromPlayer = Math.max(10, width * (isSmall ? 0.28 : 0.22));

  for (let tz = 0; tz < treasureZoneCount; tz++) {
    let bestCand: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    const validCands: Array<{ x: number; y: number; score: number }> = [];

    for (let a = 0; a < 160; a++) {
      const x = rng.int(treasureMargin, width - 1 - treasureMargin);
      const y = rng.int(treasureMargin, height - 1 - treasureMargin);
      const pDists = playerTownCoords.map((p) => Math.hypot(x - p.x, y - p.y));
      const minPD = Math.min(...pDists);
      const maxPD = Math.max(...pDists);
      if (minPD < minTreasureFromPlayer) continue;
      if (treasureZones.some((o) => Math.hypot(x - o.x, y - o.y) < width * 0.26)) continue;

      // Fairness: for single treasure zone, keep ratio of farthest/nearest player reasonable
      const ratio = maxPD / Math.max(1, minPD);
      if (treasureZoneCount === 1 && ratio > 1.85) continue;

      const score = minPD * 1.1 - (maxPD - minPD) * (treasureZoneCount === 1 ? 0.85 : 0.2);
      validCands.push({ x, y, score });
      if (score > bestScore) {
        bestScore = score;
        bestCand = { x, y };
      }
    }

    let chosen: { x: number; y: number };
    if (validCands.length > 0) {
      validCands.sort((a, b) => b.score - a.score);
      const topK = Math.max(1, Math.ceil(validCands.length * 0.4));
      chosen = validCands[rng.int(0, topK - 1)];
    } else if (bestCand) {
      chosen = bestCand;
    } else {
      chosen = {
        x: Math.round(width * (0.35 + rng.next() * 0.3)),
        y: Math.round(height * (0.35 + rng.next() * 0.3)),
      };
    }

    const tTerrain = rng.pick(['grass', 'forest', 'volcanic', 'cursed'] as TerrainType[]);
    const z: ZoneSeed = {
      id: zones.length,
      kind: 'treasure',
      x: chosen.x,
      y: chosen.y,
      terrain: tTerrain,
    };
    zones.push(z);
    treasureZones.push(z);
  }

  // Place Neutral Expansion Towns dynamically across the map (zero fixed midpoints or quadrants!)
  // Heuristic:
  //  - First ensure each player has a fair nearby expansion town (on M/L/XL) at comparable distance
  //  - Then scatter remaining neutral towns with Poisson-disc spacing anywhere on the map!
  const targetNeutralTowns = isSmall ? 1 : isMedium ? 3 : isLarge ? 5 : 9;
  const neutralTownZones: ZoneSeed[] = [];
  const allTownCoords: Array<{ x: number; y: number }> = [...playerTownCoords];
  const minTownSep = Math.max(11, Math.round(width * (isSmall ? 0.27 : isMedium ? 0.22 : isLarge ? 0.19 : 0.17)));
  const neutralMargin = Math.max(5, Math.round(width * 0.08));

  const tryPlaceNeutralTown = (nearPlayerIdx: number | null): boolean => {
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (let a = 0; a < 140; a++) {
      let x: number;
      let y: number;
      if (nearPlayerIdx !== null) {
        const anchor = playerTownCoords[nearPlayerIdx];
        const ang = rng.next() * Math.PI * 2;
        const dist = width * (0.19 + rng.next() * 0.16);
        x = Math.round(anchor.x + Math.cos(ang) * dist);
        y = Math.round(anchor.y + Math.sin(ang) * dist);
        if (x < neutralMargin || y < neutralMargin || x > width - 1 - neutralMargin || y > height - 1 - neutralMargin) {
          continue;
        }
      } else {
        x = rng.int(neutralMargin, width - 1 - neutralMargin);
        y = rng.int(neutralMargin, height - 1 - neutralMargin);
      }

      if (allTownCoords.some((t) => Math.hypot(x - t.x, y - t.y) < minTownSep)) continue;
      if (treasureZones.some((tz) => Math.hypot(x - tz.x, y - tz.y) < Math.max(7, width * 0.08))) continue;

      if (nearPlayerIdx !== null) {
        // Must not be dramatically closer to another player than to the target player
        const myDist = Math.hypot(x - playerTownCoords[nearPlayerIdx].x, y - playerTownCoords[nearPlayerIdx].y);
        const otherMin = Math.min(
          ...playerTownCoords
            .filter((_, j) => j !== nearPlayerIdx)
            .map((p) => Math.hypot(x - p.x, y - p.y))
        );
        if (otherMin < myDist * 0.8) continue;
        candidates.push({ x, y, score: Math.min(myDist, otherMin) });
      } else {
        const minAny = Math.min(...allTownCoords.map((t) => Math.hypot(x - t.x, y - t.y)));
        candidates.push({ x, y, score: minAny });
      }
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    const pick = candidates[rng.int(0, Math.min(candidates.length - 1, Math.max(2, Math.floor(candidates.length * 0.45))))];
    const fac = rng.pick(FACTION_LIST);
    const z: ZoneSeed = {
      id: zones.length,
      kind: 'neutral_town',
      x: pick.x,
      y: pick.y,
      terrain: FACTIONS[fac].nativeTerrain,
      faction: fac,
    };
    zones.push(z);
    neutralTownZones.push(z);
    allTownCoords.push({ x: pick.x, y: pick.y });
    return true;
  };

  // Fair expansion pass: on M/L/XL give each player a natural nearby expansion town (shuffled order)
  if (!isSmall) {
    const order = rng.shuffle(Array.from({ length: totalPlayers }, (_, i) => i));
    for (const pi of order) {
      if (neutralTownZones.length >= targetNeutralTowns) break;
      tryPlaceNeutralTown(pi);
    }
  }
  // Fill remaining neutral towns randomly across open regions of the map
  let ntGuard = 0;
  while (neutralTownZones.length < targetNeutralTowns && ntGuard++ < 30) {
    if (!tryPlaceNeutralTown(null)) break;
  }

  // =========================================================================
  // PHASE 2: DOMAIN-WARPED BIOMES, NATURAL LAKES, MOUNTAIN RANGES & GROVES
  // =========================================================================
  const tiles: MapTile[] = new Array(width * height);
  const tileZone = new Int16Array(width * height);
  const idx = (x: number, y: number) => y * width + x;

  const warpScale = Math.max(10, width * 0.16);
  const warpAmp = Math.max(4.5, width * 0.085);
  const lakeScale = Math.max(9, width * 0.15);
  const ridgeScale = Math.max(7, width * 0.11);
  // Vary map wetness & ruggedness slightly from seed to seed (dry highlands vs. lake country!)
  const lakeThreshold = 0.44 + (rng.next() - 0.5) * 0.14;
  // Keep ~65-75% of zone borders open valleys so mountain ranges feel natural rather than narrow tunnels!
  const ridgeThreshold = 0.18 + (rng.next() - 0.5) * 0.14;
  const seedA = config.seed * 17 + 101;
  const seedB = config.seed * 31 + 211;
  const seedC = config.seed * 47 + 307;
  const seedD = config.seed * 59 + 409;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Domain warp coordinates so every territory border snakes organically!
      const wx = x + fbm2D(x, y, warpScale, seedA, 3) * warpAmp;
      const wy = y + fbm2D(x, y, warpScale, seedB, 3) * warpAmp;

      let bestZ = zones[0];
      let bestD = Infinity;
      let secondD = Infinity;
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        const d = Math.hypot(wx - z.x, wy - z.y);
        if (d < bestD) {
          secondD = bestD;
          bestD = d;
          bestZ = z;
        } else if (d < secondD) {
          secondD = d;
        }
      }

      tileZone[idx(x, y)] = bestZ.id;
      let terrain: TerrainType = bestZ.terrain;
      let passable = true;
      let decor: MapTile['decor'] = null;

      // Raw distance to nearest town / treasure hub (keeps town basins clear of lakes & cliffs)
      let minTownDist = Infinity;
      for (let i = 0; i < allTownCoords.length; i++) {
        const d = Math.hypot(x - allTownCoords[i].x, y - allTownCoords[i].y);
        if (d < minTownDist) minTownDist = d;
      }
      let minTreasureDist = Infinity;
      for (let i = 0; i < treasureZones.length; i++) {
        const d = Math.hypot(x - treasureZones[i].x, y - treasureZones[i].y);
        if (d < minTreasureDist) minTreasureDist = d;
      }

      const ridgeDiff = secondD - bestD;
      const ridgeNoise = fbm2D(x, y, ridgeScale, seedC, 3);
      const waterNoise = fbm2D(x, y, lakeScale, seedD, 3);

      // Subtle biome patches (dirt/grass clearings) inside large expanses for visual richness
      if (terrain === 'grass' && waterNoise < -0.42 && minTownDist > 6) {
        terrain = 'dirt';
      }

      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        terrain = 'mountain';
        passable = false;
      } else if (minTownDist > 5.5 && minTreasureDist > 4.5 && waterNoise > lakeThreshold) {
        // Organic lakes & bays (never flooding towns or treasure valleys!)
        terrain = 'water';
        passable = false;
      } else if (
        minTownDist > 6.0 &&
        minTreasureDist > 4.5 &&
        ((ridgeDiff < 1.75 && ridgeNoise > ridgeThreshold) || (ridgeNoise > 0.62 && ridgeDiff < 5.0))
      ) {
        // Natural mountain ranges & crags (leaving wide open valleys between most zones!)
        terrain = 'mountain';
        passable = false;
      } else if (rng.next() < 0.02 && minTownDist > 5 && minTreasureDist > 4) {
        if (terrain === 'volcanic') {
          decor = rng.next() < 0.5 ? 'rock' : 'lava';
        } else if (terrain === 'cursed') {
          decor = 'bones';
        } else {
          decor = 'rock';
        }
        passable = false;
      } else if (rng.next() < 0.075 && terrain === 'grass') {
        decor = 'flower';
      }

      tiles[idx(x, y)] = { x, y, terrain, decor, passable };
    }
  }

  // Grow realistic multi-tile Forest Groves (clusters of 3–7 contiguous trees, like mountain ranges!)
  const isSafeForGrove = (gx: number, gy: number): boolean => {
    if (gx <= 1 || gy <= 1 || gx >= width - 2 || gy >= height - 2) return false;
    const t = tiles[idx(gx, gy)];
    if (!t.passable || t.decor !== null) return false;
    if (t.terrain === 'mountain' || t.terrain === 'water' || t.terrain === 'volcanic') return false;
    for (let i = 0; i < allTownCoords.length; i++) {
      const c = allTownCoords[i];
      if (Math.hypot(gx - c.x, gy - c.y) <= 5.2) return false;
    }
    for (let i = 0; i < treasureZones.length; i++) {
      const tz = treasureZones[i];
      if (Math.hypot(gx - tz.x, gy - tz.y) <= 4.2) return false;
    }
    return true;
  };

  const targetGroves = Math.max(10, Math.round((width * height) / 70));
  let attempts = 0;
  let grovesPlanted = 0;
  while (grovesPlanted < targetGroves && attempts < targetGroves * 18) {
    attempts++;
    const sx = rng.int(2, width - 3);
    const sy = rng.int(2, height - 3);
    if (!isSafeForGrove(sx, sy)) continue;

    let touchesTree = false;
    for (let dy = -1; dy <= 1 && !touchesTree; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (tiles[idx(sx + dx, sy + dy)].decor === 'tree') {
          touchesTree = true;
          break;
        }
      }
    }
    if (touchesTree) continue;

    const groveSize = rng.int(3, 7);
    const cluster: Array<[number, number]> = [[sx, sy]];
    const clusterSet = new Set<number>([idx(sx, sy)]);

    for (let step = 0; step < groveSize * 5 && cluster.length < groveSize; step++) {
      const [bx, by] = cluster[rng.int(0, cluster.length - 1)];
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const [dx, dy] = dirs[rng.int(0, 3)];
      const nx = bx + dx;
      const ny = by + dy;
      const ni = idx(nx, ny);
      if (clusterSet.has(ni) || !isSafeForGrove(nx, ny)) continue;
      cluster.push([nx, ny]);
      clusterSet.add(ni);
    }

    if (cluster.length >= 2) {
      for (const [tx, ty] of cluster) {
        const t = tiles[idx(tx, ty)];
        t.decor = 'tree';
        t.passable = false;
      }
      grovesPlanted++;
    }
  }

  // Helper to clear a circular basin around important spots
  const clearCircle = (cx: number, cy: number, r: number, forcedTerrain?: TerrainType) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
        if (dx * dx + dy * dy <= r * r) {
          const t = tiles[idx(nx, ny)];
          t.passable = true;
          t.decor = null;
          if (forcedTerrain) t.terrain = forcedTerrain;
          else if (t.terrain === 'mountain' || t.terrain === 'water') t.terrain = 'grass';
        }
      }
    }
  };

  // Terrain-aware A* road carver: winds organically around lakes & mountains, merges cleanly
  // into existing roads (real country crossroads!), and punches narrow mountain passes only when needed!
  const carveOrganicRoad = (x1: number, y1: number, x2: number, y2: number): Array<{ x: number; y: number }> => {
    const total = width * height;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const heapPos = new Int32Array(total).fill(-1);
    const heap: number[] = [];

    const swap = (i: number, j: number) => {
      const ti = heap[i];
      const tj = heap[j];
      heap[i] = tj;
      heap[j] = ti;
      heapPos[tj] = i;
      heapPos[ti] = j;
    };
    const siftUp = (i: number) => {
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (fScore[heap[i]] < fScore[heap[p]]) {
          swap(i, p);
          i = p;
        } else break;
      }
    };
    const siftDown = (i: number) => {
      const len = heap.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let sm = i;
        if (l < len && fScore[heap[l]] < fScore[heap[sm]]) sm = l;
        if (r < len && fScore[heap[r]] < fScore[heap[sm]]) sm = r;
        if (sm !== i) {
          swap(i, sm);
          i = sm;
        } else break;
      }
    };
    const pushOrUpdate = (k: number) => {
      const pos = heapPos[k];
      if (pos === -1) {
        heapPos[k] = heap.length;
        heap.push(k);
        siftUp(heap.length - 1);
      } else {
        siftUp(pos);
      }
    };
    const popMin = () => {
      const top = heap[0];
      const last = heap.pop()!;
      heapPos[top] = -1;
      if (heap.length > 0) {
        heap[0] = last;
        heapPos[last] = 0;
        siftDown(0);
      }
      return top;
    };

    const startIdx = idx(x1, y1);
    const endIdx = idx(x2, y2);
    gScore[startIdx] = 0;
    fScore[startIdx] = Math.abs(x2 - x1) + Math.abs(y2 - y1);
    pushOrUpdate(startIdx);

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let found = false;
    while (heap.length > 0) {
      const cur = popMin();
      if (cur === endIdx) {
        found = true;
        break;
      }
      closed[cur] = 1;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      const prev = cameFrom[cur];
      const pdx = prev >= 0 ? cx - (prev % width) : 0;
      const pdy = prev >= 0 ? cy - ((prev - (prev % width)) / width) : 0;

      for (let d = 0; d < 4; d++) {
        const dx = dirs[d][0];
        const dy = dirs[d][1];
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
        const ni = idx(nx, ny);
        if (closed[ni]) continue;

        const nt = tiles[ni];
        let stepCost = 1.0;
        if (nt.terrain === 'road') stepCost = 0.45; // Encourage clean road junctions!
        else if (nt.terrain === 'water') stepCost = 14.0; // Strongly prefer going around lakes
        else if (nt.terrain === 'mountain') stepCost = 6.5; // Follow natural passes, carve only when shorter
        else if (nt.decor === 'tree') stepCost = 2.6;
        else if (!nt.passable) stepCost = 3.2;

        // Slight turn penalty keeps roads graceful instead of jittery zigzags
        if (prev >= 0 && (dx !== pdx || dy !== pdy)) stepCost += 0.35;

        const tg = gScore[cur] + stepCost;
        if (tg < gScore[ni]) {
          cameFrom[ni] = cur;
          gScore[ni] = tg;
          fScore[ni] = tg + (Math.abs(x2 - nx) + Math.abs(y2 - ny)) * 0.9;
          pushOrUpdate(ni);
        }
      }
    }

    const pts: Array<{ x: number; y: number }> = [];
    if (!found) return pts;
    let cur = endIdx;
    while (cur !== -1) {
      const cx = cur % width;
      const cy = (cur - cx) / width;
      pts.push({ x: cx, y: cy });
      if (cur === startIdx) break;
      cur = cameFrom[cur];
    }
    pts.reverse();

    for (const pt of pts) {
      const t = tiles[idx(pt.x, pt.y)];
      t.terrain = 'road';
      t.passable = true;
      t.decor = null;
    }
    return pts;
  };

  // =========================================================================
  // PHASE 3: PLACE TOWNS, STARTING HEROES & RANDOMIZED ROAD NETWORK
  // =========================================================================
  const towns: Town[] = [];
  const heroes: Hero[] = [];
  const objects: MapObject[] = [];
  const usedTownNames = new Set<string>();
  const occupied = new Set<string>();
  const markOccupied = (x: number, y: number) => occupied.add(`${x},${y}`);
  const isFree = (x: number, y: number, allowRoad = false) => {
    if (x <= 1 || y <= 1 || x >= width - 2 || y >= height - 2) return false;
    if (occupied.has(`${x},${y}`)) return false;
    const t = tiles[idx(x, y)];
    if (!allowRoad && t.terrain === 'road') return false;
    return t.passable && !t.townId && !t.objectId;
  };

  const findFreeNear = (
    cx: number,
    cy: number,
    minR: number,
    maxR: number,
    preferZoneId?: number
  ): { x: number; y: number } | null => {
    // First pass: prefer tiles inside the target organic zone
    for (let attempt = 0; attempt < 95; attempt++) {
      const angle = rng.next() * Math.PI * 2;
      const dist = minR + rng.next() * Math.max(1, maxR - minR);
      const nx = Math.round(cx + Math.cos(angle) * dist);
      const ny = Math.round(cy + Math.sin(angle) * dist);
      if (!isFree(nx, ny)) continue;
      if (preferZoneId !== undefined && attempt < 60 && tileZone[idx(nx, ny)] !== preferZoneId) continue;
      return { x: nx, y: ny };
    }
    // Fallback: spiral outward and clear a passable spot if needed
    for (let r = Math.max(2, Math.floor(minR)); r <= Math.ceil(maxR) + 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx <= 2 || ny <= 2 || nx >= width - 3 || ny >= height - 3) continue;
          if (occupied.has(`${nx},${ny}`)) continue;
          const t = tiles[idx(nx, ny)];
          if (!t.townId && !t.objectId && t.terrain !== 'water' && t.terrain !== 'road') {
            t.passable = true;
            t.decor = null;
            if (t.terrain === 'mountain') t.terrain = 'dirt';
            return { x: nx, y: ny };
          }
        }
      }
    }
    return null;
  };

  // Whole-map Poisson-spaced free tile finder (never biased toward map center!)
  const placedWorldCoords: Array<{ x: number; y: number }> = [];
  const findFreeAnywhere = (
    minDistFromPlayers: number,
    minDistFromWorldObjs: number,
    avoidWater = true
  ): { x: number; y: number } | null => {
    for (let attempt = 0; attempt < 150; attempt++) {
      const x = rng.int(3, width - 4);
      const y = rng.int(3, height - 4);
      if (!isFree(x, y)) continue;
      if (avoidWater && tiles[idx(x, y)].terrain === 'water') continue;
      if (playerTownCoords.some((p) => Math.hypot(x - p.x, y - p.y) < minDistFromPlayers)) continue;
      if (
        minDistFromWorldObjs > 0 &&
        attempt < 110 &&
        placedWorldCoords.some((w) => Math.hypot(x - w.x, y - w.y) < minDistFromWorldObjs)
      ) {
        continue;
      }
      placedWorldCoords.push({ x, y });
      return { x, y };
    }
    return null;
  };

  const placeObject = (obj: Omit<MapObject, 'id'>): MapObject => {
    const id = `obj_${objects.length + 1}`;
    const full: MapObject = { id, ...obj };
    objects.push(full);
    const t = tiles[idx(obj.x, obj.y)];
    t.passable = true;
    t.decor = null;
    if (t.terrain === 'mountain' || t.terrain === 'water') t.terrain = 'dirt';
    t.objectId = id;
    markOccupied(obj.x, obj.y);
    return full;
  };

  const placeGuardNear = (
    tx: number,
    ty: number,
    towardX: number,
    towardY: number,
    tier: 1 | 2 | 3 | 4 | 5 | 6,
    strengthScale = 1
  ) => {
    const dx = Math.sign(towardX - tx) || 1;
    const dy = Math.sign(towardY - ty) || 1;
    const candidates = [
      { x: tx + dx, y: ty + dy },
      { x: tx + dx, y: ty },
      { x: tx, y: ty + dy },
      { x: tx - dx, y: ty },
      { x: tx, y: ty - dy },
    ];
    for (const c of candidates) {
      if (isFree(c.x, c.y)) {
        const randFac = rng.pick(FACTION_LIST);
        const unitId = FACTION_UNITS[randFac][tier - 1];
        const u = UNITS[unitId];
        const count = Math.max(2, Math.round(u.growth * strengthScale * (0.65 + rng.next() * 0.55)));
        placeObject({
          type: 'monster',
          x: c.x,
          y: c.y,
          name: `${u.plural}`,
          monsterStack: { unitId, count },
        });
        return;
      }
    }
  };

  // Clear treasure zone glades
  for (const tz of treasureZones) {
    clearCircle(tz.x, tz.y, 4, tz.terrain);
  }

  // 3a. Place Player Towns & Starting Heroes
  for (let i = 0; i < totalPlayers; i++) {
    const p = players[i];
    const anchor = playerTownCoords[i];
    const native = FACTIONS[p.faction].nativeTerrain;
    clearCircle(anchor.x, anchor.y, 5, native);

    const diffProf = getDifficultyProfile(config.difficulty);
    const starterBuildings: BuildingId[] = [
      'town_hall',
      'tavern',
      'dwelling_1',
      'dwelling_2',
    ];
    const bonusBuildings = p.isAI ? diffProf.aiBonusBuildings : diffProf.humanBonusBuildings;
    for (const bId of bonusBuildings) {
      if (!starterBuildings.includes(bId)) starterBuildings.push(bId);
    }

    const town = createTown(
      `town_p${i}`,
      p.faction,
      p.id,
      anchor.x,
      anchor.y,
      rng,
      usedTownNames,
      starterBuildings
    );
    towns.push(town);
    tiles[idx(anchor.x, anchor.y)].townId = town.id;
    markOccupied(anchor.x, anchor.y);

    // Place starting hero right outside the town gate facing inward toward map interior
    const hx = anchor.x + (anchor.x < width / 2 ? 1 : -1);
    const hy = anchor.y + (anchor.y < height / 2 ? 1 : -1);
    const chosenTpl =
      i === 0 ? config.startingHeroTemplateId : rng.pick(FACTIONS[p.faction].heroTemplates).id;
    const hero = createHeroFromTemplate(`hero_p${i}_1`, p.faction, chosenTpl, p.id, hx, hy, true);
    if (p.isAI) {
      if (diffProf.aiHeroStatBonus > 0) {
        hero.attack += diffProf.aiHeroStatBonus;
        hero.defense += diffProf.aiHeroStatBonus;
        hero.spellPower += diffProf.aiHeroStatBonus;
        hero.knowledge += diffProf.aiHeroStatBonus;
      }
      if (diffProf.aiStartTier3Bonus) {
        const u3 = FACTION_UNITS[p.faction][2];
        hero.army[2] = { unitId: u3, count: Math.max(3, Math.round(UNITS[u3].growth * 0.65)) };
      }
      if (town.buildings.includes('mage_guild_1')) {
        for (const sid of town.mageGuildSpells) {
          if (SPELLS[sid]?.level === 1 && !hero.spells.includes(sid)) {
            hero.spells.push(sid);
          }
        }
      }
      const eff = getHeroEffectiveStats(hero);
      hero.maxMana = eff.maxMana;
      hero.mana = eff.maxMana;
      hero.maxMovement = eff.maxMovement;
      hero.movement = eff.maxMovement;
    }
    heroes.push(hero);
    markOccupied(hx, hy);
    p.tavernHeroPool = p.tavernHeroPool.filter((id) => id !== hero.templateId);
  }

  // 3b. Place Neutral Expansion Towns (each with its own local Sawmill & Ore Pit!)
  neutralTownZones.forEach((nz, ti) => {
    const fFac = nz.faction ?? rng.pick(FACTION_LIST);
    clearCircle(nz.x, nz.y, 4, FACTIONS[fFac].nativeTerrain);
    const isRichTown = ti === 0;
    const nt = createTown(
      `town_neutral_${ti}`,
      fFac,
      null,
      nz.x,
      nz.y,
      rng,
      usedTownNames,
      isRichTown
        ? ['town_hall', 'fort', 'tavern', 'dwelling_1', 'dwelling_2', 'dwelling_3']
        : ['town_hall', 'fort', 'dwelling_1', 'dwelling_2']
    );
    const nUnits = FACTION_UNITS[fFac];
    nt.garrison[0] = { unitId: nUnits[0], count: isRichTown ? 18 : 14 };
    nt.garrison[1] = { unitId: nUnits[1], count: isRichTown ? 10 : 8 };
    nt.garrison[2] = { unitId: nUnits[2], count: isRichTown ? 6 : 4 };
    towns.push(nt);
    tiles[idx(nz.x, nz.y)].townId = nt.id;
    markOccupied(nz.x, nz.y);
  });

  // 3c. Build Randomized Minimum Spanning Tree + Strategic Loop Road Network across all hubs!
  const roadHubs: Array<{ x: number; y: number; isTreasure?: boolean }> = [
    ...towns.map((t) => ({ x: t.x, y: t.y })),
    ...treasureZones.map((tz) => ({ x: tz.x, y: tz.y, isTreasure: true })),
  ];
  const hubCount = roadHubs.length;
  const connected = new Uint8Array(hubCount);
  const edgeSet = new Set<string>();
  const roadEdges: Array<[number, number]> = [];
  const addEdge = (a: number, b: number) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (edgeSet.has(key)) return false;
    edgeSet.add(key);
    roadEdges.push([a, b]);
    return true;
  };

  // Randomized Prim's MST so all hubs connect organically
  connected[0] = 1;
  let connCount = 1;
  while (connCount < hubCount) {
    let bestA = -1;
    let bestB = -1;
    let bestW = Infinity;
    for (let a = 0; a < hubCount; a++) {
      if (!connected[a]) continue;
      for (let b = 0; b < hubCount; b++) {
        if (connected[b]) continue;
        const d = Math.hypot(roadHubs[a].x - roadHubs[b].x, roadHubs[a].y - roadHubs[b].y);
        const w = d * (0.85 + rng.next() * 0.32);
        if (w < bestW) {
          bestW = w;
          bestA = a;
          bestB = b;
        }
      }
    }
    if (bestA === -1 || bestB === -1) break;
    connected[bestB] = 1;
    connCount++;
    addEdge(bestA, bestB);
  }

  // Add strategic flanking loop edges between nearby hubs so maps have tactical choices & bypass routes!
  const candidateLoops: Array<{ a: number; b: number; d: number }> = [];
  for (let a = 0; a < hubCount; a++) {
    for (let b = a + 1; b < hubCount; b++) {
      const key = `${a}_${b}`;
      if (edgeSet.has(key)) continue;
      const d = Math.hypot(roadHubs[a].x - roadHubs[b].x, roadHubs[a].y - roadHubs[b].y);
      if (d < width * 0.62) {
        candidateLoops.push({ a, b, d: d * (0.85 + rng.next() * 0.35) });
      }
    }
  }
  candidateLoops.sort((x, y) => x.d - y.d);
  const extraLoops = Math.min(candidateLoops.length, Math.max(2, Math.floor(hubCount * 0.5)));
  for (let i = 0; i < extraLoops; i++) {
    addEdge(candidateLoops[i].a, candidateLoops[i].b);
  }

  // Carve every road edge & place chokepoint guards on inter-zone road crossings!
  for (const [a, b] of roadEdges) {
    const ha = roadHubs[a];
    const hb = roadHubs[b];
    const pts = carveOrganicRoad(ha.x, ha.y, hb.x, hb.y);
    if (pts.length >= 12) {
      // Look for the actual zone-border crossing point along the road (fallback to midpoint)
      let guardPt = pts[Math.floor(pts.length * (0.45 + rng.next() * 0.14))];
      for (let k = 4; k < pts.length - 4; k++) {
        if (tileZone[idx(pts[k].x, pts[k].y)] !== tileZone[idx(pts[k - 1].x, pts[k - 1].y)]) {
          guardPt = pts[k];
          break;
        }
      }
      const farFromAllTowns = allTownCoords.every((t) => Math.hypot(guardPt.x - t.x, guardPt.y - t.y) > 6);
      if (farFromAllTowns && isFree(guardPt.x, guardPt.y, true)) {
        const gFac = rng.pick(FACTION_LIST);
        const isTreasureApproach = Boolean(ha.isTreasure || hb.isTreasure);
        const tierIdx = isTreasureApproach ? 3 : 2; // Tier 4 guarding Treasure access, Tier 3 on zone passes
        const unitId = FACTION_UNITS[gFac][tierIdx];
        const u = UNITS[unitId];
        placeObject({
          type: 'monster',
          x: guardPt.x,
          y: guardPt.y,
          name: u.plural,
          monsterStack: { unitId, count: Math.max(3, Math.round(u.growth * (isTreasureApproach ? 0.95 : 0.85))) },
        });
      }
    }
  }

  // =========================================================================
  // PHASE 4: FAIR STARTER BASINS, NEUTRAL TOWN MINES & RANDOMIZED WORLD LOOT
  // =========================================================================
  const rareByFaction: Record<FactionId, ResourceType> = {
    knight: 'crystal',
    sorceress: 'gems',
    warlock: 'sulfur',
    necromancer: 'mercury',
  };

  // 4a. Fair Starting Basin for Every Player (same balanced starter economy, completely randomized positions!)
  for (let i = 0; i < totalPlayers; i++) {
    const p = players[i];
    const anchor = playerTownCoords[i];
    const zoneId = zones[i].id;

    // Guaranteed Sawmill (Wood) + Ore Pit (Ore) nearby with light Tier 1 guards
    const woodPos = findFreeNear(anchor.x, anchor.y, 3, 7, zoneId);
    if (woodPos) {
      placeObject({
        type: 'mine',
        x: woodPos.x,
        y: woodPos.y,
        name: 'Sawmill',
        mineResource: 'wood',
        ownerId: null,
      });
      placeGuardNear(woodPos.x, woodPos.y, anchor.x, anchor.y, 1, 0.7);
    }

    const orePos = findFreeNear(anchor.x, anchor.y, 3, 7, zoneId);
    if (orePos) {
      placeObject({
        type: 'mine',
        x: orePos.x,
        y: orePos.y,
        name: 'Ore Pit',
        mineResource: 'ore',
        ownerId: null,
      });
      placeGuardNear(orePos.x, orePos.y, anchor.x, anchor.y, 1, 0.75);
    }

    // Faction rare mine slightly further out with Tier 2 guard
    const rareRes = rareByFaction[p.faction];
    const rarePos = findFreeNear(anchor.x, anchor.y, 6, 11, zoneId);
    if (rarePos) {
      placeObject({
        type: 'mine',
        x: rarePos.x,
        y: rarePos.y,
        name: `${rareRes[0].toUpperCase() + rareRes.slice(1)} Mine`,
        mineResource: rareRes,
        ownerId: null,
      });
      placeGuardNear(rarePos.x, rarePos.y, anchor.x, anchor.y, 2, 0.9);
    }

    // Starter Treasure Chests (2 on Poor, 3 on Normal, 4 on Rich)
    const starterChests = richness === 'poor' ? 2 : richness === 'rich' ? 4 : 3;
    for (let c = 0; c < starterChests; c++) {
      const cp = findFreeNear(anchor.x, anchor.y, 3, 10, zoneId);
      if (cp) {
        const isGuardedRich = c >= 2;
        const tierMult = isGuardedRich ? 2 : 1;
        placeObject({
          type: 'treasure_chest',
          x: cp.x,
          y: cp.y,
          name: 'Treasure Chest',
          chestGold: Math.round(1000 * tierMult * pileMult),
          chestXp: Math.round(650 * tierMult * pileMult),
        });
        if (isGuardedRich) placeGuardNear(cp.x, cp.y, anchor.x, anchor.y, 2, 0.8);
      }
    }

    // 4 Loose resource piles (Gold, Wood, Ore, Rare — scaled by map richness)
    const starterPiles: Array<{ res: ResourceType; amt: number }> = [
      { res: 'gold', amt: Math.round((750 * pileMult) / 50) * 50 },
      { res: 'wood', amt: Math.max(4, Math.round(8 * pileMult)) },
      { res: 'ore', amt: Math.max(4, Math.round(8 * pileMult)) },
      { res: rareRes, amt: Math.max(2, Math.round(4 * pileMult)) },
    ];
    for (const sp of starterPiles) {
      const rp = findFreeNear(anchor.x, anchor.y, 2, 9, zoneId);
      if (rp) {
        placeObject({
          type: 'resource_pile',
          x: rp.x,
          y: rp.y,
          name: `${sp.res[0].toUpperCase() + sp.res.slice(1)} Pile`,
          resourceType: sp.res,
          resourceAmount: sp.amt,
        });
      }
    }

    // Windmill, Magic Well, Stat Shrine, Campfire, and 1 Minor Artifact!
    const wm = findFreeNear(anchor.x, anchor.y, 4, 10, zoneId);
    if (wm) {
      placeObject({ type: 'windmill', x: wm.x, y: wm.y, name: 'Windmill', visitedThisWeek: false });
    }
    const well = findFreeNear(anchor.x, anchor.y, 4, 9, zoneId);
    if (well) {
      placeObject({ type: 'magic_well', x: well.x, y: well.y, name: 'Magic Well' });
    }
    const shrine = findFreeNear(anchor.x, anchor.y, 5, 11, zoneId);
    if (shrine) {
      const stat = rng.pick(['attack', 'defense', 'spellPower', 'knowledge'] as const);
      const labelMap = {
        attack: 'Mercenary Camp (+1 Attack)',
        defense: 'Star Axis (+1 Defense)',
        spellPower: 'Shrine of Arcane Power (+1 Power)',
        knowledge: 'Tree of Knowledge (+1 Knowledge)',
      };
      placeObject({
        type: 'stat_shrine',
        x: shrine.x,
        y: shrine.y,
        name: labelMap[stat],
        statBonus: stat,
      });
    }
    const camp = findFreeNear(anchor.x, anchor.y, 3, 9, zoneId);
    if (camp) {
      placeObject({
        type: 'campfire',
        x: camp.x,
        y: camp.y,
        name: 'Campfire',
        goldAmount: Math.round((500 * pileMult) / 50) * 50,
        resourceType: rng.pick(['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'] as ResourceType[]),
        resourceAmount: Math.max(2, Math.round(4 * pileMult)),
      });
    }
    if (richness !== 'poor') {
      const artPos = findFreeNear(anchor.x, anchor.y, 6, 12, zoneId);
      if (artPos) {
        const artId = rng.pick(MINOR_ARTIFACTS);
        placeObject({
          type: 'artifact',
          x: artPos.x,
          y: artPos.y,
          name: 'Ancient Relic',
          artifactId: artId,
        });
        placeGuardNear(artPos.x, artPos.y, anchor.x, anchor.y, 2, 1.0);
      }
    }
  }

  // 4b. Local Sawmill & Ore Pit for Neutral Towns (alternating 1 mine on Poor, both on Normal/Rich!)
  neutralTownZones.forEach((nz, ni) => {
    const giveWood = richness !== 'poor' || ni % 2 === 0;
    const giveOre = richness !== 'poor' || ni % 2 === 1;
    if (giveWood) {
      const fWood = findFreeNear(nz.x, nz.y, 3, 8, nz.id);
      if (fWood) {
        placeObject({
          type: 'mine',
          x: fWood.x,
          y: fWood.y,
          name: 'Sawmill',
          mineResource: 'wood',
          ownerId: null,
        });
        placeGuardNear(fWood.x, fWood.y, nz.x, nz.y, 2, 0.85);
      }
    }
    if (giveOre) {
      const fOre = findFreeNear(nz.x, nz.y, 3, 8, nz.id);
      if (fOre) {
        placeObject({
          type: 'mine',
          x: fOre.x,
          y: fOre.y,
          name: 'Ore Pit',
          mineResource: 'ore',
          ownerId: null,
        });
        placeGuardNear(fOre.x, fOre.y, nz.x, nz.y, 2, 0.85);
      }
    }
  });

  // 4c. Populate Randomly-Placed Treasure Zones (Legendary Relics, Gold Mines & Dragon Vaults!)
  const relicPool = rng.shuffle([...RELIC_ARTIFACTS]);
  const relicCount = scaleCount(isSmall ? 2 : isMedium ? 3 : isLarge ? 4 : 5, 1);
  for (let r = 0; r < relicCount; r++) {
    const tz = treasureZones[r % treasureZones.length];
    const rp = findFreeNear(tz.x, tz.y, 2, Math.max(7, Math.floor(width * 0.12)), tz.id);
    const relicId = relicPool[r % relicPool.length];
    if (rp && relicId) {
      placeObject({
        type: 'artifact',
        x: rp.x,
        y: rp.y,
        name: 'Legendary Relic',
        artifactId: relicId,
      });
      placeGuardNear(rp.x, rp.y, tz.x, tz.y, 5, 1.1);
    }
  }

  // Dragon Vault(s) inside the Treasure Zone(s) + Ancient Crypts scattered across the world!
  const vaultCount = scaleCount(isSmall ? 1 : isMedium ? 3 : isLarge ? 5 : 8, 1);
  const vaultRelics = rng.shuffle([...RELIC_ARTIFACTS, ...MAJOR_ARTIFACTS]);
  const utopiaCount = isHuge ? 2 : 1;
  const worldMinPlayerDist = Math.max(9, Math.round(width * 0.14));

  for (let v = 0; v < vaultCount; v++) {
    const isUtopia = v < utopiaCount;
    const tz = treasureZones[v % treasureZones.length];
    const vp = isUtopia
      ? findFreeNear(tz.x, tz.y, 2, Math.max(6, Math.floor(width * 0.11)), tz.id)
      : findFreeAnywhere(worldMinPlayerDist, Math.max(7, width * 0.08));
    if (!vp) continue;
    if (isUtopia) {
      placeObject({
        type: 'vault',
        x: vp.x,
        y: vp.y,
        name: 'Dragon Vault',
        vaultKind: 'dragon_utopia',
        vaultGold: 10000,
        vaultArtifactId: vaultRelics[v] ?? 'gilded_chalice',
        vaultArmy: [
          { unitId: 'green_dragon', count: 3 },
          { unitId: 'red_dragon', count: 2 },
          { unitId: 'black_dragon', count: 1 },
        ],
      });
    } else {
      placeObject({
        type: 'vault',
        x: vp.x,
        y: vp.y,
        name: 'Ancient Crypt',
        vaultKind: 'crypt',
        vaultGold: 5500,
        vaultArtifactId: vaultRelics[v] ?? 'armor_wonder',
        vaultArmy: [
          { unitId: 'skeleton', count: 28 },
          { unitId: 'royal_mummy', count: 8 },
          { unitId: 'vampire_lord', count: 5 },
          { unitId: 'lich', count: 4 },
        ],
      });
    }
  }

  // 4d. Whole-Map Poisson-Distributed World Mines, Artifacts, Dwellings, Watchtowers & Loot!
  const objSpacing = isSmall ? 4 : isMedium ? 5 : isLarge ? 6 : 7;

  // Extra World Sawmills & Ore Pits
  const midBasicPairs = scaleCount(isSmall ? 1 : isMedium ? 2 : isLarge ? 3 : 5, richness === 'poor' ? 0 : 1);
  for (let b = 0; b < midBasicPairs; b++) {
    for (const res of ['wood', 'ore'] as const) {
      const pos = findFreeAnywhere(worldMinPlayerDist, objSpacing);
      if (pos) {
        placeObject({
          type: 'mine',
          x: pos.x,
          y: pos.y,
          name: res === 'wood' ? 'Sawmill' : 'Ore Pit',
          mineResource: res,
          ownerId: null,
        });
        placeGuardNear(pos.x, pos.y, width / 2, height / 2, 2, 1.0);
      }
    }
  }

  // World Rare Mines (shuffled order & spread evenly across the whole map!)
  const midRareTypes = rng.shuffle(['mercury', 'sulfur', 'crystal', 'gems'] as ResourceType[]);
  const midRareCount = scaleCount(isSmall ? 4 : isMedium ? 8 : isLarge ? 12 : 16, 2);
  for (let m = 0; m < midRareCount; m++) {
    const pos = findFreeAnywhere(worldMinPlayerDist, objSpacing);
    if (pos) {
      const res = midRareTypes[m % midRareTypes.length];
      placeObject({
        type: 'mine',
        x: pos.x,
        y: pos.y,
        name: `${res[0].toUpperCase() + res.slice(1)} Mine`,
        mineResource: res,
        ownerId: null,
      });
      placeGuardNear(pos.x, pos.y, width / 2, height / 2, 3, 1.0);
    }
  }

  // Gold Mines (first 1–2 inside Treasure Zones, rest scattered across contested mid-lands!)
  const goldMineCount = scaleCount(isSmall ? 2 : isMedium ? 4 : isLarge ? 6 : 8, 1);
  for (let g = 0; g < goldMineCount; g++) {
    const tz = treasureZones[g % treasureZones.length];
    const gp =
      g < treasureZones.length
        ? findFreeNear(tz.x, tz.y, 3, Math.max(7, Math.floor(width * 0.12)), tz.id)
        : findFreeAnywhere(worldMinPlayerDist, objSpacing + 1);
    if (gp) {
      placeObject({
        type: 'mine',
        x: gp.x,
        y: gp.y,
        name: 'Gold Mine',
        mineResource: 'gold',
        ownerId: null,
      });
      placeGuardNear(gp.x, gp.y, tz.x, tz.y, 4, 1.0);
    }
  }

  // Major Artifacts scattered across the whole map
  const majorPool = rng.shuffle([...MAJOR_ARTIFACTS]);
  const majorCount = scaleCount(isSmall ? 3 : isMedium ? 5 : isLarge ? 7 : 10, 1);
  for (let a = 0; a < majorCount; a++) {
    const ap = findFreeAnywhere(worldMinPlayerDist, objSpacing + 1);
    const artId = majorPool[a % majorPool.length];
    if (ap && artId) {
      placeObject({
        type: 'artifact',
        x: ap.x,
        y: ap.y,
        name: 'Major Artifact',
        artifactId: artId,
      });
      placeGuardNear(ap.x, ap.y, width / 2, height / 2, 4, 0.9);
    }
  }

  // Watchtowers spread across the realm (greatly rewards exploration on big maps!)
  const watchtowerCount = isSmall ? 2 : isMedium ? 6 : isLarge ? 12 : 18;
  for (let w = 0; w < watchtowerCount; w++) {
    const wp = findFreeAnywhere(Math.max(7, width * 0.1), objSpacing + 2);
    if (wp) {
      placeObject({
        type: 'watchtower',
        x: wp.x,
        y: wp.y,
        name: 'Watchtower',
        visitedByPlayerIds: [],
      });
    }
  }

  // Flagable External Creature Dwellings spread randomly across the realm
  const extDwellingCount = scaleCount(isSmall ? 2 : isMedium ? 6 : isLarge ? 12 : 16, 1);
  const dwellingFactions = rng.shuffle([...FACTION_LIST]);
  for (let d = 0; d < extDwellingCount; d++) {
    const dp = findFreeAnywhere(worldMinPlayerDist, objSpacing + 1);
    if (!dp) continue;
    const fac = dwellingFactions[d % dwellingFactions.length];
    const tier = (d >= extDwellingCount - (isHuge ? 2 : 1) && (isLarge || isHuge)
      ? 6
      : 2 + ((d + rng.int(0, 3)) % 4)) as 1 | 2 | 3 | 4 | 5 | 6;
    const unitId = FACTION_UNITS[fac][tier - 1];
    const u = UNITS[unitId];
    const guardCount = Math.max(2, Math.round(u.growth * (tier >= 5 ? 1.0 : 1.35)));
    placeObject({
      type: 'external_dwelling',
      x: dp.x,
      y: dp.y,
      name: FACTIONS[fac].dwellingNames[tier - 1],
      ownerId: null,
      dwellingFaction: fac,
      dwellingTier: tier,
      dwellingUnitId: unitId,
      availableCount: u.growth,
      monsterStack: { unitId, count: guardCount },
    });
  }

  // Extra chests, Wood/Ore/Rare caches, Windmills, Shrines, Campfires & Fountains across the whole realm
  const extraCount = scaleCount(isSmall ? 12 : isMedium ? 32 : isLarge ? 60 : 96, 6);
  for (let e = 0; e < extraCount; e++) {
    const ep = findFreeAnywhere(6, Math.max(3, Math.floor(objSpacing * 0.65)));
    if (!ep) continue;
    const roll = rng.next();
    if (roll < 0.32) {
      placeObject({
        type: 'treasure_chest',
        x: ep.x,
        y: ep.y,
        name: 'Treasure Chest',
        chestGold: Math.round((1500 * pileMult) / 100) * 100,
        chestXp: Math.round((1000 * pileMult) / 100) * 100,
      });
    } else if (roll < 0.62) {
      const res = rng.pick([
        'wood',
        'wood',
        'wood',
        'ore',
        'ore',
        'ore',
        'gold',
        'mercury',
        'sulfur',
        'crystal',
        'gems',
      ] as ResourceType[]);
      placeObject({
        type: 'resource_pile',
        x: ep.x,
        y: ep.y,
        name: `${res[0].toUpperCase() + res.slice(1)} Cache`,
        resourceType: res,
        resourceAmount:
          res === 'gold'
            ? Math.round((1000 * pileMult) / 100) * 100
            : Math.max(3, Math.round((res === 'wood' || res === 'ore' ? 8 : 5) * pileMult)),
      });
    } else if (roll < 0.74) {
      placeObject({
        type: 'campfire',
        x: ep.x,
        y: ep.y,
        name: 'Campfire',
        goldAmount: Math.round((600 * pileMult) / 50) * 50,
        resourceType: rng.pick(['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'] as ResourceType[]),
        resourceAmount: Math.max(3, Math.round(5 * pileMult)),
      });
    } else if (roll < 0.86) {
      placeObject({
        type: 'fountain_luck',
        x: ep.x,
        y: ep.y,
        name: 'Fountain of Fortune (+1 Luck)',
      });
    } else {
      const stat = rng.pick(['attack', 'defense', 'spellPower', 'knowledge'] as const);
      placeObject({
        type: 'stat_shrine',
        x: ep.x,
        y: ep.y,
        name: `Ancient Shrine (+1 ${stat})`,
        statBonus: stat,
      });
    }
  }

  // =========================================================================
  // PHASE 5: STRICT BFS CONNECTIVITY VALIDATOR (100% REACHABILITY GUARANTEE)
  // =========================================================================
  const startCoord = playerTownCoords[0];
  const verifyConnectivity = () => {
    const computeVisited = () => {
      const visited = new Uint8Array(width * height);
      const q: number[] = [idx(startCoord.x, startCoord.y)];
      visited[q[0]] = 1;
      let head = 0;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      while (head < q.length) {
        const cur = q[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx <= 0 || ny <= 0 || nx >= width - 1 || ny >= height - 1) continue;
          const ni = idx(nx, ny);
          if (!visited[ni] && tiles[ni].passable) {
            visited[ni] = 1;
            q.push(ni);
          }
        }
      }
      return visited;
    };

    const visited = computeVisited();

    const nearestHub = (x: number, y: number) => {
      let best = startCoord;
      let bestD = Infinity;
      for (const h of roadHubs) {
        if (!visited[idx(h.x, h.y)]) continue;
        const d = Math.hypot(x - h.x, y - h.y);
        if (d < bestD) {
          bestD = d;
          best = h;
        }
      }
      return best;
    };

    // Connect any isolated town or important object directly to the nearest reachable hub
    for (const t of towns) {
      if (!visited[idx(t.x, t.y)]) {
        const target = nearestHub(t.x, t.y);
        carveOrganicRoad(t.x, t.y, target.x, target.y);
      }
    }
    for (const o of objects) {
      if (o.type !== 'monster' && !visited[idx(o.x, o.y)]) {
        const target = nearestHub(o.x, o.y);
        carveOrganicRoad(o.x, o.y, target.x, target.y);
      }
    }
  };
  verifyConnectivity();

  // =========================================================================
  // PHASE 6: ROAD AESTHETICS PASS (NO 2x2 BLOCKS OR 3x3 MICRO-LOOPS)
  // =========================================================================
  const restoreNaturalGround = (x: number, y: number) => {
    const t = tiles[idx(x, y)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nt = tiles[idx(x + dx, y + dy)];
      if (nt && nt.terrain !== 'road' && nt.terrain !== 'water' && nt.terrain !== 'mountain') {
        t.terrain = nt.terrain;
        return;
      }
    }
    t.terrain = 'grass';
  };

  // Guarantee roads stay 100% free of permanent objects/artifacts (only roaming monsters may stand on roads!)
  for (const o of objects) {
    if (o.type !== 'monster' && tiles[idx(o.x, o.y)].terrain === 'road') {
      restoreNaturalGround(o.x, o.y);
    }
  }

  const isRoadTile = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return tiles[idx(x, y)].terrain === 'road';
  };

  const countRoadNeighbors = (x: number, y: number) =>
    (isRoadTile(x + 1, y) ? 1 : 0) +
    (isRoadTile(x - 1, y) ? 1 : 0) +
    (isRoadTile(x, y + 1) ? 1 : 0) +
    (isRoadTile(x, y - 1) ? 1 : 0);

  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let y = 1; y < height - 2; y++) {
      for (let x = 1; x < width - 2; x++) {
        if (
          isRoadTile(x, y) &&
          isRoadTile(x + 1, y) &&
          isRoadTile(x, y + 1) &&
          isRoadTile(x + 1, y + 1)
        ) {
          const corners = [
            { x, y },
            { x: x + 1, y },
            { x, y: y + 1 },
            { x: x + 1, y: y + 1 },
          ].filter((c) => !tiles[idx(c.x, c.y)].townId);
          corners.sort((a, b) => countRoadNeighbors(a.x, a.y) - countRoadNeighbors(b.x, b.y));
          if (corners.length > 0) {
            restoreNaturalGround(corners[0].x, corners[0].y);
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let y = 1; y < height - 3; y++) {
      for (let x = 1; x < width - 3; x++) {
        const ring = [
          [x, y],
          [x + 1, y],
          [x + 2, y],
          [x + 2, y + 1],
          [x + 2, y + 2],
          [x + 1, y + 2],
          [x, y + 2],
          [x, y + 1],
        ];
        if (!isRoadTile(x + 1, y + 1) && ring.every(([rx, ry]) => isRoadTile(rx, ry))) {
          const mids = [
            [x + 1, y],
            [x + 2, y + 1],
            [x + 1, y + 2],
            [x, y + 1],
          ].filter(([mx, my]) => !tiles[idx(mx, my)].townId && countRoadNeighbors(mx, my) === 2);
          if (mids.length > 0) {
            restoreNaturalGround(mids[0][0], mids[0][1]);
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  const state: GameState = {
    version: 1,
    seed: config.seed,
    mapSize: config.mapSize,
    difficulty: config.difficulty,
    width,
    height,
    day: 1,
    week: 1,
    month: 1,
    totalDays: 1,
    weekFlavor: WEEK_FLAVORS[0],
    currentPlayerIndex: 0,
    players,
    tiles,
    towns,
    heroes,
    objects,
    selectedHeroId: heroes[0]?.id ?? null,
    selectedTownId: towns.find((t) => t.ownerId === players[0].id)?.id ?? null,
    logs: [
      {
        id: 'init_1',
        day: 1,
        week: 1,
        month: 1,
        text: `Welcome to Hires Of Medium Might! Claim nearby mines, explore the realm, and conquer all rival lords.`,
        kind: 'info',
      },
    ],
    winnerPlayerId: null,
    pendingChest: null,
  };

  // Reveal initial fog around every player's town and hero (or full map in Open Map mode!)
  for (const p of state.players) {
    if (config.revealMap) {
      p.explored.fill(1);
      continue;
    }
    for (const t of state.towns) {
      if (t.ownerId === p.id) revealFogAround(state, p, t.x, t.y, 6);
    }
    for (const h of state.heroes) {
      if (h.ownerId === p.id) revealFogAround(state, p, h.x, h.y, getHeroEffectiveStats(h).visionRadius);
    }
  }

  return state;
}
