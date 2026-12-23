export type FactionId = 'knight' | 'sorceress' | 'warlock' | 'necromancer';

export type TerrainType =
  | 'grass'
  | 'forest'
  | 'volcanic'
  | 'cursed'
  | 'dirt'
  | 'road'
  | 'water'
  | 'mountain';

export type ResourceType =
  | 'gold'
  | 'wood'
  | 'ore'
  | 'mercury'
  | 'sulfur'
  | 'crystal'
  | 'gems';

export type Resources = Record<ResourceType, number>;

export type UnitTrait =
  | 'flying'
  | 'ranged'
  | 'double_shot'
  | 'double_strike'
  | 'no_retaliation'
  | 'unlimited_retaliation'
  | 'jousting'
  | 'magic_resist_25'
  | 'blind_on_hit'
  | 'breath_attack'
  | 'fire_immune'
  | 'spell_immune'
  | 'all_around'
  | 'undead'
  | 'curse_on_hit'
  | 'life_drain'
  | 'death_cloud'
  | 'dread_aura'
  | 'anti_charge'
  | 'undead_bane'
  | 'high_morale';

export interface UnitDef {
  id: string;
  name: string;
  plural: string;
  faction: FactionId;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  attack: number;
  defense: number;
  minDmg: number;
  maxDmg: number;
  hp: number;
  speed: number; // hexes per turn & initiative order
  shots: number; // 0 for melee
  growth: number; // weekly base growth
  cost: Partial<Resources> & { gold: number };
  traits: UnitTrait[];
  aiValue: number;
  sprite: string; // path relative to /assets/
  description: string;
  upgradeLevel?: 0 | 1 | 2;
  baseUnitId?: string;
  upgradesTo?: string;
}

export interface UnitStack {
  unitId: string;
  count: number;
}

export type SecondarySkillId =
  | 'logistics'
  | 'pathfinding'
  | 'scouting'
  | 'estates'
  | 'diplomacy'
  | 'offense'
  | 'archery'
  | 'armorer'
  | 'leadership'
  | 'luck'
  | 'wisdom'
  | 'necromancy';

export type SkillLevel = 1 | 2 | 3; // Basic, Advanced, Expert

export interface SecondarySkillDef {
  id: SecondarySkillId;
  name: string;
  icon: string;
  descriptions: [string, string, string];
}

export type ArtifactSlot =
  | 'weapon'
  | 'shield'
  | 'helm'
  | 'armor'
  | 'boots'
  | 'cloak'
  | 'ring'
  | 'amulet'
  | 'misc';

export interface ArtifactDef {
  id: string;
  name: string;
  slot: ArtifactSlot;
  rarity: 'minor' | 'major' | 'relic';
  icon: string;
  sprite: string;
  description: string;
  bonuses: {
    attack?: number;
    defense?: number;
    spellPower?: number;
    knowledge?: number;
    morale?: number;
    luck?: number;
    movement?: number;
    goldPerDay?: number;
    spellDamagePct?: number;
  };
}

export type SpellId =
  | 'magic_arrow'
  | 'haste'
  | 'slow'
  | 'bless'
  | 'shield'
  | 'lightning_bolt'
  | 'cure'
  | 'curse'
  | 'frost_ring'
  | 'fireball'
  | 'teleport'
  | 'town_portal';

export type SpellTargetType =
  | 'enemy_stack'
  | 'ally_stack'
  | 'any_hex_aoe'
  | 'ring_aoe'
  | 'ally_teleport'
  | 'adventure_town';

export interface SpellDef {
  id: SpellId;
  name: string;
  level: 1 | 2 | 3;
  manaCost: number;
  targetType: SpellTargetType;
  icon: string;
  color: string;
  description: string;
  adventureOnly?: boolean;
}

export type BuildingId =
  | 'town_hall'
  | 'city_hall'
  | 'fort'
  | 'citadel'
  | 'castle'
  | 'tavern'
  | 'marketplace'
  | 'mage_guild_1'
  | 'mage_guild_2'
  | 'mage_guild_3'
  | 'dwelling_1'
  | 'dwelling_2'
  | 'dwelling_3'
  | 'dwelling_4'
  | 'dwelling_5'
  | 'dwelling_6';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  description: string;
  cost: Partial<Resources> & { gold: number };
  requires: BuildingId[];
  dwellingTier?: 1 | 2 | 3 | 4 | 5 | 6;
  // Relative hotspot position on 16:9 town backdrop (percentages)
  hotspot: { x: number; y: number };
}

export interface HeroSpecialtyDef {
  name: string;
  description: string;
  unitIds?: string[];
  unitAttackBonus?: number;
  unitDefenseBonus?: number;
  unitSpeedBonus?: number;
  unitRangedPct?: number;
  spellDamagePct?: number;
  boostedSpells?: SpellId[];
  buffDurationBonus?: number;
  necromancyPctBonus?: number;
  dailyGoldBonus?: number;
  movementBonus?: number;
  visionBonus?: number;
}

export interface FactionDef {
  id: FactionId;
  name: string;
  title: string;
  color: string;
  accentColor: string;
  nativeTerrain: TerrainType;
  townBackdrop: string;
  castleSprite: string;
  heroSprite: string;
  description: string;
  statWeights: { attack: number; defense: number; spellPower: number; knowledge: number };
  startingStats: { attack: number; defense: number; spellPower: number; knowledge: number };
  heroTemplates: Array<{
    id: string;
    name: string;
    title: string;
    portrait: string;
    startingSkill: SecondarySkillId;
    startingSpell: SpellId;
    specialty: HeroSpecialtyDef;
  }>;
  dwellingNames: [string, string, string, string, string, string];
  townNames: string[];
}

export interface Hero {
  id: string;
  templateId: string;
  name: string;
  title: string;
  faction: FactionId;
  ownerId: string;
  portrait: string;
  x: number;
  y: number;
  facing: 'left' | 'right';
  level: number;
  xp: number;
  attack: number;
  defense: number;
  spellPower: number;
  knowledge: number;
  mana: number;
  maxMana: number;
  movement: number;
  maxMovement: number;
  skills: Partial<Record<SecondarySkillId, SkillLevel>>;
  spells: SpellId[];
  army: (UnitStack | null)[]; // 7 army slots
  artifacts: Partial<Record<ArtifactSlot, string>>; // artifact IDs
  backpack: string[]; // unequipped artifact IDs
  visitedObjects: string[]; // one-time map object IDs visited by this hero
  tempMoraleBonus: number;
  tempLuckBonus: number;
  inTownId: string | null;
  plannedTarget?: { x: number; y: number } | null;
  pendingLevelUp?: {
    statIncreased: 'attack' | 'defense' | 'spellPower' | 'knowledge';
    skillChoices: Array<{ skillId: SecondarySkillId; nextLevel: SkillLevel }>;
  };
}

export interface Town {
  id: string;
  name: string;
  faction: FactionId;
  ownerId: string | null; // null = neutral town
  x: number;
  y: number;
  buildings: BuildingId[];
  dwellingUpgrades?: Partial<Record<1 | 2 | 3 | 4 | 5 | 6, number>>;
  builtToday: boolean;
  availableUnits: Record<string, number>; // unitId -> count available to recruit
  garrison: (UnitStack | null)[]; // 7 slots
  visitingHeroId: string | null;
  mageGuildSpells: SpellId[];
}

export type MapObjectType =
  | 'mine'
  | 'resource_pile'
  | 'treasure_chest'
  | 'artifact'
  | 'monster'
  | 'windmill'
  | 'magic_well'
  | 'stat_shrine'
  | 'fountain_luck'
  | 'campfire'
  | 'obelisk'
  | 'watchtower'
  | 'external_dwelling'
  | 'vault';

export interface MapObject {
  id: string;
  type: MapObjectType;
  x: number;
  y: number;
  name: string;
  // Mine
  mineResource?: ResourceType;
  ownerId?: string | null;
  // Resource pile / campfire
  resourceType?: ResourceType;
  resourceAmount?: number;
  goldAmount?: number;
  // Chest
  chestGold?: number;
  chestXp?: number;
  // Artifact
  artifactId?: string;
  // Monster guard
  monsterStack?: UnitStack;
  // Stat shrine
  statBonus?: 'attack' | 'defense' | 'spellPower' | 'knowledge';
  // Weekly visited flag (windmill)
  visitedThisWeek?: boolean;
  // Watchtower visited players
  visitedByPlayerIds?: string[];
  // Flagable External Dwelling
  dwellingFaction?: FactionId;
  dwellingTier?: 1 | 2 | 3 | 4 | 5 | 6;
  dwellingUnitId?: string;
  availableCount?: number;
  // Guarded Vault / Dragon Vault
  vaultKind?: 'crypt' | 'dragon_utopia';
  vaultArmy?: UnitStack[];
  vaultGold?: number;
  vaultArtifactId?: string;
  // Removed/collected
  consumed?: boolean;
}

export interface MapTile {
  x: number;
  y: number;
  terrain: TerrainType;
  decor?: 'tree' | 'rock' | 'flower' | 'ruin' | 'lava' | 'bones' | null;
  passable: boolean;
  townId?: string;
  objectId?: string;
}

export type PlayerColor = 'blue' | 'red' | 'emerald' | 'purple';

export interface Player {
  id: string;
  name: string;
  faction: FactionId;
  color: PlayerColor;
  hexColor: string;
  isAI: boolean;
  eliminated: boolean;
  daysWithoutTown: number;
  resources: Resources;
  explored: number[]; // flattened 0/1 array length width*height for JSON compactness
  tavernHeroPool: string[]; // hero templateIds available to hire
  retreatedHeroes?: Hero[]; // retreated heroes preserved with XP/skills/artifacts for re-hiring at Tavern
}

export type MapSizeOption = 'small' | 'medium' | 'large' | 'huge';
export type DifficultyOption = 'easy' | 'normal' | 'hard' | 'brutal';
export type RichnessOption = 'poor' | 'normal' | 'rich';

export interface NewGameConfig {
  playerFaction: FactionId;
  startingHeroTemplateId: string;
  mapSize: MapSizeOption;
  aiCount: 1 | 2 | 3;
  difficulty: DifficultyOption;
  richness?: RichnessOption;
  seed: number;
  playerName: string;
  revealMap?: boolean;
}

export interface LogEntry {
  id: string;
  day: number;
  week: number;
  month: number;
  text: string;
  kind: 'info' | 'combat' | 'loot' | 'town' | 'warning';
}

export interface PendingChestChoice {
  heroId: string;
  objectId: string;
  gold: number;
  xp: number;
}

export interface PendingJoinOffer {
  heroId: string;
  objectId: string;
  unitId: string;
  count: number;
  sameFaction: boolean;
  hasRoom: boolean;
  combatContext: CombatContext;
}

export interface GameState {
  version: number;
  seed: number;
  mapSize: MapSizeOption;
  difficulty: DifficultyOption;
  width: number;
  height: number;
  day: number; // 1-7
  week: number; // 1-4
  month: number; // 1+
  totalDays: number;
  weekFlavor: string;
  currentPlayerIndex: number;
  players: Player[];
  tiles: MapTile[]; // length width * height
  towns: Town[];
  heroes: Hero[];
  objects: MapObject[];
  selectedHeroId: string | null;
  selectedTownId: string | null;
  logs: LogEntry[];
  winnerPlayerId: string | null;
  pendingChest: PendingChestChoice | null;
  pendingJoinOffer?: PendingJoinOffer | null;
  pendingDwelling?: { heroId: string; objectId: string } | null;
}

// ================= COMBAT TYPES =================

export type CombatSide = 'attacker' | 'defender';

export interface CombatStack {
  id: string;
  side: CombatSide;
  unitId: string;
  count: number;
  initialCount: number;
  currentHp: number; // HP of top creature
  maxHp: number;
  col: number; // 0..10
  row: number; // 0..8
  shotsLeft: number;
  retaliationsLeft: number;
  speedBonus?: number;
  hasActed: boolean;
  hasWaited: boolean;
  isDefending: boolean;
  // Status effects (rounds remaining)
  hasteRounds: number;
  slowRounds: number;
  blessRounds: number;
  curseRounds: number;
  shieldRounds: number;
  blindRounds: number;
  // Visual animation hint
  lastHitAnim?: number;
}

export interface SiegeWallSegment {
  id: string;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  isGate?: boolean;
}

export interface SiegeState {
  fortLevel: 1 | 2 | 3; // 1=Fort, 2=Citadel, 3=Castle
  walls: SiegeWallSegment[];
  moatHexes: Array<{ col: number; row: number }>;
  arrowTowers: number; // 1 for Fort/Citadel, 3 for Castle
  catapultAmmo: number;
  gateDestroyed: boolean;
}

export interface CombatFloatingText {
  id: string;
  col: number;
  row: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface CombatContext {
  terrain: TerrainType;
  attackerHeroId: string;
  defenderHeroId: string | null;
  defenderTownId: string | null;
  defenderObjectId: string | null; // wandering monster
  defenderFaction: FactionId;
  defenderName: string;
  defenderPortrait: string | null;
  isSiege: boolean;
}

export interface CombatResult {
  winner: CombatSide;
  xpGained: number;
  skeletonsRaised: number;
  attackerLosses: Array<{ unitId: string; lost: number }>;
  defenderLosses: Array<{ unitId: string; lost: number }>;
  wasAutoResolved: boolean;
  canReplayManually: boolean;
  capturedTownId?: string | null;
  defeatedHeroId?: string | null;
  lootedArtifacts?: string[];
  fledSide?: CombatSide;
  surrenderGoldPaid?: number;
}

export interface CombatState {
  context: CombatContext;
  round: number;
  tacticsPhase?: boolean;
  tacticsSide?: CombatSide | null;
  stacks: CombatStack[];
  obstacles: Array<{ col: number; row: number; kind: 'rock' | 'log' | 'crystal' }>;
  siege: SiegeState | null;
  turnOrder: string[]; // stack IDs in current round queue
  activeStackId: string | null;
  attackerSpellCastThisRound: boolean;
  defenderSpellCastThisRound: boolean;
  selectedSpell: SpellId | null;
  teleportSourceStackId: string | null;
  combatLog: string[];
  floatingTexts: CombatFloatingText[];
  finished: boolean;
  result: CombatResult | null;
  // Snapshot of GameState prior to battle so user can "Replay Manually" after Auto-Resolve!
  preBattleGameStateJson?: string;
}
