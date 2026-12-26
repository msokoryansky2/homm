import { ARTIFACTS } from './data/artifacts';
import { FACTIONS, getHeroSpecialty } from './data/factions';
import { ALL_SKILL_IDS } from './data/skills';
import { UNITS } from './data/units';
import { getDifficultyProfile } from './difficulty';
import {
  ArtifactSlot,
  CombatState,
  FactionId,
  GameState,
  Hero,
  MapObject,
  Player,
  ResourceType,
  Resources,
  SecondarySkillId,
  SkillLevel,
  Town,
  UnitStack,
} from './types';

export const RESOURCE_TYPES: ResourceType[] = [
  'gold',
  'wood',
  'ore',
  'mercury',
  'sulfur',
  'crystal',
  'gems',
];

export const RESOURCE_META: Record<ResourceType, { label: string; icon: string; sprite: string; color: string }> = {
  gold: { label: 'Gold', icon: '🪙', sprite: './assets/resources/gold.png', color: '#facc15' },
  wood: { label: 'Wood', icon: '🪵', sprite: './assets/resources/wood.png', color: '#b45309' },
  ore: { label: 'Ore', icon: '🪨', sprite: './assets/resources/ore.png', color: '#94a3b8' },
  mercury: { label: 'Mercury', icon: '🧪', sprite: './assets/resources/mercury.png', color: '#38bdf8' },
  sulfur: { label: 'Sulfur', icon: '🌋', sprite: './assets/resources/sulfur.png', color: '#f59e0b' },
  crystal: { label: 'Crystal', icon: '💎', sprite: './assets/resources/crystal.png', color: '#f472b6' },
  gems: { label: 'Gems', icon: '💠', sprite: './assets/resources/gems.png', color: '#60a5fa' },
};

export function emptyResources(): Resources {
  return { gold: 0, wood: 0, ore: 0, mercury: 0, sulfur: 0, crystal: 0, gems: 0 };
}

export function canAfford(res: Resources, cost: Partial<Resources>): boolean {
  for (const k of RESOURCE_TYPES) {
    if ((cost[k] ?? 0) > res[k]) return false;
  }
  return true;
}

export function spendResources(res: Resources, cost: Partial<Resources>): void {
  for (const k of RESOURCE_TYPES) {
    res[k] = Math.max(0, res[k] - (cost[k] ?? 0));
  }
}

export function addResources(res: Resources, gain: Partial<Resources>): void {
  for (const k of RESOURCE_TYPES) {
    res[k] += gain[k] ?? 0;
  }
}

export interface EffectiveHeroStats {
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  maxMana: number;
  morale: number;
  moraleBreakdown: string[];
  luck: number;
  maxMovement: number;
  slowestUnitName: string | null;
  slowestUnitSpeed: number;
  bonusMove: number;
  logisticsPct: number;
  visionRadius: number;
  dailyGold: number;
  spellDamagePct: number;
}

export function getHeroEffectiveStats(hero: Hero): EffectiveHeroStats {
  let attack = hero.attack;
  let defense = hero.defense;
  let spellPower = hero.spellPower;
  let knowledge = hero.knowledge;
  let morale = hero.tempMoraleBonus;
  const moraleBreakdown: string[] = [];
  if (hero.tempMoraleBonus !== 0) {
    moraleBreakdown.push(
      `Temporary Buff: ${hero.tempMoraleBonus > 0 ? '+' : ''}${hero.tempMoraleBonus}`
    );
  }
  let luck = hero.tempLuckBonus;
  let bonusMove = 0;
  let dailyGold = 0;
  let spellDamagePct = 0;

  for (const slot of Object.keys(hero.artifacts) as ArtifactSlot[]) {
    const artId = hero.artifacts[slot];
    if (!artId) continue;
    const art = ARTIFACTS[artId];
    if (!art) continue;
    attack += art.bonuses.attack ?? 0;
    defense += art.bonuses.defense ?? 0;
    spellPower += art.bonuses.spellPower ?? 0;
    knowledge += art.bonuses.knowledge ?? 0;
    if (art.bonuses.morale) {
      morale += art.bonuses.morale;
      moraleBreakdown.push(`${art.name}: ${art.bonuses.morale > 0 ? '+' : ''}${art.bonuses.morale}`);
    }
    luck += art.bonuses.luck ?? 0;
    bonusMove += art.bonuses.movement ?? 0;
    dailyGold += art.bonuses.goldPerDay ?? 0;
    spellDamagePct += art.bonuses.spellDamagePct ?? 0;
  }

  // Secondary skill bonuses
  const leadershipLv = hero.skills.leadership ?? 0;
  if (leadershipLv > 0) {
    morale += leadershipLv;
    const lvName = leadershipLv === 1 ? 'Basic' : leadershipLv === 2 ? 'Advanced' : 'Expert';
    moraleBreakdown.push(`${lvName} Leadership: +${leadershipLv}`);
  }
  luck += hero.skills.luck ?? 0;

  // Army faction alignment morale bonus
  const factionsInArmy = new Set<FactionId>();
  let hasUndead = false;
  for (const s of hero.army) {
    if (!s || s.count <= 0) continue;
    const u = UNITS[s.unitId];
    if (!u) continue;
    factionsInArmy.add(u.faction);
    if (u.traits.includes('undead')) hasUndead = true;
  }
  if (factionsInArmy.size === 1 && !hasUndead) {
    morale += 1;
    const onlyFac = [...factionsInArmy][0];
    moraleBreakdown.push(`Pure ${onlyFac[0].toUpperCase() + onlyFac.slice(1)} army: +1`);
  } else if (factionsInArmy.size >= 3) {
    morale -= 1;
    moraleBreakdown.push(`${factionsInArmy.size} mixed factions: -1`);
  }
  if (hasUndead && factionsInArmy.size > 1) {
    morale -= 1;
    moraleBreakdown.push('Undead mixed with living troops: -1');
  }

  // Estates gold
  const estatesLv = hero.skills.estates ?? 0;
  if (estatesLv === 1) dailyGold += 150;
  else if (estatesLv === 2) dailyGold += 350;
  else if (estatesLv === 3) dailyGold += 650;

  // Wisdom bonus spell damage
  const wisdomLv = hero.skills.wisdom ?? 0;
  if (wisdomLv === 2) spellDamagePct += 10;
  else if (wisdomLv === 3) spellDamagePct += 20;

  // Hero Specialty passive adventure bonuses (daily gold, movement, vision, morale/luck)
  const spec = getHeroSpecialty(hero.templateId);
  if (spec?.dailyGoldBonus) dailyGold += spec.dailyGoldBonus;
  if (spec?.movementBonus) bonusMove += spec.movementBonus;

  // Movement: base 12 + slowest-unit speed bonus (capped at 8) + Logistics + Boots
  let minSpeed = 10;
  let slowestUnitName: string | null = null;
  let hasUnits = false;
  for (const s of hero.army) {
    if (s && s.count > 0) {
      hasUnits = true;
      const u = UNITS[s.unitId];
      const sp = u?.speed ?? 5;
      if (sp < minSpeed || slowestUnitName === null) {
        minSpeed = sp;
        slowestUnitName = u?.name ?? null;
      }
    }
  }
  const speedBase = hasUnits ? 12 + Math.min(8, minSpeed) : 18;
  const logisticsPct = (hero.skills.logistics ?? 0) * 10;
  const logisticsMult = 1 + logisticsPct / 100;
  const maxMovement = Math.round((speedBase + bonusMove) * logisticsMult);

  const visionRadius = 5 + (hero.skills.scouting ?? 0) + (spec?.visionBonus ?? 0);

  return {
    attack: Math.max(1, attack),
    defense: Math.max(1, defense),
    spellPower: Math.max(1, spellPower),
    knowledge: Math.max(1, knowledge),
    maxMana: Math.max(10, knowledge * 10),
    morale: Math.max(-3, Math.min(3, morale)),
    moraleBreakdown,
    luck: Math.max(-3, Math.min(3, luck)),
    maxMovement,
    slowestUnitName,
    slowestUnitSpeed: hasUnits ? minSpeed : 6,
    bonusMove,
    logisticsPct,
    visionRadius,
    dailyGold,
    spellDamagePct,
  };
}

export function estimateArmyStrength(army: (UnitStack | null)[], hero?: Hero): number {
  let total = 0;
  for (const s of army) {
    if (!s || s.count <= 0) continue;
    const u = UNITS[s.unitId];
    if (!u) continue;
    total += u.aiValue * s.count;
  }
  if (hero) {
    const stats = getHeroEffectiveStats(hero);
    const statMult = 1 + (stats.attack + stats.defense) * 0.04 + stats.spellPower * 0.025;
    total *= statMult;
  }
  return Math.round(total);
}

export function getArmyTotalCount(army: (UnitStack | null)[]): number {
  return army.reduce((acc, s) => acc + (s?.count ?? 0), 0);
}

export function addUnitToArmy(army: (UnitStack | null)[], unitId: string, count: number): boolean {
  if (count <= 0) return true;
  // First try stacking with existing same unit
  for (let i = 0; i < army.length; i++) {
    if (army[i]?.unitId === unitId) {
      army[i] = { unitId, count: army[i]!.count + count };
      return true;
    }
  }
  // Otherwise place in first empty slot
  for (let i = 0; i < army.length; i++) {
    if (!army[i]) {
      army[i] = { unitId, count };
      return true;
    }
  }
  return false;
}

export function xpForLevel(level: number): number {
  // Classic RPG pacing: Lv2 = 1000, Lv3 = 2200, Lv4 = 3800, Lv5 = 5800...
  if (level <= 1) return 0;
  return Math.round(1000 * Math.pow(level - 1, 1.38));
}

export function awardHeroXp(hero: Hero, amount: number, isAI: boolean): boolean {
  hero.xp += amount;
  let leveled = false;
  while (hero.xp >= xpForLevel(hero.level + 1)) {
    hero.level += 1;
    leveled = true;
    const faction = FACTIONS[hero.faction];
    // Pick weighted primary stat
    const roll = Math.random() * 100;
    const w = faction.statWeights;
    let stat: 'attack' | 'defense' | 'spellPower' | 'knowledge' = 'attack';
    if (roll < w.attack) stat = 'attack';
    else if (roll < w.attack + w.defense) stat = 'defense';
    else if (roll < w.attack + w.defense + w.spellPower) stat = 'spellPower';
    else stat = 'knowledge';

    hero[stat] += 1;
    const eff = getHeroEffectiveStats(hero);
    hero.maxMana = eff.maxMana;
    hero.maxMovement = eff.maxMovement;

    // Generate 2 secondary skill choices
    const ownedCount = Object.keys(hero.skills).length;
    const upgradeable = (Object.keys(hero.skills) as SecondarySkillId[]).filter(
      (id) => (hero.skills[id] ?? 0) < 3
    );
    const learnable =
      ownedCount < 8
        ? ALL_SKILL_IDS.filter((id) => !hero.skills[id] && (id !== 'necromancy' || hero.faction === 'necromancer'))
        : [];

    const pool: Array<{ skillId: SecondarySkillId; nextLevel: SkillLevel }> = [
      ...upgradeable.map((id) => ({ skillId: id, nextLevel: ((hero.skills[id] ?? 0) + 1) as SkillLevel })),
      ...learnable.map((id) => ({ skillId: id, nextLevel: 1 as SkillLevel })),
    ];

    // Shuffle pool and pick 2 distinct
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const choices = pool.slice(0, 2);

    if (isAI) {
      if (choices.length > 0) {
        // AI prefers offense, logistics, archery, wisdom, leadership
        const priority: SecondarySkillId[] = ['logistics', 'offense', 'archery', 'leadership', 'armorer', 'wisdom'];
        choices.sort((a, b) => {
          const pa = priority.indexOf(a.skillId);
          const pb = priority.indexOf(b.skillId);
          return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
        });
        hero.skills[choices[0].skillId] = choices[0].nextLevel;
      }
    } else {
      hero.pendingLevelUp = {
        statIncreased: stat,
        skillChoices: choices,
      };
      break; // let player pick one level-up at a time
    }
  }
  return leveled;
}

export function equipArtifact(hero: Hero, artifactId: string): void {
  const def = ARTIFACTS[artifactId];
  if (!def) return;
  const idx = hero.backpack.indexOf(artifactId);
  if (idx >= 0) hero.backpack.splice(idx, 1);

  const prev = hero.artifacts[def.slot];
  if (prev) hero.backpack.push(prev);
  hero.artifacts[def.slot] = artifactId;

  const eff = getHeroEffectiveStats(hero);
  hero.maxMana = eff.maxMana;
  hero.maxMovement = eff.maxMovement;
}

export function unequipArtifact(hero: Hero, slot: ArtifactSlot): void {
  const prev = hero.artifacts[slot];
  if (!prev) return;
  delete hero.artifacts[slot];
  hero.backpack.push(prev);
  const eff = getHeroEffectiveStats(hero);
  hero.maxMana = eff.maxMana;
  hero.maxMovement = eff.maxMovement;
}

export function scoreArtifactForHero(artifactId: string, hero: Hero): number {
  const art = ARTIFACTS[artifactId];
  if (!art) return -Infinity;
  const b = art.bonuses;
  const isMight = hero.faction === 'knight';
  const rarityBonus = art.rarity === 'relic' ? 12 : art.rarity === 'major' ? 6 : 2;
  return (
    rarityBonus +
    (b.attack ?? 0) * (isMight ? 13 : 10) +
    (b.defense ?? 0) * (isMight ? 12 : 10) +
    (b.spellPower ?? 0) * (isMight ? 9 : 13) +
    (b.knowledge ?? 0) * (isMight ? 8 : 11) +
    (b.movement ?? 0) * 11 +
    (b.morale ?? 0) * 14 +
    (b.luck ?? 0) * 14 +
    (b.spellDamagePct ?? 0) * 1.4 +
    ((b.goldPerDay ?? 0) / 100) * 9
  );
}

export function canOptimizeHeroArtifacts(hero: Hero): boolean {
  if (hero.backpack.length === 0) return false;
  for (const artId of hero.backpack) {
    const def = ARTIFACTS[artId];
    if (!def) continue;
    const equippedId = hero.artifacts[def.slot];
    if (!equippedId) return true;
    if (scoreArtifactForHero(artId, hero) > scoreArtifactForHero(equippedId, hero)) {
      return true;
    }
  }
  return false;
}

export function optimizeHeroArtifacts(hero: Hero): boolean {
  if (hero.backpack.length === 0) return false;

  // Gather all owned artifacts (equipped + backpack)
  const pool: string[] = [...hero.backpack];
  const prevEquipped: Partial<Record<ArtifactSlot, string>> = { ...hero.artifacts };
  for (const slot of Object.keys(hero.artifacts) as ArtifactSlot[]) {
    const id = hero.artifacts[slot];
    if (id) pool.push(id);
  }

  // Pick the highest-scoring item per slot (preserving currently equipped item on exact ties)
  const bestBySlot: Partial<Record<ArtifactSlot, { idx: number; id: string; score: number }>> = {};
  for (let i = 0; i < pool.length; i++) {
    const id = pool[i];
    const def = ARTIFACTS[id];
    if (!def) continue;
    const score = scoreArtifactForHero(id, hero);
    const cur = bestBySlot[def.slot];
    if (
      !cur ||
      score > cur.score ||
      (score === cur.score && prevEquipped[def.slot] === id && prevEquipped[def.slot] !== cur.id)
    ) {
      bestBySlot[def.slot] = { idx: i, id, score };
    }
  }

  const chosenIndices = new Set<number>();
  const nextArtifacts: Partial<Record<ArtifactSlot, string>> = {};
  let changed = false;

  for (const slot of Object.keys(bestBySlot) as ArtifactSlot[]) {
    const pick = bestBySlot[slot]!;
    chosenIndices.add(pick.idx);
    nextArtifacts[slot] = pick.id;
    if (prevEquipped[slot] !== pick.id) changed = true;
  }

  if (!changed) return false;

  hero.artifacts = nextArtifacts;
  hero.backpack = pool.filter((_, idx) => !chosenIndices.has(idx));

  const eff = getHeroEffectiveStats(hero);
  hero.maxMana = eff.maxMana;
  hero.maxMovement = eff.maxMovement;
  return true;
}

export function getPlayerDailyIncome(state: GameState, playerId: string): Resources {
  const income = emptyResources();
  for (const town of state.towns) {
    if (town.ownerId !== playerId) continue;
    if (town.buildings.includes('city_hall')) income.gold += 2500;
    else if (town.buildings.includes('town_hall')) income.gold += 1000;
    else income.gold += 500;
  }
  for (const obj of state.objects) {
    if (obj.type === 'mine' && obj.ownerId === playerId && obj.mineResource) {
      if (obj.mineResource === 'gold') income.gold += 1000;
      else if (obj.mineResource === 'wood' || obj.mineResource === 'ore') income[obj.mineResource] += 2;
      else income[obj.mineResource] += 1;
    }
  }
  for (const hero of state.heroes) {
    if (hero.ownerId !== playerId) continue;
    income.gold += getHeroEffectiveStats(hero).dailyGold;
  }
  const owner = state.players.find((p) => p.id === playerId);
  if (owner?.isAI) {
    const mult = getDifficultyProfile(state.difficulty).aiDailyIncomeMult;
    if (mult !== 1.0) {
      income.gold = Math.round((income.gold * mult) / 50) * 50;
      for (const rt of ['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems'] as ResourceType[]) {
        if (income[rt] > 0) {
          income[rt] = Math.max(1, Math.round(income[rt] * mult));
        }
      }
    }
  }
  return income;
}

export function getCurrentPlayer(state: GameState): Player {
  return state.players[state.currentPlayerIndex];
}

export function addLog(
  state: GameState,
  text: string,
  kind: 'info' | 'combat' | 'loot' | 'town' | 'warning' = 'info'
): void {
  state.logs.unshift({
    id: `${state.totalDays}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: state.day,
    week: state.week,
    month: state.month,
    text,
    kind,
  });
  if (state.logs.length > 60) state.logs.length = 60;
}

export function formatStackQuantity(count: number): string {
  if (count <= 4) return 'Handful';
  if (count <= 9) return 'Squad';
  if (count <= 19) return 'Band';
  if (count <= 49) return 'Company';
  if (count <= 99) return 'Warband';
  if (count <= 249) return 'Battalion';
  if (count <= 499) return 'Host';
  if (count <= 999) return 'Multitude';
  return 'Armada';
}

export function formatStackGroupPhrase(count: number, unitPlural: string): string {
  if (count <= 4) return `A handful of ${unitPlural}`;
  if (count <= 9) return `A squad of ${unitPlural}`;
  if (count <= 19) return `A band of ${unitPlural}`;
  if (count <= 49) return `A company of ${unitPlural}`;
  if (count <= 99) return `A warband of ${unitPlural}`;
  if (count <= 249) return `A battalion of ${unitPlural}`;
  if (count <= 499) return `A host of ${unitPlural}`;
  if (count <= 999) return `A multitude of ${unitPlural}`;
  return `An armada of ${unitPlural}`;
}

/**
 * Copy-on-write helper for clearing an object reference from a map tile
 * so cloneGameState() can safely share the large static tiles[] array without cloning 20,000+ tile objects!
 */
export function clearTileObject(state: GameState, x: number, y: number): void {
  const idx = y * state.width + x;
  const tile = state.tiles[idx];
  if (!tile || tile.objectId === undefined) return;
  state.tiles = state.tiles.slice();
  state.tiles[idx] = { ...tile, objectId: undefined };
}

function cloneHero(h: Hero): Hero {
  return {
    ...h,
    skills: { ...h.skills },
    spells: h.spells.slice(),
    army: h.army.map((s) => (s ? { unitId: s.unitId, count: s.count } : null)),
    artifacts: { ...h.artifacts },
    backpack: h.backpack.slice(),
    visitedObjects: h.visitedObjects.slice(),
    plannedTarget: h.plannedTarget ? { x: h.plannedTarget.x, y: h.plannedTarget.y } : h.plannedTarget,
    pendingLevelUp: h.pendingLevelUp
      ? {
          statIncreased: h.pendingLevelUp.statIncreased,
          skillChoices: h.pendingLevelUp.skillChoices.map((c) => ({ ...c })),
        }
      : undefined,
  };
}

function cloneTown(t: Town): Town {
  return {
    ...t,
    buildings: t.buildings.slice(),
    dwellingUpgrades: t.dwellingUpgrades ? { ...t.dwellingUpgrades } : undefined,
    availableUnits: { ...t.availableUnits },
    garrison: t.garrison.map((s) => (s ? { unitId: s.unitId, count: s.count } : null)),
    mageGuildSpells: t.mageGuildSpells.slice(),
  };
}

function cloneMapObject(o: MapObject): MapObject {
  return {
    ...o,
    monsterStack: o.monsterStack ? { unitId: o.monsterStack.unitId, count: o.monsterStack.count } : undefined,
    visitedByPlayerIds: o.visitedByPlayerIds ? o.visitedByPlayerIds.slice() : undefined,
    vaultArmy: o.vaultArmy ? o.vaultArmy.map((s) => ({ unitId: s.unitId, count: s.count })) : undefined,
  };
}

function clonePlayer(p: Player): Player {
  return {
    ...p,
    resources: { ...p.resources },
    explored: p.explored.slice(),
    tavernHeroPool: p.tavernHeroPool.slice(),
    retreatedHeroes: p.retreatedHeroes ? p.retreatedHeroes.map(cloneHero) : undefined,
  };
}

/**
 * Fast structural clone of GameState (~50x faster than JSON.parse(JSON.stringify(state)) on large/huge maps).
 * Shares state.tiles by copy-on-write (mutated only via clearTileObject).
 */
export function cloneGameState(s: GameState): GameState {
  return {
    ...s,
    players: s.players.map(clonePlayer),
    tiles: s.tiles,
    towns: s.towns.map(cloneTown),
    heroes: s.heroes.map(cloneHero),
    objects: s.objects.map(cloneMapObject),
    logs: s.logs.slice(),
    pendingChest: s.pendingChest ? { ...s.pendingChest } : null,
    pendingJoinOffer: s.pendingJoinOffer
      ? { ...s.pendingJoinOffer, combatContext: { ...s.pendingJoinOffer.combatContext } }
      : s.pendingJoinOffer,
    pendingDwelling: s.pendingDwelling ? { ...s.pendingDwelling } : s.pendingDwelling,
  };
}

/**
 * Fast structural clone of CombatState that preserves immutable preBattleGameStateJson by reference
 * instead of double-escaping & re-parsing a multi-megabyte JSON snapshot on every combat action!
 */
export function cloneCombatState(c: CombatState): CombatState {
  return {
    ...c,
    context: { ...c.context },
    stacks: c.stacks.map((s) => ({ ...s })),
    obstacles: c.obstacles.map((o) => ({ ...o })),
    siege: c.siege
      ? {
          ...c.siege,
          walls: c.siege.walls.map((w) => ({ ...w })),
          moatHexes: c.siege.moatHexes.map((m) => ({ ...m })),
        }
      : null,
    turnOrder: c.turnOrder.slice(),
    combatLog: c.combatLog.slice(),
    floatingTexts: c.floatingTexts.map((f) => ({ ...f })),
    result: c.result
      ? {
          ...c.result,
          attackerLosses: c.result.attackerLosses.map((l) => ({ ...l })),
          defenderLosses: c.result.defenderLosses.map((l) => ({ ...l })),
          lootedArtifacts: c.result.lootedArtifacts ? c.result.lootedArtifacts.slice() : undefined,
        }
      : null,
    preBattleGameStateJson: c.preBattleGameStateJson,
  };
}
