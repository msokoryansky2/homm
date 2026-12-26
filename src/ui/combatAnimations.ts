import { findCombatHexPath, hexDistance } from '../engine/combat';
import { SPELLS } from '../engine/data/spells';
import { UNITS } from '../engine/data/units';
import { CombatStack, CombatState, SpellId } from '../engine/types';

export interface HexCoord {
  col: number;
  row: number;
}

export type ProjectileStyle =
  | 'arrow'
  | 'nature_orb'
  | 'death_cloud'
  | 'boulder'
  | 'tower_arrow'
  | 'magic_arrow'
  | 'fireball_meteor';

export type CreatureGait =
  | 'gallop'
  | 'fly_dragon'
  | 'fly_agile'
  | 'heavy_stomp'
  | 'shamble'
  | 'spectral_glide'
  | 'agile_march';

export type MeleeVfxStyle =
  | 'lance_thrust'
  | 'holy_smite'
  | 'heavy_cleave'
  | 'claw_rend'
  | 'dragon_breath'
  | 'bone_breath'
  | 'hydra_sweep'
  | 'vampire_bite'
  | 'curse_strike'
  | 'fairy_dart'
  | 'sword_slash';

export interface CreatureAnimProfile {
  gait: CreatureGait;
  meleeStyle: MeleeVfxStyle;
  wingMeshAmp: number; // 0 for ground units; >0 triggers real vertical wing-flap strip mesh
  bodyWaveAmp: number; // >0 triggers subtle horizontal sway/cloak/neck ripple
  trailTint: string | null;
  hasAfterimages: boolean;
  heavyFootsteps: boolean;
  isUndead: boolean;
  isFiery: boolean;
}

export function getCreatureAnimProfile(unitId: string): CreatureAnimProfile {
  const u = UNITS[unitId];
  const isUndead = Boolean(u?.traits.includes('undead'));
  const isFlying = Boolean(u?.traits.includes('flying'));

  // Dragons & Phoenix — majestic wingbeats, fiery/frost breath, sweeping dives
  if (unitId === 'green_dragon' || unitId === 'red_dragon' || unitId === 'black_dragon') {
    return {
      gait: 'fly_dragon',
      meleeStyle: 'dragon_breath',
      wingMeshAmp: 0.145,
      bodyWaveAmp: 0.025,
      trailTint: unitId === 'green_dragon' ? 'rgba(134, 239, 172, 0.55)' : 'rgba(251, 146, 60, 0.65)',
      hasAfterimages: false,
      heavyFootsteps: true,
      isUndead: false,
      isFiery: true,
    };
  }
  if (unitId === 'phoenix') {
    return {
      gait: 'fly_dragon',
      meleeStyle: 'dragon_breath',
      wingMeshAmp: 0.16,
      bodyWaveAmp: 0.045,
      trailTint: 'rgba(253, 224, 71, 0.78)',
      hasAfterimages: true,
      heavyFootsteps: false,
      isUndead: false,
      isFiery: true,
    };
  }
  if (unitId === 'bone_dragon') {
    return {
      gait: 'fly_dragon',
      meleeStyle: 'bone_breath',
      wingMeshAmp: 0.14,
      bodyWaveAmp: 0.03,
      trailTint: 'rgba(103, 232, 249, 0.58)',
      hasAfterimages: true,
      heavyFootsteps: true,
      isUndead: true,
      isFiery: false,
    };
  }

  // Agile flyers — Sprite, Gargoyle, Griffin, Vampire / Vampire Lord
  if (unitId === 'sprite') {
    return {
      gait: 'fly_agile',
      meleeStyle: 'fairy_dart',
      wingMeshAmp: 0.15,
      bodyWaveAmp: 0.04,
      trailTint: 'rgba(254, 240, 138, 0.72)',
      hasAfterimages: false,
      heavyFootsteps: false,
      isUndead: false,
      isFiery: false,
    };
  }
  if (unitId === 'vampire' || unitId === 'vampire_lord') {
    return {
      gait: 'fly_agile',
      meleeStyle: 'vampire_bite',
      wingMeshAmp: 0.11,
      bodyWaveAmp: 0.045,
      trailTint: 'rgba(190, 24, 93, 0.62)',
      hasAfterimages: true,
      heavyFootsteps: false,
      isUndead: true,
      isFiery: false,
    };
  }
  if (unitId === 'griffin' || unitId === 'gargoyle') {
    return {
      gait: 'fly_agile',
      meleeStyle: 'claw_rend',
      wingMeshAmp: unitId === 'griffin' ? 0.145 : 0.125,
      bodyWaveAmp: 0,
      trailTint: unitId === 'griffin' ? 'rgba(254, 249, 195, 0.45)' : 'rgba(148, 163, 184, 0.45)',
      hasAfterimages: false,
      heavyFootsteps: unitId === 'gargoyle',
      isUndead: false,
      isFiery: false,
    };
  }

  // Galloping cavalry & equine beasts
  if (unitId === 'cavalier' || unitId === 'champion') {
    return {
      gait: 'gallop',
      meleeStyle: 'lance_thrust',
      wingMeshAmp: 0,
      bodyWaveAmp: 0.015,
      trailTint: 'rgba(253, 224, 71, 0.72)',
      hasAfterimages: true,
      heavyFootsteps: true,
      isUndead: false,
      isFiery: false,
    };
  }
  if (unitId === 'unicorn') {
    return {
      gait: 'gallop',
      meleeStyle: 'lance_thrust',
      wingMeshAmp: 0,
      bodyWaveAmp: 0.02,
      trailTint: 'rgba(233, 213, 255, 0.72)',
      hasAfterimages: true,
      heavyFootsteps: false,
      isUndead: false,
      isFiery: false,
    };
  }
  if (unitId === 'centaur') {
    return {
      gait: 'gallop',
      meleeStyle: 'sword_slash',
      wingMeshAmp: 0,
      bodyWaveAmp: 0,
      trailTint: 'rgba(214, 192, 155, 0.48)',
      hasAfterimages: false,
      heavyFootsteps: false,
      isUndead: false,
      isFiery: false,
    };
  }

  // Spectral gliding casters
  if (unitId === 'lich' || unitId === 'power_lich') {
    return {
      gait: 'spectral_glide',
      meleeStyle: 'curse_strike',
      wingMeshAmp: 0,
      bodyWaveAmp: 0.048,
      trailTint: 'rgba(52, 211, 153, 0.58)',
      hasAfterimages: true,
      heavyFootsteps: false,
      isUndead: true,
      isFiery: false,
    };
  }

  // Heavy stomping titans, bruisers & holy knights
  if (unitId === 'hydra') {
    return {
      gait: 'heavy_stomp',
      meleeStyle: 'hydra_sweep',
      wingMeshAmp: 0,
      bodyWaveAmp: 0.055,
      trailTint: 'rgba(74, 222, 128, 0.45)',
      hasAfterimages: false,
      heavyFootsteps: true,
      isUndead: false,
      isFiery: false,
    };
  }
  if (unitId === 'minotaur' || unitId === 'minotaur_king' || unitId === 'dwarf' || unitId === 'battle_dwarf') {
    return {
      gait: 'heavy_stomp',
      meleeStyle: 'heavy_cleave',
      wingMeshAmp: 0,
      bodyWaveAmp: 0,
      trailTint: null,
      hasAfterimages: false,
      heavyFootsteps: unitId === 'minotaur' || unitId === 'minotaur_king',
      isUndead: false,
      isFiery: false,
    };
  }
  if (unitId === 'paladin' || unitId === 'crusader') {
    return {
      gait: 'heavy_stomp',
      meleeStyle: 'holy_smite',
      wingMeshAmp: 0,
      bodyWaveAmp: 0.018,
      trailTint: 'rgba(254, 240, 138, 0.65)',
      hasAfterimages: unitId === 'crusader',
      heavyFootsteps: true,
      isUndead: false,
      isFiery: false,
    };
  }

  // Undead shamblers
  if (unitId === 'zombie' || unitId === 'mutant_zombie' || unitId === 'mummy' || unitId === 'royal_mummy') {
    return {
      gait: 'shamble',
      meleeStyle: 'curse_strike',
      wingMeshAmp: 0,
      bodyWaveAmp: unitId === 'mummy' || unitId === 'royal_mummy' ? 0.025 : 0,
      trailTint: 'rgba(167, 139, 250, 0.4)',
      hasAfterimages: false,
      heavyFootsteps: false,
      isUndead: true,
      isFiery: false,
    };
  }
  if (unitId === 'skeleton') {
    return {
      gait: 'shamble',
      meleeStyle: 'sword_slash',
      wingMeshAmp: 0,
      bodyWaveAmp: 0,
      trailTint: null,
      hasAfterimages: false,
      heavyFootsteps: false,
      isUndead: true,
      isFiery: false,
    };
  }

  // Pikemen / lance infantry
  if (unitId === 'pikeman' || unitId === 'veteran_pikeman') {
    return {
      gait: 'agile_march',
      meleeStyle: 'lance_thrust',
      wingMeshAmp: 0,
      bodyWaveAmp: 0,
      trailTint: null,
      hasAfterimages: false,
      heavyFootsteps: false,
      isUndead: false,
      isFiery: false,
    };
  }

  // Default agile marchers (Squire, Swordsmen, Archers, Elves, Druids)
  return {
    gait: isFlying ? 'fly_agile' : 'agile_march',
    meleeStyle: 'sword_slash',
    wingMeshAmp: isFlying ? 0.12 : 0,
    bodyWaveAmp: unitId === 'druid' || unitId === 'greater_druid' ? 0.032 : 0,
    trailTint: unitId === 'druid' || unitId === 'greater_druid' ? 'rgba(134, 239, 172, 0.45)' : null,
    hasAfterimages: false,
    heavyFootsteps: false,
    isUndead,
    isFiery: false,
  };
}

export interface MoveAnim {
  kind: 'move';
  stackId: string;
  unitId: string;
  path: HexCoord[];
  flying: boolean;
  jousting: boolean;
  hasted: boolean;
  gait: CreatureGait;
  startMs: number;
  endMs: number;
}

export interface MeleeAnim {
  kind: 'melee';
  attackerId: string;
  attackerUnitId: string;
  targetIds: string[];
  fromHex: HexCoord;
  toHex: HexCoord;
  startMs: number;
  impactMs: number;
  secondImpactMs: number | null;
  endMs: number;
  isRetaliation: boolean;
  doubleStrike: boolean;
  fireBreath: boolean;
  allAround: boolean;
  lifeDrain: boolean;
  meleeStyle: MeleeVfxStyle;
}

export interface DefendAnim {
  kind: 'defend';
  stackId: string;
  hex: HexCoord;
  startMs: number;
  endMs: number;
}

export interface ProjectileAnim {
  kind: 'projectile';
  attackerId: string | null;
  attackerUnitId: string | null;
  attackerCount: number;
  targetIds: string[];
  fromHex: HexCoord;
  toHex: HexCoord;
  style: ProjectileStyle;
  startMs: number;
  launchMs: number;
  impactMs: number;
  endMs: number;
  doubleShot: boolean;
  aoeCloud: boolean;
}

export interface HitAnim {
  kind: 'hit';
  stackId: string;
  unitId: string;
  fromHex: HexCoord;
  startMs: number;
  endMs: number;
  died: boolean;
  heavy: boolean;
  flashColor: string;
}

export interface SpellVfxAnim {
  kind: 'spell';
  spellId: SpellId;
  targetHex: HexCoord;
  color: string;
  startMs: number;
  impactMs: number;
  endMs: number;
}

export type CombatAnimPhase = MoveAnim | MeleeAnim | ProjectileAnim | HitAnim | SpellVfxAnim | DefendAnim;

export interface CombatAnimSequence {
  prevState: CombatState;
  nextState: CombatState;
  startTime: number;
  totalDuration: number;
  phases: CombatAnimPhase[];
  /** Per-stack millisecond at which displayed count/HP flips from prevState to nextState */
  stackCommitMs: Map<string, number>;
  /** Exact millisecond when siege wall damage visibly commits */
  wallCommitMs: number;
}

export interface StackAfterimage {
  x: number;
  y: number;
  liftY: number;
  opacity: number;
  tint: string;
}

export interface StackRenderPose {
  x: number;
  y: number;
  liftY: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
  rotation: number;
  facingLeft: boolean;
  hitFlash: number; // 0..1
  hitFlashColor: string;
  opacity: number; // 0..1
  displayCount: number;
  visible: boolean;
  shadowScale: number;
  wingFlap: number; // -1..+1 vertical strip-mesh wing deformation
  bodyWave: number; // -1..+1 horizontal strip-mesh neck/cloak sway
  afterimages: StackAfterimage[];
}

export interface SpellCastHint {
  spellId: SpellId;
  targetHex: HexCoord;
}

const HIT_STOP_MS = 38;

function getProjectileStyleForUnit(unitId: string): ProjectileStyle {
  if (unitId === 'druid' || unitId === 'greater_druid') return 'nature_orb';
  if (unitId === 'lich' || unitId === 'power_lich') return 'death_cloud';
  return 'arrow';
}

function getFlashColorForMelee(style: MeleeVfxStyle): string {
  switch (style) {
    case 'holy_smite':
      return '#fef08a';
    case 'bone_breath':
      return '#a5f3fc';
    case 'hydra_sweep':
    case 'curse_strike':
      return '#86efac';
    case 'dragon_breath':
      return '#fdba74';
    case 'fairy_dart':
      return '#f5d0fe';
    default:
      return '#fca5a5';
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * Computes a hit-stop warped time so attacker & target momentarily freeze at peak strike impact
 * for 38ms — creating crisp, heavy Darkest Dungeon / fighting-game tactile punch!
 */
function applyHitStop(elapsedMs: number, impactMs: number, durationMs = HIT_STOP_MS): number {
  if (elapsedMs <= impactMs) return elapsedMs;
  if (elapsedMs < impactMs + durationMs) return impactMs;
  return elapsedMs - durationMs;
}

/**
 * Automatically builds a rich, tightly choreographed combat animation sequence by diffing
 * prevCombat -> nextCombat (works identically for BOTH human actions AND AI actions!).
 */
export function buildCombatAnimation(
  prevCombat: CombatState,
  nextCombat: CombatState,
  spellHint?: SpellCastHint,
  opts?: { fastDefend?: boolean }
): CombatAnimSequence | null {
  const phases: CombatAnimPhase[] = [];
  const stackCommitMs = new Map<string, number>();
  let cursor = 0;
  let wallCommitMs = 0;

  // 1. Spell cast transition (works for BOTH Human spell casts AND AI Hero spell casts!)
  const spellDamagedIds = new Set<string>();
  if (spellHint) {
    const sp = SPELLS[spellHint.spellId];
    const startMs = 0;
    const isProjectileSpell = spellHint.spellId === 'magic_arrow' || spellHint.spellId === 'fireball';
    const isDamageSpell =
      spellHint.spellId === 'magic_arrow' ||
      spellHint.spellId === 'lightning_bolt' ||
      spellHint.spellId === 'fireball' ||
      spellHint.spellId === 'frost_ring';
    const impactMs = isProjectileSpell ? 260 : 185;
    const endMs = impactMs + 280;

    if (isProjectileSpell) {
      const casterCol = prevCombat.activeStackId
        ? prevCombat.stacks.find((s) => s.id === prevCombat.activeStackId)?.side === 'attacker'
          ? 0
          : 10
        : 0;
      phases.push({
        kind: 'projectile',
        attackerId: null,
        attackerUnitId: null,
        attackerCount: 1,
        targetIds: [],
        fromHex: { col: casterCol, row: spellHint.spellId === 'fireball' ? 1 : 4 },
        toHex: spellHint.targetHex,
        style: spellHint.spellId === 'fireball' ? 'fireball_meteor' : 'magic_arrow',
        startMs,
        launchMs: 0,
        impactMs,
        endMs: impactMs + 170,
        doubleShot: false,
        aoeCloud: false,
      });
    }

    phases.push({
      kind: 'spell',
      spellId: spellHint.spellId,
      targetHex: spellHint.targetHex,
      color: sp.color,
      startMs,
      impactMs,
      endMs,
    });

    const spellFlash =
      spellHint.spellId === 'fireball'
        ? '#fdba74'
        : spellHint.spellId === 'frost_ring' || spellHint.spellId === 'lightning_bolt'
          ? '#93c5fd'
          : '#fca5a5';

    // Determine whether this was a human hero-only spell cast (activeStack hasn't acted/changed)
    const heroOnlySpell =
      !nextCombat.finished &&
      prevCombat.activeStackId === nextCombat.activeStackId &&
      prevCombat.round === nextCombat.round &&
      (() => {
        const pa = prevCombat.stacks.find((s) => s.id === prevCombat.activeStackId);
        const na = nextCombat.stacks.find((s) => s.id === prevCombat.activeStackId);
        return Boolean(pa && na && pa.col === na.col && pa.row === na.row && pa.shotsLeft === na.shotsLeft && !na.hasActed);
      })();

    if (isDamageSpell) {
      for (const prevS of prevCombat.stacks) {
        if (prevS.count <= 0) continue;
        const nextS = nextCombat.stacks.find((s) => s.id === prevS.id);
        if (!nextS) continue;
        // For AI combined spell+unit turn, tag hexes within the spell's blast area
        const inSpellArea =
          heroOnlySpell ||
          (spellHint.spellId === 'fireball'
            ? hexDistance(prevS.col, prevS.row, spellHint.targetHex.col, spellHint.targetHex.row) <= 1
            : spellHint.spellId === 'frost_ring'
              ? hexDistance(prevS.col, prevS.row, spellHint.targetHex.col, spellHint.targetHex.row) === 1
              : prevS.col === spellHint.targetHex.col && prevS.row === spellHint.targetHex.row);
        if (inSpellArea && (nextS.count < prevS.count || nextS.currentHp < prevS.currentHp)) {
          spellDamagedIds.add(prevS.id);
          stackCommitMs.set(prevS.id, impactMs);
          phases.push({
            kind: 'hit',
            stackId: prevS.id,
            unitId: prevS.unitId,
            fromHex: spellHint.targetHex,
            startMs: impactMs,
            endMs: impactMs + 260,
            died: nextS.count <= 0,
            heavy: spellHint.spellId === 'fireball' || spellHint.spellId === 'lightning_bolt',
            flashColor: spellFlash,
          });
        }
      }
    }

    if (heroOnlySpell || nextCombat.finished) {
      return {
        prevState: prevCombat,
        nextState: nextCombat,
        startTime: performance.now(),
        totalDuration: Math.max(endMs, impactMs + 280),
        phases,
        stackCommitMs,
        wallCommitMs: 0,
      };
    }

    // AI Hero cast a spell AND then its active stack acted right after: sequence the unit action right after spell impact!
    cursor = isDamageSpell ? impactMs + 170 : impactMs + 110;
  }

  // 2. Unit Action Transition (Move, Melee Attack + Retaliation, Ranged Shot)
  const actorId = prevCombat.activeStackId;
  const prevActor = actorId ? prevCombat.stacks.find((s) => s.id === actorId && s.count > 0) : null;
  const nextActor = actorId ? nextCombat.stacks.find((s) => s.id === actorId) : null;

  if (prevActor && nextActor) {
    const actorUnit = UNITS[prevActor.unitId];
    const actorProf = getCreatureAnimProfile(prevActor.unitId);
    const moved = prevActor.col !== nextActor.col || prevActor.row !== nextActor.row;

    // 2a. Approach / Movement Phase (gait-tuned cadence!)
    if (moved) {
      const path = findCombatHexPath(prevCombat, prevActor, nextActor.col, nextActor.row);
      const flying = actorUnit.traits.includes('flying');
      const steps = Math.max(1, path.length - 1);
      const perStep =
        actorProf.gait === 'gallop'
          ? 112
          : actorProf.gait === 'heavy_stomp' || actorProf.gait === 'shamble'
            ? 142
            : actorProf.gait === 'spectral_glide'
              ? 118
              : 124;
      const moveDur = flying
        ? Math.min(540, Math.max(290, hexDistance(prevActor.col, prevActor.row, nextActor.col, nextActor.row) * 74))
        : Math.min(740, Math.max(155, steps * perStep));

      phases.push({
        kind: 'move',
        stackId: prevActor.id,
        unitId: prevActor.unitId,
        path,
        flying,
        jousting: actorUnit.traits.includes('jousting'),
        hasted: prevActor.hasteRounds > 0,
        gait: actorProf.gait,
        startMs: cursor,
        endMs: cursor + moveDur,
      });
      cursor += moveDur;
    }

    // 2b. Check which enemy stacks were damaged by the unit itself (excluding enemies only hit by an AI Hero spell!)
    const usedShot = nextActor.shotsLeft < prevActor.shotsLeft;
    const damagedEnemies: Array<{ prev: CombatStack; next: CombatStack }> = [];
    for (const prevS of prevCombat.stacks) {
      if (prevS.count <= 0 || prevS.side === prevActor.side) continue;
      const nextS = nextCombat.stacks.find((s) => s.id === prevS.id);
      if (!nextS) continue;
      if (nextS.count < prevS.count || nextS.currentHp < prevS.currentHp) {
        const dFromActor = hexDistance(nextActor.col, nextActor.row, prevS.col, prevS.row);
        const couldBeUnitMelee = dFromActor <= (actorUnit.traits.includes('breath_attack') ? 2 : 1);
        if (spellDamagedIds.has(prevS.id) && !usedShot && !couldBeUnitMelee) continue;
        // Also ignore non-ranged damage to distant units (e.g., siege arrow tower or spell damage)
        if (!usedShot && !couldBeUnitMelee) continue;
        damagedEnemies.push({ prev: prevS, next: nextS });
      }
    }

    const primaryTarget =
      damagedEnemies.length > 0
        ? damagedEnemies.reduce((best, cur) => {
            const bd = hexDistance(nextActor.col, nextActor.row, best.prev.col, best.prev.row);
            const cd = hexDistance(nextActor.col, nextActor.row, cur.prev.col, cur.prev.row);
            return cd < bd ? cur : best;
          }, damagedEnemies[0])
        : null;

    if (primaryTarget) {
      const isRanged =
        usedShot ||
        (actorUnit.traits.includes('ranged') &&
          hexDistance(nextActor.col, nextActor.row, primaryTarget.prev.col, primaryTarget.prev.row) > 1);

      if (isRanged) {
        // Ranged draw/cast -> flying volley -> target stricken!
        const dist = hexDistance(nextActor.col, nextActor.row, primaryTarget.prev.col, primaryTarget.prev.row);
        const style = getProjectileStyleForUnit(prevActor.unitId);
        const drawMs = style === 'arrow' ? 135 : 155;
        const flightMs = Math.min(350, Math.max(185, dist * 43));
        const startMs = cursor;
        const launchMs = startMs + drawMs;
        const impactMs = launchMs + flightMs;
        const doubleShot = actorUnit.traits.includes('double_shot');
        const secondVolleyDelay = 125;
        const lastImpactMs = doubleShot ? impactMs + secondVolleyDelay : impactMs;
        const endMs = lastImpactMs + 240;

        phases.push({
          kind: 'projectile',
          attackerId: prevActor.id,
          attackerUnitId: prevActor.unitId,
          attackerCount: prevActor.count,
          targetIds: damagedEnemies.map((d) => d.prev.id),
          fromHex: { col: nextActor.col, row: nextActor.row },
          toHex: { col: primaryTarget.prev.col, row: primaryTarget.prev.row },
          style,
          startMs,
          launchMs,
          impactMs,
          endMs: lastImpactMs + 190,
          doubleShot,
          aoeCloud: actorUnit.traits.includes('death_cloud'),
        });

        const flashColor =
          style === 'death_cloud' ? '#86efac' : style === 'nature_orb' ? '#bef264' : '#fca5a5';

        for (const d of damagedEnemies) {
          stackCommitMs.set(d.prev.id, lastImpactMs);
          if (doubleShot) {
            // Two distinct recoil flinches synchronized to both volleys!
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: impactMs,
              endMs: impactMs + 135,
              died: false,
              heavy: false,
              flashColor,
            });
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: lastImpactMs,
              endMs: lastImpactMs + 250,
              died: d.next.count <= 0,
              heavy: false,
              flashColor,
            });
          } else {
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: impactMs,
              endMs: impactMs + 255,
              died: d.next.count <= 0,
              heavy: style === 'death_cloud',
              flashColor,
            });
          }
        }
        cursor = endMs;
      } else {
        // Melee Strike Lunge -> Hit-Stop -> Stricken Reaction -> Optional Retaliation!
        const doubleStrike = actorUnit.traits.includes('double_strike');
        const fireBreath = actorUnit.traits.includes('breath_attack');
        const allAround = actorUnit.traits.includes('all_around');
        const lifeDrain = actorUnit.traits.includes('life_drain');
        const heavyHit =
          fireBreath ||
          allAround ||
          actorProf.meleeStyle === 'heavy_cleave' ||
          actorProf.meleeStyle === 'holy_smite' ||
          actorUnit.traits.includes('jousting') ||
          actorUnit.tier >= 5;

        const startMs = cursor;
        const impactMs = startMs + 155;
        const secondImpactMs = doubleStrike ? startMs + 345 : null;
        const strikeEndMs = startMs + (doubleStrike ? 495 : 325);
        const flashColor = getFlashColorForMelee(actorProf.meleeStyle);

        phases.push({
          kind: 'melee',
          attackerId: prevActor.id,
          attackerUnitId: prevActor.unitId,
          targetIds: damagedEnemies.map((d) => d.prev.id),
          fromHex: { col: nextActor.col, row: nextActor.row },
          toHex: { col: primaryTarget.prev.col, row: primaryTarget.prev.row },
          startMs,
          impactMs,
          secondImpactMs,
          endMs: strikeEndMs,
          isRetaliation: false,
          doubleStrike,
          fireBreath,
          allAround,
          lifeDrain,
          meleeStyle: actorProf.meleeStyle,
        });

        for (const d of damagedEnemies) {
          stackCommitMs.set(d.prev.id, secondImpactMs ?? impactMs);
          if (secondImpactMs !== null) {
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: impactMs,
              endMs: impactMs + 165,
              died: false,
              heavy: heavyHit,
              flashColor,
            });
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: secondImpactMs,
              endMs: secondImpactMs + 270,
              died: d.next.count <= 0,
              heavy: heavyHit,
              flashColor,
            });
          } else {
            phases.push({
              kind: 'hit',
              stackId: d.prev.id,
              unitId: d.prev.unitId,
              fromHex: { col: nextActor.col, row: nextActor.row },
              startMs: impactMs,
              endMs: impactMs + (d.next.count <= 0 ? 310 : 265),
              died: d.next.count <= 0,
              heavy: heavyHit,
              flashColor,
            });
          }
        }

        cursor = Math.max(strikeEndMs, (secondImpactMs ?? impactMs) + 250);

        // Did the primary target retaliate back against the attacker?
        const actorTookDmg =
          nextActor.count < prevActor.count || nextActor.currentHp < prevActor.currentHp;
        const targetRetaliated =
          primaryTarget.next.count > 0 &&
          (primaryTarget.next.retaliationsLeft < primaryTarget.prev.retaliationsLeft || actorTookDmg);

        if (actorTookDmg && targetRetaliated) {
          const retProf = getCreatureAnimProfile(primaryTarget.prev.unitId);
          const retUnit = UNITS[primaryTarget.prev.unitId];
          const retStart = cursor + 65;
          const retImpact = retStart + 150;
          const retEnd = retStart + 305;

          phases.push({
            kind: 'melee',
            attackerId: primaryTarget.prev.id,
            attackerUnitId: primaryTarget.prev.unitId,
            targetIds: [prevActor.id],
            fromHex: { col: primaryTarget.prev.col, row: primaryTarget.prev.row },
            toHex: { col: nextActor.col, row: nextActor.row },
            startMs: retStart,
            impactMs: retImpact,
            secondImpactMs: null,
            endMs: retEnd,
            isRetaliation: true,
            doubleStrike: false,
            fireBreath: retUnit.traits.includes('breath_attack'),
            allAround: false,
            lifeDrain: retUnit.traits.includes('life_drain'),
            meleeStyle: retProf.meleeStyle,
          });

          stackCommitMs.set(prevActor.id, retImpact);
          phases.push({
            kind: 'hit',
            stackId: prevActor.id,
            unitId: prevActor.unitId,
            fromHex: { col: primaryTarget.prev.col, row: primaryTarget.prev.row },
            startMs: retImpact,
            endMs: retImpact + (nextActor.count <= 0 ? 310 : 260),
            died: nextActor.count <= 0,
            heavy: retUnit.tier >= 5 || retUnit.traits.includes('breath_attack'),
            flashColor: getFlashColorForMelee(retProf.meleeStyle),
          });

          cursor = retImpact + 275;
        }
      }
    } else if (!moved && !prevActor.isDefending && nextActor.isDefending) {
      const defDur = opts?.fastDefend ? 190 : 340;
      phases.push({
        kind: 'defend',
        stackId: prevActor.id,
        hex: { col: prevActor.col, row: prevActor.row },
        startMs: cursor,
        endMs: cursor + defDur,
      });
      cursor += defDur;
    }
  }

  // 3. Castle Siege Round-Start Catapult Boulder & Arrow Tower Volleys (when round incremented!)
  if (nextCombat.siege && prevCombat.siege && nextCombat.round > prevCombat.round) {
    let siegeOffset = cursor + (cursor > 0 ? 70 : 0);

    const hitWall = nextCombat.siege.walls.find((nw) => {
      const pw = prevCombat.siege!.walls.find((w) => w.id === nw.id);
      return pw && nw.hp < pw.hp;
    });
    if (hitWall) {
      const startMs = siegeOffset;
      const impactMs = startMs + 350;
      wallCommitMs = impactMs;
      phases.push({
        kind: 'projectile',
        attackerId: null,
        attackerUnitId: null,
        attackerCount: 1,
        targetIds: [],
        fromHex: { col: 0, row: 7 },
        toHex: { col: 7, row: hitWall.row },
        style: 'boulder',
        startMs,
        launchMs: startMs,
        impactMs,
        endMs: impactMs + 240,
        doubleShot: false,
        aoeCloud: false,
      });
      siegeOffset = impactMs + 170;
    }

    for (const prevS of prevCombat.stacks) {
      if (prevS.side !== 'attacker' || prevS.count <= 0) continue;
      if (stackCommitMs.has(prevS.id)) continue;
      const nextS = nextCombat.stacks.find((s) => s.id === prevS.id);
      if (!nextS) continue;
      if (nextS.count < prevS.count || nextS.currentHp < prevS.currentHp) {
        const startMs = siegeOffset;
        const impactMs = startMs + 260;
        const towerRow = prevS.row <= 4 ? 1 : 7;
        phases.push({
          kind: 'projectile',
          attackerId: null,
          attackerUnitId: null,
          attackerCount: 3,
          targetIds: [prevS.id],
          fromHex: { col: 7, row: towerRow },
          toHex: { col: nextS.col, row: nextS.row },
          style: 'tower_arrow',
          startMs,
          launchMs: startMs,
          impactMs,
          endMs: impactMs + 170,
          doubleShot: false,
          aoeCloud: false,
        });
        stackCommitMs.set(prevS.id, impactMs);
        phases.push({
          kind: 'hit',
          stackId: prevS.id,
          unitId: prevS.unitId,
          fromHex: { col: 7, row: towerRow },
          startMs: impactMs,
          endMs: impactMs + 240,
          died: nextS.count <= 0,
          heavy: false,
          flashColor: '#fca5a5',
        });
        siegeOffset = impactMs + 150;
      }
    }
    cursor = Math.max(cursor, siegeOffset);
  }

  if (phases.length === 0) return null;

  return {
    prevState: prevCombat,
    nextState: nextCombat,
    startTime: performance.now(),
    totalDuration: Math.max(240, cursor + 45),
    phases,
    stackCommitMs,
    wallCommitMs,
  };
}

/**
 * Evaluates a creature's movement position & lift at any normalized progress u (0..1)
 * — shared by live pose calculation AND trailing afterimage ghosts!
 */
function sampleMovePoint(
  ph: MoveAnim,
  uRaw: number,
  hexCenter: (col: number, row: number) => { x: number; y: number },
  R: number
): { x: number; y: number; liftY: number; facingLeft: boolean | null; segT: number } {
  const u = clamp01(uRaw);
  if (ph.flying) {
    const p0 = hexCenter(ph.path[0].col, ph.path[0].row);
    const p1 = hexCenter(ph.path[ph.path.length - 1].col, ph.path[ph.path.length - 1].row);
    const eu = easeInOutQuad(u);
    const arc = Math.sin(u * Math.PI);
    // Agile flyers swoop with a quick mid-air weave; dragons soar higher & majestically
    const maxLift = ph.gait === 'fly_dragon' ? R * 1.48 : R * 1.08;
    const flutter = ph.gait === 'fly_agile' ? Math.sin(u * Math.PI * 6) * R * 0.1 : Math.sin(u * Math.PI * 3.5) * R * 0.08;
    return {
      x: lerp(p0.x, p1.x, eu),
      y: lerp(p0.y, p1.y, eu),
      liftY: Math.max(0, arc * maxLift + flutter * arc),
      facingLeft: Math.abs(p1.x - p0.x) > 4 ? p1.x < p0.x : null,
      segT: u,
    };
  }

  const segs = Math.max(1, ph.path.length - 1);
  const scaled = u * segs;
  const segIdx = Math.min(segs - 1, Math.floor(scaled));
  const segT = scaled - segIdx;
  const p0 = hexCenter(ph.path[segIdx].col, ph.path[segIdx].row);
  const p1 = hexCenter(ph.path[segIdx + 1].col, ph.path[segIdx + 1].row);

  let liftY = 0;
  if (ph.gait === 'gallop') {
    // True galloping surge: sharp suspension arc peaking at 42% of stride, brief hoof-gather dip at 85%
    const gallopArc = Math.pow(Math.sin(segT * Math.PI), 0.78);
    liftY = gallopArc * R * 0.42;
  } else if (ph.gait === 'spectral_glide') {
    // Smooth eerie levitation — zero clunky ground hop!
    liftY = R * 0.18 + Math.sin(u * Math.PI * 3) * R * 0.07;
  } else if (ph.gait === 'heavy_stomp') {
    // Low, weighty stomp arc that drops heavily into the final 25% of each step
    const stompLift = segT < 0.72 ? Math.sin((segT / 0.72) * Math.PI) : 0;
    liftY = stompLift * R * 0.22;
  } else if (ph.gait === 'shamble') {
    const lurch = Math.sin(segT * Math.PI);
    liftY = lurch * R * 0.16;
  } else {
    liftY = Math.sin(segT * Math.PI) * R * 0.28;
  }

  return {
    x: lerp(p0.x, p1.x, segT),
    y: lerp(p0.y, p1.y, segT),
    liftY,
    facingLeft: Math.abs(p1.x - p0.x) > 3 ? p1.x < p0.x : null,
    segT,
  };
}

/**
 * Computes exact per-frame position, gait-specific gallop/flight/stomp/glide kinematics,
 * anatomical shear lean, strip-mesh wingbeat/cloak wave, hit-stop freeze, afterimages, and death collapse!
 */
export function getAnimatedStackPose(
  seq: CombatAnimSequence,
  elapsedMs: number,
  prevStack: CombatStack,
  hexCenter: (col: number, row: number) => { x: number; y: number },
  R: number
): StackRenderPose {
  const nextStack = seq.nextState.stacks.find((s) => s.id === prevStack.id);
  const commitMs = seq.stackCommitMs.get(prevStack.id);
  const committed = commitMs !== undefined ? elapsedMs >= commitMs : false;
  const displayCount = committed && nextStack ? nextStack.count : prevStack.count;
  const prof = getCreatureAnimProfile(prevStack.unitId);

  let basePos = hexCenter(prevStack.col, prevStack.row);
  let liftY = prof.gait === 'fly_dragon' || prof.gait === 'fly_agile' || prof.gait === 'spectral_glide' ? R * 0.12 : 0;
  let scaleX = 1;
  let scaleY = 1;
  let skewX = 0;
  let rotation = 0;
  let facingLeft = prevStack.side === 'defender';
  let hitFlash = 0;
  let hitFlashColor = '#fca5a5';
  let opacity = 1;
  let shadowScale = 1;
  let wingFlap = 0;
  let bodyWave = 0;
  const afterimages: StackAfterimage[] = [];

  // Subtle ambient wingbeat/sway even for non-acting stacks during an animation
  const ambientT = (seq.startTime + elapsedMs) * 0.0032;
  if (prof.wingMeshAmp > 0) {
    wingFlap = Math.sin(ambientT * 2.1) * 0.35;
  }
  if (prof.bodyWaveAmp > 0) {
    bodyWave = Math.sin(ambientT * 1.45) * 0.5;
  }

  // 1. Movement Phase (Gallop, Soaring Dragon, Agile Flyer, Heavy Stomp, Spectral Glide, Shamble, Agile March!)
  for (const ph of seq.phases) {
    if (ph.kind === 'move' && ph.stackId === prevStack.id) {
      if (elapsedMs >= ph.endMs) {
        const dest = ph.path[ph.path.length - 1];
        basePos = hexCenter(dest.col, dest.row);
        if (ph.path.length >= 2) {
          const p0 = hexCenter(ph.path[ph.path.length - 2].col, ph.path[ph.path.length - 2].row);
          if (Math.abs(basePos.x - p0.x) > 4) facingLeft = basePos.x < p0.x;
        }
      } else if (elapsedMs >= ph.startMs) {
        const dur = Math.max(1, ph.endMs - ph.startMs);
        const u = clamp01((elapsedMs - ph.startMs) / dur);
        const sample = sampleMovePoint(ph, u, hexCenter, R);
        basePos = { x: sample.x, y: sample.y };
        liftY = sample.liftY;
        if (sample.facingLeft !== null) facingLeft = sample.facingLeft;
        const dirSign = facingLeft ? -1 : 1;

        if (ph.gait === 'fly_dragon' || ph.gait === 'fly_agile') {
          const arc = Math.sin(u * Math.PI);
          shadowScale = Math.max(0.45, 1 - arc * (ph.gait === 'fly_dragon' ? 0.46 : 0.36));
          // Deep rhythmic wingbeats! Powerful beats on takeoff, soaring glide near apex, braking flare on landing!
          const beatFreq = ph.gait === 'fly_agile' ? 9.5 : 5.5;
          const beat = Math.sin(u * Math.PI * beatFreq);
          wingFlap = beat * (0.75 + 0.25 * (1 - arc * 0.4));
          bodyWave = Math.cos(u * Math.PI * beatFreq) * 0.65;
          scaleY = 1 + beat * 0.055;
          scaleX = 1 - beat * 0.03;
          // Bank forward during takeoff/cruise, flare upward gently when landing!
          const bank = u < 0.72 ? arc * 0.14 : -Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.12;
          rotation = dirSign * bank;
          skewX = -dirSign * arc * 0.11;

          // Vampire bat-phase translucent shimmer mid-flight!
          if (prevStack.unitId === 'vampire' || prevStack.unitId === 'vampire_lord') {
            opacity = 1 - arc * 0.42;
          }
        } else if (ph.gait === 'gallop') {
          // True 4-beat gallop: rear-up (0..0.35), stretched leap (0.35..0.75), hoof-plant squash (0.75..1.0)!
          const st = sample.segT;
          shadowScale = 1 - (liftY / (R * 0.45)) * 0.22;
          if (st < 0.35) {
            const p = st / 0.35;
            rotation = -dirSign * Math.sin(p * Math.PI) * 0.14; // proud rear-up!
            skewX = dirSign * Math.sin(p * Math.PI) * 0.08;
            scaleY = 1 + p * 0.07;
            scaleX = 1 - p * 0.04;
          } else if (st < 0.78) {
            const p = (st - 0.35) / 0.43;
            rotation = dirSign * Math.sin(p * Math.PI) * 0.12; // lunging forward stretch!
            skewX = -dirSign * (0.14 + Math.sin(p * Math.PI) * 0.08);
            scaleX = 1 + Math.sin(p * Math.PI) * 0.11;
            scaleY = 1 - Math.sin(p * Math.PI) * 0.05;
          } else {
            const p = (st - 0.78) / 0.22;
            const squash = Math.sin(p * Math.PI);
            scaleY = 1 - squash * 0.09; // hoof-impact absorption!
            scaleX = 1 + squash * 0.08;
            skewX = -dirSign * 0.06;
          }
        } else if (ph.gait === 'spectral_glide') {
          shadowScale = 0.82;
          opacity = 0.74 + Math.sin(u * Math.PI * 4) * 0.12;
          skewX = -dirSign * 0.14 * Math.sin(u * Math.PI);
          bodyWave = Math.sin(u * Math.PI * 5) * 1.15;
          scaleY = 1.03;
        } else if (ph.gait === 'heavy_stomp') {
          const st = sample.segT;
          const stepIndex = Math.floor(u * Math.max(1, ph.path.length - 1));
          const sideSwing = stepIndex % 2 === 0 ? 1 : -1;
          shadowScale = 1 - (liftY / (R * 0.25)) * 0.1;
          if (st > 0.72) {
            // Heavy footfall impact squash!
            const sq = Math.sin(((st - 0.72) / 0.28) * Math.PI);
            scaleY = 1 - sq * 0.11;
            scaleX = 1 + sq * 0.1;
            rotation = sideSwing * 0.04;
          } else {
            const waddle = Math.sin((st / 0.72) * Math.PI);
            rotation = sideSwing * waddle * 0.09;
            skewX = -dirSign * waddle * 0.07;
            scaleY = 1 + waddle * 0.05;
          }
          if (prof.bodyWaveAmp > 0) bodyWave = Math.sin(u * Math.PI * 6) * 0.9;
        } else if (ph.gait === 'shamble') {
          const st = sample.segT;
          const lurch = Math.sin(st * Math.PI);
          rotation = dirSign * (0.11 * lurch - 0.05);
          skewX = -dirSign * (0.09 * lurch);
          scaleY = 1 - (1 - lurch) * 0.06;
          scaleX = 1 + (1 - lurch) * 0.04;
          shadowScale = 1 - lurch * 0.08;
        } else {
          // Crisp athletic march with forward torso lean (shear!) & footfall bounce
          const st = sample.segT;
          const hop = Math.sin(st * Math.PI);
          shadowScale = 1 - hop * 0.15;
          scaleY = 1 + hop * 0.065 - (1 - hop) * 0.04;
          scaleX = 1 - hop * 0.035 + (1 - hop) * 0.035;
          skewX = -dirSign * (0.1 + hop * 0.07);
          rotation = dirSign * Math.sin(st * Math.PI * 2) * 0.05;
        }

        // Trailing motion afterimages for Vampires, Liches, Cavaliers/Champions, Phoenix, Unicorns, or Hasted units!
        if (prof.hasAfterimages || ph.jousting || ph.hasted) {
          const tint = prof.trailTint ?? (ph.hasted ? 'rgba(251, 191, 36, 0.55)' : 'rgba(254, 240, 138, 0.5)');
          for (let g = 1; g <= 3; g++) {
            const gu = u - g * 0.055;
            if (gu <= 0.01) continue;
            const gs = sampleMovePoint(ph, gu, hexCenter, R);
            afterimages.push({
              x: gs.x,
              y: gs.y,
              liftY: gs.liftY,
              opacity: (0.42 - g * 0.11) * Math.sin(u * Math.PI),
              tint,
            });
          }
        }
      }
    }
  }

  // 2. Melee Strike Choreography (archetype-specific wind-up, explosive lunge, hit-stop freeze & follow-through!)
  for (const ph of seq.phases) {
    if (ph.kind === 'melee' && ph.attackerId === prevStack.id) {
      if (elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
        const pFrom = hexCenter(ph.fromHex.col, ph.fromHex.row);
        const pTo = hexCenter(ph.toHex.col, ph.toHex.row);
        const dx = pTo.x - pFrom.x;
        const dy = pTo.y - pFrom.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = dx / len;
        const ny = dy / len;
        if (Math.abs(dx) > 4) facingLeft = dx < 0;
        const dirSign = facingLeft ? -1 : 1;

        // Apply tactile hit-stop micro-freeze right at impact(s)!
        let effElapsed = applyHitStop(elapsedMs, ph.impactMs, HIT_STOP_MS);
        if (ph.secondImpactMs !== null) {
          effElapsed = applyHitStop(effElapsed, ph.secondImpactMs - HIT_STOP_MS, HIT_STOP_MS);
        }

        const totalEffDur = Math.max(1, ph.endMs - ph.startMs - (ph.secondImpactMs ? HIT_STOP_MS * 2 : HIT_STOP_MS));
        const u = clamp01((effElapsed - ph.startMs) / totalEffDur);

        // Compute strike curve: negative = wind-up coil back, positive = forward strike surge
        let strikeWave = 0;
        if (ph.doubleStrike) {
          const halfU = u < 0.5 ? u / 0.5 : (u - 0.5) / 0.5;
          strikeWave =
            halfU < 0.3
              ? -0.34 * Math.sin((halfU / 0.3) * Math.PI)
              : Math.sin(((halfU - 0.3) / 0.7) * Math.PI);
        } else {
          strikeWave =
            u < 0.34
              ? -0.36 * Math.sin((u / 0.34) * Math.PI) // deep telegraph wind-up!
              : Math.sin(((u - 0.34) / 0.66) * Math.PI); // explosive forward strike!
        }

        if (ph.meleeStyle === 'dragon_breath' || ph.meleeStyle === 'bone_breath') {
          // Wings flare wide + proud inhale rear-up, then swooping dive-roar forward!
          const lungeDist = R * 0.48 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          liftY += Math.max(0, -strikeWave) * R * 0.36 + Math.max(0, strikeWave) * R * 0.2;
          wingFlap = strikeWave < 0 ? 1.0 * Math.abs(strikeWave) * 2.5 : -0.95 * strikeWave;
          skewX = -dirSign * strikeWave * 0.22;
          rotation = dirSign * strikeWave * 0.14;
          scaleX *= 1 + Math.max(0, strikeWave) * 0.11 - Math.max(0, -strikeWave) * 0.05;
          scaleY *= 1 + Math.max(0, -strikeWave) * 0.12 - Math.max(0, strikeWave) * 0.05;
        } else if (ph.meleeStyle === 'lance_thrust') {
          // Cavalry rears up slightly then drives forward in a razor-flat horizontal lance thrust!
          const lungeDist = R * 0.88 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          liftY += Math.max(0, -strikeWave) * R * 0.26 + Math.max(0, strikeWave) * R * 0.12;
          skewX = -dirSign * strikeWave * 0.28;
          rotation = dirSign * strikeWave * 0.12;
          scaleX *= 1 + Math.max(0, strikeWave) * 0.15;
          scaleY *= 1 - Math.max(0, strikeWave) * 0.07;
          if (strikeWave > 0.25) {
            afterimages.push({
              x: basePos.x - nx * R * 0.28,
              y: basePos.y - ny * R * 0.28,
              liftY,
              opacity: 0.35 * strikeWave,
              tint: prof.trailTint ?? 'rgba(253, 224, 71, 0.55)',
            });
          }
        } else if (ph.meleeStyle === 'heavy_cleave' || ph.meleeStyle === 'holy_smite') {
          // High leaping wind-up into a crushing overhead cleave smash!
          const lungeDist = R * 0.72 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          liftY += Math.max(0, -strikeWave) * R * 0.22 + Math.sin(Math.max(0, strikeWave) * Math.PI) * R * 0.34;
          skewX = -dirSign * strikeWave * 0.24;
          rotation = dirSign * strikeWave * 0.22;
          scaleY *= 1 + Math.max(0, -strikeWave) * 0.12 - Math.max(0, strikeWave) * 0.09;
          scaleX *= 1 + Math.max(0, strikeWave) * 0.13;
        } else if (ph.meleeStyle === 'hydra_sweep') {
          // Serpentine coiling surge + fierce neck whip wave!
          const lungeDist = R * 0.56 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          bodyWave = Math.sin(u * Math.PI * 5) * 1.45;
          skewX = -dirSign * strikeWave * 0.22;
          scaleX *= 1 + Math.max(0, strikeWave) * 0.14;
          scaleY *= 1 - Math.max(0, strikeWave) * 0.07;
        } else if (ph.meleeStyle === 'vampire_bite') {
          // Blinking crimson shadow-lunge with twin afterimages!
          const lungeDist = R * 0.84 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          liftY += Math.max(0, strikeWave) * R * 0.22;
          wingFlap = strikeWave * 0.9;
          skewX = -dirSign * strikeWave * 0.26;
          if (strikeWave > 0.15) {
            afterimages.push(
              { x: lerp(pFrom.x, basePos.x, 0.35), y: lerp(pFrom.y, basePos.y, 0.35), liftY: liftY * 0.6, opacity: 0.36, tint: 'rgba(190, 24, 93, 0.65)' },
              { x: lerp(pFrom.x, basePos.x, 0.68), y: lerp(pFrom.y, basePos.y, 0.68), liftY: liftY * 0.85, opacity: 0.45, tint: 'rgba(190, 24, 93, 0.65)' }
            );
          }
        } else {
          // Crisp sword/claw/dart lunge with athletic shear lean!
          const lungeDist = R * 0.76 * strikeWave;
          basePos = { x: basePos.x + nx * lungeDist, y: basePos.y + ny * lungeDist };
          liftY += Math.max(0, strikeWave) * R * 0.18;
          if (prof.wingMeshAmp > 0) wingFlap = -strikeWave * 1.0;
          skewX = -dirSign * strikeWave * 0.24;
          rotation = dirSign * strikeWave * 0.16;
          scaleX *= 1 + Math.max(0, strikeWave) * 0.11;
          scaleY *= 1 - Math.max(0, strikeWave) * 0.05;
        }
      }
    }
  }

  // 3. Ranged Draw / Cast / Double-Shot Recoil Choreography
  for (const ph of seq.phases) {
    if (ph.kind === 'projectile' && ph.attackerId === prevStack.id) {
      const volleys = ph.doubleShot ? [0, 125] : [0];
      const pFrom = hexCenter(ph.fromHex.col, ph.fromHex.row);
      const pTo = hexCenter(ph.toHex.col, ph.toHex.row);
      if (Math.abs(pTo.x - pFrom.x) > 4) facingLeft = pTo.x < pFrom.x;
      const dirSign = facingLeft ? -1 : 1;

      for (const vOff of volleys) {
        const vStart = ph.startMs + vOff;
        const vLaunch = ph.launchMs + vOff;
        const vEnd = vLaunch + 130;
        if (elapsedMs >= vStart && elapsedMs <= vEnd) {
          if (elapsedMs < vLaunch) {
            // Pull back bowstring / channel arcane staff energy (shear backward & lift chest!)
            const u = clamp01((elapsedMs - vStart) / Math.max(1, vLaunch - vStart));
            const draw = Math.sin(u * Math.PI * 0.5);
            basePos = { x: basePos.x - dirSign * draw * 7, y: basePos.y };
            skewX = dirSign * draw * 0.16;
            rotation = -dirSign * draw * 0.09;
            scaleX *= 1 - draw * 0.06;
            scaleY *= 1 + draw * 0.07;
            if (prof.bodyWaveAmp > 0) bodyWave = Math.sin(u * Math.PI * 4) * 1.1;
          } else {
            // Snappy release snap-forward & follow-through!
            const u = clamp01((elapsedMs - vLaunch) / 130);
            const kick = 1 - easeOutCubic(u);
            basePos = { x: basePos.x + dirSign * kick * 8, y: basePos.y };
            skewX = -dirSign * kick * 0.15;
            rotation = dirSign * kick * 0.08;
            scaleX *= 1 + kick * 0.06;
            scaleY *= 1 - kick * 0.04;
          }
        }
      }
    }
  }

  // 3b. Defend Stance Brace Pose
  for (const ph of seq.phases) {
    if (ph.kind === 'defend' && ph.stackId === prevStack.id) {
      if (elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
        const u = clamp01((elapsedMs - ph.startMs) / Math.max(1, ph.endMs - ph.startMs));
        const brace = Math.sin(u * Math.PI);
        scaleX *= 1 + brace * 0.1;
        scaleY *= 1 - brace * 0.09;
      }
    }
  }

  // 4. Stricken / Hit Recoil with Hit-Stop Freeze, Directional Shear Knockback, Flash & Dramatic Death Collapse
  let diedAndFinished = false;
  for (const ph of seq.phases) {
    if (ph.kind === 'hit' && ph.stackId === prevStack.id) {
      if (elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
        // Brief hit-stop freeze right on contact for heavy blows!
        const stopDur = ph.heavy ? HIT_STOP_MS : 22;
        const effMs = applyHitStop(elapsedMs, ph.startMs + 10, stopDur);
        const u = clamp01((effMs - ph.startMs) / Math.max(1, ph.endMs - ph.startMs - stopDur));

        const pFrom = hexCenter(ph.fromHex.col, ph.fromHex.row);
        const dx = basePos.x - pFrom.x;
        const dy = basePos.y - pFrom.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = dx / len;
        const ny = dy / len;
        const pushSign = nx >= 0 ? 1 : -1;
        const power = ph.heavy ? 1.32 : 1.0;

        // Sharp directional knockback + high-frequency shudder tremor + torso shear backwards!
        const recoil = Math.sin(u * Math.PI) * (1 - u * 0.3);
        const shake = Math.sin(u * Math.PI * 7) * (1 - u) * (ph.heavy ? 7.5 : 5.2);
        basePos = {
          x: basePos.x + nx * recoil * R * 0.36 * power + shake,
          y: basePos.y + ny * recoil * R * 0.22 * power,
        };
        skewX -= pushSign * recoil * 0.24 * power;
        rotation += pushSign * recoil * 0.16 * power;
        scaleX *= 1 - recoil * 0.1 * power;
        scaleY *= 1 + recoil * 0.08 * power;
        if (prof.wingMeshAmp > 0) wingFlap = -recoil * 1.1;

        const flashAmt = u < 0.22 ? 1.0 : Math.max(0, (1 - (u - 0.22) / 0.78) * 0.85);
        if (flashAmt > hitFlash) {
          hitFlash = flashAmt;
          hitFlashColor = ph.flashColor;
        }

        if (ph.died) {
          // Dramatic defeat knock-down collapse to ground plane & fade!
          const collapse = easeInOutQuad(u);
          opacity = Math.max(0, 1 - Math.pow(collapse, 1.35));
          liftY = Math.max(0, liftY * (1 - collapse));
          scaleY *= 1 - collapse * 0.42;
          scaleX *= 1 + collapse * 0.22;
          rotation += (facingLeft ? 1 : -1) * collapse * 0.65;
        }
      } else if (ph.died && elapsedMs > ph.endMs) {
        diedAndFinished = true;
      }
    }
  }

  const visible = !diedAndFinished && (displayCount > 0 || opacity > 0.03);

  return {
    x: basePos.x,
    y: basePos.y,
    liftY,
    scaleX,
    scaleY,
    skewX,
    rotation,
    facingLeft,
    hitFlash,
    hitFlashColor,
    opacity,
    displayCount,
    visible,
    shadowScale,
    wingFlap,
    bodyWave,
    afterimages,
  };
}

/**
 * Renders an animated creature sprite with:
 * - Ground-plane foot pivot (so breathing, galloping, and lunges stay naturally planted!)
 * - Optional translucent motion afterimages (Vampires, Cavaliers, Liches, Phoenix, Haste!)
 * - 2D horizontal shear (`skewX`) for anatomical lean & recoil
 * - Real-time 12-strip vertical wing-flap mesh deformation for all winged flyers!
 * - Subtle 10-strip horizontal sway mesh for Hydra necks, Lich robes, Phoenix flames!
 * - Crisp white-hot & themed-color hit flash overlay!
 */
export function drawAnimatedUnitSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  sz: number,
  pose: StackRenderPose,
  unitId: string,
  R: number,
  visualScale: number,
  stripCount = 10
): void {
  const prof = getCreatureAnimProfile(unitId);
  const footOffset = R * 0.44;
  const drawOne = (
    cx: number,
    cy: number,
    lift: number,
    alpha: number,
    tintGlow: string | null,
    isGhost: boolean
  ) => {
    const footY = cy + footOffset - lift;
    // Exact ground-plane offset so feet align dead-on with the ground shadow for every tier scale (0.82x..1.42x)!
    const spriteTopOffset = -R * 0.52 - (visualScale - 1.0) * (R * 0.78) - sz / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, footY);
    if (pose.rotation !== 0) ctx.rotate(pose.rotation);
    if (pose.skewX !== 0) ctx.transform(1, 0, pose.skewX, 1, 0, 0);
    ctx.scale((pose.facingLeft ? -1 : 1) * pose.scaleX, pose.scaleY);

    const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
    const wingMag = prof.wingMeshAmp * pose.wingFlap;
    const waveMag = prof.bodyWaveAmp * pose.bodyWave;

    const blitSprite = () => {
      if (!isGhost && stripCount > 0 && iw > 0 && ih > 0 && Math.abs(wingMag) > 0.004) {
        // Vertical wing-flap mesh! Center torso (|u| < 0.22) stays rigid while wings rise/dip with tip lag!
        const strips = stripCount;
        const srcW = iw / strips;
        const dstW = sz / strips;
        for (let i = 0; i < strips; i++) {
          const uCenter = (i + 0.5) / strips - 0.5;
          const dist = Math.abs(uCenter) * 2;
          const wingWeight = dist <= 0.22 ? 0 : Math.pow((dist - 0.22) / 0.78, 1.38);
          const dy = wingWeight * wingMag * sz * 0.95;
          const dhScale = 1 + wingWeight * wingMag * 0.14;
          const sx = i * srcW;
          const dx = -sz / 2 + i * dstW;
          ctx.drawImage(img, sx, 0, srcW, ih, dx, spriteTopOffset + dy, dstW + 0.7, sz * dhScale);
        }
      } else if (!isGhost && stripCount > 0 && iw > 0 && ih > 0 && Math.abs(waveMag) > 0.004) {
        // Horizontal sway mesh! Bottom feet stay anchored (0 sway), upper body/necks/robes ripple organically!
        const strips = Math.max(4, Math.round(stripCount * 0.85));
        const srcH = ih / strips;
        const dstH = sz / strips;
        for (let i = 0; i < strips; i++) {
          const fromBottom = 1 - (i + 0.5) / strips;
          const sway = Math.sin(fromBottom * Math.PI * 1.15) * fromBottom * waveMag * sz;
          const sy = i * srcH;
          const dy = spriteTopOffset + i * dstH;
          ctx.drawImage(img, 0, sy, iw, srcH, -sz / 2 + sway, dy, sz, dstH + 0.7);
        }
      } else {
        ctx.drawImage(img, -sz / 2, spriteTopOffset, sz, sz);
      }
    };

    blitSprite();

    // Fast GPU-native additive hit-flash (zero ctx.filter software fallback stalls!)
    if (!isGhost && pose.hitFlash > 0.08) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * Math.min(0.62, pose.hitFlash * 0.58);
      ctx.drawImage(img, -sz / 2, spriteTopOffset, sz, sz);
    }

    ctx.restore();

    // Subtle colored aura glow behind ghost afterimages
    if (isGhost && tintGlow) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.55;
      const gx = cx;
      const gy = cy - R * 0.06 - lift;
      const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, R * 0.65 * visualScale);
      g.addColorStop(0, tintGlow);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, gy, R * 0.65 * visualScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // 1. Draw trailing motion afterimages behind the main unit
  for (const ghost of pose.afterimages) {
    if (ghost.opacity > 0.03) {
      drawOne(ghost.x, ghost.y, ghost.liftY, ghost.opacity * pose.opacity, ghost.tint, true);
    }
  }

  // 2. Draw primary animated sprite
  drawOne(pose.x, pose.y, pose.liftY, pose.opacity, null, false);

  // 3. Themed impact flash radial bloom over unit on hit
  if (pose.hitFlash > 0.08) {
    const centerY = pose.y - R * 0.08 - (visualScale - 1.0) * (R * 0.78) - pose.liftY;
    const hitRad = R * 0.78 * visualScale;
    ctx.save();
    const hg = ctx.createRadialGradient(pose.x, centerY, 3, pose.x, centerY, hitRad);
    hg.addColorStop(0, `rgba(255, 255, 255, ${(pose.hitFlash * 0.62).toFixed(2)})`);
    hg.addColorStop(0.45, pose.hitFlashColor);
    hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = pose.hitFlash * 0.65 * pose.opacity;
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(pose.x, centerY, hitRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Draws all active combat VFX on top of units:
 * - Gait-specific dust clouds, galloping hoof sparks, flying ember/wind trails, heavy stomp dust rings
 * - Archetype-specific melee VFX (lance thrusts, holy smites, heavy cleaves, twin claws, dragon/bone breath, hydra sweeps, vampire fangs)
 * - Ranged bow nock glints, caster ground rune circles, multi-arrow feathered volleys, arcane/necrotic orbs
 * - Combat spell effects & faction-flavored death dissipation sparks
 */
export function drawCombatVFX(
  ctx: CanvasRenderingContext2D,
  seq: CombatAnimSequence,
  elapsedMs: number,
  hexCenter: (col: number, row: number) => { x: number; y: number },
  R: number
): void {
  for (const ph of seq.phases) {
    // 0. Movement Dust Puffs, Hoof Sparks, Flyer Trails & Wing Gusts!
    if (ph.kind === 'move' && elapsedMs >= ph.startMs && elapsedMs <= ph.endMs + 180) {
      const dur = Math.max(1, ph.endMs - ph.startMs);
      const u = clamp01((elapsedMs - ph.startMs) / dur);
      const prof = getCreatureAnimProfile(ph.unitId);

      if (ph.flying) {
        const pStart = hexCenter(ph.path[0].col, ph.path[0].row);
        const pEnd = hexCenter(ph.path[ph.path.length - 1].col, ph.path[ph.path.length - 1].row);

        // Takeoff wind-gust ring
        if (elapsedMs <= ph.startMs + 260) {
          const tu = clamp01((elapsedMs - ph.startMs) / 260);
          ctx.save();
          ctx.strokeStyle = prof.isFiery
            ? `rgba(251, 146, 60, ${((1 - tu) * 0.72).toFixed(2)})`
            : `rgba(254, 249, 195, ${((1 - tu) * 0.6).toFixed(2)})`;
          ctx.lineWidth = ph.gait === 'fly_dragon' ? 3.2 : 2.4;
          ctx.beginPath();
          ctx.ellipse(pStart.x, pStart.y + R * 0.28, R * (0.35 + tu * 0.85), R * (0.16 + tu * 0.36), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Mid-air sparkling/fiery/spectral flight motes streaming behind flyer!
        if (prof.trailTint && elapsedMs <= ph.endMs + 60) {
          ctx.save();
          for (let i = 0; i < 6; i++) {
            const mu = u - i * 0.065;
            if (mu <= 0.02 || mu >= 0.98) continue;
            const ms = sampleMovePoint(ph, mu, hexCenter, R);
            const fade = (1 - i / 6) * Math.sin(mu * Math.PI);
            const mx = ms.x + Math.sin(i * 2.4 + elapsedMs * 0.015) * R * 0.24;
            const my = ms.y - ms.liftY + Math.cos(i * 1.9 + elapsedMs * 0.012) * R * 0.16;
            ctx.globalAlpha = fade * 0.85;
            ctx.fillStyle = prof.trailTint;
            ctx.beginPath();
            ctx.arc(mx, my, (ph.gait === 'fly_dragon' ? 4.2 : 3.0) * (1 - i * 0.1), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Landing wind-gust ring
        if (elapsedMs >= ph.endMs - 90 && elapsedMs <= ph.endMs + 180) {
          const lu = clamp01((elapsedMs - (ph.endMs - 90)) / 270);
          ctx.save();
          ctx.strokeStyle = prof.isFiery
            ? `rgba(253, 224, 71, ${((1 - lu) * 0.72).toFixed(2)})`
            : `rgba(254, 249, 195, ${((1 - lu) * 0.64).toFixed(2)})`;
          ctx.lineWidth = ph.gait === 'fly_dragon' ? 3.2 : 2.4;
          ctx.beginPath();
          ctx.ellipse(pEnd.x, pEnd.y + R * 0.28, R * (0.3 + lu * 0.88), R * (0.14 + lu * 0.38), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        // Ground marching / galloping / stomping dust puffs & rings kicked up behind each hex step!
        const segs = Math.max(1, ph.path.length - 1);
        for (let i = 0; i < segs; i++) {
          const stepStart = ph.startMs + (i / segs) * dur;
          const age = elapsedMs - stepStart;
          if (age < 15 || age > 310) continue;
          const pu = clamp01(age / 310);
          const p0 = hexCenter(ph.path[i].col, ph.path[i].row);
          const p1 = hexCenter(ph.path[i + 1].col, ph.path[i + 1].row);
          const mx = lerp(p0.x, p1.x, 0.35);
          const my = lerp(p0.y, p1.y, 0.35) + R * 0.36;

          ctx.save();
          if (ph.gait === 'spectral_glide') {
            // Ethereal green wisps curling along the floor
            ctx.fillStyle = `rgba(52, 211, 153, ${((1 - pu) * 0.45).toFixed(2)})`;
            ctx.beginPath();
            ctx.ellipse(mx, my - pu * 10, R * (0.18 + pu * 0.22), R * 0.09, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = ph.jousting
              ? `rgba(253, 224, 71, ${((1 - pu) * 0.62).toFixed(2)})`
              : ph.unitId === 'unicorn'
                ? `rgba(233, 213, 255, ${((1 - pu) * 0.62).toFixed(2)})`
                : `rgba(214, 192, 155, ${((1 - pu) * (prof.heavyFootsteps ? 0.62 : 0.48)).toFixed(2)})`;
            const pr = R * ((prof.heavyFootsteps ? 0.16 : 0.11) + pu * 0.26);
            ctx.beginPath();
            ctx.arc(mx - pu * 10, my - pu * 9, pr, 0, Math.PI * 2);
            ctx.arc(mx + pu * 8, my - pu * 5, pr * 0.78, 0, Math.PI * 2);
            ctx.fill();

            // Heavy stomp shock-ring on ground for Hydra / Minotaur / Paladin
            if (prof.heavyFootsteps && age < 210) {
              const ru = clamp01(age / 210);
              ctx.strokeStyle = `rgba(214, 192, 155, ${((1 - ru) * 0.45).toFixed(2)})`;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(mx, my + 2, R * (0.2 + ru * 0.42), R * (0.09 + ru * 0.18), 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        // Cavalier / Champion / Unicorn galloping charge speed streaks!
        if ((ph.jousting || ph.unitId === 'unicorn') && elapsedMs <= ph.endMs && ph.path.length >= 2) {
          const scaled = u * segs;
          const sIdx = Math.min(segs - 1, Math.floor(scaled));
          const sT = scaled - sIdx;
          const p0 = hexCenter(ph.path[sIdx].col, ph.path[sIdx].row);
          const p1 = hexCenter(ph.path[sIdx + 1].col, ph.path[sIdx + 1].row);
          const cx = lerp(p0.x, p1.x, sT);
          const cy = lerp(p0.y, p1.y, sT);
          const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const grad = ctx.createLinearGradient(-R * 1.85, 0, 0, 0);
          grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
          grad.addColorStop(
            1,
            ph.unitId === 'unicorn' ? 'rgba(233, 213, 255, 0.78)' : 'rgba(254, 240, 138, 0.82)'
          );
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3.2;
          for (const dy of [-R * 0.28, 0, R * 0.28]) {
            ctx.beginPath();
            ctx.moveTo(-R * 1.65, dy);
            ctx.lineTo(-R * 0.15, dy);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // 0b. Defend Stance Glowing Shield Barrier Dome!
    if (ph.kind === 'defend' && elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
      const p = hexCenter(ph.hex.col, ph.hex.row);
      const u = clamp01((elapsedMs - ph.startMs) / Math.max(1, ph.endMs - ph.startMs));
      const alpha = Math.sin(u * Math.PI);
      ctx.save();
      ctx.translate(p.x, p.y - R * 0.05);
      const rad = R * (0.52 + easeOutCubic(u) * 0.48);
      const g = ctx.createRadialGradient(0, 0, rad * 0.2, 0, 0, rad);
      g.addColorStop(0, `rgba(147, 197, 253, ${(alpha * 0.14).toFixed(2)})`);
      g.addColorStop(0.75, `rgba(56, 189, 248, ${(alpha * 0.48).toFixed(2)})`);
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(186, 230, 253, ${(alpha * 0.94).toFixed(2)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.9, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.restore();
    }

    // 1. Archetype-Specific Melee Impact VFX (supports both 1st & 2nd Double-Strike impacts!)
    if (ph.kind === 'melee') {
      const impactTimes = ph.secondImpactMs !== null ? [ph.impactMs, ph.secondImpactMs] : [ph.impactMs];
      const pFrom = hexCenter(ph.fromHex.col, ph.fromHex.row);
      const pTo = hexCenter(ph.toHex.col, ph.toHex.row);
      const ang = Math.atan2(pTo.y - pFrom.y, pTo.x - pFrom.x);

      impactTimes.forEach((impMs, hitIdx) => {
        const impactStart = impMs - 30;
        const impactEnd = impMs + 240;
        if (elapsedMs < impactStart || elapsedMs > impactEnd) return;
        const u = clamp01((elapsedMs - impactStart) / (impactEnd - impactStart));
        const alpha = Math.sin(u * Math.PI);

        ctx.save();
        if (ph.meleeStyle === 'dragon_breath' || ph.meleeStyle === 'bone_breath') {
          // Roaring Dragon/Phoenix Fire Breath OR Bone Dragon Frost-Death Breath Cone!
          const isBone = ph.meleeStyle === 'bone_breath';
          ctx.translate(pFrom.x, pFrom.y - R * 0.14);
          ctx.rotate(ang);
          const reach = Math.hypot(pTo.x - pFrom.x, pTo.y - pFrom.y) * (0.48 + easeOutCubic(u) * 1.12);
          const grad = ctx.createLinearGradient(0, 0, reach, 0);
          if (isBone) {
            grad.addColorStop(0, `rgba(236, 254, 255, ${(alpha * 0.98).toFixed(2)})`);
            grad.addColorStop(0.35, `rgba(103, 232, 249, ${(alpha * 0.92).toFixed(2)})`);
            grad.addColorStop(0.7, `rgba(52, 211, 153, ${(alpha * 0.78).toFixed(2)})`);
            grad.addColorStop(1, 'rgba(6, 78, 59, 0)');
          } else {
            grad.addColorStop(0, `rgba(255, 255, 235, ${(alpha * 0.98).toFixed(2)})`);
            grad.addColorStop(0.35, `rgba(253, 224, 71, ${(alpha * 0.95).toFixed(2)})`);
            grad.addColorStop(0.7, `rgba(249, 115, 22, ${(alpha * 0.88).toFixed(2)})`);
            grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(R * 0.2, 0);
          ctx.lineTo(reach, -R * 0.72);
          ctx.quadraticCurveTo(reach * 1.2, 0, reach, R * 0.72);
          ctx.closePath();
          ctx.fill();

          // Roaring ember/frost sparks streaming out
          ctx.fillStyle = isBone
            ? `rgba(207, 250, 254, ${(alpha * 0.95).toFixed(2)})`
            : `rgba(254, 240, 138, ${(alpha * 0.96).toFixed(2)})`;
          for (let i = 0; i < 11; i++) {
            const frac = (i * 0.14 + u * 1.15) % 1;
            const ex = R * 0.25 + reach * frac;
            const ey = Math.sin(i * 2.7 + u * 9) * R * 0.56 * frac;
            ctx.beginPath();
            ctx.arc(ex, ey, 2.4 + (1 - frac) * 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (ph.meleeStyle === 'hydra_sweep' || ph.allAround) {
          // Hydra 360° all-around sweeping multi-head cleave shockwave!
          ctx.translate(pFrom.x, pFrom.y - R * 0.05);
          const rad = R * (0.55 + easeOutCubic(u) * 1.42);
          ctx.strokeStyle = `rgba(134, 239, 172, ${(alpha * 0.94).toFixed(2)})`;
          ctx.lineWidth = Math.max(3, (1 - u) * 10);
          ctx.beginPath();
          ctx.arc(0, 0, rad, u * 1.7, u * 1.7 + Math.PI * 1.75);
          ctx.stroke();

          ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.84).toFixed(2)})`;
          ctx.lineWidth = Math.max(2, (1 - u) * 5.5);
          ctx.beginPath();
          ctx.arc(0, 0, rad * 0.82, u * 1.7 + Math.PI, u * 1.7 + Math.PI * 2.55);
          ctx.stroke();
        } else if (ph.meleeStyle === 'lance_thrust') {
          // Piercing lance/pike/horn straight thrust streak + sonic shock-cone ring!
          ctx.translate(pTo.x, pTo.y - R * 0.1);
          ctx.rotate(ang);
          const thrustLen = R * (0.7 + easeOutCubic(u) * 0.95);
          const lg = ctx.createLinearGradient(-thrustLen, 0, R * 0.42, 0);
          lg.addColorStop(0, 'rgba(254, 249, 195, 0)');
          lg.addColorStop(0.6, `rgba(254, 240, 138, ${(alpha * 0.92).toFixed(2)})`);
          lg.addColorStop(1, `rgba(255, 255, 255, ${(alpha * 0.98).toFixed(2)})`);
          ctx.strokeStyle = lg;
          ctx.lineWidth = Math.max(3, (1 - u) * 10);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-thrustLen, 0);
          ctx.lineTo(R * 0.42, 0);
          ctx.stroke();

          // Expanding shock-cone ellipse right at target impact point
          ctx.strokeStyle = `rgba(254, 249, 195, ${(alpha * 0.85).toFixed(2)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(R * 0.06, 0, R * (0.1 + u * 0.18), R * (0.28 + easeOutCubic(u) * 0.48), 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ph.meleeStyle === 'holy_smite') {
          // Radiant Paladin/Crusader golden cross-cleave + sunlit halo burst!
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          const rad = R * (0.35 + easeOutCubic(u) * 0.72);
          const hg = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
          hg.addColorStop(0, `rgba(255, 255, 240, ${(alpha * 0.95).toFixed(2)})`);
          hg.addColorStop(0.5, `rgba(250, 204, 21, ${(alpha * 0.75).toFixed(2)})`);
          hg.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();

          // Gleaming diagonal X-cross / upright holy flare
          ctx.rotate(hitIdx === 1 ? Math.PI * 0.25 : 0);
          ctx.strokeStyle = `rgba(255, 255, 245, ${(alpha * 0.98).toFixed(2)})`;
          ctx.lineWidth = Math.max(3, (1 - u) * 7.5);
          ctx.lineCap = 'round';
          const arm = R * (0.45 + easeOutCubic(u) * 0.52);
          ctx.beginPath();
          ctx.moveTo(-arm * 0.72, 0);
          ctx.lineTo(arm * 0.72, 0);
          ctx.moveTo(0, -arm);
          ctx.lineTo(0, arm);
          ctx.stroke();
        } else if (ph.meleeStyle === 'heavy_cleave') {
          // Crushing overhead Minotaur/Dwarf axe crescent + ground shock-ring!
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          ctx.rotate(ang);
          const sweep = -1.35 + u * 2.7;
          ctx.strokeStyle = `rgba(251, 146, 60, ${(alpha * 0.96).toFixed(2)})`;
          ctx.lineWidth = Math.max(4, (1 - u) * 12);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(-R * 0.12, 0, R * 0.85, sweep - 1.0, sweep);
          ctx.stroke();

          ctx.strokeStyle = `rgba(254, 249, 195, ${(alpha * 0.95).toFixed(2)})`;
          ctx.lineWidth = Math.max(2, (1 - u) * 5);
          ctx.beginPath();
          ctx.arc(-R * 0.12, 0, R * 0.82, sweep - 0.8, sweep);
          ctx.stroke();

          // Ground dust shockwave under target
          ctx.rotate(-ang);
          ctx.strokeStyle = `rgba(214, 192, 155, ${(alpha * 0.75).toFixed(2)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(0, R * 0.42, R * (0.25 + easeOutCubic(u) * 0.65), R * (0.12 + easeOutCubic(u) * 0.24), 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (ph.meleeStyle === 'claw_rend') {
          // Triple parallel razor talon slashes!
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          ctx.rotate(ang - 0.35);
          const prog = easeOutCubic(u);
          ctx.strokeStyle = `rgba(254, 249, 195, ${(alpha * 0.98).toFixed(2)})`;
          ctx.lineCap = 'round';
          for (const offset of [-10, 0, 10]) {
            ctx.lineWidth = Math.max(2, (1 - u) * (offset === 0 ? 5.5 : 4));
            ctx.beginPath();
            ctx.moveTo(-R * 0.45, offset - R * 0.22);
            ctx.lineTo(lerp(-R * 0.45, R * 0.48, prog), offset + lerp(-R * 0.22, R * 0.34, prog));
            ctx.stroke();
          }
        } else if (ph.meleeStyle === 'vampire_bite') {
          // Crimson fang-rend cross-slash!
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          const prog = easeOutCubic(u);
          ctx.strokeStyle = `rgba(244, 63, 94, ${(alpha * 0.95).toFixed(2)})`;
          ctx.lineWidth = Math.max(3, (1 - u) * 7.5);
          ctx.lineCap = 'round';
          const span = R * 0.48 * prog;
          ctx.beginPath();
          ctx.moveTo(-span, -span);
          ctx.lineTo(span, span);
          ctx.moveTo(span, -span);
          ctx.lineTo(-span, span);
          ctx.stroke();
        } else if (ph.meleeStyle === 'curse_strike') {
          // Eerie violet-emerald cursed impact miasma!
          ctx.translate(pTo.x, pTo.y - R * 0.06);
          const rad = R * (0.28 + easeOutCubic(u) * 0.68);
          const cg = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
          cg.addColorStop(0, `rgba(216, 180, 254, ${(alpha * 0.88).toFixed(2)})`);
          cg.addColorStop(0.55, `rgba(139, 92, 246, ${(alpha * 0.6).toFixed(2)})`);
          cg.addColorStop(1, 'rgba(76, 29, 149, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
        } else if (ph.meleeStyle === 'fairy_dart') {
          // Shimmering starburst for Sprite!
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.95).toFixed(2)})`;
          ctx.lineWidth = 2.4;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + u * 0.8;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * R * 0.1, Math.sin(a) * R * 0.1);
            ctx.lineTo(Math.cos(a) * R * (0.3 + u * 0.45), Math.sin(a) * R * (0.3 + u * 0.45));
            ctx.stroke();
          }
        } else {
          // Crisp gleaming steel sword slash crescent (alternates angle on double strike!)
          ctx.translate(pTo.x, pTo.y - R * 0.08);
          ctx.rotate(ang);
          if (hitIdx === 1) ctx.scale(1, -1);
          const sweep = -1.15 + u * 2.3;
          ctx.strokeStyle = ph.isRetaliation
            ? `rgba(252, 165, 165, ${(alpha * 0.96).toFixed(2)})`
            : `rgba(254, 249, 195, ${(alpha * 0.98).toFixed(2)})`;
          ctx.lineWidth = Math.max(3, (1 - u) * 8.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(-R * 0.14, 0, R * 0.74, sweep - 0.88, sweep);
          ctx.stroke();

          // Bright clash starburst sparks
          ctx.strokeStyle = `rgba(250, 204, 21, ${(alpha * 0.88).toFixed(2)})`;
          ctx.lineWidth = 2;
          for (let i = 0; i < 6; i++) {
            const sa = (i / 6) * Math.PI * 2 + u * 0.65;
            const r0 = R * (0.12 + u * 0.25);
            const r1 = R * (0.28 + u * 0.56);
            ctx.beginPath();
            ctx.moveTo(Math.cos(sa) * r0, Math.sin(sa) * r0);
            ctx.lineTo(Math.cos(sa) * r1, Math.sin(sa) * r1);
            ctx.stroke();
          }
        }
        ctx.restore();

        // Vampire Life Drain: crimson-violet soul orbs streaming back into attacker!
        if (ph.lifeDrain && elapsedMs >= impMs && elapsedMs <= impMs + 240) {
          const du = clamp01((elapsedMs - impMs) / 240);
          ctx.save();
          for (let i = 0; i < 5; i++) {
            const ou = clamp01(du * 1.28 - i * 0.1);
            if (ou <= 0 || ou >= 1) continue;
            const ox = lerp(pTo.x, pFrom.x, ou);
            const oy = lerp(pTo.y, pFrom.y, ou) - Math.sin(ou * Math.PI) * R * (0.42 + i * 0.11);
            const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 9.5);
            og.addColorStop(0, '#fecdd3');
            og.addColorStop(0.5, 'rgba(225, 29, 72, 0.9)');
            og.addColorStop(1, 'rgba(136, 19, 55, 0)');
            ctx.fillStyle = og;
            ctx.beginPath();
            ctx.arc(ox, oy, 9.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      });
    }

    // 1b. Faction-Flavored Defeat Soul-Dissipation Rising Sparks when a stack is completely slain!
    if (ph.kind === 'hit' && ph.died && elapsedMs >= ph.startMs && elapsedMs <= ph.endMs + 150) {
      const deadStack = seq.prevState.stacks.find((s) => s.id === ph.stackId);
      if (deadStack) {
        const prof = getCreatureAnimProfile(deadStack.unitId);
        const pDead = hexCenter(deadStack.col, deadStack.row);
        const u = clamp01((elapsedMs - ph.startMs) / (ph.endMs + 150 - ph.startMs));
        const alpha = (1 - u) * 0.92;
        ctx.save();
        for (let i = 0; i < 10; i++) {
          const sx = pDead.x + Math.cos(i * 1.85 + u * 2.8) * R * (0.22 + u * 0.42);
          const sy = pDead.y - u * R * (0.85 + (i % 3) * 0.24);
          ctx.fillStyle = prof.isUndead
            ? i % 2 === 0
              ? `rgba(110, 231, 183, ${alpha.toFixed(2)})`
              : `rgba(196, 181, 253, ${alpha.toFixed(2)})`
            : prof.isFiery
              ? i % 2 === 0
                ? `rgba(253, 224, 71, ${alpha.toFixed(2)})`
                : `rgba(249, 115, 22, ${alpha.toFixed(2)})`
              : i % 2 === 0
                ? `rgba(253, 224, 71, ${alpha.toFixed(2)})`
                : `rgba(226, 232, 240, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.5, (1 - u) * 4.8), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 2. Flying Projectiles (Draw Glints, Caster Rune Circles, Multi-Arrow Volleys, Arcane/Necrotic Bolts & Boulders!)
    if (ph.kind === 'projectile') {
      const pFrom = hexCenter(ph.fromHex.col, ph.fromHex.row);
      const pTo = hexCenter(ph.toHex.col, ph.toHex.row);
      const volleys = ph.doubleShot ? [0, 125] : [0];
      const aimDir = pTo.x < pFrom.x ? -1 : 1;

      for (const vOff of volleys) {
        const wStart = ph.startMs + vOff;
        const lStart = ph.launchMs + vOff;
        const lEnd = ph.impactMs + vOff;

        // 2a. Pre-launch Draw Glint (Archers/Elves) or Glowing Summoning Rune Circle (Druids/Liches)!
        if (ph.attackerId && elapsedMs >= wStart && elapsedMs < lStart) {
          const wu = clamp01((elapsedMs - wStart) / Math.max(1, lStart - wStart));
          const wAlpha = Math.sin(wu * Math.PI);
          ctx.save();
          if (ph.style === 'arrow') {
            // Crisp gleaming arrowhead glint on bow!
            const gx = pFrom.x + aimDir * R * 0.28;
            const gy = pFrom.y - R * 0.22;
            ctx.strokeStyle = `rgba(254, 249, 195, ${(wAlpha * 0.95).toFixed(2)})`;
            ctx.lineWidth = 2.2;
            const starR = 5 + wu * 7;
            ctx.beginPath();
            ctx.moveTo(gx - starR, gy);
            ctx.lineTo(gx + starR, gy);
            ctx.moveTo(gx, gy - starR);
            ctx.lineTo(gx, gy + starR);
            ctx.stroke();
          } else if (ph.style === 'nature_orb' || ph.style === 'death_cloud') {
            // Glowing arcane/necrotic casting ring beneath caster's feet!
            const ringColor =
              ph.style === 'death_cloud'
                ? `rgba(52, 211, 153, ${(wAlpha * 0.85).toFixed(2)})`
                : `rgba(190, 242, 100, ${(wAlpha * 0.88).toFixed(2)})`;
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.ellipse(pFrom.x, pFrom.y + R * 0.36, R * (0.4 + wu * 0.35), R * (0.16 + wu * 0.14), 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2b. In-flight projectile(s)! Large archer stacks fire a tight 3-arrow feathered volley!
        if (elapsedMs >= lStart && elapsedMs <= lEnd) {
          const u = clamp01((elapsedMs - lStart) / Math.max(1, lEnd - lStart));
          const isVolley = (ph.style === 'arrow' || ph.style === 'tower_arrow') && ph.attackerCount >= 3;
          const shafts = isVolley
            ? [
                { dy: -7, arcScale: 1.12, uLag: 0 },
                { dy: 0, arcScale: 1.0, uLag: 0.035 },
                { dy: 7, arcScale: 0.88, uLag: 0.065 },
              ]
            : [{ dy: 0, arcScale: 1.0, uLag: 0 }];

          for (const sh of shafts) {
            const su = clamp01((u - sh.uLag) / Math.max(0.1, 1 - sh.uLag));
            if (u < sh.uLag) continue;

            const arcH =
              (ph.style === 'boulder'
                ? R * 3.1
                : ph.style === 'arrow' || ph.style === 'tower_arrow'
                  ? R * 0.88
                  : R * 0.42) * sh.arcScale;

            const x = lerp(pFrom.x, pTo.x, su);
            const yBase = lerp(pFrom.y - R * 0.25 + sh.dy, pTo.y - R * 0.15 + sh.dy * 0.6, su);
            const y = yBase - Math.sin(su * Math.PI) * arcH;

            const du = 0.02;
            const uNext = Math.min(1, su + du);
            const xNext = lerp(pFrom.x, pTo.x, uNext);
            const yNext =
              lerp(pFrom.y - R * 0.25 + sh.dy, pTo.y - R * 0.15 + sh.dy * 0.6, uNext) -
              Math.sin(uNext * Math.PI) * arcH;
            const angle = Math.atan2(yNext - y, xNext - x);

            ctx.save();
            ctx.translate(x, y);

            if (ph.style === 'arrow' || ph.style === 'tower_arrow') {
              ctx.rotate(angle);
              const trail = ctx.createLinearGradient(-36, 0, 8, 0);
              trail.addColorStop(0, 'rgba(254, 240, 138, 0)');
              trail.addColorStop(1, 'rgba(254, 240, 138, 0.72)');
              ctx.strokeStyle = trail;
              ctx.lineWidth = 2.8;
              ctx.beginPath();
              ctx.moveTo(-36, 0);
              ctx.lineTo(4, 0);
              ctx.stroke();

              ctx.strokeStyle = '#78350f';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(-16, 0);
              ctx.lineTo(12, 0);
              ctx.stroke();

              ctx.fillStyle = '#e2e8f0';
              ctx.beginPath();
              ctx.moveTo(18, 0);
              ctx.lineTo(9, -4.5);
              ctx.lineTo(11, 0);
              ctx.lineTo(9, 4.5);
              ctx.closePath();
              ctx.fill();

              ctx.fillStyle = ph.style === 'tower_arrow' ? '#ef4444' : '#facc15';
              ctx.beginPath();
              ctx.moveTo(-16, 0);
              ctx.lineTo(-22, -4.5);
              ctx.lineTo(-12, -1);
              ctx.lineTo(-22, 4.5);
              ctx.closePath();
              ctx.fill();
            } else if (ph.style === 'boulder') {
              ctx.rotate(su * Math.PI * 5);
              ctx.fillStyle = '#78716c';
              ctx.strokeStyle = '#1c1917';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.arc(0, 0, R * 0.34, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#a8a29e';
              ctx.beginPath();
              ctx.arc(-R * 0.1, -R * 0.08, R * 0.13, 0, Math.PI * 2);
              ctx.fill();
            } else if (ph.style === 'fireball_meteor') {
              ctx.rotate(angle);
              const fTail = ctx.createLinearGradient(-58, 0, 12, 0);
              fTail.addColorStop(0, 'rgba(220, 38, 38, 0)');
              fTail.addColorStop(0.55, 'rgba(249, 115, 22, 0.85)');
              fTail.addColorStop(1, 'rgba(254, 249, 195, 0.98)');
              ctx.strokeStyle = fTail;
              ctx.lineWidth = 14;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(-58, 0);
              ctx.lineTo(4, 0);
              ctx.stroke();

              const fb = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
              fb.addColorStop(0, '#ffffff');
              fb.addColorStop(0.4, '#fde047');
              fb.addColorStop(0.75, 'rgba(249, 115, 22, 0.92)');
              fb.addColorStop(1, 'rgba(220, 38, 38, 0)');
              ctx.fillStyle = fb;
              ctx.beginPath();
              ctx.arc(0, 0, 20, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Glowing magical bolt with spiraling trailing particles!
              ctx.rotate(angle);
              const coreColor =
                ph.style === 'death_cloud'
                  ? '#4ade80'
                  : ph.style === 'nature_orb'
                    ? '#fde047'
                    : '#60a5fa';
              const glowColor =
                ph.style === 'death_cloud'
                  ? 'rgba(16, 185, 129, 0.82)'
                  : ph.style === 'nature_orb'
                    ? 'rgba(74, 222, 128, 0.82)'
                    : 'rgba(56, 189, 248, 0.88)';

              const tail = ctx.createLinearGradient(-42, 0, 10, 0);
              tail.addColorStop(0, 'rgba(255,255,255,0)');
              tail.addColorStop(1, glowColor);
              ctx.strokeStyle = tail;
              ctx.lineWidth = 8;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(-42, 0);
              ctx.lineTo(4, 0);
              ctx.stroke();

              // Spiraling energy motes around the bolt
              ctx.fillStyle = coreColor;
              for (let m = 1; m <= 4; m++) {
                const mx = -m * 9;
                const my = Math.sin(su * Math.PI * 8 + m * 1.4) * 6;
                ctx.beginPath();
                ctx.arc(mx, my, 3 - m * 0.4, 0, Math.PI * 2);
                ctx.fill();
              }

              const orb = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
              orb.addColorStop(0, '#ffffff');
              orb.addColorStop(0.45, coreColor);
              orb.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = orb;
              ctx.beginPath();
              ctx.arc(0, 0, 15, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }

        // 2c. Per-volley impact burst!
        const impStart = ph.impactMs + vOff;
        const impEnd = impStart + 185;
        if (elapsedMs >= impStart && elapsedMs <= impEnd) {
          const u = clamp01((elapsedMs - impStart) / Math.max(1, impEnd - impStart));
          const alpha = 1 - u;
          ctx.save();
          ctx.translate(pTo.x, pTo.y - R * 0.1);
          if (ph.aoeCloud) {
            const rad = R * (0.6 + easeOutCubic(u) * 1.6);
            const cg = ctx.createRadialGradient(0, 0, 4, 0, 0, rad);
            cg.addColorStop(0, `rgba(110, 231, 183, ${(alpha * 0.85).toFixed(2)})`);
            cg.addColorStop(0.55, `rgba(16, 185, 129, ${(alpha * 0.58).toFixed(2)})`);
            cg.addColorStop(1, 'rgba(6, 78, 59, 0)');
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(0, 0, rad, 0, Math.PI * 2);
            ctx.fill();
          } else if (ph.style === 'boulder') {
            const rad = R * (0.4 + easeOutCubic(u) * 1.3);
            const dg = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
            dg.addColorStop(0, `rgba(214, 200, 174, ${(alpha * 0.92).toFixed(2)})`);
            dg.addColorStop(0.6, `rgba(120, 113, 108, ${(alpha * 0.58).toFixed(2)})`);
            dg.addColorStop(1, 'rgba(41, 37, 36, 0)');
            ctx.fillStyle = dg;
            ctx.beginPath();
            ctx.arc(0, 0, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(168, 162, 158, ${alpha.toFixed(2)})`;
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2;
              const d = R * (0.15 + u * 0.98);
              ctx.fillRect(Math.cos(a) * d - 3, Math.sin(a) * d - 3 + u * 13, 6, 6);
            }
          } else {
            ctx.strokeStyle =
              ph.style === 'nature_orb'
                ? `rgba(134, 239, 172, ${(alpha * 0.94).toFixed(2)})`
                : `rgba(254, 240, 138, ${(alpha * 0.94).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.5, (1 - u) * 5.2);
            ctx.beginPath();
            ctx.arc(0, 0, R * (0.2 + easeOutCubic(u) * 0.58), 0, Math.PI * 2);
            ctx.stroke();

            // Crisp impact sparks radiating from arrow/orb strike
            for (let i = 0; i < 5; i++) {
              const a = (i / 5) * Math.PI * 2 + 0.3;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * R * (0.12 + u * 0.2), Math.sin(a) * R * (0.12 + u * 0.2));
              ctx.lineTo(Math.cos(a) * R * (0.25 + u * 0.45), Math.sin(a) * R * (0.25 + u * 0.45));
              ctx.stroke();
            }
          }
          ctx.restore();
        }
      }
    }

    // 3. Spell VFX (Lightning Bolt, Fireball, Frost Ring, Buff/Debuff Aura!)
    if (ph.kind === 'spell' && elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
      const pTarget = hexCenter(ph.targetHex.col, ph.targetHex.row);
      const u = clamp01((elapsedMs - ph.startMs) / Math.max(1, ph.endMs - ph.startMs));
      const alpha = Math.sin(u * Math.PI);

      ctx.save();
      if (ph.spellId === 'lightning_bolt') {
        const traceBolt = () => {
          ctx.beginPath();
          ctx.moveTo(pTarget.x - 18, 0);
          const segs = 7;
          for (let i = 1; i <= segs; i++) {
            const t = i / segs;
            const jitter = i === segs ? 0 : (i % 2 === 0 ? 1 : -1) * 18;
            ctx.lineTo(pTarget.x + jitter, lerp(0, pTarget.y, t));
          }
        };
        // Fast layered electric halo instead of CPU shadowBlur!
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = `rgba(56, 189, 248, ${(alpha * 0.35).toFixed(2)})`;
        ctx.lineWidth = 14;
        traceBolt();
        ctx.stroke();
        ctx.strokeStyle = `rgba(125, 211, 252, ${(alpha * 0.65).toFixed(2)})`;
        ctx.lineWidth = 8;
        traceBolt();
        ctx.stroke();
        ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 3.8;
        traceBolt();
        ctx.stroke();
      } else if (ph.spellId === 'fireball' || ph.spellId === 'frost_ring') {
        const rad = R * (0.5 + easeOutCubic(u) * 2.15);
        const g = ctx.createRadialGradient(pTarget.x, pTarget.y, 4, pTarget.x, pTarget.y, rad);
        if (ph.spellId === 'fireball') {
          g.addColorStop(0, `rgba(254, 249, 195, ${(alpha * 0.95).toFixed(2)})`);
          g.addColorStop(0.5, `rgba(249, 115, 22, ${(alpha * 0.78).toFixed(2)})`);
          g.addColorStop(1, 'rgba(220, 38, 38, 0)');
        } else {
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.55, `rgba(103, 232, 249, ${(alpha * 0.85).toFixed(2)})`);
          g.addColorStop(0.85, `rgba(56, 189, 248, ${(alpha * 0.65).toFixed(2)})`);
          g.addColorStop(1, 'rgba(14, 116, 144, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pTarget.x, pTarget.y, rad, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + u * (ph.spellId === 'frost_ring' ? 1.8 : 0.7);
          const dist = rad * (0.42 + (i % 3) * 0.22);
          const sx = pTarget.x + Math.cos(a) * dist;
          const sy = pTarget.y + Math.sin(a) * dist;
          ctx.fillStyle =
            ph.spellId === 'fireball'
              ? `rgba(254, 240, 138, ${(alpha * 0.95).toFixed(2)})`
              : `rgba(224, 242, 254, ${(alpha * 0.95).toFixed(2)})`;
          if (ph.spellId === 'frost_ring') {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(a);
            ctx.fillRect(-5, -2, 10, 4);
            ctx.restore();
          } else {
            ctx.beginPath();
            ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        const rad = R * (0.4 + easeOutCubic(u) * 0.95);
        ctx.strokeStyle = ph.color;
        ctx.globalAlpha = alpha * 0.9;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(pTarget.x, pTarget.y, rad, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = ph.color;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + u * 2.2;
          ctx.beginPath();
          ctx.arc(pTarget.x + Math.cos(a) * rad * 0.72, pTarget.y + Math.sin(a) * rad * 0.45 - u * 22, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}

/**
 * Computes rich, living idle motion for every creature on the battlefield:
 * - Winged flyers beat their wings smoothly via strip-mesh deformation while hovering!
 * - Hydras gently sway their necks; Liches & Phoenixes ripple robes/flames; Sprites dart in tiny figure-8s!
 * - Cavalry have proud breathing & occasional subtle head-toss lean; active unit has a ready stance pulse!
 */
export function getIdleStackPose(
  stack: CombatStack,
  nowMs: number,
  hexCenter: (col: number, row: number) => { x: number; y: number },
  R: number,
  isActive: boolean
): StackRenderPose {
  const { x, y } = hexCenter(stack.col, stack.row);
  const prof = getCreatureAnimProfile(stack.unitId);

  let seed = 0;
  for (let i = 0; i < stack.id.length; i++) seed = (seed * 31 + stack.id.charCodeAt(i)) % 997;
  const phase = (seed / 997) * Math.PI * 2;
  const t = nowMs * 0.003 + phase;

  let ox = x;
  let liftY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let skewX = 0;
  let rotation = 0;
  let shadowScale = 1;
  let wingFlap = 0;
  let bodyWave = 0;

  if (prof.gait === 'fly_dragon' || prof.gait === 'fly_agile') {
    const hoverSpeed = stack.unitId === 'sprite' ? 1.85 : prof.gait === 'fly_agile' ? 1.45 : 1.05;
    const hover = Math.sin(t * hoverSpeed);
    liftY = R * 0.16 + hover * R * 0.1;
    shadowScale = 0.9 - hover * 0.09;
    // Live idle wingbeat synced smoothly with hover lift!
    wingFlap = Math.cos(t * hoverSpeed * 1.0) * (stack.unitId === 'sprite' ? 0.95 : 0.72);
    scaleY = 1 + Math.sin(t * hoverSpeed * 2) * 0.025;
    scaleX = 1 - Math.sin(t * hoverSpeed * 2) * 0.015;
    if (stack.unitId === 'sprite') {
      ox += Math.sin(t * 1.1) * R * 0.09; // playful figure-8 fairy drift!
    }
    if (prof.bodyWaveAmp > 0) {
      bodyWave = Math.sin(t * 1.5) * 0.65;
    }
  } else if (prof.gait === 'spectral_glide') {
    const hover = Math.sin(t * 1.1);
    liftY = R * 0.14 + hover * R * 0.07;
    shadowScale = 0.88 - hover * 0.06;
    bodyWave = Math.sin(t * 1.6) * 0.9;
    skewX = Math.sin(t * 0.8) * 0.03;
  } else {
    const breathSpeed = prof.gait === 'heavy_stomp' ? 0.82 : prof.gait === 'shamble' ? 0.72 : 1.0;
    const breath = Math.sin(t * breathSpeed);
    scaleY = 1 + breath * 0.028;
    scaleX = 1 - breath * 0.016;
    if (prof.gait === 'gallop') {
      skewX = Math.sin(t * 0.55) * 0.028; // proud subtle warhorse sway
    } else if (prof.gait === 'shamble') {
      rotation = Math.sin(t * 0.65) * 0.032; // eerie undead sway
    }
    if (prof.bodyWaveAmp > 0) {
      bodyWave = Math.sin(t * 1.35) * 0.85;
    }
    if (isActive) {
      const readyBob = Math.abs(Math.sin(nowMs * 0.0058));
      liftY = readyBob * R * 0.08;
      shadowScale = 1 - readyBob * 0.06;
      skewX += (stack.side === 'defender' ? 1 : -1) * readyBob * 0.035;
    }
  }

  return {
    x: ox,
    y,
    liftY,
    scaleX,
    scaleY,
    skewX,
    rotation,
    facingLeft: stack.side === 'defender',
    hitFlash: 0,
    hitFlashColor: '#fca5a5',
    opacity: 1,
    displayCount: stack.count,
    visible: stack.count > 0,
    shadowScale,
    wingFlap,
    bodyWave,
    afterimages: [],
  };
}

/**
 * Computes crisp tactical screen micro-shake on heavy impacts (Fireball, Lightning, Catapult smash,
 * Dragon breath, Heavy Cleave, Jousting Charge, and heavy unit footfalls!).
 */
export function getCombatShakeOffset(
  seq: CombatAnimSequence | null,
  elapsedMs: number
): { dx: number; dy: number } {
  if (!seq) return { dx: 0, dy: 0 };
  let intensity = 0;

  for (const ph of seq.phases) {
    let impactAt: number | null = null;
    let power = 0;

    if (ph.kind === 'projectile' && ph.style === 'boulder') {
      impactAt = ph.impactMs;
      power = 7.0;
    } else if (ph.kind === 'spell' && (ph.spellId === 'fireball' || ph.spellId === 'lightning_bolt' || ph.spellId === 'frost_ring')) {
      impactAt = ph.impactMs;
      power = ph.spellId === 'fireball' ? 6.8 : 5.2;
    } else if (ph.kind === 'melee') {
      if (ph.fireBreath || ph.allAround) {
        impactAt = ph.impactMs;
        power = 5.2;
      } else if (ph.meleeStyle === 'heavy_cleave' || ph.meleeStyle === 'holy_smite' || ph.meleeStyle === 'lance_thrust') {
        impactAt = ph.impactMs;
        power = 3.4;
      }
      if (ph.secondImpactMs !== null && elapsedMs >= ph.secondImpactMs && elapsedMs <= ph.secondImpactMs + 160) {
        const decay2 = 1 - (elapsedMs - ph.secondImpactMs) / 160;
        intensity = Math.max(intensity, 3.6 * decay2 * decay2);
      }
    } else if (ph.kind === 'hit' && ph.died) {
      impactAt = ph.startMs;
      power = 3.8;
    } else if (ph.kind === 'move' && !ph.flying && ph.gait === 'heavy_stomp' && elapsedMs >= ph.startMs && elapsedMs <= ph.endMs) {
      // Subtle weighty ground tremor right when Hydra/Minotaur/Paladin lands each step!
      const dur = Math.max(1, ph.endMs - ph.startMs);
      const segs = Math.max(1, ph.path.length - 1);
      const segPos = ((elapsedMs - ph.startMs) / dur) * segs;
      const frac = segPos - Math.floor(segPos);
      if (frac > 0.72 && frac < 0.92) {
        intensity = Math.max(intensity, 1.45);
      }
    }

    if (impactAt !== null && elapsedMs >= impactAt && elapsedMs <= impactAt + 190) {
      const decay = 1 - (elapsedMs - impactAt) / 190;
      intensity = Math.max(intensity, power * decay * decay);
    }
  }

  if (intensity < 0.15) return { dx: 0, dy: 0 };
  return {
    dx: Math.sin(elapsedMs * 0.095) * intensity,
    dy: Math.cos(elapsedMs * 0.125) * intensity * 0.75,
  };
}

/**
 * Draws persistent subtle animated buff/debuff visual auras on affected stacks.
 */
export function drawStackStatusAuras(
  ctx: CanvasRenderingContext2D,
  stack: CombatStack,
  pose: StackRenderPose,
  nowMs: number,
  R: number
): void {
  if (pose.opacity < 0.2) return;
  const cx = pose.x;
  const cy = pose.y - R * 0.08 - pose.liftY;
  const t = nowMs * 0.0035;

  ctx.save();
  ctx.globalAlpha = pose.opacity;

  if (stack.shieldRounds > 0 || stack.isDefending) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.58)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.72, Math.PI * 1.15 + Math.sin(t) * 0.1, Math.PI * 1.85 + Math.sin(t) * 0.1);
    ctx.stroke();
  }

  if (stack.hasteRounds > 0) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    for (let i = 0; i < 3; i++) {
      const a = t * 1.8 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.28 + R * 0.25, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (stack.blessRounds > 0) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.8)';
    for (let i = 0; i < 3; i++) {
      const prog = (nowMs * 0.0008 + i * 0.33) % 1;
      const mx = cx + Math.sin(i * 2.1 + t) * R * 0.42;
      const my = cy + R * 0.35 - prog * R * 0.95;
      ctx.globalAlpha = pose.opacity * Math.sin(prog * Math.PI);
      ctx.beginPath();
      ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = pose.opacity;
  }

  if (stack.curseRounds > 0 || stack.slowRounds > 0) {
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, pose.y + R * 0.34, R * 0.58, R * 0.22, 0, t, t + Math.PI * 1.3);
    ctx.stroke();
  }

  if (stack.blindRounds > 0) {
    ctx.fillStyle = '#fef08a';
    for (let i = 0; i < 3; i++) {
      const a = t * 2.2 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * R * 0.36, cy - R * 0.62 + Math.sin(a) * R * 0.12, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
