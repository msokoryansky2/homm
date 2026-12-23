import { UNITS } from './data/units';
import { getDifficultyProfile } from './difficulty';
import {
  addLog,
  addUnitToArmy,
  estimateArmyStrength,
  getHeroEffectiveStats,
  optimizeHeroArtifacts,
} from './helpers';
import { moveHeroAlongPath } from './adventure';
import { applyCombatOutcomeToGame, initCombat, runAutoCombat } from './combat';
import { findAdventurePath } from './pathfinding';
import {
  buildInTown,
  canBuildInTown,
  canUpgradeTownDwelling,
  getTownActiveUnitId,
  hireTavernHero,
  recruitCreature,
  upgradeStackInTown,
  upgradeTownDwelling,
} from './town';
import { BuildingId, CombatContext, GameState, Hero, Player, Town } from './types';

export interface AITurnOutcome {
  /** If an AI hero attacked a human hero or town, return CombatContext so the human can fight it interactively! */
  humanDefenseCombat: CombatContext | null;
  summary: string[];
}

function runAITownManagement(state: GameState, player: Player): void {
  const myTowns = state.towns.filter((t) => t.ownerId === player.id);

  // Smart town build order priority
  const buildOrder: BuildingId[] = [
    'town_hall',
    'dwelling_1',
    'dwelling_2',
    'fort',
    'dwelling_3',
    'marketplace',
    'mage_guild_1',
    'city_hall',
    'citadel',
    'dwelling_4',
    'dwelling_5',
    'castle',
    'mage_guild_2',
    'dwelling_6',
    'mage_guild_3',
    'tavern',
  ];

  for (const town of myTowns) {
    // 1. Build highest-priority affordable building (or upgrade high-impact dwellings!)
    if (!town.builtToday) {
      let built = false;
      for (const bId of buildOrder) {
        if (canBuildInTown(state, town, bId).ok) {
          buildInTown(state, town.id, bId);
          built = true;
          break;
        }
      }
      if (!built) {
        // Upgrade dwellings top-tier down (e.g. Black Dragon Tower, Grand Cathedral, Vampire Palace, Grand Homestead!)
        for (const tier of [6, 5, 4, 3, 2] as const) {
          if (canUpgradeTownDwelling(state, town, tier).ok) {
            upgradeTownDwelling(state, town.id, tier);
            break;
          }
        }
      }
    }

    // 2. Hire Tavern heroes: always re-hire at 0 heroes, and expand up to difficulty's aiMaxHeroes when wealthy!
    const prof = getDifficultyProfile(state.difficulty);
    const myHeroes = state.heroes.filter((h) => h.ownerId === player.id);
    const goldThreshold = myHeroes.length === 0 ? 2500 : 5000 + myHeroes.length * 2200;
    if (
      myHeroes.length < prof.aiMaxHeroes &&
      town.buildings.includes('tavern') &&
      !town.visitingHeroId &&
      player.resources.gold >= goldThreshold
    ) {
      const poolId = player.tavernHeroPool[0] ?? `${town.faction}_1`;
      hireTavernHero(state, town.id, poolId);
    }

    // 3. Recruit available creatures into visiting hero OR garrison (top tier first!)
    const unitIds = ([6, 5, 4, 3, 2, 1] as const).map((tier) => getTownActiveUnitId(town, tier));
    const visitingHero = town.visitingHeroId
      ? state.heroes.find((h) => h.id === town.visitingHeroId && h.ownerId === player.id)
      : null;

    // Also pull garrison into visiting hero if visiting, and promote upgradable stacks!
    if (visitingHero) {
      for (let i = 0; i < town.garrison.length; i++) {
        const g = town.garrison[i];
        if (g && g.count > 0) {
          if (addUnitToArmy(visitingHero.army, g.unitId, g.count)) {
            town.garrison[i] = null;
          }
        }
      }
      for (let i = 0; i < visitingHero.army.length; i++) {
        if (visitingHero.army[i]) upgradeStackInTown(state, town.id, 'visiting', i);
      }
    }
    for (let i = 0; i < town.garrison.length; i++) {
      if (town.garrison[i]) upgradeStackInTown(state, town.id, 'garrison', i);
    }

    for (const uId of unitIds) {
      const avail = town.availableUnits[uId] ?? 0;
      if (avail <= 0) continue;
      const u = UNITS[uId];
      // Calculate max affordable count
      let maxBuy = avail;
      for (const [k, v] of Object.entries(u.cost)) {
        if (!v) continue;
        const have = player.resources[k as keyof typeof player.resources];
        maxBuy = Math.min(maxBuy, Math.floor(have / v));
      }
      if (maxBuy > 0) {
        recruitCreature(state, town.id, uId, maxBuy, visitingHero ? 'visiting' : 'garrison');
      }
    }
  }
}

interface ScoredTarget {
  x: number;
  y: number;
  score: number;
  label: string;
}

function pickBestTargetForAIHero(state: GameState, player: Player, hero: Hero): ScoredTarget | null {
  const heroStr = estimateArmyStrength(hero.army, hero);
  const eff = getHeroEffectiveStats(hero);
  const prof = getDifficultyProfile(state.difficulty);
  const aggression = prof.aiAggression;
  const isAggressive = state.difficulty === 'hard' || state.difficulty === 'brutal';
  const isBrutal = state.difficulty === 'brutal';

  const candidates: ScoredTarget[] = [];

  // 1. Check nearby own town if town has lots of unrecruited troops or garrison!
  for (const town of state.towns) {
    if (town.ownerId === player.id) {
      const garrStr = estimateArmyStrength(town.garrison);
      const availStr = Object.entries(town.availableUnits).reduce(
        (acc, [uid, cnt]) => acc + cnt * (UNITS[uid]?.aiValue ?? 0),
        0
      );
      if ((garrStr > 400 || (availStr > 1200 && player.resources.gold > 1800)) && hero.inTownId !== town.id) {
        const dist = Math.hypot(town.x - hero.x, town.y - hero.y);
        if (dist < (isAggressive ? 18 : 14)) {
          candidates.push({
            x: town.x,
            y: town.y,
            score: 850 + (garrStr + availStr * 0.4) * 0.16 - dist * 42,
            label: `Reinforce at ${town.name}`,
          });
        }
      }
    } else {
      // Enemy or neutral town!
      const visiting = town.visitingHeroId
        ? state.heroes.find((h) => h.id === town.visitingHeroId)
        : null;
      const defStr =
        estimateArmyStrength(town.garrison) +
        (visiting ? estimateArmyStrength(visiting.army, visiting) : 0) +
        (town.buildings.includes('fort') ? (isBrutal ? 650 : 900) : 0);

      if (heroStr >= defStr * aggression) {
        const dist = Math.hypot(town.x - hero.x, town.y - hero.y);
        const ownerPlayer = town.ownerId ? state.players.find((p) => p.id === town.ownerId) : null;
        const isHumanTown = Boolean(ownerPlayer && !ownerPlayer.isAI);
        const bonus = town.ownerId
          ? isHumanTown && isAggressive
            ? isBrutal
              ? 3600
              : 2950
            : 2400
          : 1750;
        const distPenalty = isBrutal ? 26 : isAggressive ? 38 : 55;
        candidates.push({
          x: town.x,
          y: town.y,
          score: bonus - dist * distPenalty,
          label: `Siege ${town.name}`,
        });
      }
    }
  }

  // 2. Enemy Heroes in range if winnable!
  for (const enemy of state.heroes) {
    if (enemy.ownerId === player.id) continue;
    const enemyStr = estimateArmyStrength(enemy.army, enemy);
    if (heroStr >= enemyStr * aggression) {
      const dist = Math.hypot(enemy.x - hero.x, enemy.y - hero.y);
      if (dist <= prof.aiHeroHuntRange) {
        const enemyOwner = state.players.find((p) => p.id === enemy.ownerId);
        const isHumanHero = Boolean(enemyOwner && !enemyOwner.isAI);
        const baseHunt = isHumanHero && isAggressive ? (isBrutal ? 2800 : 2300) : 1850;
        const distPenalty = isBrutal ? 30 : isAggressive ? 44 : 65;
        candidates.push({
          x: enemy.x,
          y: enemy.y,
          score: baseHunt - dist * distPenalty,
          label: `Attack ${enemy.name}`,
        });
      }
    }
  }

  // 3. Map Objects (Mines, Artifacts, Chests, Resources, Shrines, External Dwellings, Vaults, Winnable Monsters)
  for (const obj of state.objects) {
    if (obj.consumed) continue;
    const dist = Math.hypot(obj.x - hero.x, obj.y - hero.y);
    if (dist > prof.aiObjectScanRange) continue;

    let baseScore = 0;
    if (obj.type === 'mine' && obj.ownerId !== player.id) {
      baseScore = obj.mineResource === 'gold' ? 1450 : obj.mineResource === 'wood' || obj.mineResource === 'ore' ? 1250 : 1100;
    } else if (obj.type === 'artifact') {
      baseScore = 1350;
    } else if (obj.type === 'external_dwelling' && obj.ownerId !== player.id) {
      if (!obj.monsterStack || heroStr >= estimateArmyStrength([obj.monsterStack]) * (aggression * 1.05)) {
        baseScore = isAggressive ? 1280 : 1020;
      } else {
        continue;
      }
    } else if (obj.type === 'vault' && obj.vaultArmy && obj.vaultArmy.length > 0 && isAggressive) {
      const vStr = estimateArmyStrength(obj.vaultArmy);
      if (heroStr >= vStr * (aggression * 1.1)) {
        baseScore = 1600;
      } else {
        continue;
      }
    } else if (obj.type === 'treasure_chest') {
      baseScore = 950;
    } else if (obj.type === 'resource_pile' || obj.type === 'campfire') {
      baseScore = 760;
    } else if (obj.type === 'stat_shrine' && !hero.visitedObjects.includes(obj.id)) {
      baseScore = 980;
    } else if (obj.type === 'windmill' && !obj.visitedThisWeek) {
      baseScore = 720;
    } else if (obj.type === 'magic_well' && hero.mana < eff.maxMana * 0.45) {
      baseScore = 680;
    } else if (obj.type === 'monster' && obj.monsterStack) {
      const mStr = estimateArmyStrength([obj.monsterStack]);
      if (heroStr >= mStr * (aggression * 1.05)) {
        // Fight monsters blocking valuable areas or for XP
        baseScore = 620;
      } else {
        continue;
      }
    } else {
      continue;
    }

    candidates.push({
      x: obj.x,
      y: obj.y,
      score: baseScore - dist * 55,
      label: obj.name,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ?? null;
}

export function executeAITurn(state: GameState, playerId: string): AITurnOutcome {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.isAI || player.eliminated) {
    return { humanDefenseCombat: null, summary: [] };
  }

  const summary: string[] = [];
  const prof = getDifficultyProfile(state.difficulty);
  runAITownManagement(state, player);

  const myHeroIds = state.heroes.filter((h) => h.ownerId === player.id).map((h) => h.id);

  for (const hId of myHeroIds) {
    const startHero = state.heroes.find((h) => h.id === hId);
    if (startHero) optimizeHeroArtifacts(startHero);

    let actions = 0;
    while (actions++ < prof.aiActionsPerTurn) {
      const hero = state.heroes.find((h) => h.id === hId);
      if (!hero || hero.movement < 1) break;

      const target = pickBestTargetForAIHero(state, player, hero);
      if (!target) break;

      const path = findAdventurePath(state, hero, target.x, target.y);
      if (!path || path.length === 0) break;

      const res = moveHeroAlongPath(state, hero.id, path);

      if (res.triggeredCombat) {
        const ctx = res.triggeredCombat;
        // Check if defending party belongs to the Human player!
        const humanPlayer = state.players.find((p) => !p.isAI);
        const defHero = ctx.defenderHeroId ? state.heroes.find((h) => h.id === ctx.defenderHeroId) : null;
        const defTown = ctx.defenderTownId ? state.towns.find((t) => t.id === ctx.defenderTownId) : null;
        const isHumanDefending =
          humanPlayer &&
          ((defHero && defHero.ownerId === humanPlayer.id) || (defTown && defTown.ownerId === humanPlayer.id));

        if (isHumanDefending) {
          addLog(state, `⚠️ ${hero.name} (${player.name}) is attacking ${ctx.defenderName}!`, 'warning');
          return { humanDefenseCombat: ctx, summary };
        }

        // AI vs Neutral or AI vs AI -> resolve cleanly using real tactical Auto-Combat!
        const combat = initCombat(state, ctx, false);
        runAutoCombat(state, combat, false);
        applyCombatOutcomeToGame(state, combat);
        if (combat.result?.winner === 'attacker') {
          summary.push(`${hero.name} defeated ${ctx.defenderName}.`);
        }
      }

      // If hero just entered own town, recruit any fresh units immediately
      if (hero.inTownId) {
        runAITownManagement(state, player);
      }

      if (res.movedSteps === 0) break;
    }
  }

  // Final town check if AI collected gold during moves
  runAITownManagement(state, player);

  return { humanDefenseCombat: null, summary };
}
