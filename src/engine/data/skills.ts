import { SecondarySkillDef, SecondarySkillId } from '../types';

export const SECONDARY_SKILLS: Record<SecondarySkillId, SecondarySkillDef> = {
  logistics: {
    id: 'logistics',
    name: 'Logistics',
    icon: '🥾',
    descriptions: [
      '+10% adventure map movement points.',
      '+20% adventure map movement points.',
      '+30% adventure map movement points.',
    ],
  },
  pathfinding: {
    id: 'pathfinding',
    name: 'Pathfinding',
    icon: '🧭',
    descriptions: [
      'Reduces rough terrain movement penalty by 35%.',
      'Reduces rough terrain movement penalty by 65%.',
      'Eliminates all rough terrain movement penalties.',
    ],
  },
  scouting: {
    id: 'scouting',
    name: 'Scouting',
    icon: '🔭',
    descriptions: [
      '+1 adventure map vision radius.',
      '+2 adventure map vision radius.',
      '+3 adventure map vision radius.',
    ],
  },
  estates: {
    id: 'estates',
    name: 'Estates',
    icon: '💰',
    descriptions: [
      'Generates +150 Gold per day.',
      'Generates +350 Gold per day.',
      'Generates +650 Gold per day.',
    ],
  },
  diplomacy: {
    id: 'diplomacy',
    name: 'Diplomacy',
    icon: '🤝',
    descriptions: [
      'Weaker neutral stacks have a 25% chance to join you.',
      'Weaker neutral stacks have a 45% chance to join you.',
      'Weaker neutral stacks have a 65% chance to join you.',
    ],
  },
  offense: {
    id: 'offense',
    name: 'Offense',
    icon: '⚔️',
    descriptions: [
      '+10% melee damage dealt by your troops.',
      '+20% melee damage dealt by your troops.',
      '+30% melee damage dealt by your troops.',
    ],
  },
  archery: {
    id: 'archery',
    name: 'Archery',
    icon: '🏹',
    descriptions: [
      '+15% ranged damage dealt by your shooters.',
      '+30% ranged damage dealt by your shooters.',
      '+50% ranged damage dealt by your shooters.',
    ],
  },
  armorer: {
    id: 'armorer',
    name: 'Armorer',
    icon: '🛡️',
    descriptions: [
      'Reduces all physical damage taken by 7%.',
      'Reduces all physical damage taken by 14%.',
      'Reduces all physical damage taken by 21%.',
    ],
  },
  leadership: {
    id: 'leadership',
    name: 'Leadership',
    icon: '🦅',
    descriptions: [
      '+1 Morale (chance for an extra combat turn).',
      '+2 Morale (higher chance for an extra combat turn).',
      '+3 Morale (maximum Morale bonus).',
    ],
  },
  luck: {
    id: 'luck',
    name: 'Luck',
    icon: '🍀',
    descriptions: [
      '+1 Luck (chance to deal double damage).',
      '+2 Luck (higher chance to deal double damage).',
      '+3 Luck (maximum Luck bonus).',
    ],
  },
  wisdom: {
    id: 'wisdom',
    name: 'Wisdom',
    icon: '📖',
    descriptions: [
      'Allows learning and casting Level 2 spells.',
      'Allows learning Level 3 spells & +10% Spell Power.',
      'Allows learning Level 3 spells & +20% Spell Power.',
    ],
  },
  necromancy: {
    id: 'necromancy',
    name: 'Necromancy',
    icon: '☠️',
    descriptions: [
      'Raises 15% of fallen living enemies as Bonewalkers after battle.',
      'Raises 25% of fallen living enemies as Bonewalkers after battle.',
      'Raises 35% of fallen living enemies as Bonewalkers after battle.',
    ],
  },
};

export const ALL_SKILL_IDS = Object.keys(SECONDARY_SKILLS) as SecondarySkillId[];

export const SKILL_RANK_NAMES: Record<1 | 2 | 3, string> = {
  1: 'Basic',
  2: 'Advanced',
  3: 'Expert',
};
