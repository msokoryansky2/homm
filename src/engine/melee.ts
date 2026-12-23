import { ALL_ARTIFACT_IDS, ARTIFACTS } from './data/artifacts';
import { FACTIONS, FACTION_LIST } from './data/factions';
import { SPELLS } from './data/spells';
import { ALL_UNIT_IDS, FACTION_UNITS, getUnitUpgradeChain, UNITS } from './data/units';
import { initCombat } from './combat';
import { DIFFICULTY_PROFILES, getDifficultyProfile } from './difficulty';
import { emptyResources, getHeroEffectiveStats } from './helpers';
import {
  ArtifactSlot,
  BuildingId,
  CombatContext,
  CombatSide,
  CombatState,
  DifficultyOption,
  FactionId,
  GameState,
  Hero,
  SecondarySkillId,
  SkillLevel,
  SpellId,
  Town,
  UnitStack,
} from './types';

export type MeleeBattleType = 'pitch' | 'siege_attack' | 'siege_defend';
export type MeleeFortLevel = 1 | 2 | 3;
export type MeleeTerrain = 'grass' | 'forest' | 'volcanic' | 'cursed';
export type MeleePowerPreset = 'skirmish' | 'midgame' | 'epic';

export interface MeleeSideConfig {
  hasHero: boolean;
  faction: FactionId;
  heroTemplateId: string;
  level: number;
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  skills: Partial<Record<SecondarySkillId, SkillLevel>>;
  artifacts: Partial<Record<ArtifactSlot, string>>;
  spells: SpellId[];
  army: (UnitStack | null)[]; // 7 slots
}

export interface MeleeConfig {
  battleType: MeleeBattleType;
  fortLevel: MeleeFortLevel;
  terrain: MeleeTerrain;
  difficulty: DifficultyOption;
  player: MeleeSideConfig;
  enemy: MeleeSideConfig;
}

export interface HeroTemplateChoice {
  id: string;
  name: string;
  title: string;
  faction: FactionId;
  portrait: string;
  startingSkill: SecondarySkillId;
  startingSpell: SpellId;
}

export const ALL_HERO_TEMPLATES: HeroTemplateChoice[] = FACTION_LIST.flatMap((fid) =>
  FACTIONS[fid].heroTemplates.map((t) => ({ ...t, faction: fid }))
);

export const COMBAT_SPELL_IDS: SpellId[] = (Object.keys(SPELLS) as SpellId[]).filter(
  (id) => !SPELLS[id].adventureOnly
);

export const ARTIFACT_SLOT_META: Array<{ slot: ArtifactSlot; label: string }> = [
  { slot: 'weapon', label: 'Weapon' },
  { slot: 'shield', label: 'Shield' },
  { slot: 'helm', label: 'Helm' },
  { slot: 'armor', label: 'Armor' },
  { slot: 'cloak', label: 'Cloak' },
  { slot: 'boots', label: 'Boots' },
  { slot: 'ring', label: 'Ring' },
  { slot: 'amulet', label: 'Amulet' },
  { slot: 'misc', label: 'Relic' },
];

export const COMBAT_SKILL_IDS: SecondarySkillId[] = [
  'offense',
  'archery',
  'armorer',
  'leadership',
  'luck',
  'wisdom',
  'necromancy',
];

export const POWER_PRESET_TARGETS: Record<MeleePowerPreset, number> = {
  skirmish: 4800,
  midgame: 15000,
  epic: 38000,
};

export const DIFFICULTY_POWER_MULT: Record<DifficultyOption, number> = {
  easy: DIFFICULTY_PROFILES.easy.meleeEnemyPowerMult,
  normal: DIFFICULTY_PROFILES.normal.meleeEnemyPowerMult,
  hard: DIFFICULTY_PROFILES.hard.meleeEnemyPowerMult,
  brutal: DIFFICULTY_PROFILES.brutal.meleeEnemyPowerMult,
};

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getHeroTemplateById(id: string): HeroTemplateChoice {
  return ALL_HERO_TEMPLATES.find((t) => t.id === id) ?? ALL_HERO_TEMPLATES[0];
}

export function computeBaseStatsForLevel(
  faction: FactionId,
  level: number
): { attack: number; defense: number; spellPower: number; knowledge: number } {
  const f = FACTIONS[faction];
  const lv = Math.max(1, Math.min(20, Math.round(level)));
  const extra = lv - 1;
  const w = f.statWeights;
  const totalW = w.attack + w.defense + w.spellPower + w.knowledge;

  const rawA = (extra * w.attack) / totalW;
  const rawD = (extra * w.defense) / totalW;
  const rawP = (extra * w.spellPower) / totalW;
  const rawK = (extra * w.knowledge) / totalW;

  let attack = f.startingStats.attack + Math.floor(rawA);
  let defense = f.startingStats.defense + Math.floor(rawD);
  let spellPower = f.startingStats.spellPower + Math.floor(rawP);
  let knowledge = f.startingStats.knowledge + Math.floor(rawK);

  let rem = extra - (Math.floor(rawA) + Math.floor(rawD) + Math.floor(rawP) + Math.floor(rawK));
  const fracs: Array<{ key: 'attack' | 'defense' | 'spellPower' | 'knowledge'; frac: number }> = (
    [
      { key: 'attack' as const, frac: rawA - Math.floor(rawA) },
      { key: 'defense' as const, frac: rawD - Math.floor(rawD) },
      { key: 'spellPower' as const, frac: rawP - Math.floor(rawP) },
      { key: 'knowledge' as const, frac: rawK - Math.floor(rawK) },
    ]
  ).sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < rem; i++) {
    const k = fracs[i % fracs.length].key;
    if (k === 'attack') attack++;
    else if (k === 'defense') defense++;
    else if (k === 'spellPower') spellPower++;
    else knowledge++;
  }

  return { attack, defense, spellPower, knowledge };
}

export function getDefaultSpellsForHero(templateId: string, level: number): SpellId[] {
  const tpl = getHeroTemplateById(templateId);
  const set = new Set<SpellId>([tpl.startingSpell, 'magic_arrow']);
  if (level >= 3) {
    set.add('haste');
    set.add('slow');
    set.add('bless');
  }
  if (level >= 6) {
    set.add('lightning_bolt');
    set.add('shield');
    set.add('cure');
  }
  if (level >= 10) {
    set.add('fireball');
    set.add('frost_ring');
    set.add('curse');
  }
  if (level >= 13) {
    set.add('teleport');
  }
  return Array.from(set);
}

export function randomizeArtifacts(level: number): Partial<Record<ArtifactSlot, string>> {
  const result: Partial<Record<ArtifactSlot, string>> = {};
  const count = Math.min(6, Math.max(1, Math.round(level / 3) + Math.floor(Math.random() * 2)));
  const shuffledSlots = [...ARTIFACT_SLOT_META].sort(() => Math.random() - 0.5).slice(0, count);

  for (const { slot } of shuffledSlots) {
    const candidates = ALL_ARTIFACT_IDS.filter((id) => {
      const a = ARTIFACTS[id];
      if (a.slot !== slot) return false;
      // Avoid adventure-only movement boots or gold-only relics if better combat ones exist? Keep all for flavor!
      if (level < 6 && a.rarity === 'relic') return Math.random() < 0.25;
      return true;
    });
    if (candidates.length > 0) {
      result[slot] = pickRandom(candidates);
    }
  }
  return result;
}

export function randomizeSkills(templateId: string, level: number): Partial<Record<SecondarySkillId, SkillLevel>> {
  const tpl = getHeroTemplateById(templateId);
  const skills: Partial<Record<SecondarySkillId, SkillLevel>> = {};
  if (COMBAT_SKILL_IDS.includes(tpl.startingSkill)) {
    skills[tpl.startingSkill] = (level >= 10 ? 3 : level >= 5 ? 2 : 1) as SkillLevel;
  }
  const extraCount = Math.min(4, Math.max(1, Math.floor(level / 3)));
  const pool = COMBAT_SKILL_IDS.filter((s) => !skills[s]).sort(() => Math.random() - 0.5);
  for (let i = 0; i < extraCount && i < pool.length; i++) {
    const maxLv = level >= 10 ? 3 : level >= 5 ? 2 : 1;
    skills[pool[i]] = (1 + Math.floor(Math.random() * maxLv)) as SkillLevel;
  }
  return skills;
}

export function generateArmyByBudget(
  targetPower: number,
  factionFilter: FactionId | 'mixed',
  slotCount = 5
): (UnitStack | null)[] {
  const army: (UnitStack | null)[] = Array(7).fill(null);
  const numSlots = Math.max(2, Math.min(7, slotCount));

  let chosenUnits: string[];
  if (factionFilter !== 'mixed') {
    const fUnits = FACTION_UNITS[factionFilter].map((baseId) => {
      const chain = getUnitUpgradeChain(baseId);
      if (targetPower < 6500) return chain[0].id; // Skirmish: base troops
      if (targetPower < 22000) return chain[Math.min(chain.length - 1, Math.random() < 0.65 ? 1 : 0)].id; // Mid-game: mix of upgraded & base
      return chain[chain.length - 1].id; // Epic: elite max-upgraded troops (Black Dragons, Crusaders, Grand Elves!)
    });
    if (targetPower < 6500) {
      chosenUnits = fUnits.slice(0, Math.min(numSlots, 5));
    } else if (targetPower < 22000) {
      chosenUnits = numSlots >= 6 ? fUnits : fUnits.slice(6 - numSlots);
    } else {
      chosenUnits = fUnits.slice(Math.max(0, 6 - numSlots));
    }
  } else {
    const pool = [...ALL_UNIT_IDS].sort(() => Math.random() - 0.5);
    chosenUnits = pool.slice(0, numSlots).sort((a, b) => UNITS[a].tier - UNITS[b].tier);
  }

  // Distribute budget across chosen slots with slight organic variance
  const weights = chosenUnits.map((uid) => {
    const t = UNITS[uid].tier;
    return (0.75 + Math.random() * 0.5) * (0.85 + t * 0.14);
  });
  const totalW = weights.reduce((s, w) => s + w, 0);

  chosenUnits.forEach((uid, idx) => {
    const u = UNITS[uid];
    const slotBudget = (targetPower * weights[idx]) / totalW;
    const rawCount = Math.max(1, Math.round(slotBudget / Math.max(1, u.aiValue)));
    army[idx] = { unitId: uid, count: rawCount };
  });

  return army;
}

export function calcSideCombatPower(side: MeleeSideConfig): number {
  let unitPower = 0;
  for (const s of side.army) {
    if (!s || s.count <= 0) continue;
    const u = UNITS[s.unitId];
    if (u) unitPower += u.aiValue * s.count;
  }
  if (!side.hasHero) return Math.round(unitPower);

  // Build temp hero to inspect effective stats (including artifacts & skills)
  const tempHero = buildHeroFromSideConfig('tmp', 'p', side);
  const eff = getHeroEffectiveStats(tempHero);
  const heroMult = 1 + (eff.attack + eff.defense) * 0.025 + eff.spellPower * 0.018;
  return Math.round(unitPower * heroMult);
}

export function buildHeroFromSideConfig(heroId: string, ownerId: string, cfg: MeleeSideConfig): Hero {
  const tpl = getHeroTemplateById(cfg.heroTemplateId);
  const hero: Hero = {
    id: heroId,
    templateId: tpl.id,
    name: tpl.name,
    title: tpl.title,
    faction: tpl.faction,
    ownerId,
    portrait: tpl.portrait,
    x: 0,
    y: 0,
    facing: ownerId === 'melee_p1' ? 'right' : 'left',
    level: cfg.level,
    xp: 0,
    attack: cfg.attack,
    defense: cfg.defense,
    spellPower: cfg.spellPower,
    knowledge: cfg.knowledge,
    mana: cfg.knowledge * 10,
    maxMana: cfg.knowledge * 10,
    movement: 18,
    maxMovement: 18,
    skills: { ...cfg.skills },
    spells: [...cfg.spells],
    army: cfg.army.map((s) => (s && s.count > 0 ? { ...s } : null)),
    artifacts: { ...cfg.artifacts },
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

export function createRandomSideConfig(opts?: {
  faction?: FactionId;
  mixedArmy?: boolean;
  preset?: MeleePowerPreset;
  targetPower?: number;
  hasHero?: boolean;
  level?: number;
}): MeleeSideConfig {
  const faction = opts?.faction ?? pickRandom(FACTION_LIST);
  const tpl = pickRandom(FACTIONS[faction].heroTemplates);
  const preset = opts?.preset ?? 'midgame';
  const defaultLevel = preset === 'skirmish' ? 3 : preset === 'midgame' ? 7 : 13;
  const level = opts?.level ?? Math.max(1, Math.min(20, defaultLevel + Math.floor(Math.random() * 3) - 1));
  const stats = computeBaseStatsForLevel(faction, level);
  const hasHero = opts?.hasHero ?? true;
  const rawPower = opts?.targetPower ?? POWER_PRESET_TARGETS[preset];
  const slotCount = preset === 'skirmish' ? 4 : preset === 'midgame' ? 5 : 6;

  // Slightly discount raw unit budget if hero is high level so total power matches target
  const heroFactor = hasHero ? 1 + (stats.attack + stats.defense) * 0.022 : 1;
  const unitBudget = Math.max(1200, rawPower / heroFactor);

  return {
    hasHero,
    faction,
    heroTemplateId: tpl.id,
    level,
    ...stats,
    skills: hasHero ? randomizeSkills(tpl.id, level) : {},
    artifacts: hasHero ? randomizeArtifacts(level) : {},
    spells: hasHero ? getDefaultSpellsForHero(tpl.id, level) : [],
    army: generateArmyByBudget(unitBudget, opts?.mixedArmy ? 'mixed' : faction, slotCount),
  };
}

export function createMatchedEnemyConfig(
  player: MeleeSideConfig,
  difficulty: DifficultyOption,
  opts?: { faction?: FactionId; mixedArmy?: boolean; hasHero?: boolean }
): MeleeSideConfig {
  const playerPower = Math.max(2500, calcSideCombatPower(player));
  const diffProf = getDifficultyProfile(difficulty);
  const targetEnemyPower = Math.round(playerPower * diffProf.meleeEnemyPowerMult);
  const otherFactions = FACTION_LIST.filter((f) => f !== player.faction);
  const faction = opts?.faction ?? pickRandom(otherFactions);
  const levelOffset = diffProf.meleeEnemyLevelOffset;
  const level = Math.max(1, Math.min(20, player.level + levelOffset));
  const preset: MeleePowerPreset =
    targetEnemyPower < 8000 ? 'skirmish' : targetEnemyPower < 24000 ? 'midgame' : 'epic';

  return createRandomSideConfig({
    faction,
    mixedArmy: opts?.mixedArmy ?? false,
    preset,
    targetPower: targetEnemyPower,
    hasHero: opts?.hasHero ?? true,
    level,
  });
}

export function createDefaultMeleeConfig(): MeleeConfig {
  const player = createRandomSideConfig({
    faction: 'knight',
    preset: 'midgame',
    level: 7,
    hasHero: true,
  });
  const enemy = createMatchedEnemyConfig(player, 'normal', { faction: 'warlock' });
  return {
    battleType: 'pitch',
    fortLevel: 2,
    terrain: 'grass',
    difficulty: 'normal',
    player,
    enemy,
  };
}

/** Builds a clean standalone GameState + CombatState ready to drop straight into CombatView! */
export function buildMeleeCombatSession(config: MeleeConfig): {
  gameState: GameState;
  combat: CombatState;
  humanSide: CombatSide;
} {
  const humanSide: CombatSide = config.battleType === 'siege_defend' ? 'defender' : 'attacker';
  const attackerCfg = humanSide === 'attacker' ? config.player : config.enemy;
  const defenderCfg = humanSide === 'defender' ? config.player : config.enemy;

  const atkOwnerId = humanSide === 'attacker' ? 'melee_human' : 'melee_ai';
  const defOwnerId = humanSide === 'defender' ? 'melee_human' : 'melee_ai';

  // Combat engine always expects an attacker hero (uses its army); if enemy hasHero is false when attacking,
  // we still create a zero-stat nameless commander so initCombat works cleanly.
  const attackerHero = buildHeroFromSideConfig('melee_atk_hero', atkOwnerId, attackerCfg);
  if (!attackerCfg.hasHero) {
    attackerHero.name = `${FACTIONS[attackerCfg.faction].name} Warband`;
    attackerHero.title = 'Roaming Host';
    attackerHero.attack = 0;
    attackerHero.defense = 0;
    attackerHero.spellPower = 0;
    attackerHero.knowledge = 0;
    attackerHero.mana = 0;
    attackerHero.maxMana = 0;
    attackerHero.skills = {};
    attackerHero.artifacts = {};
    attackerHero.spells = [];
  }

  const heroes: Hero[] = [attackerHero];
  let defenderHero: Hero | null = null;
  if (defenderCfg.hasHero) {
    defenderHero = buildHeroFromSideConfig('melee_def_hero', defOwnerId, defenderCfg);
    heroes.push(defenderHero);
  }

  const isSiege = config.battleType !== 'pitch';
  const towns: Town[] = [];
  let defenderTownId: string | null = null;

  if (isSiege || !defenderHero) {
    // Use a town garrison to hold defender army when defender has no hero OR during a siege!
    const buildings: BuildingId[] = ['town_hall'];
    if (isSiege) {
      buildings.push('fort');
      if (config.fortLevel >= 2) buildings.push('citadel');
      if (config.fortLevel >= 3) buildings.push('castle');
    }
    const defFaction = FACTIONS[defenderCfg.faction];
    const town: Town = {
      id: 'melee_town',
      name: isSiege ? defFaction.townNames[0] : `${defFaction.name} Host`,
      faction: defenderCfg.faction,
      ownerId: defOwnerId,
      x: 2,
      y: 2,
      buildings,
      builtToday: false,
      availableUnits: {},
      garrison: defenderHero
        ? Array(7).fill(null)
        : defenderCfg.army.map((s) => (s && s.count > 0 ? { ...s } : null)),
      visitingHeroId: defenderHero ? defenderHero.id : null,
      mageGuildSpells: [],
    };
    towns.push(town);
    defenderTownId = town.id;
  }

  const state: GameState = {
    version: 1,
    seed: 0,
    mapSize: 'small',
    difficulty: config.difficulty,
    width: 4,
    height: 4,
    day: 1,
    week: 1,
    month: 1,
    totalDays: 1,
    weekFlavor: 'Melee Arena',
    currentPlayerIndex: 0,
    players: [
      {
        id: 'melee_human',
        name: 'Commander',
        faction: config.player.faction,
        color: 'blue',
        hexColor: '#2d6cdf',
        isAI: false,
        eliminated: false,
        daysWithoutTown: 0,
        resources: emptyResources(),
        explored: Array(16).fill(1),
        tavernHeroPool: [],
      },
      {
        id: 'melee_ai',
        name: 'AI Commander',
        faction: config.enemy.faction,
        color: 'red',
        hexColor: '#c92a2a',
        isAI: true,
        eliminated: false,
        daysWithoutTown: 0,
        resources: emptyResources(),
        explored: Array(16).fill(1),
        tavernHeroPool: [],
      },
    ],
    tiles: [],
    towns,
    heroes,
    objects: [],
    selectedHeroId: humanSide === 'attacker' ? attackerHero.id : defenderHero?.id ?? null,
    selectedTownId: null,
    logs: [],
    winnerPlayerId: null,
    pendingChest: null,
    pendingJoinOffer: null,
  };

  const context: CombatContext = {
    terrain: isSiege ? FACTIONS[defenderCfg.faction].nativeTerrain : config.terrain,
    attackerHeroId: attackerHero.id,
    defenderHeroId: defenderHero?.id ?? null,
    defenderTownId,
    defenderObjectId: null,
    defenderFaction: defenderCfg.faction,
    defenderName: defenderHero
      ? isSiege
        ? `${defenderHero.name} (${FACTIONS[defenderCfg.faction].townNames[0]})`
        : defenderHero.name
      : isSiege
        ? `${FACTIONS[defenderCfg.faction].townNames[0]} Garrison`
        : `${FACTIONS[defenderCfg.faction].name} Warband`,
    defenderPortrait: defenderHero ? defenderHero.portrait : FACTIONS[defenderCfg.faction].castleSprite,
    isSiege,
  };

  const combat = initCombat(state, context, true, humanSide);
  return { gameState: state, combat, humanSide };
}
