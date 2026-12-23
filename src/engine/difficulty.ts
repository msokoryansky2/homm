import { BuildingId, DifficultyOption, Resources } from './types';

export interface DifficultyProfile {
  id: DifficultyOption;
  label: string;
  campaignDesc: string;
  meleeDesc: string;
  humanStartResources: Resources;
  aiStartResources: Resources;
  humanBonusBuildings: BuildingId[];
  aiBonusBuildings: BuildingId[];
  aiStartTier3Bonus: boolean;
  aiHeroStatBonus: number;
  aiDailyIncomeMult: number;
  aiWeeklyGrowthMult: number;
  aiMaxHeroes: number;
  /** Minimum ratio of AI hero strength / target strength required to attack (lower = more aggressive) */
  aiAggression: number;
  aiHeroHuntRange: number;
  aiObjectScanRange: number;
  aiActionsPerTurn: number;
  /** Multiplier applied to attack & spell damage dealt by AI-controlled armies */
  aiCombatDamageDealtMult: number;
  /** Multiplier applied to attack & spell damage taken by AI-controlled armies */
  aiCombatDamageTakenMult: number;
  meleeEnemyPowerMult: number;
  meleeEnemyLevelOffset: number;
}

export const DIFFICULTY_LEVELS: readonly DifficultyOption[] = [
  'easy',
  'normal',
  'hard',
  'brutal',
] as const;

export const DIFFICULTY_PROFILES: Record<DifficultyOption, DifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    campaignDesc:
      'Generous starting resources & free Fort. Cautious AI with -15% combat damage and +10% damage taken.',
    meleeDesc:
      'Forgiving AI tactics (-15% AI dmg, +10% AI dmg taken) · Matched enemies scale to 78% power.',
    humanStartResources: { gold: 15000, wood: 25, ore: 25, mercury: 8, sulfur: 8, crystal: 8, gems: 8 },
    aiStartResources: { gold: 7000, wood: 12, ore: 12, mercury: 3, sulfur: 3, crystal: 3, gems: 3 },
    humanBonusBuildings: ['fort'],
    aiBonusBuildings: [],
    aiStartTier3Bonus: false,
    aiHeroStatBonus: 0,
    aiDailyIncomeMult: 0.85,
    aiWeeklyGrowthMult: 0.85,
    aiMaxHeroes: 1,
    aiAggression: 1.35,
    aiHeroHuntRange: 16,
    aiObjectScanRange: 24,
    aiActionsPerTurn: 5,
    aiCombatDamageDealtMult: 0.85,
    aiCombatDamageTakenMult: 1.1,
    meleeEnemyPowerMult: 0.78,
    meleeEnemyLevelOffset: -2,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    campaignDesc:
      'Equal starting resources and fair 100% combat damage. Smart tactical AI that expands steadily with up to 2 heroes.',
    meleeDesc:
      'Smart tactical AI with fair 100% combat damage · Matched enemies scale to 100% power.',
    humanStartResources: { gold: 10000, wood: 18, ore: 18, mercury: 6, sulfur: 6, crystal: 6, gems: 6 },
    aiStartResources: { gold: 10000, wood: 18, ore: 18, mercury: 6, sulfur: 6, crystal: 6, gems: 6 },
    humanBonusBuildings: [],
    aiBonusBuildings: [],
    aiStartTier3Bonus: false,
    aiHeroStatBonus: 0,
    aiDailyIncomeMult: 1.0,
    aiWeeklyGrowthMult: 1.0,
    aiMaxHeroes: 2,
    aiAggression: 1.08,
    aiHeroHuntRange: 22,
    aiObjectScanRange: 28,
    aiActionsPerTurn: 6,
    aiCombatDamageDealtMult: 1.0,
    aiCombatDamageTakenMult: 1.0,
    meleeEnemyPowerMult: 1.0,
    meleeEnemyLevelOffset: 0,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    campaignDesc:
      'Aggressive AI starts with a Fort, Mage Guild, +25% income, +20% town growth, up to 3 heroes, +1 hero stats, and +15% dmg / -10% dmg taken in battle.',
    meleeDesc:
      'Ruthless AI tactics (+15% AI dmg, -10% AI dmg taken) · Matched enemies scale to 130% power (+2 Lv).',
    humanStartResources: { gold: 7500, wood: 12, ore: 12, mercury: 3, sulfur: 3, crystal: 3, gems: 3 },
    aiStartResources: { gold: 16000, wood: 28, ore: 28, mercury: 10, sulfur: 10, crystal: 10, gems: 10 },
    humanBonusBuildings: [],
    aiBonusBuildings: ['fort', 'mage_guild_1'],
    aiStartTier3Bonus: false,
    aiHeroStatBonus: 1,
    aiDailyIncomeMult: 1.25,
    aiWeeklyGrowthMult: 1.2,
    aiMaxHeroes: 3,
    aiAggression: 0.85,
    aiHeroHuntRange: 38,
    aiObjectScanRange: 36,
    aiActionsPerTurn: 8,
    aiCombatDamageDealtMult: 1.15,
    aiCombatDamageTakenMult: 0.9,
    meleeEnemyPowerMult: 1.3,
    meleeEnemyLevelOffset: 2,
  },
  brutal: {
    id: 'brutal',
    label: 'Brutal',
    campaignDesc:
      'Relentless warlord AI starts with Citadel, Mage Guild & Tier 3 dwelling, +60% income, +45% growth, up to 4 heroes hunting map-wide, +3 hero stats, and +35% dmg / -22% dmg taken in battle.',
    meleeDesc:
      'Relentless elite AI (+35% AI dmg, -22% AI dmg taken) · Matched enemies scale to 160% power (+4 Lv).',
    humanStartResources: { gold: 5000, wood: 8, ore: 8, mercury: 1, sulfur: 1, crystal: 1, gems: 1 },
    aiStartResources: { gold: 24000, wood: 40, ore: 40, mercury: 16, sulfur: 16, crystal: 16, gems: 16 },
    humanBonusBuildings: [],
    aiBonusBuildings: ['fort', 'citadel', 'mage_guild_1', 'dwelling_3'],
    aiStartTier3Bonus: true,
    aiHeroStatBonus: 3,
    aiDailyIncomeMult: 1.6,
    aiWeeklyGrowthMult: 1.45,
    aiMaxHeroes: 4,
    aiAggression: 0.72,
    aiHeroHuntRange: 999,
    aiObjectScanRange: 48,
    aiActionsPerTurn: 10,
    aiCombatDamageDealtMult: 1.35,
    aiCombatDamageTakenMult: 0.78,
    meleeEnemyPowerMult: 1.6,
    meleeEnemyLevelOffset: 4,
  },
};

export function getDifficultyProfile(difficulty?: DifficultyOption | string): DifficultyProfile {
  if (difficulty && difficulty in DIFFICULTY_PROFILES) {
    return DIFFICULTY_PROFILES[difficulty as DifficultyOption];
  }
  return DIFFICULTY_PROFILES.normal;
}
