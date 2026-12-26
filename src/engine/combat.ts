import { ARTIFACTS } from './data/artifacts';
import { getHeroSpecialty } from './data/factions';
import { SPELLS } from './data/spells';
import { UNITS } from './data/units';
import { getDifficultyProfile } from './difficulty';
import { packGameState } from './storage';
import {
  addLog,
  addUnitToArmy,
  awardHeroXp,
  clearTileObject,
  equipArtifact,
  getHeroEffectiveStats,
} from './helpers';
import { captureTown, checkVictoryAndElimination } from './adventure';
import { getFortLevel } from './town';
import {
  CombatContext,
  CombatSide,
  CombatStack,
  CombatState,
  GameState,
  Hero,
  SiegeState,
  SpellId,
  UnitStack,
} from './types';

export const HEX_COLS = 11;
export const HEX_ROWS = 9;

function isAIControlledCombatSide(state: GameState, combat: CombatState, side: CombatSide): boolean {
  const hero = getHeroForSide(state, combat, side);
  if (hero) {
    const owner = state.players.find((p) => p.id === hero.ownerId);
    return Boolean(owner?.isAI);
  }
  if (side === 'defender' && combat.context.defenderTownId) {
    const town = state.towns.find((t) => t.id === combat.context.defenderTownId);
    if (town?.ownerId) {
      const owner = state.players.find((p) => p.id === town.ownerId);
      return Boolean(owner?.isAI);
    }
  }
  return false;
}

function collectHeroArtifacts(hero: Hero): string[] {
  const items: string[] = [];
  for (const artId of Object.values(hero.artifacts)) {
    if (artId && ARTIFACTS[artId]) items.push(artId);
  }
  for (const artId of hero.backpack) {
    if (artId && ARTIFACTS[artId]) items.push(artId);
  }
  return items;
}

function awardArtifactsToHero(hero: Hero, artifactIds: string[]): void {
  for (const artId of artifactIds) {
    const def = ARTIFACTS[artId];
    if (!def) continue;
    hero.backpack.push(artId);
    // Auto-equip only into an empty slot so existing equipped gear is never silently displaced
    if (!hero.artifacts[def.slot]) {
      equipArtifact(hero, artId);
    }
  }
}

function computeLootedArtifacts(state: GameState, ctx: CombatContext, winner: CombatSide): string[] {
  const attackerHero = state.heroes.find((h) => h.id === ctx.attackerHeroId) ?? null;
  const defenderHero = ctx.defenderHeroId
    ? state.heroes.find((h) => h.id === ctx.defenderHeroId) ?? null
    : null;
  const defenderObj = ctx.defenderObjectId
    ? state.objects.find((o) => o.id === ctx.defenderObjectId) ?? null
    : null;

  const looted: string[] = [];
  if (winner === 'attacker') {
    if (defenderHero) looted.push(...collectHeroArtifacts(defenderHero));
    if (defenderObj?.type === 'vault' && defenderObj.vaultArtifactId && ARTIFACTS[defenderObj.vaultArtifactId]) {
      looted.push(defenderObj.vaultArtifactId);
    }
  } else if (defenderHero && attackerHero) {
    looted.push(...collectHeroArtifacts(attackerHero));
  }
  return looted;
}

// ================= HEX GRID MATH (odd-r offset) =================

export function offsetToCube(col: number, row: number): { x: number; y: number; z: number } {
  const x = col - ((row - (row & 1)) >> 1);
  const z = row;
  const y = -x - z;
  return { x, y, z };
}

export function hexDistance(c1: number, r1: number, c2: number, r2: number): number {
  const a = offsetToCube(c1, r1);
  const b = offsetToCube(c2, r2);
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

export function getHexNeighbors(col: number, row: number): Array<{ col: number; row: number }> {
  const isOdd = (row & 1) === 1;
  const deltas = isOdd
    ? [
        [1, 0],
        [-1, 0],
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [-1, 0],
        [-1, -1],
        [0, -1],
        [-1, 1],
        [0, 1],
      ];
  const out: Array<{ col: number; row: number }> = [];
  for (const [dc, dr] of deltas) {
    const nc = col + dc;
    const nr = row + dr;
    if (nc >= 0 && nc < HEX_COLS && nr >= 0 && nr < HEX_ROWS) {
      out.push({ col: nc, row: nr });
    }
  }
  return out;
}

/** Returns the hex directly behind (target) along the ray from (attacker -> target) for Breath Attacks */
export function getBehindHex(
  ac: number,
  ar: number,
  tc: number,
  tr: number
): { col: number; row: number } | null {
  const a = offsetToCube(ac, ar);
  const t = offsetToCube(tc, tr);
  const dx = t.x - a.x;
  const dy = t.y - a.y;
  const dz = t.z - a.z;
  const bx = t.x + dx;
  const bz = t.z + dz;
  const col = bx + ((bz - (bz & 1)) >> 1);
  const row = bz;
  if (col < 0 || col >= HEX_COLS || row < 0 || row >= HEX_ROWS) return null;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(dz) > 1) return null;
  return { col, row };
}

export function getStackEffectiveSpeed(stack: CombatStack): number {
  const u = UNITS[stack.unitId];
  let spd = u.speed + (stack.speedBonus ?? 0);
  if (stack.hasteRounds > 0) spd += 3;
  if (stack.slowRounds > 0) spd = Math.max(2, Math.floor(spd / 2));
  return spd;
}

export function isHexBlockedForUnit(
  combat: CombatState,
  col: number,
  row: number,
  mover: CombatStack
): boolean {
  if (col < 0 || col >= HEX_COLS || row < 0 || row >= HEX_ROWS) return true;
  // Occupied by any living stack
  if (combat.stacks.some((s) => s.count > 0 && s.id !== mover.id && s.col === col && s.row === row)) {
    return true;
  }
  const flying = UNITS[mover.unitId].traits.includes('flying');
  if (flying) return false;

  if (combat.obstacles.some((o) => o.col === col && o.row === row)) return true;

  if (combat.siege) {
    // Wall column at col=7
    if (col === 7) {
      const seg = combat.siege.walls.find((w) => w.col === col && w.row === row);
      if (!seg) return true; // Solid pillar
      if (seg.isGate) {
        // Gate blocks attackers unless destroyed; defenders pass freely
        if (mover.side === 'attacker' && seg.hp > 0) return true;
      } else if (seg.hp > 0) {
        return true;
      }
    }
  }
  return false;
}

export function isMoatHex(combat: CombatState, col: number, row: number): boolean {
  return Boolean(combat.siege?.moatHexes.some((m) => m.col === col && m.row === row));
}

/** BFS reachable hexes with movement distance for active stack */
export function getReachableHexes(
  combat: CombatState,
  stack: CombatStack
): Map<string, { col: number; row: number; dist: number }> {
  const result = new Map<string, { col: number; row: number; dist: number }>();
  const speed = getStackEffectiveSpeed(stack);
  const flying = UNITS[stack.unitId].traits.includes('flying');

  if (flying) {
    // Flyers can land on any unoccupied hex within hexDistance <= speed (ignoring walls/obstacles!)
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let c = 0; c < HEX_COLS; c++) {
        if (c === stack.col && r === stack.row) continue;
        const d = hexDistance(stack.col, stack.row, c, r);
        if (d > speed) continue;
        const occ = combat.stacks.some((s) => s.count > 0 && s.col === c && s.row === r);
        const obs = combat.obstacles.some((o) => o.col === c && o.row === r);
        const wallBlock = combat.siege && c === 7 && combat.siege.walls.some((w) => w.row === r && w.hp > 0);
        const pillar = combat.siege && c === 7 && !combat.siege.walls.some((w) => w.row === r);
        if (!occ && !obs && !wallBlock && !pillar) {
          result.set(`${c},${r}`, { col: c, row: r, dist: d });
        }
      }
    }
    return result;
  }

  // Ground BFS
  const visited = new Map<string, number>();
  const queue: Array<{ col: number; row: number; dist: number }> = [
    { col: stack.col, row: stack.row, dist: 0 },
  ];
  visited.set(`${stack.col},${stack.row}`, 0);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.dist >= speed) continue;
    // Entering moat halts ground unit movement for that turn!
    if (cur.dist > 0 && isMoatHex(combat, cur.col, cur.row)) continue;

    for (const n of getHexNeighbors(cur.col, cur.row)) {
      if (isHexBlockedForUnit(combat, n.col, n.row, stack)) continue;
      const key = `${n.col},${n.row}`;
      const nd = cur.dist + 1;
      if (nd <= speed && (!visited.has(key) || visited.get(key)! > nd)) {
        visited.set(key, nd);
        result.set(key, { col: n.col, row: n.row, dist: nd });
        queue.push({ col: n.col, row: n.row, dist: nd });
      }
    }
  }
  return result;
}

/** Shortest hex-by-hex path from stack's current position to a reachable target hex (for smooth movement animation) */
export function findCombatHexPath(
  combat: CombatState,
  stack: CombatStack,
  targetCol: number,
  targetRow: number
): Array<{ col: number; row: number }> {
  if (stack.col === targetCol && stack.row === targetRow) {
    return [{ col: stack.col, row: stack.row }];
  }
  const flying = UNITS[stack.unitId].traits.includes('flying');
  if (flying) {
    return [
      { col: stack.col, row: stack.row },
      { col: targetCol, row: targetRow },
    ];
  }

  const startKey = `${stack.col},${stack.row}`;
  const targetKey = `${targetCol},${targetRow}`;
  const parent = new Map<string, string | null>([[startKey, null]]);
  const queue: Array<{ col: number; row: number; dist: number }> = [
    { col: stack.col, row: stack.row, dist: 0 },
  ];
  const maxSpeed = getStackEffectiveSpeed(stack) + 2;

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    const curKey = `${cur.col},${cur.row}`;
    if (curKey === targetKey) {
      found = true;
      break;
    }
    if (cur.dist >= maxSpeed) continue;
    if (cur.dist > 0 && isMoatHex(combat, cur.col, cur.row)) continue;

    for (const n of getHexNeighbors(cur.col, cur.row)) {
      const nKey = `${n.col},${n.row}`;
      if (parent.has(nKey)) continue;
      if (nKey !== targetKey && isHexBlockedForUnit(combat, n.col, n.row, stack)) continue;
      parent.set(nKey, curKey);
      queue.push({ col: n.col, row: n.row, dist: cur.dist + 1 });
    }
  }

  if (!found) {
    return [
      { col: stack.col, row: stack.row },
      { col: targetCol, row: targetRow },
    ];
  }

  const path: Array<{ col: number; row: number }> = [];
  let trace: string | null = targetKey;
  while (trace) {
    const [cStr, rStr] = trace.split(',');
    path.push({ col: Number(cStr), row: Number(rStr) });
    trace = parent.get(trace) ?? null;
  }
  path.reverse();
  return path;
}

export function canStackShoot(combat: CombatState, stack: CombatStack): boolean {
  const u = UNITS[stack.unitId];
  if (!u.traits.includes('ranged') || stack.shotsLeft <= 0) return false;
  // Blocked from shooting if an enemy is adjacent!
  const enemyAdj = combat.stacks.some(
    (s) => s.count > 0 && s.side !== stack.side && hexDistance(stack.col, stack.row, s.col, s.row) === 1
  );
  return !enemyAdj;
}

export function getHeroForSide(state: GameState, combat: CombatState, side: CombatSide): Hero | null {
  const id = side === 'attacker' ? combat.context.attackerHeroId : combat.context.defenderHeroId;
  if (!id) return null;
  return state.heroes.find((h) => h.id === id) ?? null;
}

// ================= DAMAGE CALCULATION & LIVE HOVER PREVIEW =================

export interface AttackPreview {
  minDmg: number;
  maxDmg: number;
  minKills: number;
  maxKills: number;
  isRanged: boolean;
  rangePenalty: boolean;
  willRetaliate: boolean;
  retMinDmg: number;
  retMaxDmg: number;
  retMinKills: number;
  retMaxKills: number;
}

function calcDamageRange(
  state: GameState,
  combat: CombatState,
  atk: CombatStack,
  def: CombatStack,
  isRanged: boolean,
  hexesMoved: number
): { min: number; max: number; rangePenalty: boolean } {
  const au = UNITS[atk.unitId];
  const du = UNITS[def.unitId];
  const atkHero = getHeroForSide(state, combat, atk.side);
  const defHero = getHeroForSide(state, combat, def.side);
  const atkEff = atkHero ? getHeroEffectiveStats(atkHero) : null;
  const defEff = defHero ? getHeroEffectiveStats(defHero) : null;

  const atkSpec = atkHero ? getHeroSpecialty(atkHero.templateId) : null;
  const defSpec = defHero ? getHeroSpecialty(defHero.templateId) : null;
  const atkSpecMatches = Boolean(atkSpec?.unitIds?.includes(atk.unitId));
  const defSpecMatches = Boolean(defSpec?.unitIds?.includes(def.unitId));

  const totalAtk = au.attack + (atkEff?.attack ?? 0) + (atkSpecMatches ? atkSpec?.unitAttackBonus ?? 0 : 0);
  let totalDef = du.defense + (defEff?.defense ?? 0) + (defSpecMatches ? defSpec?.unitDefenseBonus ?? 0 : 0);
  if (def.isDefending) totalDef = Math.round(totalDef * 1.35) + 2;

  // Attack/defense damage scaling
  let statMult = 1.0;
  if (totalAtk >= totalDef) {
    statMult = 1 + Math.min(2.5, (totalAtk - totalDef) * 0.05);
  } else {
    statMult = 1 / (1 + Math.min(2.0, (totalDef - totalAtk) * 0.04));
  }

  // Secondary skills
  let skillMult = 1.0;
  if (isRanged && atkHero?.skills.archery) {
    skillMult += [0, 0.15, 0.3, 0.5][atkHero.skills.archery];
  } else if (!isRanged && atkHero?.skills.offense) {
    skillMult += [0, 0.1, 0.2, 0.3][atkHero.skills.offense];
  }
  if (isRanged && atkSpecMatches && atkSpec?.unitRangedPct) {
    skillMult += atkSpec.unitRangedPct / 100;
  }
  if (defHero?.skills.armorer) {
    skillMult *= 1 - [0, 0.07, 0.14, 0.21][defHero.skills.armorer];
  }

  // Range / melee penalties
  let rangePenalty = false;
  if (isRanged) {
    const dist = hexDistance(atk.col, atk.row, def.col, def.row);
    if (dist > 6) {
      skillMult *= 0.5;
      rangePenalty = true;
    }
    // Siege wall penalty for attacker shooting over intact walls
    if (combat.siege && atk.side === 'attacker' && def.col > 7 && atk.col < 7) {
      skillMult *= 0.75;
      rangePenalty = true;
    }
  } else if (au.traits.includes('ranged')) {
    // Ranged unit fighting in melee deals 50%
    skillMult *= 0.5;
  }

  // Shield spell reduces melee damage by 30%
  if (!isRanged && def.shieldRounds > 0) {
    skillMult *= 0.7;
  }

  // Cavalier jousting (+5% per hex moved, negated by Pikeman anti_charge)
  if (!isRanged && au.traits.includes('jousting') && !du.traits.includes('anti_charge') && hexesMoved > 0) {
    skillMult *= 1 + hexesMoved * 0.05;
  }

  // Paladin undead bane
  if (au.traits.includes('undead_bane') && du.traits.includes('undead')) {
    skillMult *= 1.25;
  }

  // Difficulty combat scaling for AI-controlled armies (applies vs Human & Neutrals; neutral in AI-vs-AI)
  const diffProf = getDifficultyProfile(state.difficulty);
  const atkIsAI = isAIControlledCombatSide(state, combat, atk.side);
  const defIsAI = isAIControlledCombatSide(state, combat, def.side);
  if (atkIsAI && !defIsAI) {
    skillMult *= diffProf.aiCombatDamageDealtMult;
  } else if (defIsAI && !atkIsAI) {
    skillMult *= diffProf.aiCombatDamageTakenMult;
  }

  // Bless / Curse
  let baseMin = au.minDmg;
  let baseMax = au.maxDmg;
  if (atk.blessRounds > 0 && !au.traits.includes('undead')) {
    baseMin = au.maxDmg;
  } else if (atk.curseRounds > 0 && !au.traits.includes('undead')) {
    baseMax = au.minDmg;
  }

  const hits =
    (isRanged && au.traits.includes('double_shot')) || (!isRanged && au.traits.includes('double_strike'))
      ? 2
      : 1;

  const min = Math.max(1, Math.floor(baseMin * atk.count * statMult * skillMult)) * hits;
  const max = Math.max(1, Math.ceil(baseMax * atk.count * statMult * skillMult)) * hits;
  return { min, max, rangePenalty };
}

function calcKillsFromDamage(stack: CombatStack, dmg: number): number {
  if (dmg <= 0 || stack.count <= 0) return 0;
  if (dmg < stack.currentHp) return 0;
  const remainingAfterTop = dmg - stack.currentHp;
  const extraKills = Math.floor(remainingAfterTop / stack.maxHp);
  return Math.min(stack.count, 1 + extraKills);
}

export function previewAttack(
  state: GameState,
  combat: CombatState,
  atk: CombatStack,
  def: CombatStack,
  isRanged: boolean,
  hexesMoved = 0
): AttackPreview {
  const { min, max, rangePenalty } = calcDamageRange(state, combat, atk, def, isRanged, hexesMoved);
  const minKills = calcKillsFromDamage(def, min);
  const maxKills = calcKillsFromDamage(def, max);

  const au = UNITS[atk.unitId];
  const willRetaliate =
    !isRanged &&
    !au.traits.includes('no_retaliation') &&
    def.retaliationsLeft > 0 &&
    def.blindRounds <= 0 &&
    def.count - minKills > 0;

  let retMinDmg = 0;
  let retMaxDmg = 0;
  let retMinKills = 0;
  let retMaxKills = 0;

  if (willRetaliate) {
    const survivingDef: CombatStack = {
      ...def,
      count: Math.max(1, def.count - Math.round((minKills + maxKills) / 2)),
    };
    const r = calcDamageRange(state, combat, survivingDef, atk, false, 0);
    retMinDmg = r.min;
    retMaxDmg = r.max;
    retMinKills = calcKillsFromDamage(atk, r.min);
    retMaxKills = calcKillsFromDamage(atk, r.max);
  }

  return {
    minDmg: min,
    maxDmg: max,
    minKills,
    maxKills,
    isRanged,
    rangePenalty,
    willRetaliate,
    retMinDmg,
    retMaxDmg,
    retMinKills,
    retMaxKills,
  };
}

export function canHeroUseTactics(hero: Hero | null, isMelee = false): boolean {
  if (isMelee) return true;
  if (!hero) return false;
  return hero.level >= 3 || (hero.skills.leadership ?? 0) >= 1;
}

export function isTacticsHexValid(
  combat: CombatState,
  side: CombatSide,
  col: number,
  row: number
): boolean {
  if (row < 0 || row >= HEX_ROWS) return false;
  const minCol = side === 'attacker' ? 0 : combat.siege ? 8 : 8;
  const maxCol = side === 'attacker' ? 2 : 10;
  if (col < minCol || col > maxCol) return false;
  if (combat.obstacles.some((o) => o.col === col && o.row === row)) return false;
  if (combat.siege && col === 7) return false;
  return true;
}

export function moveOrSwapTacticsStack(
  combat: CombatState,
  stackId: string,
  targetCol: number,
  targetRow: number
): boolean {
  if (!combat.tacticsPhase || !combat.tacticsSide) return false;
  const stack = combat.stacks.find((s) => s.id === stackId && s.side === combat.tacticsSide && s.count > 0);
  if (!stack) return false;
  if (!isTacticsHexValid(combat, stack.side, targetCol, targetRow)) return false;
  const other = combat.stacks.find(
    (s) => s.count > 0 && s.id !== stack.id && s.col === targetCol && s.row === targetRow
  );
  if (other) {
    if (other.side !== stack.side) return false;
    const oldCol = stack.col;
    const oldRow = stack.row;
    stack.col = targetCol;
    stack.row = targetRow;
    other.col = oldCol;
    other.row = oldRow;
    return true;
  }
  stack.col = targetCol;
  stack.row = targetRow;
  return true;
}

export function finishTacticsPhase(state: GameState, combat: CombatState): void {
  if (!combat.tacticsPhase) return;
  combat.tacticsPhase = false;
  combat.tacticsSide = null;
  rebuildTurnOrder(combat);
  advanceToNextCombatTurn(state, combat);
}

export function calcSurrenderCost(combat: CombatState, side: CombatSide): number {
  let armyGold = 0;
  for (const s of combat.stacks) {
    if (s.side === side && s.count > 0) {
      armyGold += UNITS[s.unitId].cost.gold * s.count;
    }
  }
  return Math.max(500, Math.round((armyGold * 0.45) / 50) * 50);
}

export function canSurrenderInCombat(state: GameState, combat: CombatState, side: CombatSide): boolean {
  // Can only surrender to an enemy Hero or Town (neutral monsters don't accept bribes!)
  const enemyHasCommander =
    side === 'attacker'
      ? Boolean(combat.context.defenderHeroId || combat.context.defenderTownId)
      : Boolean(combat.context.attackerHeroId);
  if (!enemyHasCommander) return false;
  const hero = getHeroForSide(state, combat, side);
  if (!hero) return false;
  const player = state.players.find((p) => p.id === hero.ownerId);
  if (!player) return false;
  return player.resources.gold >= calcSurrenderCost(combat, side);
}

export function performRetreatOrSurrender(
  state: GameState,
  combat: CombatState,
  side: CombatSide,
  isSurrender: boolean
): boolean {
  if (combat.finished) return false;
  if (isSurrender && !canSurrenderInCombat(state, combat, side)) return false;
  const surrenderGoldPaid = isSurrender ? calcSurrenderCost(combat, side) : undefined;
  const winner: CombatSide = side === 'attacker' ? 'defender' : 'attacker';

  const attackerLosses: Array<{ unitId: string; lost: number }> = [];
  const defenderLosses: Array<{ unitId: string; lost: number }> = [];
  for (const s of combat.stacks) {
    const lost = s.initialCount - s.count;
    if (lost > 0) {
      if (s.side === 'attacker') attackerLosses.push({ unitId: s.unitId, lost });
      else defenderLosses.push({ unitId: s.unitId, lost });
    }
  }

  combat.tacticsPhase = false;
  combat.tacticsSide = null;
  combat.finished = true;
  combat.activeStackId = null;
  combat.result = {
    winner,
    xpGained: 0,
    skeletonsRaised: 0,
    attackerLosses,
    defenderLosses,
    wasAutoResolved: false,
    canReplayManually: false,
    fledSide: side,
    surrenderGoldPaid,
  };
  return true;
}

// ================= COMBAT INITIALIZATION =================

export function initCombat(
  state: GameState,
  context: CombatContext,
  captureSnapshot = true,
  tacticsSide: CombatSide | null = null
): CombatState {
  const attackerHero = state.heroes.find((h) => h.id === context.attackerHeroId)!;
  const defenderHero = context.defenderHeroId
    ? state.heroes.find((h) => h.id === context.defenderHeroId) ?? null
    : null;
  const defenderTown = context.defenderTownId
    ? state.towns.find((t) => t.id === context.defenderTownId) ?? null
    : null;
  const defenderObj = context.defenderObjectId
    ? state.objects.find((o) => o.id === context.defenderObjectId) ?? null
    : null;

  // Build attacker & defender stack arrays
  const atkArmy = attackerHero.army.filter((s): s is UnitStack => Boolean(s && s.count > 0));
  const defArmy: UnitStack[] = [];

  if (defenderObj?.vaultArmy && defenderObj.vaultArmy.length > 0) {
    for (const s of defenderObj.vaultArmy) {
      if (s.count > 0 && defArmy.length < 7) defArmy.push({ ...s });
    }
  } else if (defenderObj?.monsterStack) {
    // Split wandering monsters into 1–3 tactical stacks
    const ms = defenderObj.monsterStack;
    if (ms.count >= 12) {
      const a = Math.floor(ms.count / 3);
      const b = Math.floor(ms.count / 3);
      const c = ms.count - a - b;
      defArmy.push({ unitId: ms.unitId, count: a }, { unitId: ms.unitId, count: b }, { unitId: ms.unitId, count: c });
    } else if (ms.count >= 6) {
      const a = Math.floor(ms.count / 2);
      defArmy.push({ unitId: ms.unitId, count: a }, { unitId: ms.unitId, count: ms.count - a });
    } else {
      defArmy.push({ ...ms });
    }
  } else {
    if (defenderHero) {
      for (const s of defenderHero.army) if (s && s.count > 0) defArmy.push({ ...s });
    }
    if (defenderTown) {
      for (const s of defenderTown.garrison) {
        if (s && s.count > 0 && defArmy.length < 7) defArmy.push({ ...s });
      }
    }
  }

  const rowSlots = [4, 2, 6, 1, 7, 0, 8];
  const stacks: CombatStack[] = [];

  const atkSpec = getHeroSpecialty(attackerHero.templateId);
  const defSpec = defenderHero ? getHeroSpecialty(defenderHero.templateId) : null;

  atkArmy.forEach((s, idx) => {
    const u = UNITS[s.unitId];
    const spdBonus = atkSpec?.unitIds?.includes(s.unitId) ? atkSpec.unitSpeedBonus ?? 0 : 0;
    stacks.push({
      id: `atk_${idx}_${s.unitId}`,
      side: 'attacker',
      unitId: s.unitId,
      count: s.count,
      initialCount: s.count,
      currentHp: u.hp,
      maxHp: u.hp,
      col: u.traits.includes('ranged') ? 0 : 1,
      row: rowSlots[idx % rowSlots.length],
      shotsLeft: u.shots,
      retaliationsLeft: u.traits.includes('unlimited_retaliation') ? 99 : 1,
      speedBonus: spdBonus,
      hasActed: false,
      hasWaited: false,
      isDefending: false,
      hasteRounds: 0,
      slowRounds: 0,
      blessRounds: 0,
      curseRounds: 0,
      shieldRounds: 0,
      blindRounds: 0,
    });
  });

  defArmy.forEach((s, idx) => {
    const u = UNITS[s.unitId];
    const spdBonus = defSpec?.unitIds?.includes(s.unitId) ? defSpec.unitSpeedBonus ?? 0 : 0;
    stacks.push({
      id: `def_${idx}_${s.unitId}`,
      side: 'defender',
      unitId: s.unitId,
      count: s.count,
      initialCount: s.count,
      currentHp: u.hp,
      maxHp: u.hp,
      col: context.isSiege ? (u.traits.includes('ranged') ? 10 : 9) : u.traits.includes('ranged') ? 10 : 9,
      row: rowSlots[idx % rowSlots.length],
      shotsLeft: u.shots,
      retaliationsLeft: u.traits.includes('unlimited_retaliation') ? 99 : 1,
      speedBonus: spdBonus,
      hasActed: false,
      hasWaited: false,
      isDefending: false,
      hasteRounds: 0,
      slowRounds: 0,
      blessRounds: 0,
      curseRounds: 0,
      shieldRounds: 0,
      blindRounds: 0,
    });
  });

  // Siege setup
  let siege: SiegeState | null = null;
  if (context.isSiege && defenderTown) {
    const fortLevel = Math.max(1, getFortLevel(defenderTown)) as 1 | 2 | 3;
    const wallHp = fortLevel === 3 ? 220 : fortLevel === 2 ? 160 : 110;
    siege = {
      fortLevel,
      walls: [
        { id: 'wall_top', col: 7, row: 0, hp: wallHp, maxHp: wallHp },
        { id: 'wall_upper', col: 7, row: 2, hp: wallHp, maxHp: wallHp },
        { id: 'gate', col: 7, row: 4, hp: Math.round(wallHp * 0.85), maxHp: Math.round(wallHp * 0.85), isGate: true },
        { id: 'wall_lower', col: 7, row: 6, hp: wallHp, maxHp: wallHp },
        { id: 'wall_bot', col: 7, row: 8, hp: wallHp, maxHp: wallHp },
      ],
      moatHexes: fortLevel >= 2 ? Array.from({ length: HEX_ROWS }, (_, row) => ({ col: 6, row })) : [],
      arrowTowers: fortLevel === 3 ? 3 : 1,
      catapultAmmo: 12,
      gateDestroyed: false,
    };
  }

  // Tactical terrain obstacles (only for non-siege or outside walls)
  const obstacles: CombatState['obstacles'] = [];
  if (!siege) {
    const obsKind =
      context.terrain === 'forest' ? 'log' : context.terrain === 'volcanic' ? 'crystal' : 'rock';
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const c = 3 + Math.floor(Math.random() * 5);
      const r = 1 + Math.floor(Math.random() * (HEX_ROWS - 2));
      if (!obstacles.some((o) => o.col === c && o.row === r)) {
        obstacles.push({ col: c, row: r, kind: obsKind });
      }
    }
  }

  const combat: CombatState = {
    context,
    round: 1,
    tacticsPhase: Boolean(tacticsSide),
    tacticsSide,
    stacks,
    obstacles,
    siege,
    turnOrder: [],
    activeStackId: null,
    attackerSpellCastThisRound: false,
    defenderSpellCastThisRound: false,
    selectedSpell: null,
    teleportSourceStackId: null,
    combatLog: [
      context.isSiege
        ? `⚔️ Siege begins! ${attackerHero.name} assaults ${context.defenderName}!`
        : `⚔️ Battle joined! ${attackerHero.name} vs ${context.defenderName}!`,
    ],
    floatingTexts: [],
    finished: false,
    result: null,
    preBattleGameStateJson: captureSnapshot ? JSON.stringify(packGameState(state)) : undefined,
  };

  rebuildTurnOrder(combat);
  if (!combat.tacticsPhase) {
    advanceToNextCombatTurn(state, combat);
  }
  return combat;
}

// ================= TURN ORDER & ROUND FLOW =================

export function rebuildTurnOrder(combat: CombatState): void {
  const living = combat.stacks.filter((s) => s.count > 0 && !s.hasActed);
  const normal = living
    .filter((s) => !s.hasWaited)
    .sort((a, b) => {
      const sa = getStackEffectiveSpeed(a);
      const sb = getStackEffectiveSpeed(b);
      if (sb !== sa) return sb - sa;
      return a.side === 'attacker' ? -1 : 1;
    });
  // Waited units act in REVERSE speed order after normal units
  const waited = living
    .filter((s) => s.hasWaited)
    .sort((a, b) => getStackEffectiveSpeed(a) - getStackEffectiveSpeed(b));

  combat.turnOrder = [...normal.map((s) => s.id), ...waited.map((s) => s.id)];
}

function pushFloat(combat: CombatState, col: number, row: number, text: string, color: string) {
  combat.floatingTexts.push({
    id: `ft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    col,
    row,
    text,
    color,
    createdAt: Date.now(),
  });
  if (combat.floatingTexts.length > 16) combat.floatingTexts.shift();
}

function applyDamageToStack(
  combat: CombatState,
  target: CombatStack,
  damage: number,
  color = '#ef4444'
): { kills: number; actualDmg: number } {
  if (damage <= 0 || target.count <= 0) return { kills: 0, actualDmg: 0 };
  const totalHpBefore = (target.count - 1) * target.maxHp + target.currentHp;
  const actualDmg = Math.min(totalHpBefore, damage);
  const totalHpAfter = Math.max(0, totalHpBefore - actualDmg);

  const countBefore = target.count;
  if (totalHpAfter === 0) {
    target.count = 0;
    target.currentHp = 0;
  } else {
    target.count = Math.ceil(totalHpAfter / target.maxHp);
    const rem = totalHpAfter % target.maxHp;
    target.currentHp = rem === 0 ? target.maxHp : rem;
  }

  // Being hit breaks Blind!
  if (target.blindRounds > 0) target.blindRounds = 0;
  target.lastHitAnim = Date.now();

  const kills = countBefore - target.count;
  pushFloat(combat, target.col, target.row, `-${actualDmg}${kills > 0 ? ` (${kills}💀)` : ''}`, color);
  return { kills, actualDmg };
}

function processSiegeStartOfRound(combat: CombatState): void {
  if (!combat.siege) return;

  // 1. Attacker Catapult fires at intact wall/gate!
  if (combat.siege.catapultAmmo > 0) {
    const intact = combat.siege.walls.filter((w) => w.hp > 0);
    if (intact.length > 0) {
      // Prioritize gate first, then middle walls
      const targetWall = intact.find((w) => w.isGate) ?? intact[Math.floor(Math.random() * intact.length)];
      const dmg = 65 + Math.floor(Math.random() * 45);
      targetWall.hp = Math.max(0, targetWall.hp - dmg);
      combat.siege.catapultAmmo -= 1;
      if (targetWall.isGate && targetWall.hp === 0) {
        combat.siege.gateDestroyed = true;
      }
      pushFloat(combat, targetWall.col, targetWall.row, `💥 -${dmg}`, '#f97316');
      combat.combatLog.unshift(
        targetWall.hp === 0
          ? `🪨 Catapult smashed through the ${targetWall.isGate ? 'Drawbridge Gate' : 'Castle Wall'}!`
          : `🪨 Catapult bombarded the ${targetWall.isGate ? 'Gate' : 'Wall'} for ${dmg} damage.`
      );
    }
  }

  // 2. Defender Arrow Towers fire at attacker stacks!
  const atkAlive = combat.stacks.filter((s) => s.side === 'attacker' && s.count > 0);
  for (let t = 0; t < combat.siege.arrowTowers; t++) {
    if (atkAlive.length === 0) break;
    const target = atkAlive[Math.floor(Math.random() * atkAlive.length)];
    if (target.count <= 0) continue;
    const dmg = 22 + combat.siege.fortLevel * 12 + Math.floor(Math.random() * 14);
    const { kills } = applyDamageToStack(combat, target, dmg, '#fbbf24');
    combat.combatLog.unshift(
      `🏹 Arrow Tower shot ${UNITS[target.unitId].plural} for ${dmg} dmg${kills > 0 ? ` (${kills} slain)` : ''}.`
    );
  }
}

export function checkCombatFinished(state: GameState, combat: CombatState): boolean {
  const atkAlive = combat.stacks.some((s) => s.side === 'attacker' && s.count > 0);
  const defAlive = combat.stacks.some((s) => s.side === 'defender' && s.count > 0);
  if (atkAlive && defAlive) return false;

  combat.finished = true;
  combat.activeStackId = null;
  const winner: CombatSide = atkAlive ? 'attacker' : 'defender';

  const attackerLosses: Array<{ unitId: string; lost: number }> = [];
  const defenderLosses: Array<{ unitId: string; lost: number }> = [];
  let xpGained = 0;
  let livingSlainCount = 0;
  let livingSlainHp = 0;

  for (const s of combat.stacks) {
    const lost = s.initialCount - s.count;
    if (lost > 0) {
      const u = UNITS[s.unitId];
      if (s.side === 'attacker') {
        attackerLosses.push({ unitId: s.unitId, lost });
      } else {
        defenderLosses.push({ unitId: s.unitId, lost });
        xpGained += lost * u.hp;
        if (!u.traits.includes('undead')) {
          livingSlainCount += lost;
          livingSlainHp += lost * u.hp;
        }
      }
    }
  }

  // Necromancy raises Skeletons after winning!
  // Capped by BOTH fallen living creature count * pct (so high-HP enemies never raise >100% of their count)
  // AND total HP ratio (for tiny low-HP creatures weaker than a Skeleton).
  let skeletonsRaised = 0;
  if (winner === 'attacker') {
    const hero = state.heroes.find((h) => h.id === combat.context.attackerHeroId);
    const necroLv = hero?.skills.necromancy ?? 0;
    const specNecro = hero ? getHeroSpecialty(hero.templateId)?.necromancyPctBonus ?? 0 : 0;
    if ((necroLv > 0 || specNecro > 0) && livingSlainCount > 0) {
      const pct = [0, 0.15, 0.25, 0.35][necroLv] + specNecro;
      const byCount = Math.floor(livingSlainCount * pct);
      const byHp = Math.floor((livingSlainHp * pct) / UNITS.skeleton.hp);
      skeletonsRaised = Math.max(1, Math.min(byCount, byHp));
    }
    if (combat.context.defenderHeroId) xpGained += 500;
  }

  const lootedArtifacts = computeLootedArtifacts(state, combat.context, winner);

  combat.result = {
    winner,
    xpGained: winner === 'attacker' ? Math.max(50, xpGained) : 0,
    skeletonsRaised,
    attackerLosses,
    defenderLosses,
    wasAutoResolved: false,
    canReplayManually: false,
    capturedTownId: winner === 'attacker' ? combat.context.defenderTownId : null,
    defeatedHeroId: winner === 'attacker' ? combat.context.defenderHeroId : combat.context.attackerHeroId,
    lootedArtifacts,
  };
  return true;
}

export function advanceToNextCombatTurn(state: GameState, combat: CombatState): void {
  if (checkCombatFinished(state, combat)) return;

  rebuildTurnOrder(combat);

  // If no stacks left to act, start new round!
  if (combat.turnOrder.length === 0) {
    combat.round += 1;
    combat.attackerSpellCastThisRound = false;
    combat.defenderSpellCastThisRound = false;
    for (const s of combat.stacks) {
      if (s.count <= 0) continue;
      const u = UNITS[s.unitId];
      s.hasActed = false;
      s.hasWaited = false;
      s.isDefending = false;
      s.retaliationsLeft = u.traits.includes('unlimited_retaliation') ? 99 : 1;
      if (s.hasteRounds > 0) s.hasteRounds--;
      if (s.slowRounds > 0) s.slowRounds--;
      if (s.blessRounds > 0) s.blessRounds--;
      if (s.curseRounds > 0) s.curseRounds--;
      if (s.shieldRounds > 0) s.shieldRounds--;
      if (s.blindRounds > 0) s.blindRounds--;
    }
    combat.combatLog.unshift(`— Round ${combat.round} —`);
    processSiegeStartOfRound(combat);
    if (checkCombatFinished(state, combat)) return;
    rebuildTurnOrder(combat);
  }

  // Skip blinded stacks automatically
  while (combat.turnOrder.length > 0) {
    const nextId = combat.turnOrder[0];
    const st = combat.stacks.find((s) => s.id === nextId);
    if (!st || st.count <= 0) {
      combat.turnOrder.shift();
      continue;
    }
    if (st.blindRounds > 0) {
      st.hasActed = true;
      pushFloat(combat, st.col, st.row, 'BLIND', '#fde047');
      combat.turnOrder.shift();
      continue;
    }
    // Negative Morale freeze: chance to lose turn in fear (once per round, skipped after Wait)
    if (!st.hasWaited && rollBadMoraleForStack(state, combat, st)) {
      st.hasActed = true;
      pushFloat(combat, st.col, st.row, 'BAD MORALE!', '#f87171');
      combat.combatLog.unshift(`😞 Low Morale! ${UNITS[st.unitId].plural} freeze in fear and lose their turn!`);
      combat.turnOrder.shift();
      continue;
    }
    combat.activeStackId = nextId;
    st.isDefending = false;
    return;
  }

  // All remaining were blind -> recurse to next round
  advanceToNextCombatTurn(state, combat);
}

// ================= COMBAT ACTIONS =================

function getStackEffectiveMorale(state: GameState, combat: CombatState, stack: CombatStack): number {
  const u = UNITS[stack.unitId];
  if (u.traits.includes('undead')) return 0;
  const hero = getHeroForSide(state, combat, stack.side);
  let morale = hero ? getHeroEffectiveStats(hero).morale : 0;
  if (u.traits.includes('high_morale')) morale = Math.max(1, morale);
  // Enemy Bone Dragon Dread Aura!
  const enemyHasBoneDragon = combat.stacks.some(
    (s) => s.count > 0 && s.side !== stack.side && UNITS[s.unitId].traits.includes('dread_aura')
  );
  if (enemyHasBoneDragon) morale -= 1;
  return Math.max(-3, Math.min(3, morale));
}

function rollMoraleForStack(state: GameState, combat: CombatState, stack: CombatStack): boolean {
  const morale = getStackEffectiveMorale(state, combat, stack);
  if (morale > 0) {
    const chance = Math.min(0.25, morale * 0.08);
    return Math.random() < chance;
  }
  return false;
}

function rollBadMoraleForStack(state: GameState, combat: CombatState, stack: CombatStack): boolean {
  const morale = getStackEffectiveMorale(state, combat, stack);
  if (morale < 0) {
    const chance = Math.min(0.25, Math.abs(morale) * 0.08);
    return Math.random() < chance;
  }
  return false;
}

function rollLuckForStack(state: GameState, combat: CombatState, stack: CombatStack): boolean {
  const hero = getHeroForSide(state, combat, stack.side);
  const luck = hero ? getHeroEffectiveStats(hero).luck : 0;
  if (luck > 0) {
    return Math.random() < Math.min(0.25, luck * 0.08);
  }
  return false;
}

export function performMove(
  state: GameState,
  combat: CombatState,
  col: number,
  row: number
): boolean {
  const stack = combat.stacks.find((s) => s.id === combat.activeStackId);
  if (!stack || stack.count <= 0) return false;
  const reach = getReachableHexes(combat, stack);
  if (!reach.has(`${col},${row}`)) return false;

  stack.col = col;
  stack.row = row;

  // Moat damage for ground units
  if (!UNITS[stack.unitId].traits.includes('flying') && isMoatHex(combat, col, row)) {
    const { kills } = applyDamageToStack(combat, stack, 35, '#38bdf8');
    combat.combatLog.unshift(
      `🌊 ${UNITS[stack.unitId].plural} waded into the Moat and took 35 dmg${kills > 0 ? ` (${kills} lost)` : ''}!`
    );
  }

  finishStackAction(state, combat, stack);
  return true;
}

function executeSingleStrike(
  state: GameState,
  combat: CombatState,
  atk: CombatStack,
  def: CombatStack,
  isRanged: boolean,
  hexesMoved: number,
  isRetaliation = false
): void {
  if (atk.count <= 0 || def.count <= 0) return;
  const au = UNITS[atk.unitId];
  const du = UNITS[def.unitId];

  const { min, max } = calcDamageRange(state, combat, atk, def, isRanged, hexesMoved);
  // Single hit inside double-strike handled by caller or here: note calcDamageRange already includes x2 for preview,
  // so divide by hits when rolling individual strike!
  const hits =
    !isRetaliation &&
    ((isRanged && au.traits.includes('double_shot')) || (!isRanged && au.traits.includes('double_strike')))
      ? 2
      : 1;
  const perMin = Math.max(1, Math.floor(min / hits));
  const perMax = Math.max(perMin, Math.ceil(max / hits));

  let dmg = perMin + Math.floor(Math.random() * (perMax - perMin + 1));

  // Luck double damage!
  let lucky = false;
  if (!isRetaliation && rollLuckForStack(state, combat, atk)) {
    dmg *= 2;
    lucky = true;
    pushFloat(combat, atk.col, atk.row, '🍀 LUCK!', '#4ade80');
  }

  const { kills, actualDmg } = applyDamageToStack(combat, def, dmg, isRetaliation ? '#fb923c' : '#ef4444');
  combat.combatLog.unshift(
    `${isRetaliation ? '↩️ ' : lucky ? '🍀 ' : '⚔️ '}${au.plural} ${isRanged ? 'shot' : isRetaliation ? 'retaliated against' : 'struck'} ${du.plural} for ${actualDmg} dmg${kills > 0 ? ` (${kills} slain)` : ''}.`
  );

  // On-hit traits!
  if (!isRetaliation) {
    // Life Drain (Vampire)
    if (au.traits.includes('life_drain') && !du.traits.includes('undead') && actualDmg > 0) {
      const totalBefore = (atk.count - 1) * atk.maxHp + atk.currentHp;
      const maxTotal = atk.initialCount * atk.maxHp;
      const healed = Math.min(actualDmg, maxTotal - totalBefore);
      if (healed > 0) {
        const after = totalBefore + healed;
        const newCount = Math.ceil(after / atk.maxHp);
        const revived = newCount - atk.count;
        atk.count = newCount;
        const rem = after % atk.maxHp;
        atk.currentHp = rem === 0 ? atk.maxHp : rem;
        pushFloat(combat, atk.col, atk.row, `+${healed} HP${revived > 0 ? ` (+${revived})` : ''}`, '#f43f5e');
      }
    }

    // Blind on hit (Unicorn)
    if (au.traits.includes('blind_on_hit') && def.count > 0 && !du.traits.includes('undead') && !du.traits.includes('spell_immune')) {
      if (Math.random() < 0.25) {
        def.blindRounds = 2;
        pushFloat(combat, def.col, def.row, '✨ BLINDED!', '#fde047');
        combat.combatLog.unshift(`🦄 ${du.plural} were blinded by Unicorn's radiance!`);
      }
    }

    // Curse on hit (Mummy)
    if (au.traits.includes('curse_on_hit') && def.count > 0 && !du.traits.includes('undead') && !du.traits.includes('spell_immune')) {
      if (Math.random() < 0.3) {
        def.curseRounds = 3;
        pushFloat(combat, def.col, def.row, '💀 CURSED!', '#c084fc');
      }
    }

    // Breath Attack (Phoenix / Black Dragon) — scorches hex directly behind target!
    if (!isRanged && au.traits.includes('breath_attack')) {
      const behind = getBehindHex(atk.col, atk.row, def.col, def.row);
      if (behind) {
        const bStack = combat.stacks.find((s) => s.count > 0 && s.col === behind.col && s.row === behind.row);
        if (bStack) {
          const bu = UNITS[bStack.unitId];
          if (!(au.id === 'phoenix' && bu.traits.includes('fire_immune'))) {
            const bDmg = Math.max(1, Math.round(dmg * 0.85));
            const bRes = applyDamageToStack(combat, bStack, bDmg, '#fb923c');
            combat.combatLog.unshift(
              `🔥 Breath scorched ${bu.plural} behind for ${bRes.actualDmg} dmg${bRes.kills > 0 ? ` (${bRes.kills} slain)` : ''}!`
            );
          }
        }
      }
    }

    // Death Cloud (Lich) — splashes 50% damage to adjacent living units!
    if (isRanged && au.traits.includes('death_cloud')) {
      for (const n of getHexNeighbors(def.col, def.row)) {
        const nStack = combat.stacks.find((s) => s.count > 0 && s.col === n.col && s.row === n.row);
        if (nStack && !UNITS[nStack.unitId].traits.includes('undead')) {
          const splash = Math.max(1, Math.round(dmg * 0.5));
          const sRes = applyDamageToStack(combat, nStack, splash, '#34d399');
          combat.combatLog.unshift(`☠️ Death Cloud hit ${UNITS[nStack.unitId].plural} for ${sRes.actualDmg} dmg.`);
        }
      }
    }
  }
}

export function performAttack(
  state: GameState,
  combat: CombatState,
  targetStackId: string,
  moveToHex?: { col: number; row: number }
): boolean {
  const atk = combat.stacks.find((s) => s.id === combat.activeStackId);
  const def = combat.stacks.find((s) => s.id === targetStackId);
  if (!atk || !def || atk.count <= 0 || def.count <= 0 || atk.side === def.side) return false;

  const au = UNITS[atk.unitId];
  const canShootNow = canStackShoot(combat, atk);
  const isRanged = canShootNow && !moveToHex && hexDistance(atk.col, atk.row, def.col, def.row) > 1;

  let hexesMoved = 0;
  if (!isRanged) {
    // Must be adjacent or move to a chosen adjacent reachable hex (even repositioning around an adjacent target!)
    const wantsReposition = Boolean(
      moveToHex && (moveToHex.col !== atk.col || moveToHex.row !== atk.row)
    );
    if (hexDistance(atk.col, atk.row, def.col, def.row) > 1 || wantsReposition) {
      const reach = getReachableHexes(combat, atk);
      let chosen = moveToHex;
      if (!chosen || !reach.has(`${chosen.col},${chosen.row}`) || hexDistance(chosen.col, chosen.row, def.col, def.row) !== 1) {
        // Pick closest reachable hex adjacent to def
        let bestDist = Infinity;
        for (const n of getHexNeighbors(def.col, def.row)) {
          const r = reach.get(`${n.col},${n.row}`);
          if (r && r.dist < bestDist) {
            bestDist = r.dist;
            chosen = { col: n.col, row: n.row };
          }
        }
      }
      if (!chosen) return false;
      hexesMoved = reach.get(`${chosen.col},${chosen.row}`)?.dist ?? 1;
      atk.col = chosen.col;
      atk.row = chosen.row;

      if (!au.traits.includes('flying') && isMoatHex(combat, atk.col, atk.row)) {
        applyDamageToStack(combat, atk, 35, '#38bdf8');
        if (atk.count <= 0) {
          finishStackAction(state, combat, atk);
          return true;
        }
      }
    }
  } else {
    atk.shotsLeft = Math.max(0, atk.shotsLeft - 1);
  }

  // Hydra All-Around Attack hits ALL adjacent enemies!
  if (!isRanged && au.traits.includes('all_around')) {
    const adjEnemies = combat.stacks.filter(
      (s) => s.count > 0 && s.side !== atk.side && hexDistance(atk.col, atk.row, s.col, s.row) === 1
    );
    for (const enemy of adjEnemies) {
      executeSingleStrike(state, combat, atk, enemy, false, hexesMoved, false);
    }
    finishStackAction(state, combat, atk);
    return true;
  }

  // First strike
  executeSingleStrike(state, combat, atk, def, isRanged, hexesMoved, false);

  // Retaliation if melee & allowed & defender survived
  if (!isRanged && !au.traits.includes('no_retaliation') && def.count > 0 && def.retaliationsLeft > 0 && def.blindRounds <= 0) {
    def.retaliationsLeft -= 1;
    executeSingleStrike(state, combat, def, atk, false, 0, true);
  }

  // Second strike (Double Shot / Double Strike) if both still standing!
  const hasDouble =
    (isRanged && au.traits.includes('double_shot')) || (!isRanged && au.traits.includes('double_strike'));
  if (hasDouble && atk.count > 0 && def.count > 0) {
    if (isRanged && atk.shotsLeft > 0) atk.shotsLeft -= 1;
    executeSingleStrike(state, combat, atk, def, isRanged, 0, false);
  }

  finishStackAction(state, combat, atk);
  return true;
}

export function performWait(state: GameState, combat: CombatState): boolean {
  const stack = combat.stacks.find((s) => s.id === combat.activeStackId);
  if (!stack || stack.hasWaited) return false;
  stack.hasWaited = true;
  pushFloat(combat, stack.col, stack.row, '⏳ WAIT', '#cbd5e1');
  advanceToNextCombatTurn(state, combat);
  return true;
}

export function performDefend(state: GameState, combat: CombatState): boolean {
  const stack = combat.stacks.find((s) => s.id === combat.activeStackId);
  if (!stack) return false;
  stack.isDefending = true;
  pushFloat(combat, stack.col, stack.row, '🛡️ DEFEND', '#38bdf8');
  stack.hasActed = true;
  advanceToNextCombatTurn(state, combat);
  return true;
}

function finishStackAction(state: GameState, combat: CombatState, stack: CombatStack): void {
  if (checkCombatFinished(state, combat)) return;

  // Positive Morale chance for an extra turn (once per round, not after wait)
  if (stack.count > 0 && !stack.hasWaited && rollMoraleForStack(state, combat, stack)) {
    stack.hasWaited = true; // prevents infinite morale loop
    pushFloat(combat, stack.col, stack.row, '🦅 MORALE!', '#facc15');
    combat.combatLog.unshift(`🦅 High Morale! ${UNITS[stack.unitId].plural} act again immediately!`);
    return; // stays active!
  }

  stack.hasActed = true;
  advanceToNextCombatTurn(state, combat);
}

// ================= SPELL CASTING IN COMBAT =================

export function castCombatSpell(
  state: GameState,
  combat: CombatState,
  side: CombatSide,
  spellId: SpellId,
  targetHex: { col: number; row: number },
  teleportStackId?: string
): boolean {
  const hero = getHeroForSide(state, combat, side);
  const spell = SPELLS[spellId];
  if (!hero || !spell || spell.adventureOnly) return false;
  if (side === 'attacker' && combat.attackerSpellCastThisRound) return false;
  if (side === 'defender' && combat.defenderSpellCastThisRound) return false;
  if (!hero.spells.includes(spellId) || hero.mana < spell.manaCost) return false;

  const eff = getHeroEffectiveStats(hero);
  const spec = getHeroSpecialty(hero.templateId);
  const power = eff.spellPower;
  const specSpellPct =
    spec?.spellDamagePct && (!spec.boostedSpells || spec.boostedSpells.includes(spellId))
      ? spec.spellDamagePct
      : 0;
  const dmgMult = 1 + (eff.spellDamagePct + specSpellPct) / 100;
  const dur = power + 2 + (spec?.buffDurationBonus ?? 0);

  const targetStack = combat.stacks.find(
    (s) => s.count > 0 && s.col === targetHex.col && s.row === targetHex.row
  );

  const applySpellDamage = (st: CombatStack, baseDmg: number, isFire = false) => {
    const u = UNITS[st.unitId];
    if (u.traits.includes('spell_immune')) {
      pushFloat(combat, st.col, st.row, 'IMMUNE', '#a855f7');
      return;
    }
    if (isFire && u.traits.includes('fire_immune')) {
      pushFloat(combat, st.col, st.row, 'FIRE IMMUNE', '#f97316');
      return;
    }
    let finalDmg = Math.round(baseDmg * dmgMult);
    if (u.traits.includes('magic_resist_25')) finalDmg = Math.round(finalDmg * 0.75);
    const diffProf = getDifficultyProfile(state.difficulty);
    const casterIsAI = isAIControlledCombatSide(state, combat, side);
    const targetIsAI = isAIControlledCombatSide(state, combat, st.side);
    if (casterIsAI && !targetIsAI) {
      finalDmg = Math.max(1, Math.round(finalDmg * diffProf.aiCombatDamageDealtMult));
    } else if (targetIsAI && !casterIsAI) {
      finalDmg = Math.max(1, Math.round(finalDmg * diffProf.aiCombatDamageTakenMult));
    }
    const { kills, actualDmg } = applyDamageToStack(combat, st, finalDmg, spell.color);
    combat.combatLog.unshift(
      `${spell.icon} ${hero.name}'s ${spell.name} blasted ${u.plural} for ${actualDmg} dmg${kills > 0 ? ` (${kills} slain)` : ''}!`
    );
  };

  switch (spellId) {
    case 'magic_arrow': {
      if (!targetStack || targetStack.side === side) return false;
      applySpellDamage(targetStack, 15 + 10 * power);
      break;
    }
    case 'lightning_bolt': {
      if (!targetStack || targetStack.side === side) return false;
      applySpellDamage(targetStack, 30 + 25 * power);
      break;
    }
    case 'haste': {
      if (!targetStack || targetStack.side !== side) return false;
      if (UNITS[targetStack.unitId].traits.includes('spell_immune')) return false;
      targetStack.hasteRounds = dur;
      targetStack.slowRounds = 0;
      pushFloat(combat, targetStack.col, targetStack.row, '⚡ HASTE', '#fbbf24');
      combat.combatLog.unshift(`⚡ ${hero.name} cast Haste on ${UNITS[targetStack.unitId].plural}!`);
      break;
    }
    case 'slow': {
      if (!targetStack || targetStack.side === side) return false;
      if (UNITS[targetStack.unitId].traits.includes('spell_immune')) return false;
      targetStack.slowRounds = dur;
      targetStack.hasteRounds = 0;
      pushFloat(combat, targetStack.col, targetStack.row, '🕸️ SLOW', '#a78bfa');
      combat.combatLog.unshift(`🕸️ ${hero.name} cast Slow on ${UNITS[targetStack.unitId].plural}!`);
      break;
    }
    case 'bless': {
      if (!targetStack || targetStack.side !== side) return false;
      const u = UNITS[targetStack.unitId];
      if (u.traits.includes('spell_immune') || u.traits.includes('undead')) return false;
      targetStack.blessRounds = dur;
      targetStack.curseRounds = 0;
      pushFloat(combat, targetStack.col, targetStack.row, '☀️ BLESS', '#fde047');
      combat.combatLog.unshift(`☀️ ${hero.name} blessed ${u.plural}!`);
      break;
    }
    case 'curse': {
      if (!targetStack || targetStack.side === side) return false;
      const u = UNITS[targetStack.unitId];
      if (u.traits.includes('spell_immune') || u.traits.includes('undead')) return false;
      targetStack.curseRounds = dur;
      targetStack.blessRounds = 0;
      pushFloat(combat, targetStack.col, targetStack.row, '💀 CURSE', '#c084fc');
      combat.combatLog.unshift(`💀 ${hero.name} cursed ${u.plural}!`);
      break;
    }
    case 'shield': {
      if (!targetStack || targetStack.side !== side) return false;
      if (UNITS[targetStack.unitId].traits.includes('spell_immune')) return false;
      targetStack.shieldRounds = dur;
      pushFloat(combat, targetStack.col, targetStack.row, '🛡️ SHIELD', '#38bdf8');
      combat.combatLog.unshift(`🛡️ ${hero.name} shielded ${UNITS[targetStack.unitId].plural}!`);
      break;
    }
    case 'cure': {
      if (!targetStack || targetStack.side !== side) return false;
      const u = UNITS[targetStack.unitId];
      if (u.traits.includes('spell_immune') || u.traits.includes('undead')) return false;
      const healAmt = 20 + 15 * power;
      targetStack.currentHp = Math.min(targetStack.maxHp, targetStack.currentHp + healAmt);
      targetStack.slowRounds = 0;
      targetStack.curseRounds = 0;
      targetStack.blindRounds = 0;
      pushFloat(combat, targetStack.col, targetStack.row, `💚 +${healAmt}`, '#4ade80');
      combat.combatLog.unshift(`💚 ${hero.name} cured ${u.plural}!`);
      break;
    }
    case 'fireball': {
      const hexes = [targetHex, ...getHexNeighbors(targetHex.col, targetHex.row)];
      const dmg = 25 + 20 * power;
      for (const h of hexes) {
        const st = combat.stacks.find((s) => s.count > 0 && s.col === h.col && s.row === h.row);
        if (st) applySpellDamage(st, dmg, true);
      }
      break;
    }
    case 'frost_ring': {
      const hexes = getHexNeighbors(targetHex.col, targetHex.row);
      const dmg = 20 + 15 * power;
      for (const h of hexes) {
        const st = combat.stacks.find((s) => s.count > 0 && s.col === h.col && s.row === h.row);
        if (st) applySpellDamage(st, dmg, false);
      }
      break;
    }
    case 'teleport': {
      const st = combat.stacks.find((s) => s.id === teleportStackId && s.side === side && s.count > 0);
      if (!st) return false;
      if (UNITS[st.unitId].traits.includes('spell_immune')) return false;
      const occupied = combat.stacks.some((s) => s.count > 0 && s.col === targetHex.col && s.row === targetHex.row);
      const obs = combat.obstacles.some((o) => o.col === targetHex.col && o.row === targetHex.row);
      if (occupied || obs || (combat.siege && targetHex.col === 7)) return false;
      st.col = targetHex.col;
      st.row = targetHex.row;
      pushFloat(combat, st.col, st.row, '🌀 TELEPORT', '#e879f9');
      combat.combatLog.unshift(`🌀 ${hero.name} teleported ${UNITS[st.unitId].plural}!`);
      break;
    }
    default:
      return false;
  }

  hero.mana -= spell.manaCost;
  if (side === 'attacker') combat.attackerSpellCastThisRound = true;
  else combat.defenderSpellCastThisRound = true;
  combat.selectedSpell = null;
  combat.teleportSourceStackId = null;

  checkCombatFinished(state, combat);
  rebuildTurnOrder(combat);
  return true;
}

// ================= TACTICAL COMBAT AI STEP =================

export function executeCombatAITurn(
  state: GameState,
  combat: CombatState,
  difficultyOverride?: GameState['difficulty']
): { spellId: SpellId; targetHex: { col: number; row: number } } | undefined {
  if (combat.finished || !combat.activeStackId) return undefined;
  const active = combat.stacks.find((s) => s.id === combat.activeStackId);
  if (!active || active.count <= 0) {
    advanceToNextCombatTurn(state, combat);
    return undefined;
  }

  const diff = difficultyOverride ?? state.difficulty;
  const isElite = diff === 'hard' || diff === 'brutal';
  const isBrutal = diff === 'brutal';
  let castSpellHint: { spellId: SpellId; targetHex: { col: number; row: number } } | undefined;

  // 1. Optional smart spell cast by this side's Hero (once per round)
  const side = active.side;
  const alreadyCast = side === 'attacker' ? combat.attackerSpellCastThisRound : combat.defenderSpellCastThisRound;
  const hero = getHeroForSide(state, combat, side);
  // Easy AI skips casting ~40% of rounds; Normal, Hard & Brutal cast every round they have good targets
  const wantsToCast = diff !== 'easy' || Math.random() > 0.4;
  if (hero && !alreadyCast && hero.mana >= 5 && wantsToCast) {
    const enemies = combat.stacks.filter((s) => s.count > 0 && s.side !== side);
    const allies = combat.stacks.filter((s) => s.count > 0 && s.side === side);
    if (enemies.length > 0) {
      // Pick highest-value non-immune enemy
      const validTargets = enemies
        .filter((e) => !UNITS[e.unitId].traits.includes('spell_immune'))
        .sort((a, b) => b.count * UNITS[b.unitId].aiValue - a.count * UNITS[a.unitId].aiValue);

      if (validTargets.length > 0) {
        if (hero.spells.includes('fireball') && hero.mana >= 15) {
          // Evaluate candidate centers around enemies to maximize multi-target AoE value without friendly fire
          const seen = new Set<string>();
          let bestCenter: { col: number; row: number } | null = null;
          let bestValue = 0;
          for (const e of validTargets) {
            const cands = isElite ? [{ col: e.col, row: e.row }, ...getHexNeighbors(e.col, e.row)] : [{ col: e.col, row: e.row }];
            for (const c of cands) {
              const k = `${c.col},${c.row}`;
              if (seen.has(k)) continue;
              seen.add(k);
              const hexes = [c, ...getHexNeighbors(c.col, c.row)];
              const hitEnemies = enemies.filter(
                (x) =>
                  !UNITS[x.unitId].traits.includes('spell_immune') &&
                  !UNITS[x.unitId].traits.includes('fire_immune') &&
                  hexes.some((h) => h.col === x.col && h.row === x.row)
              );
              const aHits = allies.filter((x) => hexes.some((h) => h.col === x.col && h.row === x.row)).length;
              if (hitEnemies.length >= 2 && aHits === 0) {
                const val = hitEnemies.reduce((acc, x) => acc + x.count * UNITS[x.unitId].aiValue, 0);
                if (val > bestValue) {
                  bestValue = val;
                  bestCenter = c;
                }
              }
            }
          }
          if (bestCenter && castCombatSpell(state, combat, side, 'fireball', bestCenter)) {
            castSpellHint = { spellId: 'fireball', targetHex: bestCenter };
          }
        }
        let castNow = side === 'attacker' ? combat.attackerSpellCastThisRound : combat.defenderSpellCastThisRound;
        if (!castNow && isElite && hero.spells.includes('frost_ring') && hero.mana >= 12) {
          const seen = new Set<string>();
          let bestCenter: { col: number; row: number } | null = null;
          let bestValue = 0;
          for (const e of validTargets) {
            for (const center of getHexNeighbors(e.col, e.row)) {
              const k = `${center.col},${center.row}`;
              if (seen.has(k)) continue;
              seen.add(k);
              const ring = getHexNeighbors(center.col, center.row);
              const hitEnemies = enemies.filter(
                (x) =>
                  !UNITS[x.unitId].traits.includes('spell_immune') &&
                  ring.some((h) => h.col === x.col && h.row === x.row)
              );
              const aHits = allies.filter((x) => ring.some((h) => h.col === x.col && h.row === x.row)).length;
              if (hitEnemies.length >= 2 && aHits === 0) {
                const val = hitEnemies.reduce((acc, x) => acc + x.count * UNITS[x.unitId].aiValue, 0);
                if (val > bestValue) {
                  bestValue = val;
                  bestCenter = center;
                }
              }
            }
          }
          if (bestCenter && castCombatSpell(state, combat, side, 'frost_ring', bestCenter)) {
            castSpellHint = { spellId: 'frost_ring', targetHex: bestCenter };
          }
        }
        castNow = side === 'attacker' ? combat.attackerSpellCastThisRound : combat.defenderSpellCastThisRound;
        if (!castNow && isElite && hero.spells.includes('cure') && hero.mana >= 6) {
          const afflictedAlly = allies
            .filter(
              (a) =>
                !UNITS[a.unitId].traits.includes('undead') &&
                !UNITS[a.unitId].traits.includes('spell_immune') &&
                (a.blindRounds > 0 || a.slowRounds > 0 || a.curseRounds > 0)
            )
            .sort((a, b) => b.count * UNITS[b.unitId].aiValue - a.count * UNITS[a.unitId].aiValue)[0];
          if (afflictedAlly && castCombatSpell(state, combat, side, 'cure', { col: afflictedAlly.col, row: afflictedAlly.row })) {
            castSpellHint = { spellId: 'cure', targetHex: { col: afflictedAlly.col, row: afflictedAlly.row } };
          }
        }
        castNow = side === 'attacker' ? combat.attackerSpellCastThisRound : combat.defenderSpellCastThisRound;
        if (!castNow && hero.spells.includes('lightning_bolt') && hero.mana >= 10) {
          const th = { col: validTargets[0].col, row: validTargets[0].row };
          if (castCombatSpell(state, combat, side, 'lightning_bolt', th)) {
            castSpellHint = { spellId: 'lightning_bolt', targetHex: th };
          }
        } else if (!castNow && hero.spells.includes('haste') && hero.mana >= 6 && (combat.round === 1 || (isBrutal && combat.round <= 2))) {
          const meleeAlly = allies
            .filter((a) => !UNITS[a.unitId].traits.includes('ranged') && a.hasteRounds === 0 && !UNITS[a.unitId].traits.includes('spell_immune'))
            .sort((a, b) => b.count * UNITS[b.unitId].aiValue - a.count * UNITS[a.unitId].aiValue)[0];
          if (meleeAlly && castCombatSpell(state, combat, side, 'haste', { col: meleeAlly.col, row: meleeAlly.row })) {
            castSpellHint = { spellId: 'haste', targetHex: { col: meleeAlly.col, row: meleeAlly.row } };
          }
        } else if (!castNow && isElite && hero.spells.includes('bless') && hero.mana >= 5) {
          const topLivingAlly = allies
            .filter((a) => !UNITS[a.unitId].traits.includes('undead') && !UNITS[a.unitId].traits.includes('spell_immune') && a.blessRounds === 0)
            .sort((a, b) => b.count * UNITS[b.unitId].aiValue - a.count * UNITS[a.unitId].aiValue)[0];
          if (topLivingAlly && castCombatSpell(state, combat, side, 'bless', { col: topLivingAlly.col, row: topLivingAlly.row })) {
            castSpellHint = { spellId: 'bless', targetHex: { col: topLivingAlly.col, row: topLivingAlly.row } };
          }
        } else if (!castNow && isElite && hero.spells.includes('shield') && hero.mana >= 5) {
          const frontlineAlly = allies
            .filter((a) => !UNITS[a.unitId].traits.includes('spell_immune') && a.shieldRounds === 0)
            .sort((a, b) => b.count * UNITS[b.unitId].aiValue - a.count * UNITS[a.unitId].aiValue)[0];
          if (frontlineAlly && castCombatSpell(state, combat, side, 'shield', { col: frontlineAlly.col, row: frontlineAlly.row })) {
            castSpellHint = { spellId: 'shield', targetHex: { col: frontlineAlly.col, row: frontlineAlly.row } };
          }
        } else if (!castNow && hero.spells.includes('slow') && hero.mana >= 6) {
          const fastEnemy = validTargets.find((e) => e.slowRounds === 0 && !UNITS[e.unitId].traits.includes('ranged'));
          if (fastEnemy && castCombatSpell(state, combat, side, 'slow', { col: fastEnemy.col, row: fastEnemy.row })) {
            castSpellHint = { spellId: 'slow', targetHex: { col: fastEnemy.col, row: fastEnemy.row } };
          }
        } else if (!castNow && isElite && hero.spells.includes('curse') && hero.mana >= 6) {
          const heavyLiving = validTargets.find(
            (e) => !UNITS[e.unitId].traits.includes('undead') && e.curseRounds === 0
          );
          if (heavyLiving && castCombatSpell(state, combat, side, 'curse', { col: heavyLiving.col, row: heavyLiving.row })) {
            castSpellHint = { spellId: 'curse', targetHex: { col: heavyLiving.col, row: heavyLiving.row } };
          }
        } else if (!castNow && hero.spells.includes('magic_arrow') && hero.mana >= 5) {
          const th = { col: validTargets[0].col, row: validTargets[0].row };
          if (castCombatSpell(state, combat, side, 'magic_arrow', th)) {
            castSpellHint = { spellId: 'magic_arrow', targetHex: th };
          }
        }
      }
    }
    if (combat.finished) return castSpellHint;
  }

  // Re-fetch active stack (spell might have ended battle)
  const enemies = combat.stacks.filter((s) => s.count > 0 && s.side !== side);
  if (enemies.length === 0) {
    checkCombatFinished(state, combat);
    return castSpellHint;
  }

  // 2. If ranged shooter can shoot, prioritize enemy shooters or highest expected damage value!
  if (canStackShoot(combat, active)) {
    const scored = enemies
      .map((e) => {
        const prev = previewAttack(state, combat, active, e, true, 0);
        const u = UNITS[e.unitId];
        const avgKills = (prev.minKills + prev.maxKills) / 2;
        let score = avgKills * u.aiValue + (prev.minDmg + prev.maxDmg) * 0.6;
        if (u.traits.includes('ranged')) score *= isBrutal ? 1.85 : isElite ? 1.7 : 1.45;
        if (isElite && prev.minKills >= e.count) score *= isBrutal ? 1.35 : 1.25; // Finish off dangerous stacks
        return { e, score };
      })
      .sort((a, b) => b.score - a.score);
    const chosen =
      diff === 'easy' && scored.length > 1 && Math.random() < 0.35 ? scored[1].e : scored[0].e;
    performAttack(state, combat, chosen.id);
    return castSpellHint;
  }

  // 3. Evaluate all reachable melee attacks
  const reach = getReachableHexes(combat, active);
  const scoredAttacks: Array<{ targetId: string; moveHex?: { col: number; row: number }; score: number }> = [];

  for (const e of enemies) {
    const adjNow = hexDistance(active.col, active.row, e.col, e.row) === 1;
    let attackHex: { col: number; row: number; dist: number } | null = adjNow
      ? { col: active.col, row: active.row, dist: 0 }
      : null;

    if (!adjNow) {
      for (const n of getHexNeighbors(e.col, e.row)) {
        const r = reach.get(`${n.col},${n.row}`);
        if (r) {
          // Prefer longer charge for Cavaliers, otherwise shortest!
          if (!attackHex || (UNITS[active.unitId].traits.includes('jousting') ? r.dist > attackHex.dist : r.dist < attackHex.dist)) {
            attackHex = r;
          }
        }
      }
    }

    if (attackHex) {
      const prev = previewAttack(state, combat, active, e, false, attackHex.dist);
      const eu = UNITS[e.unitId];
      const au = UNITS[active.unitId];
      const gain = ((prev.minKills + prev.maxKills) / 2) * eu.aiValue + prev.maxDmg * 0.5;
      const retWeight = isBrutal ? 1.15 : isElite ? 1.05 : diff === 'easy' ? 0.45 : 0.85;
      const loss = ((prev.retMinKills + prev.retMaxKills) / 2) * au.aiValue * retWeight;
      let score = gain - loss;
      if (eu.traits.includes('ranged')) score += isBrutal ? 320 : isElite ? 260 : 160;
      if (isElite && !prev.willRetaliate) score += isBrutal ? 170 : 120;
      if (isElite && prev.minKills >= e.count) score *= isBrutal ? 1.3 : 1.2;
      scoredAttacks.push({
        targetId: e.id,
        moveHex: adjNow ? undefined : { col: attackHex.col, row: attackHex.row },
        score,
      });
    }
  }

  if (scoredAttacks.length > 0) {
    scoredAttacks.sort((a, b) => b.score - a.score);
    const pick =
      diff === 'easy' && scoredAttacks.length > 1 && Math.random() < 0.35
        ? scoredAttacks[1]
        : scoredAttacks[0];
    performAttack(state, combat, pick.targetId, pick.moveHex);
    return castSpellHint;
  }

  // 4. Otherwise advance toward closest high-priority enemy (or Wait on Hard/Brutal to bait first strike!)
  // Siege defenders inside walls stay behind intact walls if attackers are outside!
  if (combat.siege && active.side === 'defender' && active.col >= 8 && !UNITS[active.unitId].traits.includes('flying')) {
    const anyAttackerInside = enemies.some((e) => e.col >= 7);
    if (!anyAttackerInside) {
      performDefend(state, combat);
      return castSpellHint;
    }
  }

  // Smart Wait: on Hard/Brutal, let approaching enemy melee walk into our strike range before committing
  if (isElite && !active.hasWaited && !UNITS[active.unitId].traits.includes('ranged')) {
    const pendingEnemyMelee = enemies.some(
      (e) =>
        !e.hasActed &&
        !UNITS[e.unitId].traits.includes('ranged') &&
        hexDistance(active.col, active.row, e.col, e.row) <= (isBrutal ? 8 : 6)
    );
    if (pendingEnemyMelee) {
      performWait(state, combat);
      return castSpellHint;
    }
  }

  let goal = enemies[0];
  let bestGoalDist = Infinity;
  for (const e of enemies) {
    const d = hexDistance(active.col, active.row, e.col, e.row) - (UNITS[e.unitId].traits.includes('ranged') ? 2 : 0);
    if (d < bestGoalDist) {
      bestGoalDist = d;
      goal = e;
    }
  }

  // If attacking a siege with intact walls, aim for a breached wall/gate hex!
  let targetCol = goal.col;
  let targetRow = goal.row;
  if (combat.siege && active.side === 'attacker' && active.col < 7 && !UNITS[active.unitId].traits.includes('flying')) {
    const breached = combat.siege.walls.find((w) => w.hp <= 0);
    if (breached) {
      targetCol = breached.col;
      targetRow = breached.row;
    } else {
      // Wait right outside moat/gate until catapult breaches!
      targetCol = 5;
      targetRow = 4;
    }
  }

  let bestMove: { col: number; row: number } | null = null;
  let bestDist = hexDistance(active.col, active.row, targetCol, targetRow);
  for (const r of reach.values()) {
    // Avoid stepping into moat needlessly unless crossing
    if (!UNITS[active.unitId].traits.includes('flying') && isMoatHex(combat, r.col, r.row) && !combat.siege?.walls.some((w) => w.hp <= 0)) {
      continue;
    }
    const d = hexDistance(r.col, r.row, targetCol, targetRow);
    if (d < bestDist) {
      bestDist = d;
      bestMove = { col: r.col, row: r.row };
    }
  }

  if (bestMove) {
    performMove(state, combat, bestMove.col, bestMove.row);
  } else {
    performDefend(state, combat);
  }
  return castSpellHint;
}

export function runAutoCombat(state: GameState, combat: CombatState, allowReplay = true): CombatState {
  if (combat.tacticsPhase) {
    finishTacticsPhase(state, combat);
  }
  let safety = 0;
  while (!combat.finished && safety++ < 400) {
    executeCombatAITurn(state, combat);
  }
  if (!combat.finished) {
    // Fallback if stalemate
    combat.finished = true;
    combat.result = {
      winner: 'defender',
      xpGained: 0,
      skeletonsRaised: 0,
      attackerLosses: [],
      defenderLosses: [],
      wasAutoResolved: true,
      canReplayManually: allowReplay,
      defeatedHeroId: combat.context.attackerHeroId,
      lootedArtifacts: computeLootedArtifacts(state, combat.context, 'defender'),
    };
  } else if (combat.result) {
    combat.result.wasAutoResolved = true;
    combat.result.canReplayManually = allowReplay;
  }
  return combat;
}

// ================= APPLY COMBAT OUTCOME TO GAME STATE =================

export function applyCombatOutcomeToGame(state: GameState, combat: CombatState): void {
  if (!combat.result) return;
  const res = combat.result;
  const ctx = combat.context;
  const attackerHero = state.heroes.find((h) => h.id === ctx.attackerHeroId);
  const attackerPlayer = attackerHero ? state.players.find((p) => p.id === attackerHero.ownerId) : null;
  const defenderHero = ctx.defenderHeroId ? state.heroes.find((h) => h.id === ctx.defenderHeroId) : null;
  const defenderTown = ctx.defenderTownId ? state.towns.find((t) => t.id === ctx.defenderTownId) : null;
  const defenderObj = ctx.defenderObjectId ? state.objects.find((o) => o.id === ctx.defenderObjectId) : null;

  // Reset temporary luck/morale buffs after battle
  if (attackerHero) {
    attackerHero.tempLuckBonus = 0;
    attackerHero.tempMoraleBonus = 0;
  }
  if (defenderHero) {
    defenderHero.tempLuckBonus = 0;
    defenderHero.tempMoraleBonus = 0;
  }

  // Handle Retreat / Surrender cleanly (preserves hero + artifacts, and keeps surviving army if Surrendered!)
  if (res.fledSide) {
    const fleeingHero = res.fledSide === 'attacker' ? attackerHero : defenderHero;
    const enemyHero = res.fledSide === 'attacker' ? defenderHero : attackerHero;
    const fleeingPlayer = fleeingHero ? state.players.find((p) => p.id === fleeingHero.ownerId) : null;
    const enemyPlayer = enemyHero
      ? state.players.find((p) => p.id === enemyHero.ownerId)
      : defenderTown?.ownerId
        ? state.players.find((p) => p.id === defenderTown.ownerId)
        : null;

    // Sync enemy's surviving forces
    const enemySide: CombatSide = res.fledSide === 'attacker' ? 'defender' : 'attacker';
    const enemySurv: (UnitStack | null)[] = [null, null, null, null, null, null, null];
    let eSlot = 0;
    for (const s of combat.stacks) {
      if (s.side === enemySide && s.count > 0 && eSlot < 7) {
        enemySurv[eSlot++] = { unitId: s.unitId, count: s.count };
      }
    }
    if (enemyHero) enemyHero.army = enemySurv;
    else if (defenderObj?.monsterStack && enemySide === 'defender') {
      const rem = combat.stacks
        .filter((s) => s.side === 'defender' && s.count > 0)
        .reduce((a, b) => a + b.count, 0);
      defenderObj.monsterStack.count = Math.max(1, rem);
    } else if (defenderTown && enemySide === 'defender') {
      defenderTown.garrison = enemySurv;
    }

    if (fleeingHero && fleeingPlayer) {
      if (fleeingHero.inTownId) {
        const prevT = state.towns.find((t) => t.id === fleeingHero.inTownId);
        if (prevT && prevT.visitingHeroId === fleeingHero.id) prevT.visitingHeroId = null;
        fleeingHero.inTownId = null;
      }

      if (res.surrenderGoldPaid && res.surrenderGoldPaid > 0) {
        fleeingPlayer.resources.gold = Math.max(0, fleeingPlayer.resources.gold - res.surrenderGoldPaid);
        if (enemyPlayer) enemyPlayer.resources.gold += res.surrenderGoldPaid;

        // Preserve fleeing hero's surviving army!
        const fleeSurv: (UnitStack | null)[] = [null, null, null, null, null, null, null];
        let fSlot = 0;
        for (const s of combat.stacks) {
          if (s.side === res.fledSide && s.count > 0 && fSlot < 7) {
            fleeSurv[fSlot++] = { unitId: s.unitId, count: s.count };
          }
        }
        fleeingHero.army = fleeSurv;

        // Withdraw surrendered hero directly to nearest owned town if open, else save in Tavern!
        const openTown = state.towns.find((t) => t.ownerId === fleeingPlayer.id && !t.visitingHeroId);
        if (openTown) {
          fleeingHero.x = openTown.x;
          fleeingHero.y = openTown.y;
          fleeingHero.inTownId = openTown.id;
          openTown.visitingHeroId = fleeingHero.id;
          addLog(
            state,
            `🏳️ ${fleeingHero.name} surrendered (${res.surrenderGoldPaid}g) and withdrew to ${openTown.name} with surviving troops!`,
            'combat'
          );
        } else {
          if (!fleeingPlayer.retreatedHeroes) fleeingPlayer.retreatedHeroes = [];
          fleeingPlayer.retreatedHeroes.unshift(JSON.parse(JSON.stringify(fleeingHero)));
          state.heroes = state.heroes.filter((h) => h.id !== fleeingHero.id);
          addLog(
            state,
            `🏳️ ${fleeingHero.name} surrendered (${res.surrenderGoldPaid}g) and awaits re-hire in your Tavern with surviving troops!`,
            'combat'
          );
        }
      } else {
        // Free Retreat: hero escapes to Tavern with all XP, skills, spells & artifacts (forfeiting remaining troops)
        const savedHero: Hero = JSON.parse(JSON.stringify(fleeingHero));
        savedHero.army = [null, null, null, null, null, null, null];
        savedHero.inTownId = null;
        if (!fleeingPlayer.retreatedHeroes) fleeingPlayer.retreatedHeroes = [];
        fleeingPlayer.retreatedHeroes.unshift(savedHero);
        state.heroes = state.heroes.filter((h) => h.id !== fleeingHero.id);
        addLog(
          state,
          `🏃 ${fleeingHero.name} retreated safely to your Tavern with all artifacts & skills intact!`,
          'combat'
        );
      }

      // If defending hero fled a castle siege, attacker still captures the town!
      if (res.fledSide === 'defender' && defenderTown && attackerHero) {
        attackerHero.x = defenderTown.x;
        attackerHero.y = defenderTown.y;
        captureTown(state, defenderTown, attackerHero);
      }

      if (state.selectedHeroId === fleeingHero.id && !state.heroes.some((h) => h.id === fleeingHero.id)) {
        state.selectedHeroId = state.heroes.find((h) => h.ownerId === fleeingPlayer.id)?.id ?? null;
      }
    }

    checkVictoryAndElimination(state);
    return;
  }

  if (res.winner === 'attacker' && attackerHero && attackerPlayer) {
    // Sync surviving attacker army
    const surviving: (UnitStack | null)[] = [null, null, null, null, null, null, null];
    let slot = 0;
    for (const s of combat.stacks) {
      if (s.side === 'attacker' && s.count > 0 && slot < 7) {
        surviving[slot++] = { unitId: s.unitId, count: s.count };
      }
    }
    attackerHero.army = surviving;

    // Necromancy skeletons
    if (res.skeletonsRaised > 0 && addUnitToArmy(attackerHero.army, 'skeleton', res.skeletonsRaised)) {
      addLog(state, `☠️ Necromancy raised ${res.skeletonsRaised} Skeletons for ${attackerHero.name}!`, 'combat');
    }

    // Clear defeated wandering monster, Vault / Dragon Vault, or capture External Dwelling!
    if (defenderObj) {
      if (defenderObj.type === 'vault') {
        const vGold = defenderObj.vaultGold ?? 6000;
        attackerPlayer.resources.gold += vGold;
        if (defenderObj.vaultArtifactId) {
          awardArtifactsToHero(attackerHero, [defenderObj.vaultArtifactId]);
        }
        defenderObj.consumed = true;
        clearTileObject(state, defenderObj.x, defenderObj.y);
        attackerHero.x = defenderObj.x;
        attackerHero.y = defenderObj.y;
        addLog(
          state,
          `🐉 ${attackerHero.name} conquered ${defenderObj.name}! Plundered ${vGold.toLocaleString()} Gold & a Legendary Relic!`,
          'loot'
        );
      } else if (defenderObj.type === 'external_dwelling') {
        defenderObj.monsterStack = undefined;
        defenderObj.ownerId = attackerPlayer.id;
        const du = defenderObj.dwellingUnitId ? UNITS[defenderObj.dwellingUnitId] : null;
        if (du && (defenderObj.availableCount ?? 0) <= 0) {
          defenderObj.availableCount = du.growth;
        }
        attackerHero.x = defenderObj.x;
        attackerHero.y = defenderObj.y;
        if (!attackerPlayer.isAI && (defenderObj.availableCount ?? 0) > 0) {
          state.pendingDwelling = { heroId: attackerHero.id, objectId: defenderObj.id };
        }
        addLog(
          state,
          `🚩 ${attackerHero.name} flagged ${defenderObj.name} (${du?.plural ?? 'creatures'})!`,
          'loot'
        );
      } else {
        defenderObj.consumed = true;
        clearTileObject(state, defenderObj.x, defenderObj.y);
        attackerHero.x = defenderObj.x;
        attackerHero.y = defenderObj.y;
      }
    }

    // Defeated enemy hero: loot all their artifacts (equipped + backpack) & remove hero!
    if (defenderHero) {
      const looted = collectHeroArtifacts(defenderHero);
      awardArtifactsToHero(attackerHero, looted);
      if (defenderHero.inTownId) {
        const dt = state.towns.find((t) => t.id === defenderHero.inTownId);
        if (dt && dt.visitingHeroId === defenderHero.id) dt.visitingHeroId = null;
      }
      state.heroes = state.heroes.filter((h) => h.id !== defenderHero.id);
      addLog(state, `⚔️ ${attackerHero.name} vanquished ${defenderHero.name} in battle!`, 'combat');
      if (looted.length > 0) {
        const names = looted.map((id) => ARTIFACTS[id]?.name ?? id).join(', ');
        addLog(state, `🎁 ${attackerHero.name} captured ${names} from ${defenderHero.name}!`, 'loot');
      }
    }

    // Capture town if defending town
    if (defenderTown) {
      attackerHero.x = defenderTown.x;
      attackerHero.y = defenderTown.y;
      captureTown(state, defenderTown, attackerHero);
    }

    // Award XP!
    if (res.xpGained > 0) {
      awardHeroXp(attackerHero, res.xpGained, attackerPlayer.isAI);
    }

    addLog(
      state,
      `🏆 ${attackerHero.name} defeated ${ctx.defenderName} (+${res.xpGained.toLocaleString()} XP)!`,
      'combat'
    );
  } else {
    // Attacker defeated!
    if (attackerHero) {
      if (attackerHero.inTownId) {
        const at = state.towns.find((t) => t.id === attackerHero.inTownId);
        if (at && at.visitingHeroId === attackerHero.id) at.visitingHeroId = null;
      }
      // Transfer all artifacts (equipped + backpack) to victorious defender hero if any
      if (defenderHero) {
        const looted = collectHeroArtifacts(attackerHero);
        awardArtifactsToHero(defenderHero, looted);
        if (looted.length > 0) {
          const names = looted.map((id) => ARTIFACTS[id]?.name ?? id).join(', ');
          addLog(state, `🎁 ${defenderHero.name} captured ${names} from ${attackerHero.name}!`, 'loot');
        }
        // Sync surviving defender hero army
        const defSurv: (UnitStack | null)[] = [null, null, null, null, null, null, null];
        let slot = 0;
        for (const s of combat.stacks) {
          if (s.side === 'defender' && s.count > 0 && slot < 7) {
            defSurv[slot++] = { unitId: s.unitId, count: s.count };
          }
        }
        defenderHero.army = defSurv;
      } else if (defenderObj?.monsterStack) {
        const totalRemaining = combat.stacks
          .filter((s) => s.side === 'defender' && s.count > 0)
          .reduce((a, b) => a + b.count, 0);
        defenderObj.monsterStack.count = Math.max(1, totalRemaining);
      } else if (defenderTown) {
        const garrSurv: (UnitStack | null)[] = [null, null, null, null, null, null, null];
        let slot = 0;
        for (const s of combat.stacks) {
          if (s.side === 'defender' && s.count > 0 && slot < 7) {
            garrSurv[slot++] = { unitId: s.unitId, count: s.count };
          }
        }
        defenderTown.garrison = garrSurv;
      }

      state.heroes = state.heroes.filter((h) => h.id !== attackerHero.id);
      if (state.selectedHeroId === attackerHero.id) {
        state.selectedHeroId = state.heroes.find((h) => h.ownerId === attackerHero.ownerId)?.id ?? null;
      }
      addLog(state, `💀 ${attackerHero.name} fell in battle against ${ctx.defenderName}!`, 'warning');
    }
  }

  checkVictoryAndElimination(state);
}
