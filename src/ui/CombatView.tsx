import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronLeft, X } from 'lucide-react';
import { ARTIFACTS } from '../engine/data/artifacts';
import { SPELLS } from '../engine/data/spells';
import { TRAIT_LABELS, UNITS } from '../engine/data/units';
import {
  AttackPreview,
  calcSurrenderCost,
  canStackShoot,
  canSurrenderInCombat,
  castCombatSpell,
  executeCombatAITurn,
  finishTacticsPhase,
  getBehindHex,
  getHeroForSide,
  getHexNeighbors,
  getReachableHexes,
  HEX_COLS,
  HEX_ROWS,
  hexDistance,
  isTacticsHexValid,
  moveOrSwapTacticsStack,
  performAttack,
  performDefend,
  performMove,
  performRetreatOrSurrender,
  performWait,
  previewAttack,
  runAutoCombat,
} from '../engine/combat';
import { cloneCombatState } from '../engine/helpers';
import { CombatSide, CombatStack, CombatState, GameState, SpellId } from '../engine/types';
import { getCachedImage, getScaledSprite, subscribeImageLoads } from './imageCache';
import { SpellbookModal } from './Modals';
import { DEFAULT_TOOLTIP_DELAY_MS, DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { getEffectiveDpr, getPerfProfile, subscribePerfMode } from './perfSettings';
import { useMobileLayout } from './useMobile';
import {
  buildCombatAnimation,
  CombatAnimSequence,
  drawAnimatedUnitSprite,
  drawCombatVFX,
  drawStackStatusAuras,
  getAnimatedStackPose,
  getCombatShakeOffset,
  getIdleStackPose,
  SpellCastHint,
} from './combatAnimations';

interface CombatViewProps {
  gameState: GameState;
  combat: CombatState;
  humanSide: CombatSide;
  onUpdateCombat: (next: CombatState) => void;
  onFinishCombat: (combat: CombatState) => void;
  onOpenCodex: () => void;
  onReplayManually?: (preBattleJson: string, context: CombatState['context']) => void;
  meleeActions?: {
    onRematch: () => void;
    onConfigure: () => void;
    onMainMenu: () => void;
  };
}

function terrainBattleBackdrop(terrain: string): string {
  if (terrain === 'forest') return './assets/battle_forest.jpg';
  if (terrain === 'volcanic') return './assets/battle_volcanic.jpg';
  if (terrain === 'cursed') return './assets/battle_cursed.jpg';
  return './assets/battle_grass.jpg';
}

export const CombatView: React.FC<CombatViewProps> = ({
  gameState,
  combat,
  humanSide,
  onUpdateCombat,
  onFinishCombat,
  onOpenCodex,
  onReplayManually,
  meleeActions,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { isMobile, isLandscapeMobile, isCoarsePointer } = useMobileLayout();
  const [hoverHex, setHoverHex] = useState<{ col: number; row: number } | null>(null);
  const [hoverApproachHex, setHoverApproachHex] = useState<{
    col: number;
    row: number;
    dist: number;
    isCurrent: boolean;
  } | null>(null);
  const [touchTarget, setTouchTarget] = useState<{
    stackId: string;
    col: number;
    row: number;
    approach: { col: number; row: number; dist: number; isCurrent: boolean } | null;
  } | null>(null);
  const lastTouchEndRef = useRef<number>(0);
  const touchPressRef = useRef<{
    x: number;
    y: number;
    longPressed: boolean;
    timer: number | null;
  }>({ x: 0, y: 0, longPressed: false, timer: null });
  const mouseCanvasPosRef = useRef<{ x: number; y: number } | null>(null);
  const [showSpellbook, setShowSpellbook] = useState(false);
  const [tacticsSelectedId, setTacticsSelectedId] = useState<string | null>(null);
  const [confirmFlee, setConfirmFlee] = useState<'retreat' | 'surrender' | null>(null);
  const [imgVersion, setImgVersion] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [canvasHoverTooltip, setCanvasHoverTooltip] = useState<{ stackId: string; x: number; y: number } | null>(null);
  const canvasTooltipTimerRef = useRef<number | null>(null);
  const lastHoveredStackIdRef = useRef<string | null>(null);
  const lastMouseClientRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const animRef = useRef<CombatAnimSequence | null>(null);
  const animCommittedRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const dirtyRef = useRef(true);
  const combatFloatsActiveRef = useRef(false);
  const drawBattlefieldRef = useRef<() => void>(() => {});
  const bgCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const siegeCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);

  useEffect(() => subscribeImageLoads(() => setImgVersion((v) => v + 1)), []);
  useEffect(
    () =>
      subscribePerfMode(() => {
        bgCacheRef.current = null;
        siegeCacheRef.current = null;
        dirtyRef.current = true;
      }),
    []
  );

  // Mark battlefield dirty immediately whenever interactive state or container size changes (zero input lag!)
  useEffect(() => {
    dirtyRef.current = true;
  }, [combat, hoverHex, hoverApproachHex, tacticsSelectedId, touchTarget, imgVersion, isAnimating]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      dirtyRef.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Clear finished animation atomically on the exact React commit of nextState (zero 1-frame snap-back!)
  useEffect(() => {
    if (animRef.current && animCommittedRef.current && combat === animRef.current.nextState) {
      animRef.current = null;
      animCommittedRef.current = false;
      dirtyRef.current = true;
    }
  }, [combat]);

  // Frame-paced requestAnimationFrame render loop (adapts active vs idle FPS, skips hidden tabs, ZERO React re-renders!)
  useEffect(() => {
    let running = true;
    let lastDrawMs = 0;
    const loop = (nowMs: number) => {
      if (!running) return;
      if (!document.hidden) {
        const cur = animRef.current;
        if (cur && !animCommittedRef.current && performance.now() - cur.startTime >= cur.totalDuration) {
          animCommittedRef.current = true;
          dirtyRef.current = true;
          drawBattlefieldRef.current();
          lastDrawMs = nowMs;
          setIsAnimating(false);
          onUpdateCombatRef.current(cur.nextState);
        } else {
          const perf = getPerfProfile();
          const isActiveMotion = Boolean(cur) || combatFloatsActiveRef.current;
          const targetFps = isActiveMotion ? perf.combatActiveFps : perf.combatIdleFps;
          const minIntervalMs = 1000 / Math.max(1, targetFps);
          if (dirtyRef.current || nowMs - lastDrawMs >= minIntervalMs - 2) {
            dirtyRef.current = false;
            lastDrawMs = nowMs;
            drawBattlefieldRef.current();
          }
        }
      }
      rafIdRef.current = window.requestAnimationFrame(loop);
    };
    rafIdRef.current = window.requestAnimationFrame(loop);
    return () => {
      running = false;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (canvasTooltipTimerRef.current !== null) window.clearTimeout(canvasTooltipTimerRef.current);
      if (touchPressRef.current.timer !== null) window.clearTimeout(touchPressRef.current.timer);
    };
  }, []);

  // Clear locked touch target whenever turn, active stack, spell mode, or animation changes
  useEffect(() => {
    setTouchTarget(null);
  }, [combat.activeStackId, combat.round, combat.selectedSpell, combat.finished, isAnimating, combat.tacticsPhase]);

  // Delayed battlefield unit hover tooltip (1.4s delay matching DelayedTooltip across the game)
  const hoveredFieldStack = useMemo(() => {
    if (isAnimating || !hoverHex) return null;
    return combat.stacks.find((s) => s.count > 0 && s.col === hoverHex.col && s.row === hoverHex.row) ?? null;
  }, [combat.stacks, hoverHex, isAnimating]);

  useEffect(() => {
    if (isMobile || isCoarsePointer || touchTarget) {
      if (canvasTooltipTimerRef.current !== null) {
        window.clearTimeout(canvasTooltipTimerRef.current);
        canvasTooltipTimerRef.current = null;
      }
      return;
    }
    const sid = hoveredFieldStack?.id ?? null;
    if (sid === lastHoveredStackIdRef.current) return;
    lastHoveredStackIdRef.current = sid;
    if (canvasTooltipTimerRef.current !== null) {
      window.clearTimeout(canvasTooltipTimerRef.current);
      canvasTooltipTimerRef.current = null;
    }
    setCanvasHoverTooltip(null);
    if (!sid) return;
    canvasTooltipTimerRef.current = window.setTimeout(() => {
      setCanvasHoverTooltip({
        stackId: sid,
        x: lastMouseClientRef.current.x,
        y: lastMouseClientRef.current.y,
      });
    }, DEFAULT_TOOLTIP_DELAY_MS);
  }, [hoveredFieldStack?.id, isMobile, isCoarsePointer, touchTarget]);

  const renderCombatStackTooltip = (st: CombatStack) => {
    const u = UNITS[st.unitId];
    const effects: string[] = [];
    if (st.isDefending) effects.push('Defending (+35% Def)');
    if (st.hasteRounds > 0) effects.push(`Haste (${st.hasteRounds})`);
    if (st.slowRounds > 0) effects.push(`Slow (${st.slowRounds})`);
    if (st.blessRounds > 0) effects.push(`Bless (${st.blessRounds})`);
    if (st.curseRounds > 0) effects.push(`Curse (${st.curseRounds})`);
    if (st.shieldRounds > 0) effects.push(`Shield (${st.shieldRounds})`);
    if (st.blindRounds > 0) effects.push(`Blind (${st.blindRounds})`);
    return (
      <div>
        <UnitTooltipContent unitId={st.unitId} count={st.count} />
        <div
          style={{
            marginTop: 6,
            paddingTop: 5,
            borderTop: '1px solid rgba(181, 137, 50, 0.35)',
            color: '#fde68a',
            fontSize: 14,
          }}
        >
          Current HP: <strong>{st.currentHp}/{st.maxHp}</strong>
          {u.shots > 0 ? (
            <>
              {' · '}Shots Left: <strong>{st.shotsLeft}/{u.shots}</strong>
            </>
          ) : null}
          {effects.length > 0 && (
            <div style={{ color: '#c4b5fd', marginTop: 3 }}>{effects.join(' · ')}</div>
          )}
        </div>
      </div>
    );
  };

  const activeStack = useMemo(
    () => combat.stacks.find((s) => s.id === combat.activeStackId && s.count > 0) ?? null,
    [combat]
  );

  const isTacticsPhase = Boolean(!combat.finished && combat.tacticsPhase && combat.tacticsSide === humanSide);
  const isHumanTurn = Boolean(!combat.finished && !isTacticsPhase && !autoPlay && activeStack && activeStack.side === humanSide);
  const humanHero = getHeroForSide(gameState, combat, humanSide);
  const surrenderCost = calcSurrenderCost(combat, humanSide);
  const canSurrender = Boolean(!meleeActions && isHumanTurn && !isAnimating && canSurrenderInCombat(gameState, combat, humanSide));
  const canRetreat = Boolean(!meleeActions && isHumanTurn && !isAnimating && humanHero);
  const humanCanCast = Boolean(
    isHumanTurn &&
      humanHero &&
      (humanSide === 'attacker' ? !combat.attackerSpellCastThisRound : !combat.defenderSpellCastThisRound)
  );

  // Compute reachable hexes for active human stack
  const reachable = useMemo(() => {
    if (!isHumanTurn || !activeStack || combat.selectedSpell) return new Map();
    return getReachableHexes(combat, activeStack);
  }, [combat, activeStack, isHumanTurn]);

  // Compute attackable enemy stacks (including ALL valid adjacent melee approach hexes for directional attacks!)
  const attackableMap = useMemo(() => {
    const map = new Map<
      string,
      {
        stack: CombatStack;
        isRanged: boolean;
        approachHexes: Array<{ col: number; row: number; dist: number; isCurrent: boolean }>;
      }
    >();
    if (!isHumanTurn || !activeStack || combat.selectedSpell) return map;
    const shoot = canStackShoot(combat, activeStack);

    for (const st of combat.stacks) {
      if (st.count <= 0 || st.side === activeStack.side) continue;
      const d = hexDistance(activeStack.col, activeStack.row, st.col, st.row);
      if (shoot && d > 1) {
        map.set(`${st.col},${st.row}`, { stack: st, isRanged: true, approachHexes: [] });
      } else {
        const approachHexes: Array<{ col: number; row: number; dist: number; isCurrent: boolean }> = [];
        if (d === 1) {
          approachHexes.push({
            col: activeStack.col,
            row: activeStack.row,
            dist: 0,
            isCurrent: true,
          });
        }
        for (const n of getHexNeighbors(st.col, st.row)) {
          const r = reachable.get(`${n.col},${n.row}`);
          if (r) {
            approachHexes.push({ col: r.col, row: r.row, dist: r.dist, isCurrent: false });
          }
        }
        if (approachHexes.length > 0) {
          map.set(`${st.col},${st.row}`, {
            stack: st,
            isRanged: false,
            approachHexes,
          });
        }
      }
    }
    return map;
  }, [combat, activeStack, isHumanTurn, reachable]);

  // Compute live hover damage & retaliation preview using the EXACT chosen melee attack hex!
  const hoverPreview: { target: CombatStack; preview: AttackPreview } | null = useMemo(() => {
    if (isAnimating || !hoverHex || !isHumanTurn || !activeStack) return null;
    const info = attackableMap.get(`${hoverHex.col},${hoverHex.row}`);
    if (!info) return null;
    const chosenDist = info.isRanged
      ? 0
      : hoverApproachHex?.dist ?? info.approachHexes[0]?.dist ?? 0;
    return {
      target: info.stack,
      preview: previewAttack(gameState, combat, activeStack, info.stack, info.isRanged, chosenDist),
    };
  }, [isAnimating, hoverHex, hoverApproachHex, isHumanTurn, activeStack, attackableMap, gameState, combat]);

  const onUpdateCombatRef = useRef(onUpdateCombat);
  onUpdateCombatRef.current = onUpdateCombat;

  const commitAnimatedTransition = (
    prev: CombatState,
    next: CombatState,
    spellHint?: SpellCastHint,
    fastDefend = false
  ) => {
    const seq = buildCombatAnimation(prev, next, spellHint, { fastDefend });
    if (!seq) {
      onUpdateCombatRef.current(next);
      return;
    }
    animRef.current = seq;
    animCommittedRef.current = false;
    setIsAnimating(true);
    drawBattlefieldRef.current();
  };

  // Automatically turn off Auto-Play once battle ends
  useEffect(() => {
    if (combat.finished && autoPlay) setAutoPlay(false);
  }, [combat.finished, autoPlay]);

  // Execute AI combat turns automatically (for enemy side, AND human side while Auto-Play is active!)
  useEffect(() => {
    if (isAnimating || combat.finished || combat.tacticsPhase || !activeStack) return;
    const isHumanAuto = activeStack.side === humanSide && autoPlay;
    if (activeStack.side === humanSide && !autoPlay) return;
    const delayMs = autoPlay ? 65 : 150;
    const timer = window.setTimeout(() => {
      const cloned: CombatState = cloneCombatState(combat);
      // When Auto-Play commands the player's own army, use top tactical AI regardless of map difficulty
      const aiSpellHint = executeCombatAITurn(gameState, cloned, isHumanAuto ? 'brutal' : undefined);
      commitAnimatedTransition(combat, cloned, aiSpellHint, autoPlay);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [combat, activeStack, humanSide, autoPlay, gameState, isAnimating]);

  const handleToggleAutoPlay = () => {
    if (combat.finished) return;
    if (autoPlay) {
      setAutoPlay(false);
      return;
    }
    setShowSpellbook(false);
    setConfirmFlee(null);
    if (combat.tacticsPhase) {
      const cloned: CombatState = cloneCombatState(combat);
      finishTacticsPhase(gameState, cloned);
      setTacticsSelectedId(null);
      onUpdateCombat(cloned);
    } else if (combat.selectedSpell) {
      onUpdateCombat({ ...combat, selectedSpell: null, teleportSourceStackId: null });
    }
    setAutoPlay(true);
  };

  const handleBeginBattleFromTactics = () => {
    const cloned: CombatState = cloneCombatState(combat);
    finishTacticsPhase(gameState, cloned);
    setTacticsSelectedId(null);
    onUpdateCombat(cloned);
  };

  // Keyboard shortcuts (Enter=Start Tactics, A=Toggle Auto-Play, W=Wait, D=Defend, S=Spellbook, Esc=Cancel)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (combat.finished) return;
      if (e.key === 'a' || e.key === 'A') {
        handleToggleAutoPlay();
        return;
      }
      if (e.key === 'Escape' && autoPlay) {
        setAutoPlay(false);
        return;
      }
      if (isAnimating) return;
      if (isTacticsPhase) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleBeginBattleFromTactics();
        } else if (e.key === 'Escape') {
          setTacticsSelectedId(null);
        }
        return;
      }
      if (e.key === 'Escape' && combat.selectedSpell) {
        onUpdateCombat({ ...combat, selectedSpell: null, teleportSourceStackId: null });
        return;
      }
      if (!isHumanTurn) return;
      if (e.key === 'w' || e.key === 'W') {
        const cloned: CombatState = cloneCombatState(combat);
        if (performWait(gameState, cloned)) commitAnimatedTransition(combat, cloned);
      } else if (e.key === 'd' || e.key === 'D') {
        const cloned: CombatState = cloneCombatState(combat);
        if (performDefend(gameState, cloned)) commitAnimatedTransition(combat, cloned);
      } else if ((e.key === 's' || e.key === 'S') && humanCanCast) {
        setShowSpellbook(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [combat, isTacticsPhase, isHumanTurn, humanCanCast, autoPlay, gameState, onUpdateCombat, isAnimating]);

  // Hex geometry calculator
  const getLayout = (w: number, h: number) => {
    const tightScreen = w <= 680 || h <= 420;
    const gridTop = tightScreen ? h * 0.16 : h * 0.27;
    const gridH = tightScreen ? h * 0.81 : h * 0.7;
    const gridW = tightScreen ? w * 0.96 : w * 0.88;
    const radiusByW = gridW / ((HEX_COLS + 0.5) * Math.sqrt(3));
    const radiusByH = gridH / (HEX_ROWS * 1.5 + 0.5);
    const R = Math.min(radiusByW, radiusByH);
    const hexW = Math.sqrt(3) * R;
    const totalW = (HEX_COLS + 0.5) * hexW;
    const totalH = (HEX_ROWS * 1.5 + 0.5) * R;
    const startX = (w - totalW) / 2 + hexW / 2;
    const startY = gridTop + (gridH - totalH) / 2 + R;

    const hexCenter = (col: number, row: number) => ({
      x: startX + col * hexW + ((row & 1) ? hexW / 2 : 0),
      y: startY + row * R * 1.5,
    });

    return { R, hexW, hexCenter };
  };

  // Keep Battlefield Canvas Draw Closure Synced with Latest Combat State (drawn directly at 60fps by rAF loop!)
  drawBattlefieldRef.current = () => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const perf = getPerfProfile();
    const dpr = getEffectiveDpr();
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const nowPerf = performance.now();
    const activeAnim = animRef.current;
    const animElapsed = activeAnim ? Math.min(activeAnim.totalDuration, nowPerf - activeAnim.startTime) : 0;
    const shake = getCombatShakeOffset(activeAnim, animElapsed);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.translate(shake.dx, shake.dy);

    const { R, hexCenter } = getLayout(w, h);

    const drawHexPathOn = (targetCtx: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
      targetCtx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 180) * (60 * i - 30);
        const px = cx + r * Math.cos(angle);
        const py = cy + r * Math.sin(angle);
        if (i === 0) targetCtx.moveTo(px, py);
        else targetCtx.lineTo(px, py);
      }
      targetCtx.closePath();
    };
    const drawHexPath = (cx: number, cy: number, r: number) => drawHexPathOn(ctx, cx, cy, r);

    // 1. Cached Static Backdrop + Castle Moat + Base Hex Grid + Static Obstacles
    // Rebuilt ONLY on resize/terrain/obstacles/image load/perf change -> 1 single blit per frame!
    const hasMoat = Boolean(combat.siege && combat.siege.moatHexes.length > 0);
    const obsSig = combat.obstacles.map((o) => `${o.col},${o.row},${o.kind}`).join(';');
    const bgCacheKey = `${w}x${h}@${dpr}|${perf.mode}|${combat.context.terrain}|m:${hasMoat ? 1 : 0}|o:${obsSig}|v:${imgVersion}`;
    if (!bgCacheRef.current || bgCacheRef.current.key !== bgCacheKey) {
      const off = bgCacheRef.current?.canvas ?? document.createElement('canvas');
      off.width = Math.round(w * dpr);
      off.height = Math.round(h * dpr);
      const octx = off.getContext('2d');
      if (octx) {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bg = getCachedImage(terrainBattleBackdrop(combat.context.terrain));
        if (bg) {
          const scale = Math.max(w / bg.width, h / bg.height);
          const dw = bg.width * scale;
          const dh = bg.height * scale;
          octx.drawImage(bg, (w - dw) / 2, (h - dh) / 2, dw, dh);
        } else {
          octx.fillStyle = '#263822';
          octx.fillRect(0, 0, w, h);
        }

        if (hasMoat) {
          const moatX = (hexCenter(6, 0).x + hexCenter(6, 1).x) / 2;
          const rowPitch = hexCenter(7, 1).y - hexCenter(7, 0).y;
          const topY = hexCenter(7, 0).y - rowPitch * 0.56;
          const botY = Math.min(h + 8, hexCenter(7, HEX_ROWS - 1).y + rowPitch * 0.92);
          const baseHalfW = R * 0.54;
          const terrain = combat.context.terrain;
          const gateY = hexCenter(7, 4).y;
          const useCanvasBlur = perf.mode !== 'fast';

          const sampleBackdropRgb = (sampleY: number): [number, number, number] => {
            try {
              const sx = Math.max(0, Math.min(off.width - 1, Math.round((moatX - baseHalfW - R * 0.62) * dpr)));
              const sy = Math.max(0, Math.min(off.height - 1, Math.round(sampleY * dpr)));
              const px = octx.getImageData(sx, sy, 1, 1).data;
              return [px[0], px[1], px[2]];
            } catch {
              return [64, 72, 46];
            }
          };

          const bankVerticalSoil = octx.createLinearGradient(0, topY, 0, botY);
          const bankVerticalWet = octx.createLinearGradient(0, topY, 0, botY);
          for (let s = 0; s <= 6; s++) {
            const frac = s / 6;
            const sy = topY + (botY - topY) * frac;
            const [br, bgC, bb] = sampleBackdropRgb(sy);
            const sr = Math.round(br * 0.68);
            const sg = Math.round(bgC * 0.64);
            const sb = Math.round(bb * 0.54);
            bankVerticalSoil.addColorStop(frac, `rgb(${sr}, ${sg}, ${sb})`);
            bankVerticalWet.addColorStop(frac, `rgb(${Math.round(br * 0.36)}, ${Math.round(bgC * 0.35)}, ${Math.round(bb * 0.32)})`);
          }

          const waterStyle =
            terrain === 'volcanic'
              ? { waterTint: 'rgba(18, 36, 44, 0.50)', foam: 'rgba(180, 198, 204, 0.18)', stone: '#524644', tuft: null as string | null }
              : terrain === 'cursed'
                ? { waterTint: 'rgba(12, 46, 48, 0.52)', foam: 'rgba(165, 224, 214, 0.18)', stone: '#485250', tuft: '#364a3e' }
                : terrain === 'forest'
                  ? { waterTint: 'rgba(10, 40, 44, 0.46)', foam: 'rgba(195, 232, 228, 0.20)', stone: '#575349', tuft: '#3d5e2c' }
                  : { waterTint: 'rgba(14, 52, 74, 0.36)', foam: 'rgba(210, 238, 248, 0.24)', stone: '#6b6557', tuft: '#537532' };

          const steps = 40;
          const endPinch = (t: number) => {
            const topCurve = t < 0.09 ? Math.sin((t / 0.09) * Math.PI * 0.5) : 1;
            const botCurve = t > 0.93 ? Math.sin(((1 - t) / 0.07) * Math.PI * 0.5) : 1;
            return Math.min(topCurve, botCurve);
          };
          const centerCurve = (t: number) => {
            return t < 0.14 ? Math.pow((0.14 - t) / 0.14, 2) * R * 0.38 : 0;
          };
          const leftEdge = (y: number, extra: number) => {
            const t = Math.max(0, Math.min(1, (y - topY) / Math.max(1, botY - topY)));
            const pinch = endPinch(t);
            const persp = 0.88 + t * 0.18;
            const wave =
              (Math.sin(t * Math.PI * 5.2 + 0.7) * R * 0.08 +
                Math.sin(t * Math.PI * 11.4 + 2.1) * R * 0.032 +
                Math.cos(t * Math.PI * 2.4) * R * 0.04) *
              pinch;
            return moatX + centerCurve(t) - (baseHalfW * persp * pinch + extra * (0.35 + 0.65 * pinch)) + wave;
          };
          const rightEdge = (y: number, extra: number) => {
            const t = Math.max(0, Math.min(1, (y - topY) / Math.max(1, botY - topY)));
            const pinch = endPinch(t);
            const persp = 0.88 + t * 0.18;
            const wave =
              (Math.sin(t * Math.PI * 4.8 + 1.9) * R * 0.06 +
                Math.cos(t * Math.PI * 10.6 + 0.4) * R * 0.025) *
              pinch;
            return moatX + centerCurve(t) + (baseHalfW * persp * pinch + extra * (0.35 + 0.65 * pinch)) + wave;
          };

          const traceMoatContour = (extraL: number, extraR: number) => {
            octx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const y = topY + ((botY - topY) * i) / steps;
              const x = leftEdge(y, extraL);
              if (i === 0) octx.moveTo(x, y);
              else octx.lineTo(x, y);
            }
            for (let i = steps; i >= 0; i--) {
              const y = topY + ((botY - topY) * i) / steps;
              octx.lineTo(rightEdge(y, extraR), y);
            }
            octx.closePath();
          };

          octx.save();

          // Soft concentric berm layers (skips slow CPU Gaussian blur in Fast mode!)
          octx.save();
          if (useCanvasBlur) octx.filter = 'blur(8px)';
          traceMoatContour(R * 0.42, R * 0.3);
          octx.fillStyle = bankVerticalSoil;
          octx.globalAlpha = useCanvasBlur ? 0.48 : 0.24;
          octx.fill();
          octx.restore();

          octx.save();
          if (useCanvasBlur) octx.filter = 'blur(4px)';
          traceMoatContour(R * 0.22, R * 0.16);
          octx.fillStyle = bankVerticalSoil;
          octx.globalAlpha = useCanvasBlur ? 0.62 : 0.44;
          octx.fill();
          octx.restore();

          octx.save();
          if (useCanvasBlur) octx.filter = 'blur(2px)';
          traceMoatContour(R * 0.07, R * 0.06);
          octx.fillStyle = bankVerticalWet;
          octx.globalAlpha = 0.72;
          octx.fill();
          octx.restore();

          // Clipped water trench
          const moatTmp = document.createElement('canvas');
          moatTmp.width = off.width;
          moatTmp.height = off.height;
          const mctx = moatTmp.getContext('2d');
          if (mctx) {
            mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const waterTex = getCachedImage('./assets/terrain/water.jpg');
            if (waterTex) {
              const tileSz = Math.max(140, Math.round(baseHalfW * 3.4));
              for (let ty = topY - 12; ty < botY + 12; ty += tileSz) {
                mctx.drawImage(waterTex, moatX - tileSz * 0.5, ty, tileSz, tileSz);
              }
            } else {
              mctx.fillStyle = '#115e8a';
              mctx.fillRect(moatX - baseHalfW * 2, topY - 10, baseHalfW * 4, botY - topY + 20);
            }

            mctx.fillStyle = waterStyle.waterTint;
            mctx.fillRect(moatX - baseHalfW * 2, topY - 10, baseHalfW * 4, botY - topY + 20);

            const trenchGrad = mctx.createLinearGradient(moatX - baseHalfW * 1.1, 0, moatX + baseHalfW * 1.1, 0);
            trenchGrad.addColorStop(0, 'rgba(6, 16, 26, 0.78)');
            trenchGrad.addColorStop(0.22, 'rgba(8, 28, 44, 0.28)');
            trenchGrad.addColorStop(0.48, 'rgba(130, 200, 224, 0.05)');
            trenchGrad.addColorStop(0.75, 'rgba(8, 26, 40, 0.34)');
            trenchGrad.addColorStop(1, 'rgba(4, 12, 20, 0.84)');
            mctx.fillStyle = trenchGrad;
            mctx.fillRect(moatX - baseHalfW * 2, topY - 10, baseHalfW * 4, botY - topY + 20);

            mctx.strokeStyle = waterStyle.foam;
            mctx.lineWidth = 2;
            mctx.beginPath();
            for (let i = 2; i <= steps - 2; i++) {
              const y = topY + ((botY - topY) * i) / steps;
              const x = leftEdge(y, -3.5);
              if (i === 2) mctx.moveTo(x, y);
              else mctx.lineTo(x, y);
            }
            mctx.stroke();

            for (let i = 2; i < 20; i++) {
              const ry = topY + ((botY - topY) * i) / 20;
              if (Math.abs(ry - gateY) < R * 0.52) continue;
              const rxL = leftEdge(ry, -R * 0.14);
              const rxR = rightEdge(ry, -R * 0.16);
              if (rxR - rxL < 12) continue;
              const mid = (rxL + rxR) * 0.5 + Math.sin(i * 2.3) * R * 0.08;
              const span = (rxR - rxL) * (0.28 + (i % 3) * 0.09);
              mctx.strokeStyle = i % 2 === 0 ? 'rgba(205, 238, 250, 0.15)' : 'rgba(6, 18, 30, 0.22)';
              mctx.lineWidth = 1.4;
              mctx.beginPath();
              mctx.moveTo(mid - span * 0.5, ry);
              mctx.quadraticCurveTo(mid, ry + (i % 2 === 0 ? -1.4 : 1.4), mid + span * 0.5, ry);
              mctx.stroke();
            }

            mctx.globalCompositeOperation = 'destination-in';
            if (useCanvasBlur) mctx.filter = 'blur(2.4px)';
            mctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const y = topY + ((botY - topY) * i) / steps;
              const x = leftEdge(y, 0);
              if (i === 0) mctx.moveTo(x, y);
              else mctx.lineTo(x, y);
            }
            for (let i = steps; i >= 0; i--) {
              const y = topY + ((botY - topY) * i) / steps;
              mctx.lineTo(rightEdge(y, 0), y);
            }
            mctx.closePath();
            mctx.fillStyle = '#000';
            mctx.fill();

            octx.drawImage(moatTmp, 0, 0, w, h);
          }

          for (let i = 2; i < 24; i++) {
            const py = topY + ((botY - topY) * i) / 24;
            if (Math.abs(py - gateY) < R * 0.65) continue;
            const hash = Math.sin(i * 12.9898) * 43758.5453;
            const frac = hash - Math.floor(hash);
            const onLeft = i % 3 !== 0;
            const px = onLeft ? leftEdge(py, R * (0.04 + frac * 0.11)) : rightEdge(py, R * (0.03 + frac * 0.08));

            if (frac > 0.36) {
              const rx = 2.8 + frac * 4.0;
              const ry = 1.8 + frac * 2.2;
              octx.fillStyle = 'rgba(10, 8, 6, 0.35)';
              octx.beginPath();
              octx.ellipse(px + 1, py + 1.2, rx, ry, frac * 1.4, 0, Math.PI * 2);
              octx.fill();
              octx.fillStyle = waterStyle.stone;
              octx.globalAlpha = 0.85;
              octx.beginPath();
              octx.ellipse(px, py, rx, ry, frac * 1.4, 0, Math.PI * 2);
              octx.fill();
              octx.globalAlpha = 1;
            }

            if (waterStyle.tuft && onLeft && frac < 0.62) {
              const tx = leftEdge(py, R * (0.14 + frac * 0.14));
              octx.strokeStyle = waterStyle.tuft;
              octx.globalAlpha = 0.8;
              octx.lineWidth = 1.5;
              octx.lineCap = 'round';
              for (const b of [-1, 0, 1]) {
                octx.beginPath();
                octx.moveTo(tx + b * 2.5, py + 2);
                octx.quadraticCurveTo(tx + b * 4.2, py - 3, tx + b * 6, py - 5.5 - frac * 3.5);
                octx.stroke();
              }
              octx.globalAlpha = 1;
            }
          }

          octx.restore();
        }

        // Bake static base hex grid lines into background cache (eliminates 99 per-frame path strokes!)
        octx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        octx.lineWidth = 1;
        octx.beginPath();
        for (let r = 0; r < HEX_ROWS; r++) {
          for (let c = 0; c < HEX_COLS; c++) {
            const { x, y } = hexCenter(c, r);
            for (let i = 0; i < 6; i++) {
              const angle = (Math.PI / 180) * (60 * i - 30);
              const px = x + (R - 1) * Math.cos(angle);
              const py = y + (R - 1) * Math.sin(angle);
              if (i === 0) octx.moveTo(px, py);
              else octx.lineTo(px, py);
            }
            octx.closePath();
          }
        }
        octx.stroke();

        // Bake static terrain obstacles into background cache (eliminates per-frame obstacle downscaling!)
        for (const obs of combat.obstacles) {
          const { x, y } = hexCenter(obs.col, obs.row);
          octx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          octx.beginPath();
          octx.ellipse(x + 2, y + R * 0.36, R * 0.66, R * 0.28, 0, 0, Math.PI * 2);
          octx.fill();

          const obsPath =
            obs.kind === 'log'
              ? './assets/props/obs_log.png'
              : obs.kind === 'crystal'
                ? './assets/props/obs_crystal.png'
                : (obs.col + obs.row) % 3 === 0
                  ? './assets/props/obs_pillar.png'
                  : './assets/props/obs_boulder.png';
          const osz = R * 1.72;
          const obsImg = getScaledSprite(obsPath, osz * dpr);
          if (obsImg) {
            octx.drawImage(obsImg, x - osz / 2, y - osz * 0.56, osz, osz);
          }
        }
      }
      bgCacheRef.current = { key: bgCacheKey, canvas: off };
    }
    ctx.drawImage(bgCacheRef.current.canvas, 0, 0, w, h);

    // Spell AoE highlight set
    const spellPreviewSet = new Set<string>();
    if (combat.selectedSpell && hoverHex) {
      const sp = SPELLS[combat.selectedSpell];
      if (sp.targetType === 'any_hex_aoe') {
        spellPreviewSet.add(`${hoverHex.col},${hoverHex.row}`);
        for (const n of getHexNeighbors(hoverHex.col, hoverHex.row)) spellPreviewSet.add(`${n.col},${n.row}`);
      } else if (sp.targetType === 'ring_aoe') {
        for (const n of getHexNeighbors(hoverHex.col, hoverHex.row)) spellPreviewSet.add(`${n.col},${n.row}`);
      } else {
        spellPreviewSet.add(`${hoverHex.col},${hoverHex.row}`);
      }
    }

    // 2b. Draw Hex Grid, Reachable, Attack & Directional Approach Highlights
    const hoveredAtkInfo =
      !activeAnim && hoverHex && !combat.selectedSpell
        ? attackableMap.get(`${hoverHex.col},${hoverHex.row}`) ?? null
        : null;
    const activeApproach =
      hoveredAtkInfo && !hoveredAtkInfo.isRanged
        ? hoverApproachHex ?? hoveredAtkInfo.approachHexes[0] ?? null
        : null;

    // Breath-attack scorch hex preview & Hydra all-around cleave hexes when aiming melee attack!
    const breathPreviewKey = (() => {
      if (!activeApproach || !hoveredAtkInfo || !activeStack) return null;
      if (!UNITS[activeStack.unitId].traits.includes('breath_attack')) return null;
      const behind = getBehindHex(
        activeApproach.col,
        activeApproach.row,
        hoveredAtkInfo.stack.col,
        hoveredAtkInfo.stack.row
      );
      return behind ? `${behind.col},${behind.row}` : null;
    })();
    const cleavePreviewSet = new Set<string>();
    if (activeApproach && hoveredAtkInfo && activeStack && UNITS[activeStack.unitId].traits.includes('all_around')) {
      for (const n of getHexNeighbors(activeApproach.col, activeApproach.row)) {
        const enemy = combat.stacks.find(
          (s) => s.count > 0 && s.side !== activeStack.side && s.col === n.col && s.row === n.row
        );
        if (enemy) cleavePreviewSet.add(`${n.col},${n.row}`);
      }
    } else if (
      hoveredAtkInfo &&
      hoveredAtkInfo.isRanged &&
      activeStack &&
      UNITS[activeStack.unitId].traits.includes('death_cloud')
    ) {
      for (const n of getHexNeighbors(hoveredAtkInfo.stack.col, hoveredAtkInfo.stack.row)) {
        cleavePreviewSet.add(`${n.col},${n.row}`);
      }
    }

    // Draw ONLY dynamic highlighted hexes (static base grid & obstacles are pre-baked in bgCacheRef!)
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let c = 0; c < HEX_COLS; c++) {
        const key = `${c},${r}`;
        const isReach = reachable.has(key);
        const isAtk = attackableMap.has(key);
        const isHover = hoverHex?.col === c && hoverHex?.row === r;
        const isSpellHex = Boolean(combat.selectedSpell && spellPreviewSet.has(key));
        const isSelectedApproach = Boolean(activeApproach && activeApproach.col === c && activeApproach.row === r);
        const isBreathHex = key === breathPreviewKey;
        const isCleaveHex = cleavePreviewSet.has(key);
        const isTacticsZone = isTacticsPhase && isTacticsHexValid(combat, humanSide, c, r);

        if (
          !isTacticsZone &&
          !isReach &&
          !isSelectedApproach &&
          !isAtk &&
          !isBreathHex &&
          !isCleaveHex &&
          !isSpellHex &&
          !isHover
        ) {
          continue;
        }

        const { x, y } = hexCenter(c, r);
        drawHexPath(x, y, R - 1);

        if (isTacticsZone) {
          ctx.fillStyle = isHover ? 'rgba(96, 165, 250, 0.42)' : 'rgba(59, 130, 246, 0.22)';
          ctx.fill();
        }
        if (isReach) {
          ctx.fillStyle = isHover ? 'rgba(134, 239, 172, 0.48)' : 'rgba(74, 222, 128, 0.22)';
          ctx.fill();
        }
        if (isSelectedApproach) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
          ctx.fill();
        }
        if (isAtk) {
          ctx.fillStyle = isHover ? 'rgba(239, 68, 68, 0.52)' : 'rgba(239, 68, 68, 0.25)';
          ctx.fill();
        }
        if (isBreathHex || isCleaveHex) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.42)';
          ctx.fill();
        }
        if (isSpellHex && combat.selectedSpell) {
          ctx.fillStyle = `${SPELLS[combat.selectedSpell].color}66`;
          ctx.fill();
        }

        if (isSelectedApproach || isBreathHex || isCleaveHex || isHover || isAtk) {
          ctx.strokeStyle = isSelectedApproach
            ? '#fde047'
            : isBreathHex || isCleaveHex
              ? '#fb923c'
              : isHover
                ? 'rgba(253, 224, 71, 0.9)'
                : 'rgba(248, 113, 113, 0.7)';
          ctx.lineWidth = isSelectedApproach ? 3.2 : isHover || isBreathHex || isCleaveHex ? 2.4 : 1;
          ctx.stroke();
        }
      }
    }

    // Subtle dashed gold movement preview line from active stack to chosen melee attack hex
    if (activeApproach && !activeApproach.isCurrent && activeStack) {
      const pStart = hexCenter(activeStack.col, activeStack.row);
      const pLand = hexCenter(activeApproach.col, activeApproach.row);
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pLand.x, pLand.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const siegeForRender =
      activeAnim && animElapsed < activeAnim.wallCommitMs
        ? activeAnim.prevState.siege
        : activeAnim
          ? activeAnim.nextState.siege
          : combat.siege;

    // 4. Cached Unified Nano Banana Castle Fortress Wall, Gatehouse, Bastion Towers & Catapult!
    // Rebuilt ONLY when siege wall HPs, fort level, viewport size, or loaded sprites change -> 1 drawImage per frame!
    if (siegeForRender) {
      const wallX = (hexCenter(7, 0).x + hexCenter(7, 1).x) / 2;
      const moatX = (hexCenter(6, 0).x + hexCenter(6, 1).x) / 2;
      const rowPitch = hexCenter(7, 1).y - hexCenter(7, 0).y;
      const wallDrawW = R * 1.46;
      const wallLeftX = wallX - wallDrawW * 0.58;
      const gateSeg = siegeForRender.walls.find((w) => w.isGate);
      const gateIntact = Boolean(!gateSeg || gateSeg.hp > 0);
      const wallHpSig = siegeForRender.walls.map((seg) => `${seg.row}:${seg.hp}`).join(',');
      const siegeCacheKey = `${w}x${h}@${dpr}|f:${siegeForRender.fortLevel}|m:${siegeForRender.moatHexes.length}|${wallHpSig}|v:${imgVersion}`;

      if (!siegeCacheRef.current || siegeCacheRef.current.key !== siegeCacheKey) {
        const off = siegeCacheRef.current?.canvas ?? document.createElement('canvas');
        off.width = Math.round(w * dpr);
        off.height = Math.round(h * dpr);
        const sctx = off.getContext('2d');
        if (sctx) {
          sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const wallIntactImg = getCachedImage('./assets/siege/wall_v_intact.png');
          const wallCrackedImg = getCachedImage('./assets/siege/wall_v_cracked.png');
          const wallBreachImg = getCachedImage('./assets/siege/wall_v_breach.png');
          const towerSpritePath =
            siegeForRender.fortLevel >= 3
              ? './assets/siege/tower_v.png'
              : siegeForRender.fortLevel === 2
                ? './assets/siege/tower_v_citadel.png'
                : './assets/siege/tower_v_fort.png';
          const towerImg = getCachedImage(towerSpritePath);
          const towerUniformScale =
            siegeForRender.fortLevel >= 3 ? 1.0 : siegeForRender.fortLevel === 2 ? 0.94 : 0.88;
          const catapultImg = getCachedImage('./assets/siege/catapult.png');

          if (catapultImg) {
            const { x: cx, y: cy } = hexCenter(0, Math.min(HEX_ROWS - 1, 7));
            const csz = R * 2.15;
            sctx.drawImage(catapultImg, cx - R * 1.65, cy - csz * 0.46, csz, csz);
          }

          const isRowIntact = (r: number): boolean => {
            if (r < 0 || r >= HEX_ROWS) return false;
            const seg = siegeForRender.walls.find((seg2) => seg2.row === r);
            return !seg || seg.hp > 0;
          };

          const drawVerticalWallRow = (r: number, hpPct: number) => {
            const cy = hexCenter(7, r).y;
            const yTop = cy - rowPitch * 0.52;
            const segH = rowPitch * 1.06;
            const srcImg = hpPct < 0.72 && wallCrackedImg ? wallCrackedImg : wallIntactImg;
            if (!srcImg) return;

            const ih = srcImg.naturalHeight;
            const iw = srcImg.naturalWidth;
            const sy = Math.round(ih * (r % 2 === 0 ? 0.08 : 0.22));
            const sh = Math.round(ih * 0.44);
            sctx.drawImage(srcImg, 0, sy, iw, sh, wallLeftX, yTop, wallDrawW, segH);

            if (r === HEX_ROWS - 1 || !isRowIntact(r + 1)) {
              const capSy = Math.round(ih * 0.735);
              const capSh = ih - capSy;
              const capH = R * 0.58;
              sctx.drawImage(srcImg, 0, capSy, iw, capSh, wallLeftX, yTop + segH - 4, wallDrawW, capH);
            }
          };

          const drawBastionTower = (r: number, scale: number) => {
            if (!towerImg) return;
            const ty = hexCenter(7, r).y;
            const tw = R * 1.56 * scale;
            const th = tw * (towerImg.naturalHeight / Math.max(1, towerImg.naturalWidth));
            const baseY = ty + R * 0.46;

            sctx.fillStyle = 'rgba(10, 7, 4, 0.42)';
            sctx.beginPath();
            sctx.ellipse(wallX - R * 0.08, baseY - R * 0.06, tw * 0.52, R * 0.24, 0, 0, Math.PI * 2);
            sctx.fill();

            sctx.drawImage(towerImg, wallX - tw * 0.5, baseY - th, tw, th);
          };

          const drawGateDetails = (isIntact: boolean) => {
            const gy = hexCenter(7, 4).y;
            const bridgeRightX = wallLeftX + wallDrawW * 0.26;
            const bridgeLeftX = siegeForRender.moatHexes.length > 0 ? moatX - R * 0.58 : wallLeftX - R * 0.95;
            const bridgeW = bridgeRightX - bridgeLeftX;
            const bridgeH = R * 0.88;
            const bridgeTop = gy - bridgeH / 2;

            sctx.save();
            if (isIntact) {
              sctx.fillStyle = 'rgba(8, 5, 3, 0.45)';
              sctx.fillRect(bridgeLeftX + 2, bridgeTop + 5, bridgeW, bridgeH);

              const woodGrad = sctx.createLinearGradient(bridgeLeftX, 0, bridgeRightX, 0);
              woodGrad.addColorStop(0, '#7c502b');
              woodGrad.addColorStop(0.55, '#966338');
              woodGrad.addColorStop(1, '#5c381c');
              sctx.fillStyle = woodGrad;
              sctx.fillRect(bridgeLeftX, bridgeTop, bridgeW, bridgeH);

              sctx.strokeStyle = '#331d0d';
              sctx.lineWidth = 1.4;
              sctx.strokeRect(bridgeLeftX, bridgeTop, bridgeW, bridgeH);
              for (let i = 1; i <= 4; i++) {
                const py = bridgeTop + (bridgeH * i) / 5;
                sctx.beginPath();
                sctx.moveTo(bridgeLeftX, py);
                sctx.lineTo(bridgeRightX, py);
                sctx.stroke();
              }
              sctx.fillStyle = '#334155';
              sctx.fillRect(bridgeLeftX + bridgeW * 0.14, bridgeTop, 5, bridgeH);
              sctx.fillRect(bridgeLeftX + bridgeW * 0.72, bridgeTop, 5, bridgeH);

              const archX = bridgeRightX - 3;
              const archW = R * 0.4;
              sctx.fillStyle = '#18120d';
              sctx.fillRect(archX, bridgeTop + 3, archW, bridgeH - 6);
              sctx.strokeStyle = '#94a3b8';
              sctx.lineWidth = 2;
              sctx.strokeRect(archX, bridgeTop + 3, archW, bridgeH - 6);
              sctx.strokeStyle = '#64748b';
              sctx.lineWidth = 1.5;
              for (let bx = archX + 5; bx < archX + archW - 2; bx += 6) {
                sctx.beginPath();
                sctx.moveTo(bx, bridgeTop + 4);
                sctx.lineTo(bx, bridgeTop + bridgeH - 4);
                sctx.stroke();
              }
              for (let by = bridgeTop + 10; by < bridgeTop + bridgeH - 4; by += 8) {
                sctx.beginPath();
                sctx.moveTo(archX + 1, by);
                sctx.lineTo(archX + archW - 1, by);
                sctx.stroke();
              }

              sctx.strokeStyle = '#cbd5e1';
              sctx.lineWidth = 2;
              sctx.setLineDash([4, 3]);
              sctx.beginPath();
              sctx.moveTo(bridgeLeftX + 6, bridgeTop + 4);
              sctx.lineTo(bridgeRightX + R * 0.14, bridgeTop - R * 0.34);
              sctx.moveTo(bridgeLeftX + 6, bridgeTop + bridgeH - 4);
              sctx.lineTo(bridgeRightX + R * 0.14, bridgeTop + bridgeH - R * 0.22);
              sctx.stroke();
              sctx.setLineDash([]);
            } else {
              sctx.fillStyle = '#6b4322';
              sctx.fillRect(bridgeLeftX, bridgeTop + 4, bridgeW, bridgeH - 8);
              sctx.strokeStyle = '#291709';
              sctx.lineWidth = 1.4;
              sctx.strokeRect(bridgeLeftX, bridgeTop + 4, bridgeW, bridgeH - 8);
              for (let i = 1; i <= 3; i++) {
                const py = bridgeTop + 4 + ((bridgeH - 8) * i) / 4;
                sctx.beginPath();
                sctx.moveTo(bridgeLeftX, py);
                sctx.lineTo(bridgeRightX, py);
                sctx.stroke();
              }
            }
            sctx.restore();
          };

          if (!gateIntact) drawGateDetails(false);

          for (let r = 0; r < HEX_ROWS; r++) {
            const cy = hexCenter(7, r).y;
            const seg = siegeForRender.walls.find((seg2) => seg2.row === r);
            if (!seg || seg.hp > 0) {
              drawVerticalWallRow(r, seg ? seg.hp / seg.maxHp : 1);
            } else if (wallBreachImg) {
              const bw = R * 2.15;
              const iw = wallBreachImg.naturalWidth;
              const ih = wallBreachImg.naturalHeight;
              const sy = Math.round(ih * 0.25);
              const sh = Math.round(ih * 0.48);
              const bh = rowPitch * 1.45;
              sctx.drawImage(wallBreachImg, 0, sy, iw, sh, wallX - bw * 0.5, cy - bh * 0.5, bw, bh);
            }
            if (r === 4 && gateIntact) drawGateDetails(true);
            if (r === 1 || r === 3 || r === 5 || r === 7) drawBastionTower(r, towerUniformScale);
          }

          for (const seg of siegeForRender.walls) {
            if (seg.hp <= 0) continue;
            const cy = hexCenter(7, seg.row).y;
            const pct = seg.hp / seg.maxHp;
            sctx.fillStyle = 'rgba(12, 8, 5, 0.88)';
            sctx.fillRect(wallX - R * 0.44, cy + R * 0.36, R * 0.88, 7);
            sctx.fillStyle = pct > 0.5 ? '#f59e0b' : '#ef4444';
            sctx.fillRect(wallX - R * 0.42, cy + R * 0.38, R * 0.84 * pct, 4);
          }
        }
        siegeCacheRef.current = { key: siegeCacheKey, canvas: off };
      }

      // Single GPU blit for the entire Castle Fortress!
      ctx.drawImage(siegeCacheRef.current.canvas, 0, 0, w, h);

      // Live flickering gate torches on top of the cached gatehouse (2 lightweight circles)
      if (gateIntact) {
        const gy = hexCenter(7, 4).y;
        const bridgeRightX = wallLeftX + wallDrawW * 0.26;
        const bridgeH = R * 0.88;
        const flicker = 0.85 + Math.sin(nowPerf * 0.012) * 0.15;
        for (const tyOff of [-bridgeH * 0.62, bridgeH * 0.62]) {
          const tx = bridgeRightX + 4;
          const ty = gy + tyOff;
          const tg = ctx.createRadialGradient(tx, ty, 1, tx, ty, R * 0.32 * flicker);
          tg.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
          tg.addColorStop(0.45, 'rgba(249, 115, 22, 0.65)');
          tg.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(tx, ty, R * 0.32 * flicker, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 5. Draw Unit Stacks (living idle breathing/hovering, smooth approach, strike lunges, hit recoils & 2.5D depth-sorting!)
    const sourceStacks = (activeAnim ? activeAnim.prevState.stacks : combat.stacks).filter((s) => s.count > 0);
    const renderedStacks = sourceStacks
      .map((st) => {
        if (activeAnim) {
          const pose = getAnimatedStackPose(activeAnim, animElapsed, st, hexCenter, R);
          return { st, pose };
        }
        const pose = getIdleStackPose(st, nowPerf, hexCenter, R, !combat.finished && st.id === combat.activeStackId);
        return { st, pose };
      })
      .filter((entry) => entry.pose.visible)
      .sort((a, b) => a.pose.y - b.pose.y);

    const getUnitBattleScale = (unitId: string): number => {
      const u = UNITS[unitId];
      if (!u) return 1.0;
      const tierBase: Record<number, number> = {
        1: 0.86,
        2: 0.92,
        3: 1.0,
        4: 1.08,
        5: 1.18,
        6: 1.28,
      };
      let s = tierBase[u.tier] ?? 1.0;
      // Creature-specific anatomical presence tweaks
      if (unitId === 'sprite') s = 0.82;
      else if (unitId === 'dwarf' || unitId === 'battle_dwarf') s = 0.86;
      else if (unitId === 'gargoyle') s = 0.9;
      else if (unitId === 'centaur') s = 0.96;
      else if (unitId === 'griffin') s = 1.07;
      else if (unitId === 'swordsman' || unitId === 'master_swordsman') s = 1.14;
      else if (unitId === 'minotaur' || unitId === 'minotaur_king') s = 1.14;
      else if (unitId === 'hydra' || unitId === 'cavalier' || unitId === 'champion') s = 1.22;
      else if (unitId === 'phoenix' || unitId === 'bone_dragon' || unitId === 'green_dragon') s = 1.34;
      else if (unitId === 'red_dragon') s = 1.38;
      else if (unitId === 'black_dragon') s = 1.42;
      // Subtle extra stature for upgraded variants
      if ((u.upgradeLevel ?? 0) >= 1 && unitId !== 'red_dragon' && unitId !== 'black_dragon') {
        s += 0.04;
      }
      return s;
    };

    for (const { st, pose } of renderedStacks) {
      const u = UNITS[st.unitId];
      const visualScale = getUnitBattleScale(st.unitId);
      const isActive =
        (!activeAnim && st.id === combat.activeStackId) ||
        (isTacticsPhase && st.id === tacticsSelectedId);

      if (isActive) {
        drawHexPath(pose.x, pose.y, R - 2);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Ground shadow ellipse (scales naturally with creature stature & shrinks on hops/flight!)
      ctx.save();
      ctx.globalAlpha = pose.opacity;
      const shadowScale = pose.shadowScale * (0.6 + 0.4 * visualScale);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(
        pose.x,
        pose.y + R * 0.42,
        R * 0.56 * shadowScale,
        R * 0.23 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Unit Sprite (pre-scaled bitmap + adaptive strip-mesh for smooth software-rendered performance!)
      const sz = R * 1.9 * visualScale;
      const img = getScaledSprite(u.sprite, sz * dpr);
      if (img) {
        const stripCount = activeAnim
          ? perf.combatWingStrips
          : perf.combatIdleStripMesh
            ? perf.combatWingStrips
            : 0;
        drawAnimatedUnitSprite(ctx, img, sz, pose, st.unitId, R, visualScale, stripCount);
      }

      // Animated persistent status effect auras (Shield arc, Haste sparks, Bless motes, Curse ring, Blind stars)
      if (pose.displayCount > 0) {
        drawStackStatusAuras(ctx, st, pose, nowPerf, R);
      }

      // Stack Count Pill (hides smoothly when defeated count reaches 0; scales down cleanly on compact mobile hexes)
      if (pose.displayCount > 0) {
        const badgeScale = Math.min(1, Math.max(0.6, R / 28));
        const badgeW = Math.round(38 * badgeScale);
        const badgeH = Math.round(17 * badgeScale);
        const bx = pose.x + (st.side === 'attacker' ? -R * 0.68 : R * 0.1);
        const by = pose.y + R * 0.28 - pose.liftY * 0.4;
        ctx.fillStyle = st.side === 'attacker' ? '#1d4ed8' : '#b91c1c';
        ctx.fillRect(bx, by, badgeW, badgeH);
        ctx.strokeStyle = isActive ? '#fde047' : '#f8fafc';
        ctx.lineWidth = Math.max(1, 1.4 * badgeScale);
        ctx.strokeRect(bx, by, badgeW, badgeH);
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.max(9, Math.round(11 * badgeScale))}px Cinzel, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(pose.displayCount), bx + badgeW / 2, by + badgeH / 2 + 0.5);
      }

      // Status effect icons above stack
      const statuses: string[] = [];
      if (st.hasteRounds > 0) statuses.push('⚡');
      if (st.slowRounds > 0) statuses.push('🕸️');
      if (st.blessRounds > 0) statuses.push('☀️');
      if (st.curseRounds > 0) statuses.push('💀');
      if (st.shieldRounds > 0) statuses.push('🛡️');
      if (st.blindRounds > 0) statuses.push('👁️');
      if (st.isDefending) statuses.push('🧱');
      if (statuses.length > 0 && pose.displayCount > 0) {
        ctx.font = '13px serif';
        ctx.textAlign = 'center';
        ctx.fillText(statuses.join(''), pose.x, pose.y - R * 0.75 - pose.liftY);
      }
      ctx.restore();
    }

    // 5b. Active Projectiles, Slash Arcs, Dragon Fire Breath, Catapult Boulders & Spell VFX!
    if (activeAnim) {
      drawCombatVFX(ctx, activeAnim, animElapsed, hexCenter, R);
    }

    // 5c. Angled Directional Melee Sword Cursor pointing from chosen attack hex into target!
    if (activeApproach && hoveredAtkInfo && !activeAnim) {
      const pFrom = hexCenter(activeApproach.col, activeApproach.row);
      const pTo = hexCenter(hoveredAtkInfo.stack.col, hoveredAtkInfo.stack.row);
      const ang = Math.atan2(pTo.y - pFrom.y, pTo.x - pFrom.x);
      // Place sword right at the boundary between approach hex & target hex, thrusting into target!
      const sx = pFrom.x * 0.44 + pTo.x * 0.56;
      const sy = pFrom.y * 0.44 + pTo.y * 0.56;
      const pulse = Math.sin(nowPerf * 0.01) * 3.5;

      ctx.save();
      ctx.translate(sx + Math.cos(ang) * pulse, sy + Math.sin(ang) * pulse);
      ctx.rotate(ang);

      // Crisp dark contrast outline (avoids slow per-frame CPU shadowBlur!)
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-2, -4.5);
      ctx.lineTo(18, -3.5);
      ctx.lineTo(27, 0);
      ctx.lineTo(18, 3.5);
      ctx.lineTo(-2, 4.5);
      ctx.closePath();
      ctx.stroke();

      // Gleaming steel double-edged sword blade pointing right (+X = toward target)
      const bladeGrad = ctx.createLinearGradient(-4, -5, 26, 5);
      bladeGrad.addColorStop(0, '#cbd5e1');
      bladeGrad.addColorStop(0.5, '#ffffff');
      bladeGrad.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-2, -4.5);
      ctx.lineTo(18, -3.5);
      ctx.lineTo(27, 0);
      ctx.lineTo(18, 3.5);
      ctx.lineTo(-2, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center fuller line
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();

      // Ornate golden crossguard
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-6, -11, 5, 22, 2);
      ctx.fill();
      ctx.stroke();

      // Leather grip & golden pommel
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-16, -2.8, 10, 5.6);
      ctx.strokeRect(-16, -2.8, 10, 5.6);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-18, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // 5d. Ranged Attack Icon Overlay (Arrow for bow units, Lightning Bolt for spell-attack units!)
    const drawLightningIcon = (
      cx: number,
      cy: number,
      glowColor: string,
      coreColor: string,
      isHalfRange: boolean
    ) => {
      const pulse = 1 + Math.sin(nowPerf * 0.011) * 0.08;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      // Subtle target aura ring
      const rg = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      rg.addColorStop(0, glowColor);
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      // Crisp dark outline (avoids slow per-frame CPU shadowBlur!)
      const boltGrad = ctx.createLinearGradient(-8, -22, 10, 22);
      boltGrad.addColorStop(0, '#ffffff');
      boltGrad.addColorStop(0.45, coreColor);
      boltGrad.addColorStop(1, isHalfRange ? '#f59e0b' : '#facc15');
      ctx.fillStyle = boltGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(5, -22);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-7, 22);
      ctx.lineTo(12, -3);
      ctx.lineTo(2, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner electric highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(3, -15);
      ctx.lineTo(-5, -2);
      ctx.lineTo(3, -2);
      ctx.lineTo(-3, 14);
      ctx.stroke();

      ctx.restore();
    };

    if (hoveredAtkInfo && hoveredAtkInfo.isRanged && activeStack && !activeAnim) {
      const pTo = hexCenter(hoveredAtkInfo.stack.col, hoveredAtkInfo.stack.row);
      const dist = hexDistance(activeStack.col, activeStack.row, hoveredAtkInfo.stack.col, hoveredAtkInfo.stack.row);
      const isHalfRange = dist > 6;
      const isSpellAttack =
        activeStack.unitId === 'druid' ||
        activeStack.unitId === 'greater_druid' ||
        activeStack.unitId === 'lich' ||
        activeStack.unitId === 'power_lich';

      if (isSpellAttack) {
        const isNecro = activeStack.unitId === 'lich' || activeStack.unitId === 'power_lich';
        drawLightningIcon(
          pTo.x,
          pTo.y - 4,
          isNecro ? 'rgba(74, 222, 128, 0.52)' : 'rgba(56, 189, 248, 0.55)',
          isNecro ? '#86efac' : '#7dd3fc',
          isHalfRange
        );
      } else {
        // Fixed diagonal Bow Arrow overlay (broken shaft if > 6 hex half-range!)
        const pulse = 1 + Math.sin(nowPerf * 0.01) * 0.07;

        ctx.save();
        ctx.translate(pTo.x, pTo.y - 4);
        ctx.scale(pulse, pulse);

        // Subtle golden targeting reticle around target center (crisp dark halo instead of CPU shadowBlur!)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = isHalfRange ? 'rgba(251, 191, 36, 0.72)' : 'rgba(254, 240, 138, 0.85)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.stroke();

        // Fixed classic diagonal arrow pointing up-right (+X = arrowhead, -X = notched feathers)
        ctx.rotate(-Math.PI / 4);

        const drawFletching = (xBack: number, featherColor: string) => {
          // Two swept-back feathers forming an open V-notch at the nock (never a second tip!)
          ctx.fillStyle = featherColor;
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.2;
          // Top feather
          ctx.beginPath();
          ctx.moveTo(xBack + 11, -1.5);
          ctx.lineTo(xBack + 3, -7);
          ctx.lineTo(xBack - 2, -6.5);
          ctx.lineTo(xBack + 4, -1.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Bottom feather
          ctx.beginPath();
          ctx.moveTo(xBack + 11, 1.5);
          ctx.lineTo(xBack + 3, 7);
          ctx.lineTo(xBack - 2, 6.5);
          ctx.lineTo(xBack + 4, 1.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        };

        if (!isHalfRange) {
          // Wooden/golden arrow shaft
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-21, 0);
          ctx.lineTo(13, 0);
          ctx.stroke();

          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-21, 0);
          ctx.lineTo(13, 0);
          ctx.stroke();

          drawFletching(-21, '#dc2626');

          // Single gleaming steel arrowhead at the front
          const headGrad = ctx.createLinearGradient(7, -6, 23, 6);
          headGrad.addColorStop(0, '#cbd5e1');
          headGrad.addColorStop(0.5, '#ffffff');
          headGrad.addColorStop(1, '#e2e8f0');
          ctx.fillStyle = headGrad;
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(23, 0);
          ctx.lineTo(9, -7.5);
          ctx.lineTo(12, 0);
          ctx.lineTo(9, 7.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          // Half-range penalty: cleanly snapped/broken arrow!
          ctx.save();
          ctx.translate(-10, 2.5);
          ctx.rotate(0.26);
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          ctx.moveTo(-12, 0);
          ctx.lineTo(6, 0);
          ctx.stroke();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-12, 0);
          ctx.lineTo(6, 0);
          ctx.stroke();
          drawFletching(-12, '#b45309');
          ctx.restore();

          ctx.save();
          ctx.translate(9, -2.5);
          ctx.rotate(-0.24);
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(5, 0);
          ctx.stroke();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(5, 0);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(15, 0);
          ctx.lineTo(2, -7);
          ctx.lineTo(5, 0);
          ctx.lineTo(2, 7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      }
    } else if (combat.selectedSpell && hoverHex && !activeAnim) {
      // Hero offensive spell targeting overlay: arcane lightning bolt over hovered target hex!
      const sp = SPELLS[combat.selectedSpell];
      if (sp && (sp.targetType === 'enemy_stack' || sp.targetType === 'any_hex_aoe' || sp.targetType === 'ring_aoe')) {
        const pTo = hexCenter(hoverHex.col, hoverHex.row);
        const hasTarget =
          sp.targetType !== 'enemy_stack' ||
          combat.stacks.some(
            (s) => s.count > 0 && s.side !== humanSide && s.col === hoverHex.col && s.row === hoverHex.row
          );
        if (hasTarget) {
          drawLightningIcon(pTo.x, pTo.y - 4, 'rgba(168, 85, 247, 0.55)', '#e9d5ff', false);
        }
      }
    }

    // 6. Floating Damage / Morale / Luck Popups (trigger smoothly right on impact!)
    const now = Date.now();
    const visibleFloats = activeAnim
      ? (() => {
          const earliestImpact = activeAnim.phases.reduce((min, p) => {
            if (p.kind === 'hit') return Math.min(min, p.startMs);
            if (p.kind === 'spell') return Math.min(min, p.impactMs);
            return min;
          }, activeAnim.totalDuration);
          return animElapsed >= earliestImpact ? activeAnim.nextState.floatingTexts : activeAnim.prevState.floatingTexts;
        })()
      : combat.floatingTexts;

    let anyRecentFloat = false;
    for (const ft of visibleFloats) {
      const age = now - ft.createdAt;
      if (age > 1700) continue;
      anyRecentFloat = true;
      const { x, y } = hexCenter(ft.col, ft.row);
      const lift = (age / 1700) * 34;
      const alpha = Math.max(0, 1 - age / 1700);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 16px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.text, x, y - R * 0.45 - lift);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y - R * 0.45 - lift);
      ctx.restore();
    }
    combatFloatsActiveRef.current = anyRecentFloat;
    ctx.restore();
  };

  const pickApproachHexForMouse = (
    clientX: number,
    clientY: number,
    hex: { col: number; row: number } | null
  ): { col: number; row: number; dist: number; isCurrent: boolean } | null => {
    if (!hex) return null;
    const info = attackableMap.get(`${hex.col},${hex.row}`);
    if (!info || info.isRanged || info.approachHexes.length === 0) return null;
    const canvas = canvasRef.current;
    if (!canvas) return info.approachHexes[0];
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const { hexCenter } = getLayout(rect.width, rect.height);

    // Choose whichever valid adjacent approach hex center is closest to the mouse cursor!
    let best = info.approachHexes[0];
    let bestDist = Infinity;
    for (const cand of info.approachHexes) {
      const c = hexCenter(cand.col, cand.row);
      const d = Math.hypot(mx - c.x, my - c.y);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    return best;
  };

  const pixelToHex = (clientX: number, clientY: number): { col: number; row: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const { R, hexCenter } = getLayout(rect.width, rect.height);

    let best: { col: number; row: number } | null = null;
    let bestD = R * 0.96;
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let c = 0; c < HEX_COLS; c++) {
        const { x, y } = hexCenter(c, r);
        const d = Math.hypot(mx - x, my - y);
        if (d < bestD) {
          bestD = d;
          best = { col: c, row: r };
        }
      }
    }
    return best;
  };

  const clearTouchTarget = () => {
    setTouchTarget(null);
    setHoverHex(null);
    setHoverApproachHex(null);
  };

  const executeTouchTargetAttack = () => {
    if (!touchTarget || isAnimating || !isHumanTurn || !activeStack) return;
    const atkInfo = attackableMap.get(`${touchTarget.col},${touchTarget.row}`);
    if (!atkInfo) {
      clearTouchTarget();
      return;
    }
    const cloned: CombatState = cloneCombatState(combat);
    const chosenApproach = atkInfo.isRanged ? null : touchTarget.approach;
    const moveHex =
      chosenApproach && !chosenApproach.isCurrent
        ? { col: chosenApproach.col, row: chosenApproach.row }
        : undefined;
    if (performAttack(gameState, cloned, atkInfo.stack.id, moveHex)) {
      clearTouchTarget();
      commitAnimatedTransition(combat, cloned);
    }
  };

  const handleHexAction = (clientX: number, clientY: number, isTouchInput: boolean) => {
    if (isAnimating) return;
    const hex = pixelToHex(clientX, clientY);
    if (!hex) {
      if (isTouchInput) clearTouchTarget();
      return;
    }

    // 0. Pre-Battle Tactics Positioning Phase!
    if (isTacticsPhase) {
      const clickedOwn = combat.stacks.find(
        (s) => s.count > 0 && s.side === humanSide && s.col === hex.col && s.row === hex.row
      );
      if (!tacticsSelectedId) {
        if (clickedOwn) setTacticsSelectedId(clickedOwn.id);
        return;
      }
      if (clickedOwn && clickedOwn.id === tacticsSelectedId) {
        setTacticsSelectedId(null);
        return;
      }
      const cloned: CombatState = cloneCombatState(combat);
      if (moveOrSwapTacticsStack(cloned, tacticsSelectedId, hex.col, hex.row)) {
        setTacticsSelectedId(null);
        onUpdateCombat(cloned);
      } else if (clickedOwn) {
        setTacticsSelectedId(clickedOwn.id);
      }
      return;
    }

    if (!isHumanTurn || !activeStack) return;

    // 1. Spell Targeting Mode!
    if (combat.selectedSpell) {
      const sp = SPELLS[combat.selectedSpell];
      if (sp.targetType === 'ally_teleport') {
        if (!combat.teleportSourceStackId) {
          const ally = combat.stacks.find(
            (s) => s.count > 0 && s.side === humanSide && s.col === hex.col && s.row === hex.row
          );
          if (ally) {
            onUpdateCombat({ ...combat, teleportSourceStackId: ally.id });
          }
          return;
        }
        const cloned: CombatState = cloneCombatState(combat);
        if (castCombatSpell(gameState, cloned, humanSide, combat.selectedSpell, hex, combat.teleportSourceStackId)) {
          commitAnimatedTransition(combat, cloned, { spellId: combat.selectedSpell, targetHex: hex });
        }
        return;
      }

      const cloned: CombatState = cloneCombatState(combat);
      if (castCombatSpell(gameState, cloned, humanSide, combat.selectedSpell, hex)) {
        commitAnimatedTransition(combat, cloned, { spellId: combat.selectedSpell, targetHex: hex });
      }
      return;
    }

    // 2. Touch Two-Tap Attack Preview & Directional Melee Selection
    const atkInfo = attackableMap.get(`${hex.col},${hex.row}`);
    if (isTouchInput) {
      // If a melee target is already previewed, tapping one of its valid approach hexes picks/confirms that direction!
      if (touchTarget) {
        const lockedInfo = attackableMap.get(`${touchTarget.col},${touchTarget.row}`);
        if (lockedInfo && !lockedInfo.isRanged) {
          const matchedApproach = lockedInfo.approachHexes.find(
            (a) => a.col === hex.col && a.row === hex.row
          );
          if (matchedApproach) {
            if (
              touchTarget.approach &&
              touchTarget.approach.col === matchedApproach.col &&
              touchTarget.approach.row === matchedApproach.row
            ) {
              executeTouchTargetAttack();
            } else {
              setTouchTarget({ ...touchTarget, approach: matchedApproach });
              setHoverHex({ col: touchTarget.col, row: touchTarget.row });
              setHoverApproachHex(matchedApproach);
            }
            return;
          }
        }
        // Tapping the same locked enemy a 2nd time confirms the attack!
        if (atkInfo && atkInfo.stack.id === touchTarget.stackId) {
          executeTouchTargetAttack();
          return;
        }
      }

      // Tapping an enemy for the 1st time opens live damage preview & highlights approach hexes
      if (atkInfo) {
        const bestApproach = atkInfo.isRanged
          ? null
          : atkInfo.approachHexes.find((a) => a.isCurrent) ??
            pickApproachHexForMouse(clientX, clientY, hex) ??
            atkInfo.approachHexes[0] ??
            null;
        setTouchTarget({
          stackId: atkInfo.stack.id,
          col: hex.col,
          row: hex.row,
          approach: bestApproach,
        });
        setHoverHex(hex);
        setHoverApproachHex(bestApproach);
        return;
      }

      // Tapping elsewhere clears touch target before checking move
      if (touchTarget) clearTouchTarget();
    } else if (atkInfo) {
      // Desktop 1-click attack from exact cursor-selected directional melee hex
      const cloned: CombatState = cloneCombatState(combat);
      const chosenApproach = atkInfo.isRanged ? null : pickApproachHexForMouse(clientX, clientY, hex);
      const moveHex =
        chosenApproach && !chosenApproach.isCurrent
          ? { col: chosenApproach.col, row: chosenApproach.row }
          : undefined;
      if (performAttack(gameState, cloned, atkInfo.stack.id, moveHex)) {
        setHoverApproachHex(null);
        commitAnimatedTransition(combat, cloned);
      }
      return;
    }

    // 3. Move to Reachable Hex?
    if (reachable.has(`${hex.col},${hex.row}`)) {
      const cloned: CombatState = cloneCombatState(combat);
      if (performMove(gameState, cloned, hex.col, hex.row)) {
        clearTouchTarget();
        commitAnimatedTransition(combat, cloned);
      }
    }
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    handleHexAction(e.clientX, e.clientY, isCoarsePointer);
  };

  const handleCanvasTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    setCanvasHoverTooltip(null);
    const t = e.touches[0];
    if (touchPressRef.current.timer !== null) window.clearTimeout(touchPressRef.current.timer);
    touchPressRef.current = {
      x: t.clientX,
      y: t.clientY,
      longPressed: false,
      timer: window.setTimeout(() => {
        const hex = pixelToHex(t.clientX, t.clientY);
        if (!hex) return;
        const st = combat.stacks.find((s) => s.count > 0 && s.col === hex.col && s.row === hex.row);
        if (st) {
          touchPressRef.current.longPressed = true;
          setCanvasHoverTooltip({ stackId: st.id, x: t.clientX, y: t.clientY });
        }
      }, 420),
    };
  };

  const handleCanvasTouchMove = (e: React.TouchEvent) => {
    if (touchPressRef.current.timer !== null && e.touches.length === 1) {
      const t = e.touches[0];
      if (Math.hypot(t.clientX - touchPressRef.current.x, t.clientY - touchPressRef.current.y) > 12) {
        window.clearTimeout(touchPressRef.current.timer);
        touchPressRef.current.timer = null;
      }
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent) => {
    lastTouchEndRef.current = Date.now();
    if (touchPressRef.current.timer !== null) {
      window.clearTimeout(touchPressRef.current.timer);
      touchPressRef.current.timer = null;
    }
    if (touchPressRef.current.longPressed) {
      touchPressRef.current.longPressed = false;
      return;
    }
    const t = e.changedTouches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - touchPressRef.current.x, t.clientY - touchPressRef.current.y) > 22) return;
    handleHexAction(t.clientX, t.clientY, true);
  };

  const handleAutoFinish = () => {
    setAutoPlay(false);
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    animRef.current = null;
    setIsAnimating(false);
    const cloned: CombatState = cloneCombatState(combat);
    runAutoCombat(gameState, cloned, Boolean(combat.preBattleGameStateJson));
    onUpdateCombat(cloned);
  };

  const attackerHero = gameState.heroes.find((h) => h.id === combat.context.attackerHeroId);
  const defenderHero = combat.context.defenderHeroId
    ? gameState.heroes.find((h) => h.id === combat.context.defenderHeroId) ?? null
    : null;
  const activeUnit = activeStack ? UNITS[activeStack.unitId] : null;

  return (
    <div className={`combat-overlay${isLandscapeMobile ? ' combat-overlay-landscape' : ''}`}>
      {/* Top Combat Header */}
      <div className="combat-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10, minWidth: 0 }}>
          {attackerHero && (
            <img
              src={attackerHero.portrait}
              alt={attackerHero.name}
              style={{
                width: isMobile ? 30 : 38,
                height: isMobile ? 30 : 38,
                borderRadius: 5,
                border: '2px solid #3b82f6',
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
          )}
          <div style={{ minWidth: 0 }}>
            <div
              className="font-heading"
              style={{
                fontSize: isMobile ? 13 : 17,
                color: '#93c5fd',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: isMobile ? 96 : undefined,
              }}
            >
              {attackerHero?.name ?? 'Attacker'}
            </div>
            <div style={{ fontSize: isMobile ? 11 : 14, color: '#cbd5e1', whiteSpace: 'nowrap' }}>
              MP {attackerHero?.mana ?? 0}/{attackerHero?.maxMana ?? 0}
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center', minWidth: 0, flex: '1 1 auto', padding: '0 6px' }}>
          <div
            className="font-display"
            style={{
              fontSize: isMobile ? 14 : 20,
              color: '#fde047',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {combat.context.isSiege
              ? isMobile
                ? `Siege · R${combat.round}`
                : `Castle Siege — Round ${combat.round}`
              : isMobile
                ? `Round ${combat.round}`
                : `Battle — Round ${combat.round}`}
          </div>
          {combat.selectedSpell ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: isMobile ? 11 : 14, color: '#facc15' }}>
              <span>
                {SPELLS[combat.selectedSpell].name}
                {combat.selectedSpell === 'teleport' && !combat.teleportSourceStackId
                  ? ' — Tap ally'
                  : isMobile
                    ? ' — Tap hex'
                    : ' — Click target hex (Esc to cancel)'}
              </span>
              <button
                className="hmm-btn hmm-btn-danger hmm-btn-sm"
                style={{ padding: '1px 7px', fontSize: 11 }}
                onClick={() => onUpdateCombat({ ...combat, selectedSpell: null, teleportSourceStackId: null })}
              >
                Cancel
              </button>
            </div>
          ) : isTacticsPhase ? (
            <div style={{ fontSize: isMobile ? 11 : 14, color: '#93c5fd', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {isMobile ? 'Tactics — Tap to arrange' : 'Tactics Phase — Click stacks to reposition your formation'}
            </div>
          ) : (
            <div
              style={{
                fontSize: isMobile ? 11 : 14,
                color: autoPlay ? '#fde047' : isHumanTurn ? '#86efac' : '#fca5a5',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {combat.finished
                ? 'Battle Concluded'
                : autoPlay
                  ? 'Auto-Play Active'
                  : isHumanTurn && activeUnit
                    ? `${activeStack!.count} ${activeUnit.plural}`
                    : `Enemy Acting...`}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 5 : 10, flexShrink: 0 }}>
          <DelayedTooltip content="Royal Codex & Bestiary (?)">
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Royal Codex"
              style={isMobile ? { padding: '5px 8px' } : { width: 88 }}
              onClick={onOpenCodex}
            >
              {isMobile ? <BookOpen size={15} /> : 'Codex'}
            </button>
          </DelayedTooltip>
          {meleeActions && (
            <button
              className="hmm-btn hmm-btn-sm"
              aria-label="Back to Melee Setup"
              style={isMobile ? { padding: '5px 8px' } : { width: 88 }}
              onClick={meleeActions.onConfigure}
            >
              {isMobile ? <ChevronLeft size={15} /> : 'Back'}
            </button>
          )}
          {!isMobile && (
            <div style={{ textAlign: 'right' }}>
              <div className="font-heading" style={{ fontSize: 17, color: '#fca5a5', fontWeight: 700 }}>
                {combat.context.defenderName}
              </div>
              <div style={{ fontSize: 14, color: '#cbd5e1' }}>
                {defenderHero ? `Mana: ${defenderHero.mana}/${defenderHero.maxMana}` : ''}
                {defenderHero && combat.siege ? ' · ' : ''}
                {combat.siege
                  ? `Fort Lv.${combat.siege.fortLevel} · ${combat.siege.arrowTowers} Tower(s)`
                  : !defenderHero
                    ? 'Defending Force'
                    : ''}
              </div>
            </div>
          )}
          {combat.context.defenderPortrait && (
            <img
              src={combat.context.defenderPortrait}
              alt={combat.context.defenderName}
              style={{
                width: isMobile ? 30 : 38,
                height: isMobile ? 30 : 38,
                borderRadius: 5,
                border: '2px solid #ef4444',
                objectFit: 'cover',
              }}
            />
          )}
        </div>
      </div>

      {/* Center 11×9 Hex Canvas */}
      <div
        ref={wrapRef}
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          height: '100%',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: 'none',
            cursor: combat.selectedSpell
              ? 'crosshair'
              : hoverApproachHex
                ? 'none'
                : 'pointer',
          }}
          onMouseMove={(e) => {
            if (Date.now() - lastTouchEndRef.current < 500 || touchTarget) return;
            lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
            setCanvasHoverTooltip((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
            const canvas = canvasRef.current;
            if (canvas) {
              const rect = canvas.getBoundingClientRect();
              mouseCanvasPosRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            }
            const hex = pixelToHex(e.clientX, e.clientY);
            setHoverHex(hex);
            setHoverApproachHex(pickApproachHexForMouse(e.clientX, e.clientY, hex));
          }}
          onMouseLeave={() => {
            if (touchTarget) return;
            mouseCanvasPosRef.current = null;
            setHoverHex(null);
            setHoverApproachHex(null);
            setCanvasHoverTooltip(null);
          }}
          onMouseDown={() => setCanvasHoverTooltip(null)}
          onClick={handleCanvasClick}
          onTouchStart={handleCanvasTouchStart}
          onTouchMove={handleCanvasTouchMove}
          onTouchEnd={handleCanvasTouchEnd}
          onTouchCancel={handleCanvasTouchEnd}
        />

        {/* PRE-BATTLE TACTICS PHASE BAR */}
        {isTacticsPhase && (
          <div
            className="hmm-panel"
            style={{
              position: 'absolute',
              top: isMobile ? 6 : 12,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: isMobile ? '5px 10px' : '8px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: isMobile ? 8 : 14,
              maxWidth: 'calc(100vw - 16px)',
              background: 'rgba(18, 12, 8, 0.94)',
              zIndex: 10,
            }}
          >
            <span className="font-heading" style={{ fontSize: isMobile ? 12 : 15, color: '#fde047' }}>
              {tacticsSelectedId ? 'Tap highlighted hex to move/swap' : 'Position Your Army'}
            </span>
            <button
              className="hmm-btn hmm-btn-gold hmm-btn-sm"
              style={{ width: isMobile ? 'auto' : 148, padding: isMobile ? '5px 12px' : undefined, fontSize: isMobile ? 13 : 15, flexShrink: 0 }}
              onClick={handleBeginBattleFromTactics}
            >
              Begin Battle
            </button>
          </div>
        )}

        {/* LIVE DAMAGE & RETALIATION PREVIEW BANNER (Top of Battlefield — flattened in mobile landscape!) */}
        {hoverPreview && (
          <div
            className="hmm-panel"
            style={{
              position: 'absolute',
              top: isLandscapeMobile ? 4 : isMobile ? 6 : 10,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: isLandscapeMobile ? '3px 9px' : isMobile ? '6px 10px' : '7px 14px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: isLandscapeMobile ? 'nowrap' : isMobile ? 'wrap' : 'nowrap',
              justifyContent: 'center',
              gap: isLandscapeMobile ? 8 : isMobile ? 8 : 14,
              maxWidth: 'calc(100% - 12px)',
              pointerEvents: touchTarget ? 'auto' : 'none',
              background: 'rgba(18, 12, 8, 0.95)',
              zIndex: 12,
            }}
          >
            {isLandscapeMobile ? (
              <>
                <span className="font-heading" style={{ color: '#fde047', fontSize: 11.5, whiteSpace: 'nowrap' }}>
                  {hoverPreview.preview.isRanged ? '🏹' : '⚔️'} {UNITS[hoverPreview.target.unitId].plural}
                </span>
                <span style={{ fontSize: 11.5, color: '#f8fafc', whiteSpace: 'nowrap' }}>
                  Dmg <strong>{hoverPreview.preview.minDmg}–{hoverPreview.preview.maxDmg}</strong> · Kills{' '}
                  <strong style={{ color: '#86efac' }}>
                    {hoverPreview.preview.minKills}–{hoverPreview.preview.maxKills}
                  </strong>
                </span>
                <span
                  style={{
                    borderLeft: '1px solid #6b4e22',
                    paddingLeft: 8,
                    fontSize: 11,
                    whiteSpace: 'nowrap',
                    color: hoverPreview.preview.willRetaliate ? '#fca5a5' : '#4ade80',
                  }}
                >
                  {hoverPreview.preview.willRetaliate
                    ? `⚠️ Retal ${hoverPreview.preview.retMinDmg}–${hoverPreview.preview.retMaxDmg} (${hoverPreview.preview.retMinKills}–${hoverPreview.preview.retMaxKills})`
                    : '✓ No Retal'}
                </span>
              </>
            ) : (
              <>
                <div>
                  <span className="font-heading" style={{ color: '#fde047', fontSize: isMobile ? 12 : 13 }}>
                    {hoverPreview.preview.isRanged ? '🏹 Shoot' : '⚔️ Strike'}{' '}
                    {UNITS[hoverPreview.target.unitId].plural}
                  </span>
                  {hoverPreview.preview.rangePenalty && (
                    <span style={{ fontSize: 11, color: '#fb923c', marginLeft: 5 }}>(Range Penalty)</span>
                  )}
                  <div style={{ fontSize: isMobile ? 12 : 13, color: '#f8fafc' }}>
                    Dmg <strong>{hoverPreview.preview.minDmg}–{hoverPreview.preview.maxDmg}</strong> • Kills{' '}
                    <strong style={{ color: '#86efac' }}>
                      {hoverPreview.preview.minKills}–{hoverPreview.preview.maxKills}
                    </strong>
                  </div>
                </div>
                <div
                  style={{
                    borderLeft: '1px solid #6b4e22',
                    paddingLeft: isMobile ? 8 : 12,
                    fontSize: 12,
                    color: hoverPreview.preview.willRetaliate ? '#fca5a5' : '#4ade80',
                  }}
                >
                  {hoverPreview.preview.willRetaliate ? (
                    <>
                      ⚠️ <strong>Retaliates!</strong>
                      <div>
                        {hoverPreview.preview.retMinDmg}–{hoverPreview.preview.retMaxDmg} dmg (
                        {hoverPreview.preview.retMinKills}–{hoverPreview.preview.retMaxKills} lost)
                      </div>
                    </>
                  ) : (
                    <strong>✓ No Retaliation</strong>
                  )}
                </div>
              </>
            )}
            {touchTarget && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                <button
                  className="hmm-btn hmm-btn-danger hmm-btn-sm"
                  style={{
                    padding: isLandscapeMobile ? '3px 9px' : '5px 12px',
                    fontSize: isLandscapeMobile ? 12 : 13,
                  }}
                  onClick={executeTouchTargetAttack}
                >
                  {hoverPreview.preview.isRanged ? 'Shoot' : 'Attack'}
                </button>
                <button
                  className="hmm-btn hmm-btn-sm"
                  aria-label="Cancel target"
                  style={{ padding: isLandscapeMobile ? '3px 6px' : '5px 8px' }}
                  onClick={clearTouchTarget}
                >
                  <X size={isLandscapeMobile ? 13 : 14} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* MOBILE BOTTOM-ANCHORED UNIT INSPECT BAR (never clashes with top Attack Confirmation!) */}
        {(isMobile || isCoarsePointer) &&
          (() => {
            const inspectId = canvasHoverTooltip?.stackId ?? touchTarget?.stackId ?? null;
            if (!inspectId) return null;
            const st = combat.stacks.find((s) => s.id === inspectId && s.count > 0);
            if (!st) return null;
            const u = UNITS[st.unitId];
            const effects: string[] = [];
            if (st.isDefending) effects.push('Defending');
            if (st.hasteRounds > 0) effects.push(`Haste(${st.hasteRounds})`);
            if (st.slowRounds > 0) effects.push(`Slow(${st.slowRounds})`);
            if (st.blessRounds > 0) effects.push(`Bless(${st.blessRounds})`);
            if (st.curseRounds > 0) effects.push(`Curse(${st.curseRounds})`);
            if (st.shieldRounds > 0) effects.push(`Shield(${st.shieldRounds})`);
            if (st.blindRounds > 0) effects.push(`Blind(${st.blindRounds})`);
            const traitNames = u.traits.map((t) => TRAIT_LABELS[t].name);

            return (
              <div
                className="hmm-panel"
                style={{
                  position: 'absolute',
                  bottom: isLandscapeMobile ? 4 : 6,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  maxWidth: 'calc(100% - 12px)',
                  padding: isLandscapeMobile ? '3px 10px' : '5px 10px',
                  background: 'rgba(18, 12, 8, 0.94)',
                  zIndex: 11,
                  pointerEvents: canvasHoverTooltip && !touchTarget ? 'auto' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: isLandscapeMobile ? 8 : 9,
                }}
              >
                <img
                  src={u.sprite}
                  alt={u.name}
                  style={{
                    width: isLandscapeMobile ? 22 : 28,
                    height: isLandscapeMobile ? 22 : 28,
                    objectFit: 'contain',
                    flexShrink: 0,
                  }}
                />
                {isLandscapeMobile ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11.5,
                      color: '#f5ead6',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    <strong className="font-heading" style={{ color: '#fde047' }}>
                      {st.count} {st.count === 1 ? u.name : u.plural}
                    </strong>
                    <span style={{ color: '#fde68a' }}>
                      HP {st.currentHp}/{st.maxHp}
                    </span>
                    <span>
                      Atk {u.attack} · Def {u.defense} · Dmg {u.minDmg}–{u.maxDmg} · Spd {u.speed}
                      {u.shots > 0 ? ` · Shots ${st.shotsLeft}/${u.shots}` : ''}
                    </span>
                    {traitNames.length > 0 && (
                      <span style={{ color: '#93c5fd' }}>{traitNames.join(', ')}</span>
                    )}
                    {effects.length > 0 && (
                      <span style={{ color: '#c4b5fd' }}>{effects.join(' · ')}</span>
                    )}
                  </div>
                ) : (
                  <div style={{ minWidth: 0, flex: '1 1 auto', lineHeight: 1.28 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong className="font-heading" style={{ color: '#fde047', fontSize: 12.5 }}>
                        {st.count} {st.count === 1 ? u.name : u.plural} (T{u.tier})
                      </strong>
                      <span style={{ color: '#fde68a', fontSize: 11.5 }}>
                        HP <strong>{st.currentHp}/{st.maxHp}</strong>
                        {u.shots > 0 ? ` · Shots ${st.shotsLeft}/${u.shots}` : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#f5ead6' }}>
                      Atk {u.attack} · Def {u.defense} · Dmg {u.minDmg}–{u.maxDmg} · Spd {u.speed}
                    </div>
                    {(traitNames.length > 0 || effects.length > 0) && (
                      <div style={{ fontSize: 11, color: '#93c5fd', marginTop: 1 }}>
                        {traitNames.join(' · ')}
                        {traitNames.length > 0 && effects.length > 0 ? ' · ' : ''}
                        {effects.length > 0 && <span style={{ color: '#c4b5fd' }}>{effects.join(' · ')}</span>}
                      </div>
                    )}
                  </div>
                )}
                {canvasHoverTooltip && !touchTarget && (
                  <button
                    className="hmm-btn hmm-btn-sm"
                    aria-label="Close unit info"
                    style={{ padding: '2px 6px', flexShrink: 0 }}
                    onClick={() => setCanvasHoverTooltip(null)}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })()}
      </div>

      {/* Mobile Landscape Right-Side Action Sidebar (stacked vertically beside battlefield!) */}
      {isLandscapeMobile && (
        <div className="combat-landscape-sidebar" role="toolbar" aria-label="Battle actions">
          <button
            className="hmm-btn hmm-btn-gold hmm-btn-sm"
            disabled={!humanCanCast || isAnimating}
            onClick={() => setShowSpellbook(true)}
          >
            Spells
          </button>
          <button
            className="hmm-btn hmm-btn-sm"
            disabled={!isHumanTurn || isAnimating || Boolean(activeStack?.hasWaited)}
            onClick={() => {
              const c: CombatState = cloneCombatState(combat);
              if (performWait(gameState, c)) commitAnimatedTransition(combat, c);
            }}
          >
            Wait
          </button>
          <button
            className="hmm-btn hmm-btn-sm"
            disabled={!isHumanTurn || isAnimating}
            onClick={() => {
              const c: CombatState = cloneCombatState(combat);
              if (performDefend(gameState, c)) commitAnimatedTransition(combat, c);
            }}
          >
            Defend
          </button>
          <button
            className={`hmm-btn ${autoPlay ? 'hmm-btn-gold' : 'hmm-btn-green'} hmm-btn-sm`}
            disabled={combat.finished}
            onClick={handleToggleAutoPlay}
          >
            {autoPlay ? 'Stop' : 'Auto'}
          </button>
          <button
            className="hmm-btn hmm-btn-green hmm-btn-sm"
            disabled={combat.finished}
            onClick={handleAutoFinish}
          >
            Finish
          </button>
          {!meleeActions && (
            <>
              <button
                className="hmm-btn hmm-btn-danger hmm-btn-sm"
                disabled={!canRetreat}
                onClick={() => setConfirmFlee('retreat')}
              >
                Retreat
              </button>
              <button
                className="hmm-btn hmm-btn-sm"
                disabled={!canSurrender}
                onClick={() => setConfirmFlee('surrender')}
              >
                Surrender
              </button>
            </>
          )}
        </div>
      )}

      {/* Bottom Footer: Action Controls (desktop + mobile portrait) + Initiative Ribbon */}
      <div className="combat-footer">
        {!isLandscapeMobile && (
        <div className="combat-controls-group">
          {isMobile ? (
            <div className="combat-mobile-actions">
              <div className="combat-mobile-actions-row combat-mobile-actions-row-top">
                <button
                  className="hmm-btn hmm-btn-gold hmm-btn-sm"
                  disabled={!humanCanCast || isAnimating}
                  onClick={() => setShowSpellbook(true)}
                >
                  Spells
                </button>
                <button
                  className="hmm-btn hmm-btn-sm"
                  disabled={!isHumanTurn || isAnimating || Boolean(activeStack?.hasWaited)}
                  onClick={() => {
                    const c: CombatState = cloneCombatState(combat);
                    if (performWait(gameState, c)) commitAnimatedTransition(combat, c);
                  }}
                >
                  Wait
                </button>
                <button
                  className="hmm-btn hmm-btn-sm"
                  disabled={!isHumanTurn || isAnimating}
                  onClick={() => {
                    const c: CombatState = cloneCombatState(combat);
                    if (performDefend(gameState, c)) commitAnimatedTransition(combat, c);
                  }}
                >
                  Defend
                </button>
              </div>
              <div
                className="combat-mobile-actions-row"
                style={{
                  gridTemplateColumns: meleeActions ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                }}
              >
                <button
                  className={`hmm-btn ${autoPlay ? 'hmm-btn-gold' : 'hmm-btn-green'} hmm-btn-sm`}
                  disabled={combat.finished}
                  onClick={handleToggleAutoPlay}
                >
                  {autoPlay ? 'Stop' : 'Auto'}
                </button>
                <button
                  className="hmm-btn hmm-btn-green hmm-btn-sm"
                  disabled={combat.finished}
                  onClick={handleAutoFinish}
                >
                  Finish
                </button>
                {!meleeActions && (
                  <>
                    <button
                      className="hmm-btn hmm-btn-danger hmm-btn-sm"
                      disabled={!canRetreat}
                      onClick={() => setConfirmFlee('retreat')}
                    >
                      Retreat
                    </button>
                    <button
                      className="hmm-btn hmm-btn-sm"
                      disabled={!canSurrender}
                      onClick={() => setConfirmFlee('surrender')}
                    >
                      Surrender
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                <DelayedTooltip content="Wait until the end of the round (W)">
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: '100%' }}
                    disabled={!isHumanTurn || isAnimating || Boolean(activeStack?.hasWaited)}
                    onClick={() => {
                      const c: CombatState = cloneCombatState(combat);
                      if (performWait(gameState, c)) commitAnimatedTransition(combat, c);
                    }}
                  >
                    Wait
                  </button>
                </DelayedTooltip>
                <DelayedTooltip content="Brace for impact: +35% Defense this round (D)">
                  <button
                    className="hmm-btn hmm-btn-sm"
                    style={{ width: '100%' }}
                    disabled={!isHumanTurn || isAnimating}
                    onClick={() => {
                      const c: CombatState = cloneCombatState(combat);
                      if (performDefend(gameState, c)) commitAnimatedTransition(combat, c);
                    }}
                  >
                    Defend
                  </button>
                </DelayedTooltip>
                <DelayedTooltip content="Open Hero Spellbook (S)">
                  <button
                    className="hmm-btn hmm-btn-gold hmm-btn-sm"
                    style={{ width: '100%' }}
                    disabled={!humanCanCast || isAnimating}
                    onClick={() => setShowSpellbook(true)}
                  >
                    Spells
                  </button>
                </DelayedTooltip>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <DelayedTooltip
                  content={
                    autoPlay
                      ? 'Resume manual control of your troops (A / Esc)'
                      : 'Watch the AI command your army live with full animations (A)'
                  }
                >
                  <button
                    className={`hmm-btn ${autoPlay ? 'hmm-btn-gold' : 'hmm-btn-green'} hmm-btn-sm`}
                    style={{ width: '100%' }}
                    disabled={combat.finished}
                    onClick={handleToggleAutoPlay}
                  >
                    {autoPlay ? 'Stop Auto' : 'Auto-Play'}
                  </button>
                </DelayedTooltip>
                <DelayedTooltip content="Instantly resolve the rest of the battle without animations">
                  <button
                    className="hmm-btn hmm-btn-green hmm-btn-sm"
                    style={{ width: '100%' }}
                    disabled={combat.finished}
                    onClick={handleAutoFinish}
                  >
                    Auto-Finish
                  </button>
                </DelayedTooltip>
              </div>
              {!meleeActions && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <DelayedTooltip content="Flee battle: saves your Hero, XP, skills & artifacts to your Tavern (forfeits remaining troops).">
                    <button
                      className="hmm-btn hmm-btn-danger hmm-btn-sm"
                      style={{ width: '100%' }}
                      disabled={!canRetreat}
                      onClick={() => setConfirmFlee('retreat')}
                    >
                      Retreat
                    </button>
                  </DelayedTooltip>
                  <DelayedTooltip
                    content={
                      canSurrender
                        ? `Pay ${surrenderCost.toLocaleString()} Gold ransom to withdraw safely with your surviving army.`
                        : `Requires enemy Hero/Town and ${surrenderCost.toLocaleString()} Gold.`
                    }
                  >
                    <button
                      className="hmm-btn hmm-btn-sm"
                      style={{ width: '100%' }}
                      disabled={!canSurrender}
                      onClick={() => setConfirmFlee('surrender')}
                    >
                      Surrender
                    </button>
                  </DelayedTooltip>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Initiative Order Ribbon */}
        <div style={{ minWidth: 0 }}>
          {!isMobile && (
            <div className="font-heading" style={{ fontSize: 11, color: '#c2b08e', marginBottom: 2 }}>
              TURN ORDER (ROUND {combat.round})
            </div>
          )}
          <div className="initiative-ribbon">
            {combat.turnOrder.map((id) => {
              const st = combat.stacks.find((s) => s.id === id);
              if (!st || st.count <= 0) return null;
              const u = UNITS[st.unitId];
              return (
                <DelayedTooltip
                  key={id}
                  content={renderCombatStackTooltip(st)}
                >
                  <div className={`init-card ${st.side} ${id === combat.activeStackId ? 'active' : ''}`}>
                    <img
                      src={u.sprite}
                      alt={u.name}
                      style={{ width: isMobile ? 32 : 42, height: isMobile ? 32 : 42, objectFit: 'contain' }}
                    />
                    <span className="army-count-badge">{st.count}</span>
                  </div>
                </DelayedTooltip>
              );
            })}
          </div>
        </div>
      </div>

      {/* Delayed Hover Tooltip for Units Directly on the Battlefield (Desktop mouse only; mobile uses bottom strip) */}
      {!isMobile && !isCoarsePointer && canvasHoverTooltip &&
        (() => {
          const st = combat.stacks.find((s) => s.id === canvasHoverTooltip.stackId && s.count > 0);
          if (!st) return null;
          const left = Math.min(window.innerWidth - 340, Math.max(12, canvasHoverTooltip.x + 18));
          const top =
            canvasHoverTooltip.y > window.innerHeight - 200
              ? Math.max(12, canvasHoverTooltip.y - 170)
              : canvasHoverTooltip.y + 18;
          return createPortal(
            <div
              className="hmm-panel"
              style={{
                position: 'fixed',
                left,
                top,
                maxWidth: 330,
                padding: '10px 14px',
                zIndex: 9999,
                pointerEvents: 'none',
                fontSize: 15,
                lineHeight: 1.4,
                color: '#f8edd6',
                background: 'rgba(20, 13, 8, 0.96)',
              }}
            >
              {renderCombatStackTooltip(st)}
            </div>,
            document.body
          );
        })()}

      {/* Combat Spellbook Modal */}
      {showSpellbook && humanHero && (
        <SpellbookModal
          hero={humanHero}
          mode="combat"
          onSelectCombatSpell={(sid: SpellId) => {
            onUpdateCombat({ ...combat, selectedSpell: sid, teleportSourceStackId: null });
          }}
          onClose={() => setShowSpellbook(false)}
        />
      )}

      {/* Retreat / Surrender Confirmation Modal */}
      {confirmFlee && (
        <div className="modal-backdrop" onClick={() => setConfirmFlee(null)}>
          <div
            className="hmm-parchment"
            style={{ width: 'min(440px, 92vw)', padding: 22, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display" style={{ margin: '0 0 10px', fontSize: 24, color: '#7c2d12' }}>
              {confirmFlee === 'surrender' ? 'Surrender with Ransom?' : 'Retreat from Battle?'}
            </h3>
            <p style={{ fontSize: 16, lineHeight: 1.45, margin: '0 0 18px' }}>
              {confirmFlee === 'surrender'
                ? `Pay ${surrenderCost.toLocaleString()} Gold to ${combat.context.defenderName} so ${humanHero?.name} withdraws safely with all surviving troops and artifacts?`
                : `${humanHero?.name} will flee safely to your Tavern with all XP, skills, and artifacts intact, forfeiting any remaining troops on the field.`}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button className="hmm-btn" style={{ width: 120 }} onClick={() => setConfirmFlee(null)}>
                Cancel
              </button>
              <button
                className="hmm-btn hmm-btn-danger"
                style={{ width: 150 }}
                onClick={() => {
                  const cloned: CombatState = cloneCombatState(combat);
                  if (performRetreatOrSurrender(gameState, cloned, humanSide, confirmFlee === 'surrender')) {
                    setConfirmFlee(null);
                    onUpdateCombat(cloned);
                  }
                }}
              >
                {confirmFlee === 'surrender' ? `Pay ${surrenderCost}g` : 'Retreat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Battle Summary & Replay Manually Modal */}
      {combat.finished && combat.result && (
        <div className="modal-backdrop">
          <div className="hmm-parchment" style={{ width: 'min(520px, 94vw)', padding: 22, textAlign: 'center' }}>
            <h2
              className="font-display"
              style={{
                margin: '0 0 8px',
                fontSize: 26,
                color: combat.result.winner === humanSide ? '#6b3e0d' : '#991b1b',
              }}
            >
              {combat.result.fledSide === humanSide
                ? combat.result.surrenderGoldPaid
                  ? '🏳️ Surrendered'
                  : '🏃 Retreated Safely'
                : combat.result.winner === humanSide
                  ? '🏆 Victory!'
                  : '💀 Defeat'}
            </h2>
            <div style={{ fontSize: 15, marginBottom: 12 }}>
              {combat.result.fledSide === humanSide
                ? combat.result.surrenderGoldPaid
                  ? `Paid ${combat.result.surrenderGoldPaid.toLocaleString()} Gold ransom — hero & surviving troops withdrew safely.`
                  : 'Hero escaped to your Tavern with all skills & artifacts intact.'
                : combat.result.wasAutoResolved
                  ? 'Quick Combat Result'
                  : `Decided in ${combat.round} Rounds`}
              {combat.result.xpGained > 0 && (
                <div style={{ fontWeight: 700, color: '#166534', marginTop: 4 }}>
                  ⭐ +{combat.result.xpGained.toLocaleString()} Experience Gained!
                </div>
              )}
              {combat.result.skeletonsRaised > 0 && (
                <div style={{ fontWeight: 700, color: '#4c1d95', marginTop: 2 }}>
                  ☠️ Necromancy Raised +{combat.result.skeletonsRaised} Skeletons!
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, textAlign: 'left', marginBottom: 16 }}>
              <div style={{ background: 'rgba(30,20,10,0.1)', padding: 8, borderRadius: 6 }}>
                <div className="font-heading" style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Attacker Casualties
                </div>
                {combat.result.attackerLosses.length === 0 ? (
                  <div style={{ fontSize: 13, color: '#166534' }}>None! Flawless!</div>
                ) : (
                  combat.result.attackerLosses.map((l, i) => (
                    <div key={i} style={{ fontSize: 13 }}>
                      • {l.lost} {UNITS[l.unitId].plural}
                    </div>
                  ))
                )}
              </div>
              <div style={{ background: 'rgba(30,20,10,0.1)', padding: 8, borderRadius: 6 }}>
                <div className="font-heading" style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Defender Casualties
                </div>
                {combat.result.defenderLosses.length === 0 ? (
                  <div style={{ fontSize: 13 }}>None</div>
                ) : (
                  combat.result.defenderLosses.map((l, i) => (
                    <div key={i} style={{ fontSize: 13 }}>
                      • {l.lost} {UNITS[l.unitId].plural}
                    </div>
                  ))
                )}
              </div>
            </div>

            {!meleeActions && combat.result.lootedArtifacts && combat.result.lootedArtifacts.length > 0 && (
              <div
                style={{
                  background:
                    combat.result.winner === humanSide
                      ? 'rgba(146, 98, 22, 0.14)'
                      : 'rgba(153, 27, 27, 0.12)',
                  border:
                    combat.result.winner === humanSide
                      ? '1px solid rgba(146, 98, 22, 0.4)'
                      : '1px solid rgba(153, 27, 27, 0.35)',
                  padding: '9px 11px',
                  borderRadius: 6,
                  textAlign: 'left',
                  marginBottom: 16,
                }}
              >
                <div
                  className="font-heading"
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    marginBottom: 6,
                    color: combat.result.winner === humanSide ? '#6b3e0d' : '#991b1b',
                  }}
                >
                  {combat.result.winner === humanSide
                    ? `Artifacts Captured (${combat.result.lootedArtifacts.length})`
                    : `Artifacts Lost to Enemy (${combat.result.lootedArtifacts.length})`}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {combat.result.lootedArtifacts.map((artId, idx) => {
                    const art = ARTIFACTS[artId];
                    if (!art) return null;
                    return (
                      <DelayedTooltip
                        key={`${artId}-${idx}`}
                        content={
                          <div>
                            <div className="font-heading" style={{ color: '#fde047', fontWeight: 700 }}>
                              {art.name}
                            </div>
                            <div style={{ fontSize: 13, color: '#cbd5e1', textTransform: 'capitalize' }}>
                              {art.rarity} · {art.slot}
                            </div>
                            <div style={{ marginTop: 4 }}>{art.description}</div>
                          </div>
                        }
                      >
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 8px',
                            borderRadius: 5,
                            background: 'rgba(30, 20, 10, 0.1)',
                            border: '1px solid rgba(107, 62, 13, 0.3)',
                            fontSize: 13,
                          }}
                        >
                          <img
                            src={art.sprite}
                            alt={art.name}
                            style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }}
                          />
                          <span>
                            <strong>{art.name}</strong>{' '}
                            <span style={{ opacity: 0.8 }}>({art.description})</span>
                          </span>
                        </div>
                      </DelayedTooltip>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              {meleeActions ? (
                <>
                  <button
                    className="hmm-btn hmm-btn-gold"
                    style={{ width: 136 }}
                    onClick={meleeActions.onRematch}
                  >
                    Rematch
                  </button>
                  <button
                    className="hmm-btn"
                    style={{ width: 136 }}
                    onClick={meleeActions.onConfigure}
                  >
                    Configure
                  </button>
                  <button
                    className="hmm-btn"
                    style={{ width: 136 }}
                    onClick={meleeActions.onMainMenu}
                  >
                    Main Menu
                  </button>
                </>
              ) : (
                <>
                  {combat.result.canReplayManually && combat.preBattleGameStateJson && onReplayManually && (
                    <button
                      className="hmm-btn"
                      onClick={() => onReplayManually(combat.preBattleGameStateJson!, combat.context)}
                    >
                      Replay Manually
                    </button>
                  )}
                  <button className="hmm-btn hmm-btn-gold" onClick={() => onFinishCombat(combat)}>
                    Continue
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
