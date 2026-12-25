import { ARTIFACTS } from './data/artifacts';
import { UNITS } from './data/units';
import {
  addLog,
  addResources,
  addUnitToArmy,
  awardHeroXp,
  equipArtifact,
  estimateArmyStrength,
  getHeroEffectiveStats,
  getPlayerDailyIncome,
} from './helpers';
import { WEEK_FLAVORS, revealFogAround } from './mapgen';
import { LAST_STEP_GRACE_MP, PathStep } from './pathfinding';
import { applyWeeklyTownGrowth, teachTownSpellsToHero } from './town';
import { CombatContext, GameState, Hero, MapObject, ResourceType, TerrainType, Town } from './types';

function resolveCombatTerrain(state: GameState, x: number, y: number): TerrainType {
  const tile = state.tiles[y * state.width + x];
  if (
    tile &&
    (tile.terrain === 'grass' ||
      tile.terrain === 'forest' ||
      tile.terrain === 'volcanic' ||
      tile.terrain === 'cursed')
  ) {
    return tile.terrain;
  }

  // Towns and roads sit on 'road'/'dirt' tiles — infer the true surrounding biome (e.g., volcanic lava-land!)
  for (let r = 1; r <= 3; r++) {
    const counts: Partial<Record<TerrainType, number>> = {};
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
        const t = state.tiles[ny * state.width + nx].terrain;
        if (t === 'grass' || t === 'forest' || t === 'volcanic' || t === 'cursed') {
          counts[t] = (counts[t] ?? 0) + 1;
        }
      }
    }
    let best: TerrainType | null = null;
    let bestCount = 0;
    for (const [k, c] of Object.entries(counts)) {
      if ((c ?? 0) > bestCount) {
        best = k as TerrainType;
        bestCount = c ?? 0;
      }
    }
    if (best) return best;
  }

  return tile?.terrain ?? 'grass';
}

export interface MoveResult {
  movedSteps: number;
  triggeredCombat: CombatContext | null;
  enteredTownId: string | null;
  openedChest: boolean;
  openedJoinOffer?: boolean;
  message?: string;
}

function deterministicStackSympathy(seed: number, objectId: string): number {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < objectId.length; i++) {
    h = Math.imul(h ^ objectId.charCodeAt(i), 2246822519);
  }
  h = Math.imul(h ^ (h >>> 15), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function calculateNeutralJoinChance(state: GameState, hero: Hero, obj: MapObject): {
  willOffer: boolean;
  sameFaction: boolean;
} {
  if (!obj.monsterStack) return { willOffer: false, sameFaction: false };
  const u = UNITS[obj.monsterStack.unitId];
  const sameFaction = u.faction === hero.faction;
  const dipLv = hero.skills.diplomacy ?? 0;

  // Undead won't willingly join living non-Necromancer heroes without Diplomacy
  if (u.traits.includes('undead') && !sameFaction && dipLv === 0) {
    return { willOffer: false, sameFaction };
  }

  const heroStr = estimateArmyStrength(hero.army, hero);
  const monsterStr = estimateArmyStrength([obj.monsterStack]);
  const ratio = heroStr / Math.max(1, monsterStr);

  // Required strength dominance ratio (much more generous for same faction & Diplomacy!)
  const minRatio =
    dipLv === 3
      ? sameFaction ? 0.9 : 1.05
      : dipLv === 2
        ? sameFaction ? 1.05 : 1.25
        : dipLv === 1
          ? sameFaction ? 1.25 : 1.5
          : sameFaction ? 1.55 : 2.0;

  if (ratio < minRatio) return { willOffer: false, sameFaction };

  let chance = sameFaction ? 0.38 : 0.12;
  // Additional dominance scaling up to +22%
  chance += Math.min(0.22, Math.max(0, (ratio - minRatio) * 0.1));
  // Bonus if hero already commands this creature type
  if (hero.army.some((s) => s && s.unitId === u.id)) chance += 0.12;
  // Diplomacy bonus
  if (dipLv === 1) chance += 0.2;
  else if (dipLv === 2) chance += 0.35;
  else if (dipLv === 3) chance += 0.5;

  const roll = deterministicStackSympathy(state.seed, obj.id);
  return { willOffer: roll < Math.min(0.92, chance), sameFaction };
}

export function moveHeroAlongPath(
  state: GameState,
  heroId: string,
  path: PathStep[],
  allowLastStepGrace = true,
  enterOwnedTownAtEnd = true
): MoveResult {
  const hero = state.heroes.find((h) => h.id === heroId);
  if (!hero || path.length === 0) {
    return { movedSteps: 0, triggeredCombat: null, enteredTownId: null, openedChest: false };
  }
  const player = state.players.find((p) => p.id === hero.ownerId)!;

  let movedSteps = 0;
  for (let stepIdx = 0; stepIdx < path.length; stepIdx++) {
    const step = path[stepIdx];
    const isFinalStep = stepIdx === path.length - 1;
    if (hero.movement + 0.001 < step.cost) {
      // Last-step grace: hero with >= 0.5mp left can finish one final step today (spending all remaining mp)
      if (allowLastStepGrace && hero.movement >= LAST_STEP_GRACE_MP - 0.001) {
        hero.movement = 0;
      } else {
        break;
      }
    } else {
      hero.movement = Math.max(0, Number((hero.movement - step.cost).toFixed(2)));
    }

    // Detach from town if leaving
    if (hero.inTownId) {
      const oldTown = state.towns.find((t) => t.id === hero.inTownId);
      if (oldTown && oldTown.visitingHeroId === hero.id) oldTown.visitingHeroId = null;
      hero.inTownId = null;
    }

    if (step.x > hero.x) hero.facing = 'right';
    else if (step.x < hero.x) hero.facing = 'left';

    const targetTile = state.tiles[step.y * state.width + step.x];

    // Check enemy hero on destination tile BEFORE moving onto them
    const otherHero = state.heroes.find((h) => h.id !== hero.id && h.x === step.x && h.y === step.y);
    if (otherHero) {
      if (otherHero.ownerId !== hero.ownerId) {
        const defenderTown = state.towns.find((t) => t.x === step.x && t.y === step.y) ?? null;
        return {
          movedSteps,
          triggeredCombat: {
            terrain: resolveCombatTerrain(state, step.x, step.y),
            attackerHeroId: hero.id,
            defenderHeroId: otherHero.id,
            defenderTownId: defenderTown?.id ?? null,
            defenderObjectId: null,
            defenderFaction: otherHero.faction,
            defenderName: otherHero.name,
            defenderPortrait: otherHero.portrait,
            isSiege: Boolean(defenderTown && defenderTown.buildings.includes('fort')),
          },
          enteredTownId: null,
          openedChest: false,
        };
      }
      // Friendly hero: stop adjacent
      break;
    }

    // Check enemy / neutral town on tile
    if (targetTile.townId) {
      const town = state.towns.find((t) => t.id === targetTile.townId)!;
      if (town.ownerId !== hero.ownerId) {
        const hasGarrison = town.garrison.some((s) => s && s.count > 0);
        const visitingEnemy = town.visitingHeroId
          ? state.heroes.find((h) => h.id === town.visitingHeroId)
          : null;

        if (hasGarrison || visitingEnemy) {
          return {
            movedSteps,
            triggeredCombat: {
              terrain: resolveCombatTerrain(state, step.x, step.y),
              attackerHeroId: hero.id,
              defenderHeroId: visitingEnemy?.id ?? null,
              defenderTownId: town.id,
              defenderObjectId: null,
              defenderFaction: town.faction,
              defenderName: visitingEnemy ? `${visitingEnemy.name} (${town.name})` : `${town.name} Garrison`,
              defenderPortrait: visitingEnemy?.portrait ?? null,
              isSiege: town.buildings.includes('fort'),
            },
            enteredTownId: null,
            openedChest: false,
          };
        } else {
          // Undefended town captured immediately!
          hero.x = step.x;
          hero.y = step.y;
          movedSteps++;
          captureTown(state, town, hero);
          revealFogAround(state, player, hero.x, hero.y, getHeroEffectiveStats(hero).visionRadius);
          return {
            movedSteps,
            triggeredCombat: null,
            enteredTownId: player.isAI ? null : town.id,
            openedChest: false,
            message: `${hero.name} captured the undefended town of ${town.name}!`,
          };
        }
      } else {
        // Own town: pass through smoothly if mid-path; enter & open town screen only when it's the final destination!
        hero.x = step.x;
        hero.y = step.y;
        movedSteps++;
        if (!town.visitingHeroId) {
          town.visitingHeroId = hero.id;
          hero.inTownId = town.id;
        }
        const learned = teachTownSpellsToHero(town, hero);
        if (learned.length > 0 && !player.isAI) {
          addLog(state, `${hero.name} learned ${learned.join(', ')} at ${town.name}'s Mage Guild!`, 'town');
        }
        revealFogAround(state, player, hero.x, hero.y, getHeroEffectiveStats(hero).visionRadius);
        if (isFinalStep && enterOwnedTownAtEnd) {
          return {
            movedSteps,
            triggeredCombat: null,
            enteredTownId: player.isAI ? null : town.id,
            openedChest: false,
          };
        }
        continue;
      }
    }

    // Check wandering monster on tile
    if (targetTile.objectId) {
      const obj = state.objects.find((o) => o.id === targetTile.objectId && !o.consumed);
      // Guarded Vault / Dragon Vault combat!
      if (obj && obj.type === 'vault' && obj.vaultArmy && obj.vaultArmy.length > 0) {
        const leadUnit = UNITS[obj.vaultArmy[0].unitId];
        const combatContext: CombatContext = {
          terrain: resolveCombatTerrain(state, step.x, step.y),
          attackerHeroId: hero.id,
          defenderHeroId: null,
          defenderTownId: null,
          defenderObjectId: obj.id,
          defenderFaction: leadUnit?.faction ?? 'warlock',
          defenderName: obj.name,
          defenderPortrait: null,
          isSiege: false,
        };
        return {
          movedSteps,
          triggeredCombat: combatContext,
          enteredTownId: null,
          openedChest: false,
        };
      }

      // Guarded External Dwelling combat (if not yet owned by this player and guarded)
      if (obj && obj.type === 'external_dwelling' && obj.ownerId !== player.id && obj.monsterStack) {
        const u = UNITS[obj.monsterStack.unitId];
        const combatContext: CombatContext = {
          terrain: resolveCombatTerrain(state, step.x, step.y),
          attackerHeroId: hero.id,
          defenderHeroId: null,
          defenderTownId: null,
          defenderObjectId: obj.id,
          defenderFaction: u.faction,
          defenderName: `${obj.name} Guards`,
          defenderPortrait: null,
          isSiege: false,
        };
        return {
          movedSteps,
          triggeredCombat: combatContext,
          enteredTownId: null,
          openedChest: false,
        };
      }

      if (obj && obj.type === 'monster' && obj.monsterStack) {
        const u = UNITS[obj.monsterStack.unitId];
        const combatContext: CombatContext = {
          terrain: resolveCombatTerrain(state, step.x, step.y),
          attackerHeroId: hero.id,
          defenderHeroId: null,
          defenderTownId: null,
          defenderObjectId: obj.id,
          defenderFaction: u.faction,
          defenderName: `${obj.monsterStack.count} ${u.plural}`,
          defenderPortrait: null,
          isSiege: false,
        };

        const { willOffer, sameFaction } = calculateNeutralJoinChance(state, hero, obj);
        const hasRoom = hero.army.some((s) => !s || s.unitId === obj.monsterStack!.unitId);

        if (willOffer) {
          if (player.isAI) {
            if (hasRoom && addUnitToArmy(hero.army, obj.monsterStack.unitId, obj.monsterStack.count)) {
              obj.consumed = true;
              targetTile.objectId = undefined;
              hero.x = step.x;
              hero.y = step.y;
              movedSteps++;
              addLog(
                state,
                `${obj.monsterStack.count} ${u.plural} joined ${hero.name}'s army!`,
                'loot'
              );
              revealFogAround(state, player, hero.x, hero.y, getHeroEffectiveStats(hero).visionRadius);
              continue;
            }
          } else {
            state.pendingJoinOffer = {
              heroId: hero.id,
              objectId: obj.id,
              unitId: obj.monsterStack.unitId,
              count: obj.monsterStack.count,
              sameFaction,
              hasRoom,
              combatContext,
            };
            return {
              movedSteps,
              triggeredCombat: null,
              enteredTownId: null,
              openedChest: false,
              openedJoinOffer: true,
            };
          }
        }

        return {
          movedSteps,
          triggeredCombat: combatContext,
          enteredTownId: null,
          openedChest: false,
        };
      }
    }

    // Move onto the tile
    hero.x = step.x;
    hero.y = step.y;
    movedSteps++;
    revealFogAround(state, player, hero.x, hero.y, getHeroEffectiveStats(hero).visionRadius);

    // Interact with non-monster map objects on tile
    if (targetTile.objectId) {
      const obj = state.objects.find((o) => o.id === targetTile.objectId && !o.consumed);
      if (obj) {
        const res = interactWithMapObject(state, hero, obj);
        if (res.openedChest) {
          return { movedSteps, triggeredCombat: null, enteredTownId: null, openedChest: true };
        }
      }
    }
  }

  return { movedSteps, triggeredCombat: null, enteredTownId: null, openedChest: false };
}

function interactWithMapObject(
  state: GameState,
  hero: Hero,
  obj: MapObject
): { openedChest: boolean } {
  const player = state.players.find((p) => p.id === hero.ownerId)!;
  const tile = state.tiles[obj.y * state.width + obj.x];

  switch (obj.type) {
    case 'mine': {
      if (obj.ownerId !== player.id) {
        obj.ownerId = player.id;
        const rate = obj.mineResource === 'gold' ? '1,000 Gold' : obj.mineResource === 'wood' || obj.mineResource === 'ore' ? `2 ${obj.mineResource}` : `1 ${obj.mineResource}`;
        addLog(state, `${hero.name} flagged the ${obj.name} (+${rate}/day)!`, 'loot');
      }
      break;
    }
    case 'resource_pile': {
      if (obj.resourceType && obj.resourceAmount) {
        addResources(player.resources, { [obj.resourceType]: obj.resourceAmount });
        addLog(state, `${hero.name} collected ${obj.resourceAmount} ${obj.resourceType}.`, 'loot');
      }
      obj.consumed = true;
      tile.objectId = undefined;
      break;
    }
    case 'campfire': {
      const g = obj.goldAmount ?? 500;
      const rType = obj.resourceType ?? 'wood';
      const rAmt = obj.resourceAmount ?? 4;
      addResources(player.resources, { gold: g, [rType]: rAmt });
      addLog(state, `${hero.name} searched a Campfire: +${g} Gold & +${rAmt} ${rType}!`, 'loot');
      obj.consumed = true;
      tile.objectId = undefined;
      break;
    }
    case 'treasure_chest': {
      const gold = obj.chestGold ?? 1000;
      const xp = obj.chestXp ?? 650;
      if (player.isAI) {
        // AI prefers XP early, Gold if low on gold
        if (player.resources.gold < 2500) {
          addResources(player.resources, { gold });
        } else {
          awardHeroXp(hero, xp, true);
        }
        obj.consumed = true;
        tile.objectId = undefined;
      } else {
        state.pendingChest = { heroId: hero.id, objectId: obj.id, gold, xp };
        return { openedChest: true };
      }
      break;
    }
    case 'watchtower': {
      if (!obj.visitedByPlayerIds) obj.visitedByPlayerIds = [];
      if (!obj.visitedByPlayerIds.includes(player.id)) {
        obj.visitedByPlayerIds.push(player.id);
        revealFogAround(state, player, obj.x, obj.y, 12);
        addLog(state, `🔭 ${hero.name} ascended the Watchtower and revealed a vast expanse of the realm!`, 'info');
      }
      break;
    }
    case 'external_dwelling': {
      const du = obj.dwellingUnitId ? UNITS[obj.dwellingUnitId] : null;
      if (obj.ownerId !== player.id) {
        obj.ownerId = player.id;
        if (du && (obj.availableCount ?? 0) <= 0) obj.availableCount = du.growth;
        addLog(state, `🚩 ${hero.name} flagged ${obj.name}!`, 'loot');
      }
      if (!player.isAI && (obj.availableCount ?? 0) > 0) {
        state.pendingDwelling = { heroId: hero.id, objectId: obj.id };
        return { openedChest: true }; // pause hero movement to open recruit modal
      }
      break;
    }
    case 'artifact': {
      if (obj.artifactId && ARTIFACTS[obj.artifactId]) {
        const art = ARTIFACTS[obj.artifactId];
        hero.backpack.push(art.id);
        // Auto-equip if slot is empty!
        if (!hero.artifacts[art.slot]) {
          equipArtifact(hero, art.id);
        }
        addLog(state, `${hero.name} discovered ${art.name} (${art.description})!`, 'loot');
      }
      obj.consumed = true;
      tile.objectId = undefined;
      break;
    }
    case 'windmill': {
      if (!obj.visitedThisWeek) {
        obj.visitedThisWeek = true;
        const pool: ResourceType[] = ['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'];
        const chosen = pool[Math.floor(Math.random() * pool.length)];
        const amt = chosen === 'wood' || chosen === 'ore' ? 5 : 3;
        addResources(player.resources, { [chosen]: amt });
        addLog(state, `Windmill gifted ${hero.name} +${amt} ${chosen}!`, 'loot');
      } else if (!player.isAI) {
        addLog(state, `The Windmill has already been visited this week.`, 'info');
      }
      break;
    }
    case 'magic_well': {
      const eff = getHeroEffectiveStats(hero);
      hero.maxMana = eff.maxMana;
      hero.mana = eff.maxMana;
      addLog(state, `${hero.name} drank from the Magic Well — Mana fully restored (${hero.mana})!`, 'info');
      break;
    }
    case 'stat_shrine': {
      if (!hero.visitedObjects.includes(obj.id) && obj.statBonus) {
        hero.visitedObjects.push(obj.id);
        hero[obj.statBonus] += 1;
        const eff = getHeroEffectiveStats(hero);
        hero.maxMana = eff.maxMana;
        addLog(state, `${hero.name} visited ${obj.name}!`, 'loot');
      } else if (!player.isAI) {
        addLog(state, `${hero.name} has already visited ${obj.name}.`, 'info');
      }
      break;
    }
    case 'fountain_luck': {
      if (hero.tempLuckBonus < 1) {
        hero.tempLuckBonus = 1;
        addLog(state, `${hero.name} was blessed by the Fountain of Fortune (+1 Luck until next battle)!`, 'loot');
      }
      break;
    }
  }
  return { openedChest: false };
}

export function resolveTreasureChest(state: GameState, choice: 'gold' | 'xp'): void {
  const pending = state.pendingChest;
  if (!pending) return;
  const hero = state.heroes.find((h) => h.id === pending.heroId);
  const obj = state.objects.find((o) => o.id === pending.objectId);
  state.pendingChest = null;

  if (!hero || !obj) return;
  const player = state.players.find((p) => p.id === hero.ownerId)!;
  obj.consumed = true;
  state.tiles[obj.y * state.width + obj.x].objectId = undefined;

  if (choice === 'gold') {
    addResources(player.resources, { gold: pending.gold });
    addLog(state, `${hero.name} claimed ${pending.gold.toLocaleString()} Gold from the Treasure Chest!`, 'loot');
  } else {
    awardHeroXp(hero, pending.xp, false);
    addLog(state, `${hero.name} distributed the treasure to peasants for +${pending.xp.toLocaleString()} XP!`, 'loot');
  }
}

export function resolveJoinOffer(state: GameState, accept: boolean): CombatContext | null {
  const offer = state.pendingJoinOffer;
  if (!offer) return null;
  state.pendingJoinOffer = null;

  const hero = state.heroes.find((h) => h.id === offer.heroId);
  const obj = state.objects.find((o) => o.id === offer.objectId);
  if (!hero || !obj) return null;
  const player = state.players.find((p) => p.id === hero.ownerId)!;
  const u = UNITS[offer.unitId];

  if (accept && addUnitToArmy(hero.army, offer.unitId, offer.count)) {
    obj.consumed = true;
    state.tiles[obj.y * state.width + obj.x].objectId = undefined;
    hero.x = obj.x;
    hero.y = obj.y;
    const eff = getHeroEffectiveStats(hero);
    hero.maxMovement = eff.maxMovement;
    revealFogAround(state, player, hero.x, hero.y, eff.visionRadius);
    addLog(
      state,
      `${offer.count} ${u.plural} ${offer.sameFaction ? 'rallied to their fellow lord' : 'joined'} ${hero.name}'s army!`,
      'loot'
    );
    return null;
  }

  // Player declined (or army slots were full) -> battle begins!
  return offer.combatContext;
}

export function captureTown(state: GameState, town: Town, hero: Hero): void {
  const prevOwner = town.ownerId;
  town.ownerId = hero.ownerId;
  town.visitingHeroId = hero.id;
  hero.inTownId = town.id;
  town.garrison = [null, null, null, null, null, null, null];
  teachTownSpellsToHero(town, hero);

  const player = state.players.find((p) => p.id === hero.ownerId)!;
  revealFogAround(state, player, town.x, town.y, 6);

  if (prevOwner) {
    const loser = state.players.find((p) => p.id === prevOwner);
    addLog(state, `${hero.name} conquered ${town.name} from ${loser?.name ?? 'the enemy'}!`, 'combat');
  } else {
    addLog(state, `${hero.name} claimed the neutral town of ${town.name}!`, 'town');
  }
  checkVictoryAndElimination(state);
}

export function castTownPortal(state: GameState, heroId: string, townId: string): boolean {
  const hero = state.heroes.find((h) => h.id === heroId);
  const town = state.towns.find((t) => t.id === townId);
  if (!hero || !town) return false;
  if (town.ownerId !== hero.ownerId) return false;
  if (!hero.spells.includes('town_portal') || hero.mana < 16) return false;
  if (town.visitingHeroId && town.visitingHeroId !== hero.id) return false;

  if (hero.inTownId) {
    const oldTown = state.towns.find((t) => t.id === hero.inTownId);
    if (oldTown && oldTown.visitingHeroId === hero.id) oldTown.visitingHeroId = null;
  }

  hero.mana -= 16;
  hero.movement = Math.max(0, hero.movement - 4);
  hero.x = town.x;
  hero.y = town.y;
  hero.inTownId = town.id;
  hero.plannedTarget = null;
  town.visitingHeroId = hero.id;
  teachTownSpellsToHero(town, hero);
  addLog(state, `${hero.name} cast Town Portal and warped to ${town.name}!`, 'info');
  return true;
}

export function checkVictoryAndElimination(state: GameState): void {
  for (const p of state.players) {
    if (p.eliminated) continue;
    const ownsTown = state.towns.some((t) => t.ownerId === p.id);
    const ownsHero = state.heroes.some((h) => h.ownerId === p.id);
    if (!ownsTown && (!ownsHero || p.daysWithoutTown >= 7)) {
      p.eliminated = true;
      // Remove any stray heroes of eliminated player
      state.heroes = state.heroes.filter((h) => h.ownerId !== p.id);
      addLog(state, `${p.name} has been vanquished from the realm!`, 'warning');
    }
  }

  const alive = state.players.filter((p) => !p.eliminated);
  if (alive.length === 1) {
    state.winnerPlayerId = alive[0].id;
    addLog(state, `🏆 ${alive[0].name} reigns supreme over Hires Of Medium Might!`, 'combat');
  } else {
    // End the match immediately if the human player has been eliminated (don't spectate AI vs AI!)
    const human = state.players.find((p) => !p.isAI);
    if (human && human.eliminated && !state.winnerPlayerId) {
      state.winnerPlayerId = alive[0]?.id ?? 'eliminated';
    }
  }
}

export function applyWeeklyRoamingArmyGrowth(state: GameState): number {
  let grownCount = 0;

  for (const obj of state.objects) {
    if (obj.consumed || !obj.monsterStack || obj.monsterStack.count <= 0) continue;
    const isRoamingOrUnflaggedGuard =
      obj.type === 'monster' || (obj.type === 'external_dwelling' && !obj.ownerId);
    if (!isRoamingOrUnflaggedGuard) continue;

    const u = UNITS[obj.monsterStack.unitId];
    if (!u) continue;

    // Difficulty-independent brisk weekly neutral growth (~35% compounding + 75% native dwelling growth, min +1/wk),
    // so roaming armies surge rapidly across quantity brackets and remain formidable into the mid and late game!
    const rawGain = obj.monsterStack.count * 0.35 + u.growth * 0.75;
    const gain = Math.max(1, Math.round(rawGain));
    const nextCount = Math.min(999, obj.monsterStack.count + gain);
    if (nextCount > obj.monsterStack.count) {
      obj.monsterStack.count = nextCount;
      grownCount++;
    }
  }
  return grownCount;
}

export function advanceTurnToNextPlayer(state: GameState): { newDay: boolean; newWeek: boolean } {
  let newDay = false;
  let newWeek = false;

  let nextIdx = state.currentPlayerIndex;
  let loops = 0;
  do {
    nextIdx = (nextIdx + 1) % state.players.length;
    if (nextIdx === 0) {
      newDay = true;
      state.totalDays += 1;
      state.day += 1;
      if (state.day > 7) {
        state.day = 1;
        state.week += 1;
        newWeek = true;
        if (state.week > 4) {
          state.week = 1;
          state.month += 1;
        }
        state.weekFlavor = WEEK_FLAVORS[(state.week + state.month * 4 - 2) % WEEK_FLAVORS.length];
        applyWeeklyTownGrowth(state);
        const grownStacks = applyWeeklyRoamingArmyGrowth(state);
        for (const obj of state.objects) {
          if (obj.type === 'windmill') obj.visitedThisWeek = false;
        }
        addLog(state, `📅 Month ${state.month}, Week ${state.week}: ${state.weekFlavor}`, 'town');
        if (grownStacks > 0) {
          addLog(state, `🐾 Roaming armies across the realm have grown in number.`, 'info');
        }
      }
    }
    loops++;
  } while (state.players[nextIdx].eliminated && loops <= state.players.length);

  state.currentPlayerIndex = nextIdx;
  const activePlayer = state.players[nextIdx];

  // Apply daily upkeep for activePlayer at start of their turn
  const income = getPlayerDailyIncome(state, activePlayer.id);
  addResources(activePlayer.resources, income);

  const ownsTown = state.towns.some((t) => t.ownerId === activePlayer.id);
  if (!ownsTown) activePlayer.daysWithoutTown += 1;
  else activePlayer.daysWithoutTown = 0;

  for (const t of state.towns) {
    if (t.ownerId === activePlayer.id) t.builtToday = false;
  }

  for (const h of state.heroes) {
    if (h.ownerId !== activePlayer.id) continue;
    const eff = getHeroEffectiveStats(h);
    h.maxMovement = eff.maxMovement;
    h.movement = eff.maxMovement;
    h.maxMana = eff.maxMana;
    // Regenerate 2 mana/day (or full if in town with Mage Guild)
    if (h.inTownId) {
      const t = state.towns.find((tw) => tw.id === h.inTownId);
      if (t && t.buildings.includes('mage_guild_1')) {
        h.mana = h.maxMana;
      } else {
        h.mana = Math.min(h.maxMana, h.mana + 3);
      }
    } else {
      h.mana = Math.min(h.maxMana, h.mana + 2);
    }
  }

  checkVictoryAndElimination(state);

  // Ensure human player has valid selection
  if (!activePlayer.isAI) {
    if (!state.heroes.some((h) => h.id === state.selectedHeroId && h.ownerId === activePlayer.id)) {
      state.selectedHeroId = state.heroes.find((h) => h.ownerId === activePlayer.id)?.id ?? null;
    }
    if (!state.towns.some((t) => t.id === state.selectedTownId && t.ownerId === activePlayer.id)) {
      state.selectedTownId = state.towns.find((t) => t.ownerId === activePlayer.id)?.id ?? null;
    }
  }

  return { newDay, newWeek };
}
