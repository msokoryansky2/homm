import { FACTIONS, getTownBuildings } from './data/factions';
import { SPELLS } from './data/spells';
import {
  FACTION_UNITS,
  getDwellingUnitId,
  getDwellingUpgradeInfo,
  getMaxDwellingUpgradeLevel,
  getUnitUpgradeChain,
  getUnitUpgradeCost,
  UNITS,
} from './data/units';
import {
  addLog,
  addResources,
  addUnitToArmy,
  canAfford,
  getHeroEffectiveStats,
  spendResources,
} from './helpers';
import { getDifficultyProfile } from './difficulty';
import { createHeroFromTemplate, revealFogAround } from './mapgen';
import { BuildingId, GameState, Hero, Player, ResourceType, Town, UnitStack } from './types';

export function getTownGrowthMultiplier(town: Town): number {
  if (town.buildings.includes('castle')) return 2.0;
  if (town.buildings.includes('citadel')) return 1.5;
  return 1.0;
}

export function getFortLevel(town: Town): 0 | 1 | 2 | 3 {
  if (town.buildings.includes('castle')) return 3;
  if (town.buildings.includes('citadel')) return 2;
  if (town.buildings.includes('fort')) return 1;
  return 0;
}

export function getTownDwellingLevel(town: Town, tier: 1 | 2 | 3 | 4 | 5 | 6): number {
  return town.dwellingUpgrades?.[tier] ?? 0;
}

/** True when every building AND every creature dwelling upgrade in this town is complete */
export function isTownMaxedOut(town: Town): boolean {
  const defs = getTownBuildings(town.faction);
  for (const bId of Object.keys(defs) as BuildingId[]) {
    if (!town.buildings.includes(bId)) return false;
  }
  for (const tier of [1, 2, 3, 4, 5, 6] as const) {
    if (getTownDwellingLevel(town, tier) < getMaxDwellingUpgradeLevel(town.faction, tier)) {
      return false;
    }
  }
  return true;
}

export function getTownActiveUnitId(town: Town, tier: 1 | 2 | 3 | 4 | 5 | 6): string {
  return getDwellingUnitId(town.faction, tier, getTownDwellingLevel(town, tier));
}

export function canUpgradeTownDwelling(
  state: GameState,
  town: Town,
  tier: 1 | 2 | 3 | 4 | 5 | 6
): { ok: boolean; reason?: string; info?: ReturnType<typeof getDwellingUpgradeInfo> } {
  const dwId = `dwelling_${tier}` as BuildingId;
  if (!town.buildings.includes(dwId)) return { ok: false, reason: 'Build base dwelling first.' };
  const curLv = getTownDwellingLevel(town, tier);
  const maxLv = getMaxDwellingUpgradeLevel(town.faction, tier);
  if (curLv >= maxLv) return { ok: false, reason: 'Fully upgraded.' };
  const info = getDwellingUpgradeInfo(town.faction, tier, curLv + 1);
  if (!info) return { ok: false, reason: 'No upgrade available.' };
  const player = state.players.find((p) => p.id === town.ownerId);
  if (!player) return { ok: false, reason: 'No owner.' };
  if (!canAfford(player.resources, info.cost)) return { ok: false, reason: 'Insufficient resources.', info };
  if (town.builtToday) return { ok: false, info };
  return { ok: true, info };
}

export function upgradeTownDwelling(
  state: GameState,
  townId: string,
  tier: 1 | 2 | 3 | 4 | 5 | 6
): boolean {
  const town = state.towns.find((t) => t.id === townId);
  if (!town) return false;
  const check = canUpgradeTownDwelling(state, town, tier);
  if (!check.ok || !check.info) return false;

  const player = state.players.find((p) => p.id === town.ownerId)!;
  const oldUnitId = getTownActiveUnitId(town, tier);
  spendResources(player.resources, check.info.cost);

  if (!town.dwellingUpgrades) town.dwellingUpgrades = {};
  town.dwellingUpgrades[tier] = check.info.nextLevel;
  town.builtToday = true;

  // Promote any unrecruited creatures waiting in this dwelling to the upgraded unit
  const waiting = town.availableUnits[oldUnitId] ?? 0;
  if (waiting > 0) {
    town.availableUnits[oldUnitId] = 0;
    town.availableUnits[check.info.unitId] = (town.availableUnits[check.info.unitId] ?? 0) + waiting;
  }

  addLog(state, `${town.name} upgraded to ${check.info.name} (${UNITS[check.info.unitId].plural})!`, 'town');
  return true;
}

/** Returns the upgraded unit ID a stack can promote to inside this town, or null if not possible */
export function getStackUpgradeTargetInTown(town: Town, unitId: string): string | null {
  const u = UNITS[unitId];
  if (!u || u.faction !== town.faction) return null;
  const dwId = `dwelling_${u.tier}` as BuildingId;
  if (!town.buildings.includes(dwId)) return null;
  const townLv = getTownDwellingLevel(town, u.tier);
  const unitLv = u.upgradeLevel ?? 0;
  if (townLv <= unitLv) return null;
  const chain = getUnitUpgradeChain(unitId);
  const target = chain[Math.min(chain.length - 1, townLv)];
  return target && target.id !== unitId ? target.id : null;
}

/** Promotes a unit stack in a town's garrison or visiting hero army to the town's upgraded tier creature! */
export function upgradeStackInTown(
  state: GameState,
  townId: string,
  kind: 'garrison' | 'visiting',
  slotIdx: number
): boolean {
  const town = state.towns.find((t) => t.id === townId);
  if (!town || !town.ownerId) return false;
  const player = state.players.find((p) => p.id === town.ownerId);
  if (!player) return false;

  const visitingHero =
    (town.visitingHeroId ? state.heroes.find((h) => h.id === town.visitingHeroId) : null) ??
    state.heroes.find((h) => h.ownerId === town.ownerId && h.x === town.x && h.y === town.y) ??
    null;
  const army = kind === 'visiting' ? visitingHero?.army : town.garrison;
  if (!army) return false;

  const stack = army[slotIdx];
  if (!stack || stack.count <= 0) return false;

  const targetUnitId = getStackUpgradeTargetInTown(town, stack.unitId);
  if (!targetUnitId) return false;

  const cost = getUnitUpgradeCost(stack.unitId, targetUnitId, stack.count);
  if (!canAfford(player.resources, cost)) return false;

  spendResources(player.resources, cost);

  // Merge into an existing upgraded stack if present, otherwise promote in-place!
  const existingIdx = army.findIndex((s, i) => i !== slotIdx && s && s.unitId === targetUnitId);
  if (existingIdx >= 0) {
    army[existingIdx] = { unitId: targetUnitId, count: army[existingIdx]!.count + stack.count };
    army[slotIdx] = null;
  } else {
    army[slotIdx] = { unitId: targetUnitId, count: stack.count };
  }

  if (kind === 'visiting' && visitingHero) {
    visitingHero.maxMovement = getHeroEffectiveStats(visitingHero).maxMovement;
  }
  return true;
}

export function canBuildInTown(
  state: GameState,
  town: Town,
  buildingId: BuildingId
): { ok: boolean; reason?: string } {
  if (town.buildings.includes(buildingId)) return { ok: false, reason: 'Already constructed.' };
  const player = state.players.find((p) => p.id === town.ownerId);
  if (!player) return { ok: false, reason: 'No owner.' };

  const defs = getTownBuildings(town.faction);
  const def = defs[buildingId];
  for (const req of def.requires) {
    if (!town.buildings.includes(req)) {
      return { ok: false, reason: `Requires ${defs[req].name}.` };
    }
  }
  if (!canAfford(player.resources, def.cost)) {
    return { ok: false, reason: 'Insufficient resources.' };
  }
  if (town.builtToday) return { ok: false };
  return { ok: true };
}

/**
 * Returns the build-indicator dot state for a town:
 * - 'green': town has its daily build slot and can currently construct at least one building or dwelling upgrade
 * - 'red': town is not maxed and has its daily build slot, but cannot build anything right now (resources/prereqs)
 * - null: town is maxed out OR has already built today
 */
export function getTownBuildDotStatus(state: GameState, town: Town): 'green' | 'red' | null {
  if (isTownMaxedOut(town) || town.builtToday) return null;
  const defs = getTownBuildings(town.faction);
  for (const bId of Object.keys(defs) as BuildingId[]) {
    if (canBuildInTown(state, town, bId).ok) return 'green';
  }
  for (const tier of [1, 2, 3, 4, 5, 6] as const) {
    if (canUpgradeTownDwelling(state, town, tier).ok) return 'green';
  }
  return 'red';
}

export function buildInTown(state: GameState, townId: string, buildingId: BuildingId): boolean {
  const town = state.towns.find((t) => t.id === townId);
  if (!town) return false;
  const check = canBuildInTown(state, town, buildingId);
  if (!check.ok) return false;

  const player = state.players.find((p) => p.id === town.ownerId)!;
  const defs = getTownBuildings(town.faction);
  const def = defs[buildingId];

  spendResources(player.resources, def.cost);
  town.buildings.push(buildingId);
  town.builtToday = true;

  // If creature dwelling, immediately populate its weekly growth!
  if (def.dwellingTier) {
    const unitId = getTownActiveUnitId(town, def.dwellingTier);
    const u = UNITS[unitId];
    const mult = getTownGrowthMultiplier(town);
    town.availableUnits[unitId] = (town.availableUnits[unitId] ?? 0) + Math.round(u.growth * mult);
  }

  // If Mage Guild built and hero is visiting, teach spells right away
  if (buildingId.startsWith('mage_guild_') && town.visitingHeroId) {
    const hero = state.heroes.find((h) => h.id === town.visitingHeroId);
    if (hero) teachTownSpellsToHero(town, hero);
  }

  addLog(state, `${town.name} constructed ${def.name}.`, 'town');
  return true;
}

export function teachTownSpellsToHero(town: Town, hero: Hero): string[] {
  const maxGuildLv = town.buildings.includes('mage_guild_3')
    ? 3
    : town.buildings.includes('mage_guild_2')
      ? 2
      : town.buildings.includes('mage_guild_1')
        ? 1
        : 0;
  if (maxGuildLv === 0) return [];

  const eff = getHeroEffectiveStats(hero);
  hero.maxMana = eff.maxMana;
  hero.mana = Math.max(hero.mana, eff.maxMana);

  const wisdom = hero.skills.wisdom ?? 0;
  const heroCanLearnLv = wisdom >= 2 ? 3 : wisdom === 1 ? 2 : 1;
  const allowedLv = Math.min(maxGuildLv, heroCanLearnLv);

  const learned: string[] = [];
  for (const sid of town.mageGuildSpells) {
    const sdef = SPELLS[sid];
    if (sdef && sdef.level <= allowedLv && !hero.spells.includes(sid)) {
      hero.spells.push(sid);
      learned.push(sdef.name);
    }
  }
  return learned;
}

export function recruitCreature(
  state: GameState,
  townId: string,
  unitId: string,
  count: number,
  target: 'visiting' | 'garrison' = 'visiting'
): boolean {
  const town = state.towns.find((t) => t.id === townId);
  if (!town || !town.ownerId) return false;
  const player = state.players.find((p) => p.id === town.ownerId);
  if (!player) return false;

  const avail = town.availableUnits[unitId] ?? 0;
  const actualCount = Math.min(count, avail);
  if (actualCount <= 0) return false;

  const u = UNITS[unitId];
  if (!u) return false;

  const totalCost: Partial<Record<ResourceType, number>> = {};
  for (const [k, v] of Object.entries(u.cost)) {
    totalCost[k as ResourceType] = (v ?? 0) * actualCount;
  }
  if (!canAfford(player.resources, totalCost)) return false;

  // Choose destination army
  const visitingHero = town.visitingHeroId
    ? state.heroes.find((h) => h.id === town.visitingHeroId)
    : null;
  const destArmy = target === 'visiting' && visitingHero ? visitingHero.army : town.garrison;

  // Check if army has room (same unit or empty slot)
  const hasSlot = destArmy.some((s) => !s || s.unitId === unitId);
  if (!hasSlot) return false;

  spendResources(player.resources, totalCost);
  town.availableUnits[unitId] = avail - actualCount;
  addUnitToArmy(destArmy, unitId, actualCount);

  if (visitingHero) {
    const eff = getHeroEffectiveStats(visitingHero);
    visitingHero.maxMovement = eff.maxMovement;
  }
  return true;
}

export const MAX_HEROES_PER_PLAYER = 8;

export function hireTavernHero(state: GameState, townId: string, templateId: string): Hero | null {
  const town = state.towns.find((t) => t.id === townId);
  if (!town || !town.ownerId) return null;
  if (!town.buildings.includes('tavern')) return null;
  if (town.visitingHeroId) return null; // town entrance occupied

  const player = state.players.find((p) => p.id === town.ownerId)!;
  const cost = { gold: 2500 };
  if (!canAfford(player.resources, cost)) return null;

  // Up to 8 active heroes per player
  const ownedHeroes = state.heroes.filter((h) => h.ownerId === player.id);
  if (ownedHeroes.length >= MAX_HEROES_PER_PLAYER) return null;

  spendResources(player.resources, cost);

  // Check if re-hiring a retreated veteran hero (preserves XP, level, skills, spells & artifacts!)
  const retreatedIdx = (player.retreatedHeroes ?? []).findIndex((rh) => rh.id === templateId || rh.templateId === templateId);
  if (retreatedIdx >= 0 && player.retreatedHeroes) {
    const [veteran] = player.retreatedHeroes.splice(retreatedIdx, 1);
    veteran.x = town.x;
    veteran.y = town.y;
    veteran.inTownId = town.id;
    const eff = getHeroEffectiveStats(veteran);
    veteran.maxMovement = eff.maxMovement;
    veteran.movement = eff.maxMovement;
    veteran.maxMana = eff.maxMana;
    veteran.mana = Math.max(veteran.mana, eff.maxMana);
    // Give a small Tier-1 escort if army was emptied on Retreat
    if (!veteran.army.some((s) => s && s.count > 0)) {
      const t1 = FACTION_UNITS[town.faction][0];
      veteran.army[0] = { unitId: t1, count: Math.max(5, Math.round(UNITS[t1].growth * 0.5)) };
    }
    town.visitingHeroId = veteran.id;
    state.heroes.push(veteran);
    teachTownSpellsToHero(town, veteran);
    revealFogAround(state, player, veteran.x, veteran.y, eff.visionRadius);
    addLog(state, `${veteran.name} (Lv.${veteran.level}) rejoined your banner at ${town.name}!`, 'town');
    return veteran;
  }

  const newId = `hero_${player.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  // Allow hiring from any faction if own templates exhausted
  let heroFaction = town.faction;
  if (!FACTIONS[heroFaction].heroTemplates.some((t) => t.id === templateId)) {
    for (const f of Object.values(FACTIONS)) {
      if (f.heroTemplates.some((t) => t.id === templateId)) {
        heroFaction = f.id;
        break;
      }
    }
  }

  const hero = createHeroFromTemplate(newId, heroFaction, templateId, player.id, town.x, town.y, false);
  if (player.isAI) {
    const statBonus = getDifficultyProfile(state.difficulty).aiHeroStatBonus;
    if (statBonus > 0) {
      hero.attack += statBonus;
      hero.defense += statBonus;
      hero.spellPower += statBonus;
      hero.knowledge += statBonus;
      const eff = getHeroEffectiveStats(hero);
      hero.maxMana = eff.maxMana;
      hero.mana = eff.maxMana;
    }
  }
  hero.inTownId = town.id;
  town.visitingHeroId = hero.id;
  state.heroes.push(hero);

  player.tavernHeroPool = player.tavernHeroPool.filter((id) => id !== templateId);
  teachTownSpellsToHero(town, hero);
  revealFogAround(state, player, hero.x, hero.y, getHeroEffectiveStats(hero).visionRadius);
  addLog(state, `${hero.name} was hired at ${town.name}'s Tavern!`, 'town');
  return hero;
}

const MARKET_GOLD_VALUE: Record<ResourceType, number> = {
  gold: 1,
  wood: 125,
  ore: 125,
  mercury: 250,
  sulfur: 250,
  crystal: 250,
  gems: 250,
};

export interface MarketUnitRate {
  sellPerStep: number;
  buyPerStep: number;
  rateLabel: string;
}

export function getPlayerMarketplaceCount(state: GameState, playerId: string): number {
  return state.towns.filter((t) => t.ownerId === playerId && t.buildings.includes('marketplace')).length;
}

export function getMarketUnitRate(
  state: GameState,
  player: Player,
  sell: ResourceType,
  buy: ResourceType
): MarketUnitRate {
  if (sell === buy) return { sellPerStep: 1, buyPerStep: 1, rateLabel: '1 : 1' };
  const mkts = Math.max(1, Math.min(6, getPlayerMarketplaceCount(state, player.id)));
  const idx = mkts - 1;

  if (sell === 'gold') {
    const buyMults = [2.4, 2.1, 1.85, 1.65, 1.5, 1.4];
    const sellPerStep = Math.max(25, Math.round((MARKET_GOLD_VALUE[buy] * buyMults[idx]) / 5) * 5);
    return { sellPerStep, buyPerStep: 1, rateLabel: `${sellPerStep.toLocaleString()}g : 1` };
  }

  if (buy === 'gold') {
    const sellMults = [0.6, 0.68, 0.76, 0.84, 0.92, 1.0];
    const buyPerStep = Math.max(25, Math.round((MARKET_GOLD_VALUE[sell] * sellMults[idx]) / 5) * 5);
    return { sellPerStep: 1, buyPerStep, rateLabel: `1 : ${buyPerStep.toLocaleString()}g` };
  }

  const r2rMults = [3.0, 2.6, 2.25, 2.0, 1.75, 1.5];
  const rawRatio = (MARKET_GOLD_VALUE[buy] / MARKET_GOLD_VALUE[sell]) * r2rMults[idx];
  const sellPerStep =
    MARKET_GOLD_VALUE[buy] >= MARKET_GOLD_VALUE[sell]
      ? Math.max(2, Math.round(rawRatio))
      : Math.max(1, Math.ceil(rawRatio));
  return { sellPerStep, buyPerStep: 1, rateLabel: `${sellPerStep} : 1` };
}

export function getMarketTradeCost(
  state: GameState,
  player: Player,
  sell: ResourceType,
  buy: ResourceType,
  buyAmount: number
): number {
  if (sell === buy || buyAmount <= 0) return Infinity;
  const rate = getMarketUnitRate(state, player, sell, buy);
  const steps = Math.max(1, Math.ceil(buyAmount / rate.buyPerStep));
  return steps * rate.sellPerStep;
}

export function tradeMarketplace(
  state: GameState,
  player: Player,
  sell: ResourceType,
  buy: ResourceType,
  buyAmount: number
): boolean {
  if (sell === buy || buyAmount <= 0) return false;
  const sellNeeded = getMarketTradeCost(state, player, sell, buy, buyAmount);

  if (player.resources[sell] < sellNeeded) return false;
  spendResources(player.resources, { [sell]: sellNeeded });
  addResources(player.resources, { [buy]: buyAmount });
  return true;
}

export function swapArmySlots(
  armyA: (UnitStack | null)[],
  idxA: number,
  armyB: (UnitStack | null)[],
  idxB: number,
  preventEmptyA = false,
  preventEmptyB = false
): boolean {
  if (armyA === armyB && idxA === idxB) return false;
  const a = armyA[idxA];
  const b = armyB[idxB];
  if (!a && !b) return false;

  const nonEmptyCount = (arr: (UnitStack | null)[]) => arr.filter((s) => s && s.count > 0).length;

  // Same unit -> merge A into B!
  if (a && b && a.unitId === b.unitId) {
    if (preventEmptyA && armyA !== armyB && nonEmptyCount(armyA) <= 1) {
      return false;
    }
    armyB[idxB] = { unitId: b.unitId, count: a.count + b.count };
    armyA[idxA] = null;
    return true;
  }

  // Prevent emptying a hero's very last stack when moving to an empty garrison slot
  if (armyA !== armyB) {
    if (preventEmptyA && a && !b && nonEmptyCount(armyA) <= 1) return false;
    if (preventEmptyB && b && !a && nonEmptyCount(armyB) <= 1) return false;
  }

  armyA[idxA] = b;
  armyB[idxB] = a;
  return true;
}

export function transferStackToArmy(
  srcArmy: (UnitStack | null)[],
  srcIdx: number,
  dstArmy: (UnitStack | null)[],
  preventEmptySrc = false
): boolean {
  const stack = srcArmy[srcIdx];
  if (!stack || stack.count <= 0) return false;
  if (preventEmptySrc && srcArmy.filter((s) => s && s.count > 0).length <= 1) return false;

  // First try merging into an existing matching stack in dstArmy
  const matchIdx = dstArmy.findIndex((s) => s && s.unitId === stack.unitId);
  if (matchIdx >= 0) {
    dstArmy[matchIdx] = { unitId: stack.unitId, count: dstArmy[matchIdx]!.count + stack.count };
    srcArmy[srcIdx] = null;
    return true;
  }
  // Otherwise place in first empty slot
  const emptyIdx = dstArmy.findIndex((s) => !s);
  if (emptyIdx >= 0) {
    dstArmy[emptyIdx] = { ...stack };
    srcArmy[srcIdx] = null;
    return true;
  }
  return false;
}

export function transferAllGarrisonToHero(town: Town, hero: Hero): boolean {
  let movedAny = false;
  for (let i = 0; i < town.garrison.length; i++) {
    if (town.garrison[i]) {
      if (transferStackToArmy(town.garrison, i, hero.army, false)) {
        movedAny = true;
      }
    }
  }
  if (movedAny) {
    const eff = getHeroEffectiveStats(hero);
    hero.maxMovement = eff.maxMovement;
  }
  return movedAny;
}

export function splitArmyStack(
  army: (UnitStack | null)[],
  slotIndex: number,
  mode: 'half' | 'one' = 'half'
): boolean {
  const stack = army[slotIndex];
  if (!stack || stack.count < 2) return false;
  const emptyIdx = army.findIndex((s) => !s);
  if (emptyIdx === -1) return false;
  const take = mode === 'one' ? 1 : Math.floor(stack.count / 2);
  stack.count -= take;
  army[emptyIdx] = { unitId: stack.unitId, count: take };
  return true;
}

export function recruitFromExternalDwelling(
  state: GameState,
  heroId: string,
  objectId: string,
  count: number
): boolean {
  const hero = state.heroes.find((h) => h.id === heroId);
  const obj = state.objects.find((o) => o.id === objectId && o.type === 'external_dwelling' && !o.consumed);
  if (!hero || !obj || !obj.dwellingUnitId) return false;
  const player = state.players.find((p) => p.id === hero.ownerId);
  if (!player) return false;

  const avail = obj.availableCount ?? 0;
  const actual = Math.min(avail, count);
  if (actual <= 0) return false;
  const u = UNITS[obj.dwellingUnitId];
  if (!u) return false;

  const totalCost: Partial<Record<ResourceType, number>> = {};
  for (const [k, v] of Object.entries(u.cost)) {
    totalCost[k as ResourceType] = (v ?? 0) * actual;
  }
  if (!canAfford(player.resources, totalCost)) return false;
  if (!hero.army.some((s) => !s || s.unitId === u.id)) return false;

  spendResources(player.resources, totalCost);
  obj.availableCount = avail - actual;
  addUnitToArmy(hero.army, u.id, actual);
  hero.maxMovement = getHeroEffectiveStats(hero).maxMovement;
  return true;
}

export function applyWeeklyTownGrowth(state: GameState): void {
  const aiGrowthMult = getDifficultyProfile(state.difficulty).aiWeeklyGrowthMult;
  for (const town of state.towns) {
    const owner = town.ownerId ? state.players.find((p) => p.id === town.ownerId) : null;
    const mult = getTownGrowthMultiplier(town) * (owner?.isAI ? aiGrowthMult : 1.0);
    for (let i = 0; i < 6; i++) {
      const tier = (i + 1) as 1 | 2 | 3 | 4 | 5 | 6;
      const dwId = `dwelling_${tier}` as BuildingId;
      if (town.buildings.includes(dwId)) {
        const activeId = getTownActiveUnitId(town, tier);
        const u = UNITS[activeId];
        const gain = Math.max(1, Math.round(u.growth * mult));
        town.availableUnits[u.id] = (town.availableUnits[u.id] ?? 0) + gain;
      }
    }
  }
  // Restock all flagged external dwellings on the map each week!
  for (const obj of state.objects) {
    if (obj.type === 'external_dwelling' && !obj.consumed && obj.ownerId && obj.dwellingUnitId) {
      const u = UNITS[obj.dwellingUnitId];
      if (u) {
        obj.availableCount = (obj.availableCount ?? 0) + u.growth;
      }
    }
  }
}
