import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Crown, Footprints, Home, Hourglass, Map as MapIcon, Save, Users } from 'lucide-react';
import { FACTIONS } from '../engine/data/factions';
import { UNITS } from '../engine/data/units';
import { getHeroEffectiveStats, getPlayerDailyIncome, RESOURCE_META, RESOURCE_TYPES } from '../engine/helpers';
import { getDisplayMovement } from '../engine/pathfinding';
import { getTownBuildDotStatus, isTownMaxedOut } from '../engine/town';
import { GameState } from '../engine/types';
import { DelayedTooltip, UnitTooltipContent } from './DelayedTooltip';
import { MusicControl } from './MusicControl';
import { PerfControl } from './PerfControl';
import { useMobileLayout } from './useMobile';

interface SidebarHUDProps {
  state: GameState;
  cameraView: { cx: number; cy: number; tilesW: number; tilesH: number };
  onJumpCamera: (x: number, y: number) => void;
  onSelectHero: (heroId: string) => void;
  onOpenTown: (townId: string) => void;
  onOpenHeroModal: () => void;
  onOpenExchange?: (otherHeroId: string) => void;
  adjacentAllyHero?: { id: string; name: string } | null;
  onEndTurn: () => void;
  onMovePlanned: () => void;
  hasPlannedPath: boolean;
  isAITurn: boolean;
}

export const ResourceTopBar: React.FC<{
  state: GameState;
  onOpenSaveLoad: () => void;
  onOpenKingdomOverview: () => void;
  onOpenCodex: () => void;
  onReturnToTitle: () => void;
}> = ({ state, onOpenSaveLoad, onOpenKingdomOverview, onOpenCodex, onReturnToTitle }) => {
  const { isMobile, viewportW } = useMobileLayout();
  const compactActions = isMobile || viewportW < 1080;
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const income = getPlayerDailyIncome(state, human.id);

  return (
    <div className="resource-topbar">
      <div className="topbar-resources">
        {RESOURCE_TYPES.map((rt) => {
          const m = RESOURCE_META[rt];
          const inc = income[rt];
          return (
            <DelayedTooltip key={rt} content={`${m.label}: ${human.resources[rt].toLocaleString()} (+${inc}/day)`}>
              <div className="resource-pill">
                <img
                  src={m.sprite}
                  alt={m.label}
                  className="resource-pill-icon"
                />
                <span style={{ color: '#fef3c7' }}>{human.resources[rt].toLocaleString()}</span>
                {inc > 0 && <span className="resource-delta">+{inc}</span>}
              </div>
            </DelayedTooltip>
          );
        })}
      </div>

      <div className="topbar-actions">
        <DelayedTooltip
          content={
            <div>
              <div className="font-heading" style={{ color: '#fde047', fontWeight: 700 }}>
                Month {state.month} · Week {state.week} · Day {state.day}
              </div>
              {state.weekFlavor && <div style={{ marginTop: 4 }}>{state.weekFlavor}</div>}
            </div>
          }
        >
          <div className="font-heading topbar-date">
            <span className="topbar-date-full">
              Month {state.month} · Week {state.week} · Day {state.day}
            </span>
            <span className="topbar-date-compact">
              M{state.month}·W{state.week}·D{state.day}
            </span>
          </div>
        </DelayedTooltip>
        <MusicControl />
        <PerfControl />
        <DelayedTooltip content="Save or Load Game">
          <button
            className={`hmm-btn hmm-btn-sm ${compactActions ? 'topbar-icon-btn' : 'topbar-action-btn'}`}
            aria-label="Save / Load Game"
            onClick={onOpenSaveLoad}
          >
            {compactActions ? <Save size={17} /> : 'Save / Load'}
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Realm Overview — All Cities & Heroes (R)">
          <button
            className={`hmm-btn hmm-btn-sm ${compactActions ? 'topbar-icon-btn' : 'topbar-action-btn'}`}
            aria-label="Realm Overview"
            onClick={onOpenKingdomOverview}
          >
            {compactActions ? <Crown size={17} /> : 'Realm'}
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Royal Codex & Bestiary (?)">
          <button
            className={`hmm-btn hmm-btn-sm ${compactActions ? 'topbar-icon-btn' : 'topbar-action-btn'}`}
            aria-label="Royal Codex"
            onClick={onOpenCodex}
          >
            {compactActions ? <BookOpen size={17} /> : 'Codex'}
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Return to Title Screen">
          <button
            className="hmm-btn hmm-btn-sm topbar-icon-btn"
            aria-label="Return to Title Screen"
            onClick={onReturnToTitle}
          >
            <Home size={17} />
          </button>
        </DelayedTooltip>
      </div>
    </div>
  );
};

export const SidebarHUD: React.FC<SidebarHUDProps> = ({
  state,
  cameraView,
  onJumpCamera,
  onSelectHero,
  onOpenTown,
  onOpenHeroModal,
  onOpenExchange,
  adjacentAllyHero,
  onEndTurn,
  onMovePlanned,
  hasPlannedPath,
  isAITurn,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const minimapBaseCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const { isMobile, viewportW, viewportH } = useMobileLayout();
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [pinnedMinimap, setPinnedMinimap] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hmm_mobile_pinned_minimap') === '1';
    } catch {
      return false;
    }
  });
  const [pinMenuOpen, setPinMenuOpen] = useState(false);

  const mapBtnHoldTimerRef = useRef<number | null>(null);
  const mapBtnLongPressedRef = useRef(false);
  const desktopDragPointerRef = useRef<number | null>(null);
  const popupDragRef = useRef<{ pointerId: number; startX: number; startY: number; dragged: boolean } | null>(null);
  const pinnedHoldTimerRef = useRef<number | null>(null);
  const pinnedDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dragged: boolean;
    longPressed: boolean;
  } | null>(null);

  const canPinMinimap = isMobile && viewportW >= viewportH * 1.5;
  const showPinnedMinimap = canPinMinimap && pinnedMinimap;

  const setPinnedPreference = (next: boolean) => {
    setPinnedMinimap(next);
    try {
      localStorage.setItem('hmm_mobile_pinned_minimap', next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  };

  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const myHeroes = state.heroes.filter((h) => h.ownerId === human.id);
  const myTowns = state.towns.filter((t) => t.ownerId === human.id);
  const selectedHero = myHeroes.find((h) => h.id === state.selectedHeroId) ?? myHeroes[0] ?? null;
  const eff = selectedHero ? getHeroEffectiveStats(selectedHero) : null;
  const townBuildDots = myTowns.map((t) => ({ town: t, dot: getTownBuildDotStatus(state, t) }));
  // Combined build indicator across all owned towns: green if at least one can build, else red if any non-maxed town is blocked, else none
  const combinedTownBuildDot: 'green' | 'red' | null = townBuildDots.some((x) => x.dot === 'green')
    ? 'green'
    : townBuildDots.some((x) => x.dot === 'red')
      ? 'red'
      : null;
  // Prefer an owned town visible in the current viewport (closest to viewport center); fall back to buildable/first town
  const visibleOwnedTowns = myTowns.filter(
    (t) =>
      Math.abs(t.x - cameraView.cx) <= cameraView.tilesW / 2 + 0.5 &&
      Math.abs(t.y - cameraView.cy) <= cameraView.tilesH / 2 + 0.5
  );
  const quickTown =
    visibleOwnedTowns.length > 0
      ? visibleOwnedTowns.reduce((best, cur) =>
          Math.hypot(cur.x - cameraView.cx, cur.y - cameraView.cy) <
          Math.hypot(best.x - cameraView.cx, best.y - cameraView.cy)
            ? cur
            : best
        )
      : townBuildDots.find((x) => x.dot === 'green')?.town ??
        townBuildDots.find((x) => x.dot === 'red')?.town ??
        myTowns[0] ??
        null;

  useEffect(() => {
    if (!isMobile && minimapOpen) setMinimapOpen(false);
    if (!canPinMinimap && pinMenuOpen) setPinMenuOpen(false);
  }, [isMobile, minimapOpen, canPinMinimap, pinMenuOpen]);

  useEffect(() => {
    return () => {
      if (mapBtnHoldTimerRef.current !== null) window.clearTimeout(mapBtnHoldTimerRef.current);
      if (pinnedHoldTimerRef.current !== null) window.clearTimeout(pinnedHoldTimerRef.current);
    };
  }, []);

  // Render crisp minimap (caches static terrain+fog bitmap so panning camera never re-scans 70k pixels!)
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 264;
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const sx = size / state.width;
    const sy = size / state.height;

    // Fast checksum over explored array so terrain+fog base only rebuilds when shroud actually changes
    const exp = human.explored;
    let expHash = 2166136261 >>> 0;
    for (let i = 0; i < exp.length; i++) {
      if (exp[i]) {
        expHash = Math.imul(expHash ^ i, 16777619) >>> 0;
      }
    }
    const baseKey = `${state.seed}|${state.width}x${state.height}|${human.id}|${expHash}`;

    if (!minimapBaseCacheRef.current || minimapBaseCacheRef.current.key !== baseKey) {
      const off = minimapBaseCacheRef.current?.canvas ?? document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      if (octx) {
        const img = octx.createImageData(size, size);
        const data = img.data;
        const rgb: Record<string, [number, number, number]> = {
          grass: [188, 214, 174],
          forest: [162, 194, 166],
          volcanic: [182, 168, 180],
          cursed: [168, 180, 176],
          dirt: [212, 196, 172],
          road: [230, 218, 196],
          water: [178, 206, 224],
          mountain: [178, 178, 184],
        };

        const w = state.width;
        const h = state.height;
        for (let py = 0; py < size; py++) {
          const ty = Math.min(h - 1, Math.floor((py * h) / size));
          const rowOff = ty * w;
          for (let px = 0; px < size; px++) {
            const tx = Math.min(w - 1, Math.floor((px * w) / size));
            const di = (py * size + px) * 4;
            if (!exp[rowOff + tx]) {
              data[di] = 12;
              data[di + 1] = 9;
              data[di + 2] = 7;
              data[di + 3] = 255;
            } else {
              const tile = state.tiles[rowOff + tx];
              const c = rgb[tile.terrain] ?? [180, 180, 180];
              const shade = tile.decor === 'tree' ? 0.9 : 1;
              data[di] = Math.round(c[0] * shade);
              data[di + 1] = Math.round(c[1] * shade);
              data[di + 2] = Math.round(c[2] * shade);
              data[di + 3] = 255;
            }
          }
        }
        octx.putImageData(img, 0, 0);
      }
      minimapBaseCacheRef.current = { key: baseKey, canvas: off };
    }

    ctx.drawImage(minimapBaseCacheRef.current.canvas, 0, 0);

    const MINIMAP_ALLY = '#2563eb';
    const MINIMAP_ENEMY = '#dc2626';
    const MINIMAP_NEUTRAL = '#64748b';

    // Mines & Sawmills (3x3 colored core inside crisp 1px dark rim)
    for (const obj of state.objects) {
      if (obj.type !== 'mine') continue;
      if (!human.explored[obj.y * state.width + obj.x]) continue;
      const cx = Math.round((obj.x + 0.5) * sx);
      const cy = Math.round((obj.y + 0.5) * sy);
      const mineColor =
        obj.ownerId === human.id
          ? MINIMAP_ALLY
          : obj.ownerId
            ? MINIMAP_ENEMY
            : MINIMAP_NEUTRAL;
      ctx.fillStyle = '#0c0805';
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
      ctx.fillStyle = mineColor;
      ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
    }

    // Towns (crisp bordered squares: Blue = ours, Red = any enemy, Silver-Gray = neutral)
    for (const town of state.towns) {
      if (!human.explored[town.y * state.width + town.x]) continue;
      const cx = (town.x + 0.5) * sx;
      const cy = (town.y + 0.5) * sy;
      const townColor =
        town.ownerId === human.id
          ? MINIMAP_ALLY
          : town.ownerId
            ? MINIMAP_ENEMY
            : MINIMAP_NEUTRAL;
      ctx.fillStyle = '#0c0805';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
      ctx.fillStyle = townColor;
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
    }

    // Heroes: Blue triangles for ours (selected on top with gold halo), Red crossed X for ANY enemy!
    const visibleHeroes = state.heroes
      .filter((h) => human.explored[h.y * state.width + h.x])
      .sort((a, b) => {
        const score = (h: typeof a) => (h.id === state.selectedHeroId ? 2 : h.ownerId === human.id ? 1 : 0);
        return score(a) - score(b);
      });

    for (const hero of visibleHeroes) {
      const cx = (hero.x + 0.5) * sx;
      const cy = (hero.y + 0.5) * sy;
      const isMine = hero.ownerId === human.id;
      const isSelected = hero.id === state.selectedHeroId;

      if (isMine) {
        const triPath = (r: number) => {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r * 1.15);
          ctx.lineTo(cx + r * 1.05, cy + r * 0.85);
          ctx.lineTo(cx - r * 1.05, cy + r * 0.85);
          ctx.closePath();
        };

        if (isSelected) {
          triPath(8.2);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.3)';
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        triPath(isSelected ? 5.6 : 5.0);
        ctx.fillStyle = '#0b0704';
        ctx.fill();

        triPath(isSelected ? 4.4 : 3.9);
        ctx.fillStyle = MINIMAP_ALLY;
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#fef08a' : '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else {
        const arm = 5.2;
        const drawX = () => {
          ctx.beginPath();
          ctx.moveTo(cx - arm, cy - arm);
          ctx.lineTo(cx + arm, cy + arm);
          ctx.moveTo(cx + arm, cy - arm);
          ctx.lineTo(cx - arm, cy + arm);
        };
        ctx.save();
        ctx.lineCap = 'round';
        drawX();
        ctx.strokeStyle = '#0b0704';
        ctx.lineWidth = 4.6;
        ctx.stroke();
        drawX();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.8;
        ctx.stroke();
        drawX();
        ctx.strokeStyle = MINIMAP_ENEMY;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Camera viewport box (subtle dark shadow + crisp gold outline for clarity over pastel terrain)
    const camX = (cameraView.cx - cameraView.tilesW / 2) * sx;
    const camY = (cameraView.cy - cameraView.tilesH / 2) * sy;
    const camW = cameraView.tilesW * sx;
    const camH = cameraView.tilesH * sy;
    ctx.strokeStyle = 'rgba(12, 8, 5, 0.75)';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(camX, camY, camW, camH);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(camX, camY, camW, camH);
  }, [state, cameraView, human, isMobile, minimapOpen, showPinnedMinimap]);

  const jumpFromMinimapPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const tx = Math.max(0, Math.min(state.width - 1, ((clientX - rect.left) / rect.width) * state.width));
    const ty = Math.max(0, Math.min(state.height - 1, ((clientY - rect.top) / rect.height) * state.height));
    onJumpCamera(tx, ty);
  };

  // Desktop minimap live drag-to-pan handlers
  const handleDesktopMinimapPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    desktopDragPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture unavailable
    }
    jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handleDesktopMinimapPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (desktopDragPointerRef.current !== e.pointerId) return;
    jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handleDesktopMinimapPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (desktopDragPointerRef.current === e.pointerId) {
      desktopDragPointerRef.current = null;
    }
  };

  // Mobile on-demand minimap popup live drag-to-pan handlers
  const handlePopupMinimapPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    popupDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragged: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture unavailable
    }
    jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handlePopupMinimapPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = popupDragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (!st.dragged && Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 6) {
      st.dragged = true;
    }
    jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handlePopupMinimapPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = popupDragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    popupDragRef.current = null;
    setMinimapOpen(false);
  };

  const handlePopupMinimapPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (popupDragRef.current?.pointerId === e.pointerId) {
      popupDragRef.current = null;
    }
  };

  // Long-hold helpers for Mobile Map Button (in wide landscape: >= 1.5x aspect ratio)
  const clearMapBtnHold = () => {
    if (mapBtnHoldTimerRef.current !== null) {
      window.clearTimeout(mapBtnHoldTimerRef.current);
      mapBtnHoldTimerRef.current = null;
    }
  };

  const handleMapBtnPointerDown = () => {
    clearMapBtnHold();
    mapBtnLongPressedRef.current = false;
    if (!canPinMinimap) return;
    mapBtnHoldTimerRef.current = window.setTimeout(() => {
      mapBtnHoldTimerRef.current = null;
      mapBtnLongPressedRef.current = true;
      setPinMenuOpen(true);
    }, 450);
  };

  // Pinned Permanent Minimap: tap jumps, drag pans live in sync, long-hold (still) opens unpin menu!
  const clearPinnedHoldTimer = () => {
    if (pinnedHoldTimerRef.current !== null) {
      window.clearTimeout(pinnedHoldTimerRef.current);
      pinnedHoldTimerRef.current = null;
    }
  };

  const handlePinnedMinimapPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearPinnedHoldTimer();
    const stateObj = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragged: false,
      longPressed: false,
    };
    pinnedDragRef.current = stateObj;
    pinnedHoldTimerRef.current = window.setTimeout(() => {
      pinnedHoldTimerRef.current = null;
      if (pinnedDragRef.current === stateObj && !stateObj.dragged) {
        stateObj.longPressed = true;
        setPinMenuOpen(true);
      }
    }, 450);
  };

  const handlePinnedMinimapPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = pinnedDragRef.current;
    if (!st || st.pointerId !== e.pointerId || st.longPressed) return;
    if (!st.dragged && Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 8) {
      clearPinnedHoldTimer();
      st.dragged = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
    }
    if (st.dragged) {
      jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
    }
  };

  const handlePinnedMinimapPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = pinnedDragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    clearPinnedHoldTimer();
    pinnedDragRef.current = null;
    if (!st.longPressed && !st.dragged) {
      jumpFromMinimapPoint(e.currentTarget, e.clientX, e.clientY);
    }
  };

  const handlePinnedMinimapPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinnedDragRef.current?.pointerId === e.pointerId) {
      clearPinnedHoldTimer();
      pinnedDragRef.current = null;
    }
  };

  if (!isMobile) {
    return (
      <aside className="sidebar-hud">
        {/* Pinned Top: Minimap + Action Buttons + Selected Hero */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
          {/* Minimap (click or drag to pan main map smoothly in sync!) */}
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <canvas
              ref={minimapRef}
              aria-label="World minimap"
              onPointerDown={handleDesktopMinimapPointerDown}
              onPointerMove={handleDesktopMinimapPointerMove}
              onPointerUp={handleDesktopMinimapPointerUp}
              onPointerCancel={handleDesktopMinimapPointerUp}
              style={{
                width: 204,
                height: 204,
                display: 'block',
                borderRadius: 4,
                border: '2px solid #8c6724',
                cursor: 'crosshair',
                touchAction: 'none',
              }}
            />
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button
              className="hmm-btn hmm-btn-gold"
              style={{ width: '100%', padding: '9px 14px', fontSize: 19 }}
              disabled={isAITurn}
              onClick={onEndTurn}
            >
              End Turn (E)
            </button>
            <DelayedTooltip
              content={hasPlannedPath ? 'Move selected hero along the planned path (M / Space)' : 'Click a destination tile on the map to plan a route'}
            >
              <button
                className={`hmm-btn ${hasPlannedPath ? 'hmm-btn-green' : ''}`}
                style={{ width: '100%', padding: '7px 12px', fontSize: 16 }}
                disabled={!hasPlannedPath || isAITurn}
                onClick={onMovePlanned}
              >
                Move Along Path (M)
              </button>
            </DelayedTooltip>
            <DelayedTooltip
              content={
                adjacentAllyHero
                  ? `Exchange troops & artifacts with ${adjacentAllyHero.name}`
                  : 'Move adjacent to an allied Hero to trade troops & artifacts'
              }
            >
              <button
                className={`hmm-btn hmm-btn-sm ${adjacentAllyHero ? 'hmm-btn-green' : ''}`}
                style={{
                  width: '100%',
                  padding: '5px 8px',
                  fontSize: 14,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                disabled={!adjacentAllyHero || !onOpenExchange || isAITurn}
                onClick={() => {
                  if (!adjacentAllyHero) return;
                  onOpenExchange?.(adjacentAllyHero.id);
                }}
              >
                {adjacentAllyHero ? `Trade: ${adjacentAllyHero.name.split(' ')[0]}` : 'Trade Hero'}
              </button>
            </DelayedTooltip>
          </div>

          <div className="sidebar-divider" />

          {/* Selected Hero Section */}
          {selectedHero && eff && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <DelayedTooltip content="Click to open Hero Sheet (Adventure Spells, Artifacts, Skills)">
                <div
                  onClick={onOpenHeroModal}
                  style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}
                >
                  <img
                    src={selectedHero.portrait}
                    alt={selectedHero.name}
                    style={{
                      width: 62,
                      height: 62,
                      borderRadius: 6,
                      border: '2px solid #eab308',
                      objectFit: 'cover',
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="font-heading" style={{ fontSize: 18, color: '#fde047', fontWeight: 700 }}>
                      {selectedHero.name}
                    </div>
                    <div style={{ fontSize: 14, color: '#d8c5a0' }}>
                      Lv.{selectedHero.level} {selectedHero.title || FACTIONS[selectedHero.faction].name}
                    </div>
                    <div style={{ display: 'flex', gap: 8, fontSize: 14, marginTop: 2, color: '#f5ead6', whiteSpace: 'nowrap' }}>
                      <span>Atk {eff.attack}</span>
                      <span>Def {eff.defense}</span>
                      <span>Pwr {eff.spellPower}</span>
                      <span>Knw {eff.knowledge}</span>
                      <span style={{ color: '#86efac', fontWeight: 600 }}>Spd {eff.maxMovement}</span>
                    </div>
                  </div>
                </div>
              </DelayedTooltip>

              {/* Movement & Mana Bars */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
                <DelayedTooltip
                  content={
                    <div>
                      <div className="font-heading" style={{ color: '#fde047', fontSize: 16, fontWeight: 700 }}>
                        Effective Speed: {eff.maxMovement} steps/day
                      </div>
                      <div style={{ marginTop: 4 }}>
                        {eff.maxMovement} tiles on grass · {eff.maxMovement * 2} on roads
                      </div>
                      {eff.slowestUnitName && (
                        <div style={{ marginTop: 4, color: '#93c5fd' }}>
                          Slowest unit: <strong>{eff.slowestUnitName}</strong> (Speed {eff.slowestUnitSpeed})
                        </div>
                      )}
                      {eff.bonusMove > 0 && (
                        <div style={{ marginTop: 3, color: '#86efac' }}>Artifacts: +{eff.bonusMove}</div>
                      )}
                      {eff.logisticsPct > 0 && (
                        <div style={{ marginTop: 3, color: '#86efac' }}>Logistics: +{eff.logisticsPct}%</div>
                      )}
                    </div>
                  }
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                      <span>Move</span>
                      <strong>
                        {getDisplayMovement(selectedHero.movement)}/{eff.maxMovement}
                      </strong>
                    </div>
                    <div style={{ height: 7, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${getDisplayMovement(selectedHero.movement) === 0 ? 0 : Math.min(100, (selectedHero.movement / eff.maxMovement) * 100)}%`,
                          height: '100%',
                          background: '#4ade80',
                        }}
                      />
                    </div>
                  </div>
                </DelayedTooltip>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span>Mana</span>
                    <strong>
                      {selectedHero.mana}/{eff.maxMana}
                    </strong>
                  </div>
                  <div style={{ height: 7, background: '#111', borderRadius: 4, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, (selectedHero.mana / eff.maxMana) * 100)}%`,
                        height: '100%',
                        background: '#38bdf8',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Hero Army Strip */}
              <div className="army-strip">
                {selectedHero.army.map((s, idx) => (
                  <DelayedTooltip
                    key={idx}
                    content={s ? <UnitTooltipContent unitId={s.unitId} count={s.count} /> : null}
                  >
                    <div className="army-slot" onClick={onOpenHeroModal}>
                      {s && (
                        <>
                          <img src={UNITS[s.unitId].sprite} alt={UNITS[s.unitId].name} />
                          <span className="army-count-badge">{s.count}</span>
                        </>
                      )}
                    </div>
                  </DelayedTooltip>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sidebar-divider" />

        {/* Scrollable Middle: Heroes & Towns Quick Switchers */}
        <div
          className="custom-scroll"
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            paddingRight: 4,
          }}
        >
          {myHeroes.map((h) => (
            <button
              key={h.id}
              className={`hmm-btn hmm-btn-sm ${h.id === state.selectedHeroId ? 'hmm-btn-gold' : ''}`}
              onClick={() => {
                onSelectHero(h.id);
                onJumpCamera(h.x, h.y);
              }}
              style={{
                width: '100%',
                justifyContent: 'flex-start',
                padding: '5px 9px',
                gap: 9,
                textAlign: 'left',
              }}
            >
              <img
                src={h.portrait}
                alt={h.name}
                style={{ width: 30, height: 30, borderRadius: 4, objectFit: 'cover', border: '1px solid #9a7420' }}
              />
              <span style={{ flex: 1, fontSize: 15 }}>{h.name}</span>
              <span
                style={{
                  fontFamily: 'Crimson Pro, Georgia, serif',
                  fontSize: 14,
                  fontWeight: 700,
                  color: h.id === state.selectedHeroId ? '#1f1307' : '#86efac',
                }}
              >
                {getDisplayMovement(h.movement)}mp
              </span>
            </button>
          ))}

          {myTowns.map((t) => {
            const maxed = isTownMaxedOut(t);
            return (
              <DelayedTooltip
                key={t.id}
                content={
                  maxed
                    ? `${t.name}: Fully built (all buildings and upgrades complete)`
                    : t.builtToday
                      ? `${t.name}: Already constructed a building today`
                      : `${t.name}: You can construct 1 building today`
                }
              >
                <button
                  className="hmm-btn hmm-btn-sm"
                  onClick={() => onOpenTown(t.id)}
                  style={{
                    width: '100%',
                    justifyContent: 'flex-start',
                    padding: '5px 9px',
                    gap: 9,
                    textAlign: 'left',
                  }}
                >
                  <img
                    src={FACTIONS[t.faction].castleSprite}
                    alt={t.name}
                    style={{ width: 30, height: 30, objectFit: 'contain' }}
                  />
                  <span style={{ flex: 1, fontSize: 15 }}>{t.name}</span>
                  <span
                    style={{
                      fontFamily: 'Crimson Pro, Georgia, serif',
                      fontSize: 14,
                      fontWeight: 600,
                      color: maxed ? '#86efac' : t.builtToday ? '#94a3b8' : '#fde047',
                    }}
                  >
                    {maxed ? 'Maxed' : t.builtToday ? 'Built today' : 'Can build'}
                  </span>
                </button>
              </DelayedTooltip>
            );
          })}
        </div>
      </aside>
    );
  }

  const pinnedSize = Math.min(196, Math.max(128, viewportH - 172));

  return (
    <>
      {/* Mobile Floating Bottom Action Dock */}
      <div className="mobile-hud-dock" role="toolbar" aria-label="Adventure actions">
        <button
          className={`hmm-btn hmm-btn-sm mobile-dock-btn ${hasPlannedPath ? 'hmm-btn-green' : ''}`}
          disabled={!hasPlannedPath || isAITurn}
          onClick={onMovePlanned}
        >
          <Footprints size={16} />
          <span>Move</span>
        </button>

        {adjacentAllyHero && onOpenExchange && (
          <button
            className="hmm-btn hmm-btn-sm hmm-btn-green mobile-dock-btn"
            disabled={isAITurn}
            onClick={() => onOpenExchange(adjacentAllyHero.id)}
          >
            <Users size={16} />
            <span>Trade</span>
          </button>
        )}

        {quickTown && (
          <button
            className="hmm-btn hmm-btn-sm mobile-dock-btn"
            aria-label={`Open ${quickTown.name}`}
            style={{ position: 'relative' }}
            onClick={() => onOpenTown(quickTown.id)}
          >
            <img
              src={FACTIONS[quickTown.faction].castleSprite}
              alt={quickTown.name}
              style={{ width: 22, height: 22, objectFit: 'contain' }}
            />
            <span>Town</span>
            {combinedTownBuildDot && (
              <span
                className={`mobile-badge-dot ${
                  combinedTownBuildDot === 'green' ? 'mobile-badge-dot-green' : 'mobile-badge-dot-red'
                }`}
                aria-hidden="true"
              />
            )}
          </button>
        )}

        <button
          className="hmm-btn hmm-btn-sm hmm-btn-gold mobile-dock-btn"
          disabled={isAITurn}
          onClick={onEndTurn}
        >
          <Hourglass size={15} />
          <span>End</span>
        </button>

        <button
          className={`hmm-btn hmm-btn-sm mobile-dock-btn ${minimapOpen || showPinnedMinimap ? 'hmm-btn-gold' : ''}`}
          aria-label={canPinMinimap ? 'Toggle minimap (hold to pin on right)' : 'Toggle minimap'}
          style={{ position: 'relative' }}
          onPointerDown={handleMapBtnPointerDown}
          onPointerUp={clearMapBtnHold}
          onPointerLeave={clearMapBtnHold}
          onPointerCancel={clearMapBtnHold}
          onContextMenu={(e) => {
            if (canPinMinimap) e.preventDefault();
          }}
          onClick={() => {
            if (mapBtnLongPressedRef.current) {
              mapBtnLongPressedRef.current = false;
              return;
            }
            if (showPinnedMinimap) {
              setPinMenuOpen(true);
            } else {
              setMinimapOpen((v) => !v);
            }
          }}
        >
          <MapIcon size={16} />
          <span>Map</span>
        </button>
      </div>

      {/* Wide-Landscape Permanent Right-Docked Pure Minimap (long-hold to dismiss back to on-demand!) */}
      {showPinnedMinimap && (
        <div
          style={{
            position: 'fixed',
            top: 100,
            right: 'max(8px, env(safe-area-inset-right))',
            zIndex: 24,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.82)',
          }}
        >
          <canvas
            ref={minimapRef}
            aria-label="Pinned minimap (tap or drag to pan, hold to unpin)"
            onPointerDown={handlePinnedMinimapPointerDown}
            onPointerMove={handlePinnedMinimapPointerMove}
            onPointerUp={handlePinnedMinimapPointerUp}
            onPointerCancel={handlePinnedMinimapPointerCancel}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              width: pinnedSize,
              height: pinnedSize,
              display: 'block',
              borderRadius: 6,
              border: '2px solid #b58932',
              cursor: 'crosshair',
              touchAction: 'none',
            }}
          />
        </div>
      )}

      {/* Mobile On-Demand Pure Minimap Popup (ONLY the minimap — tap or drag to pan live, tap outside to close) */}
      {minimapOpen && !showPinnedMinimap && (
        <div
          className="modal-backdrop"
          style={{
            zIndex: 42,
            background: 'rgba(8, 5, 3, 0.35)',
            backdropFilter: 'none',
          }}
          onClick={() => setMinimapOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              borderRadius: 8,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.88)',
            }}
          >
            <canvas
              ref={minimapRef}
              aria-label="World minimap"
              onPointerDown={handlePopupMinimapPointerDown}
              onPointerMove={handlePopupMinimapPointerMove}
              onPointerUp={handlePopupMinimapPointerUp}
              onPointerCancel={handlePopupMinimapPointerCancel}
              style={{
                width: 'min(264px, 78vw, 72dvh)',
                height: 'min(264px, 78vw, 72dvh)',
                display: 'block',
                borderRadius: 8,
                border: '2.5px solid #c99b3d',
                cursor: 'crosshair',
                touchAction: 'none',
              }}
            />
          </div>
        </div>
      )}

      {/* Wide-Landscape Minimap Mode Menu (long-hold on Map button or on Permanent Minimap) */}
      {pinMenuOpen && canPinMinimap && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 70 }}
          onClick={() => setPinMenuOpen(false)}
        >
          <div
            className="hmm-panel"
            style={{
              width: 'min(320px, 90vw)',
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="font-heading" style={{ fontSize: 16, color: '#fde047', fontWeight: 700 }}>
              Minimap Display
            </div>
            <button
              className="hmm-btn hmm-btn-gold hmm-btn-sm"
              style={{ width: '100%', height: 40, fontSize: 15 }}
              onClick={() => {
                const nextPinned = !pinnedMinimap;
                setPinnedPreference(nextPinned);
                if (nextPinned) setMinimapOpen(false);
                setPinMenuOpen(false);
              }}
            >
              {pinnedMinimap ? 'Return to On-Demand Map' : 'Pin Minimap on Right'}
            </button>
            <button
              className="hmm-btn hmm-btn-sm"
              style={{ width: '100%', height: 36, fontSize: 14 }}
              onClick={() => setPinMenuOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
};
