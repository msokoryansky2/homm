import React, { useEffect, useRef, useState } from 'react';
import { ARTIFACTS } from '../engine/data/artifacts';
import { FACTIONS } from '../engine/data/factions';
import { getMaxDwellingUpgradeLevel, UNITS } from '../engine/data/units';
import { estimateArmyStrength, formatStackGroupPhrase, getHeroEffectiveStats } from '../engine/helpers';
import { getDisplayMovement, PathStep } from '../engine/pathfinding';
import { getTownActiveUnitId, getTownBuildDotStatus, getTownDwellingLevel, isTownMaxedOut } from '../engine/town';
import { BuildingId, GameState, Hero, MapObject, TerrainType } from '../engine/types';
import { getCachedImage, getScaledSprite, subscribeImageLoads } from './imageCache';
import { getMapAtlas } from './mapTextures';
import { getTownBuildingSprite } from './townLayouts';
import { DelayedTooltip } from './DelayedTooltip';
import { getEffectiveDpr, getPerfProfile, subscribePerfMode } from './perfSettings';
import { useHorizontalSwipe, useMobileLayout } from './useMobile';

const CHUNK_TILES = 12;
const MAX_TERRAIN_CHUNKS = 48;
const MAX_FOG_CHUNKS = 48;
const TERRAIN_TYPES_FOR_MASK: TerrainType[] = [
  'grass',
  'forest',
  'volcanic',
  'cursed',
  'dirt',
  'road',
  'water',
  'mountain',
];

interface AdventureCanvasProps {
  state: GameState;
  plannedPath: PathStep[];
  cameraTarget: { x: number; y: number; nonce: number } | null;
  paused?: boolean;
  onTileClick: (x: number, y: number) => void;
  onTileDoubleClick: (x: number, y: number) => void;
  onCameraChange?: (view: { cx: number; cy: number; tilesW: number; tilesH: number }) => void;
  onOpenHeroModal?: (heroId?: string) => void;
  onSelectHero?: (heroId: string) => void;
  onOpenTown?: (townId: string) => void;
  onJumpCamera?: (x: number, y: number) => void;
}

function objectSpritePath(obj: MapObject): string | null {
  if (obj.type === 'mine') {
    if (obj.mineResource === 'wood') return './assets/objects/mine_wood.png';
    if (obj.mineResource === 'ore') return './assets/objects/mine_ore.png';
    if (obj.mineResource === 'gold') return './assets/objects/mine_gold.png';
    return './assets/objects/mine_rare.png';
  }
  if (obj.type === 'treasure_chest') return './assets/objects/chest.png';
  if (obj.type === 'windmill') return './assets/objects/windmill.png';
  if (obj.type === 'magic_well') return './assets/objects/magic_well.png';
  if (obj.type === 'stat_shrine' || obj.type === 'fountain_luck' || obj.type === 'obelisk') {
    return './assets/objects/shrine.png';
  }
  if (obj.type === 'resource_pile' && obj.resourceType) {
    return `./assets/resources/${obj.resourceType}.png`;
  }
  if (obj.type === 'artifact') {
    return ARTIFACTS[obj.artifactId ?? '']?.sprite ?? './assets/resources/relic_pedestal.png';
  }
  if (obj.type === 'watchtower') return './assets/objects/watchtower.png';
  if (obj.type === 'external_dwelling' && obj.dwellingFaction && obj.dwellingTier) {
    return `./assets/towns/${obj.dwellingFaction}/dwelling_${obj.dwellingTier}.png`;
  }
  if (obj.type === 'vault') {
    return obj.vaultKind === 'dragon_utopia'
      ? './assets/objects/dragon_utopia.png'
      : './assets/objects/ancient_crypt.png';
  }
  if (obj.type === 'campfire') return './assets/objects/campfire.png';
  if (obj.type === 'monster' && obj.monsterStack) return UNITS[obj.monsterStack.unitId]?.sprite ?? null;
  return null;
}

function tileHash(x: number, y: number): number {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

export const AdventureCanvas: React.FC<AdventureCanvasProps> = ({
  state,
  plannedPath,
  cameraTarget,
  paused = false,
  onTileClick,
  onTileDoubleClick,
  onCameraChange,
  onOpenHeroModal,
  onSelectHero,
  onOpenTown,
  onJumpCamera,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const featherCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainChunkCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const fogChunkCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const terrainCacheMetaRef = useRef<string>('');
  const { isMobile } = useMobileLayout();
  const defaultTileSize = isMobile ? 44 : 58;
  const [tileSize, setTileSize] = useState(() =>
    typeof window !== 'undefined' && (window.innerWidth <= 900 || window.innerHeight <= 540) ? 44 : 58
  );
  const [hoverInfo, setHoverInfo] = useState<string>('');
  const [selectedTownPillId, setSelectedTownPillId] = useState<string | null>(null);
  const animPhaseRef = useRef(0);
  const drawScheduledRef = useRef(false);
  const drawMapRef = useRef<() => void>(() => {});
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const lastCamReportTimeRef = useRef(0);
  const infoClearTimerRef = useRef<number | null>(null);
  const lastTouchEndRef = useRef<number>(0);
  const touchRef = useRef<{
    active: boolean;
    moved: boolean;
    pinching: boolean;
    longPressed: boolean;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    pinchStartDist: number;
    pinchStartTileSize: number;
    pinchMidX: number;
    pinchMidY: number;
    longPressTimer: number | null;
  }>({
    active: false,
    moved: false,
    pinching: false,
    longPressed: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    pinchStartDist: 0,
    pinchStartTileSize: 44,
    pinchMidX: 0,
    pinchMidY: 0,
    longPressTimer: null,
  });

  const camRef = useRef({ x: 8, y: state.height - 8 });
  const lastCamReportedRef = useRef({ cx: -1, cy: -1, tilesW: -1, tilesH: -1 });
  // Smooth sub-tile horseback riding interpolation per hero!
  const heroAnimRef = useRef<
    Map<string, { fromX: number; fromY: number; toX: number; toY: number; startTime: number }>
  >(new Map());
  const heroPrevPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const rafActiveRef = useRef(false);
  const dragRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
  });

  // Coalesced direct canvas redraw (ZERO React re-renders per frame!)
  const scheduleDraw = useRef(() => {
    if (drawScheduledRef.current || pausedRef.current) return;
    drawScheduledRef.current = true;
    window.requestAnimationFrame(() => {
      drawScheduledRef.current = false;
      if (!pausedRef.current) drawMapRef.current();
    });
  }).current;

  useEffect(() => {
    return subscribeImageLoads(() => scheduleDraw());
  }, [scheduleDraw]);

  // Gentle ambient animation loop (paused when covered by Town/Combat/Overview or tab hidden — ZERO React re-renders!)
  useEffect(() => {
    let timerId: number | null = null;
    const startInterval = () => {
      if (timerId !== null) window.clearInterval(timerId);
      const ms = getPerfProfile().mapAmbientMs;
      timerId = window.setInterval(() => {
        if (pausedRef.current || document.hidden) return;
        animPhaseRef.current = (animPhaseRef.current + 1) % 60;
        scheduleDraw();
      }, ms);
    };
    startInterval();
    const unsubPerf = subscribePerfMode(() => {
      terrainChunkCacheRef.current.clear();
      fogChunkCacheRef.current.clear();
      startInterval();
      scheduleDraw();
    });
    const onVis = () => {
      if (!document.hidden && !pausedRef.current) scheduleDraw();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId !== null) window.clearInterval(timerId);
      unsubPerf();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [scheduleDraw]);

  // Detect hero tile changes and kick off smooth sub-tile horseback slide (frame-paced, ZERO React re-renders!)
  useEffect(() => {
    const now = performance.now();
    let startedAnim = false;
    for (const h of state.heroes) {
      const prev = heroPrevPosRef.current.get(h.id);
      if (prev && (prev.x !== h.x || prev.y !== h.y)) {
        const dist = Math.hypot(h.x - prev.x, h.y - prev.y);
        if (dist <= 2.2) {
          heroAnimRef.current.set(h.id, {
            fromX: prev.x,
            fromY: prev.y,
            toX: h.x,
            toY: h.y,
            startTime: now,
          });
          startedAnim = true;
        }
      }
      heroPrevPosRef.current.set(h.id, { x: h.x, y: h.y });
    }
    if (startedAnim && !rafActiveRef.current) {
      rafActiveRef.current = true;
      let lastSlideDraw = 0;
      const stepFrame = (frameNow: number) => {
        const tNow = performance.now();
        let anyActive = false;
        for (const [id, anim] of heroAnimRef.current.entries()) {
          if (tNow - anim.startTime < 145) anyActive = true;
          else heroAnimRef.current.delete(id);
        }
        const minFrameMs = 1000 / Math.max(15, getPerfProfile().mapMoveFps);
        if (!pausedRef.current && (!anyActive || frameNow - lastSlideDraw >= minFrameMs - 2)) {
          lastSlideDraw = frameNow;
          drawMapRef.current();
        }
        if (anyActive) {
          window.requestAnimationFrame(stepFrame);
        } else {
          rafActiveRef.current = false;
        }
      };
      window.requestAnimationFrame(stepFrame);
    }
  }, [state.heroes]);

  useEffect(() => {
    if (cameraTarget) {
      camRef.current = { x: cameraTarget.x, y: cameraTarget.y };
      scheduleDraw();
    }
  }, [cameraTarget, scheduleDraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (pausedRef.current) return;
      const step = 2;
      if (e.key === 'ArrowLeft' || e.key === 'a') camRef.current.x = Math.max(0, camRef.current.x - step);
      else if (e.key === 'ArrowRight' || e.key === 'd') camRef.current.x = Math.min(state.width - 1, camRef.current.x + step);
      else if (e.key === 'ArrowUp' || e.key === 'w') camRef.current.y = Math.max(0, camRef.current.y - step);
      else if (e.key === 'ArrowDown' || e.key === 's') camRef.current.y = Math.min(state.height - 1, camRef.current.y + step);
      else if (e.key === '=' || e.key === '+') {
        setTileSize((prev) => Math.min(84, prev + 6));
        return;
      } else if (e.key === '-' || e.key === '_') {
        setTileSize((prev) => Math.max(32, prev - 6));
        return;
      } else if (e.key === '0') {
        setTileSize(58);
        return;
      } else return;
      scheduleDraw();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.width, state.height, scheduleDraw]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => scheduleDraw());
    ro.observe(el);

    // Block accidental trackpad pinch-zoom gestures on the map viewport
    const blockPinchWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    const blockGesture = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', blockPinchWheel, { passive: false });
    el.addEventListener('gesturestart', blockGesture, { passive: false });
    el.addEventListener('gesturechange', blockGesture, { passive: false });

    return () => {
      if (touchRef.current.longPressTimer !== null) {
        window.clearTimeout(touchRef.current.longPressTimer);
      }
      if (infoClearTimerRef.current !== null) {
        window.clearTimeout(infoClearTimerRef.current);
      }
      ro.disconnect();
      el.removeEventListener('wheel', blockPinchWheel);
      el.removeEventListener('gesturestart', blockGesture);
      el.removeEventListener('gesturechange', blockGesture);
    };
  }, [scheduleDraw]);

  // Main Painterly Adventure Map Renderer (cached terrain/beach/road & fog chunks -> 15-30x faster!)
  drawMapRef.current = () => {
    if (pausedRef.current) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = getEffectiveDpr();
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w <= 0 || h <= 0) return;
    const targetCanvasW = Math.round(w * dpr);
    const targetCanvasH = Math.round(h * dpr);
    if (canvas.width !== targetCanvasW || canvas.height !== targetCanvasH) {
      canvas.width = targetCanvasW;
      canvas.height = targetCanvasH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const animPhase = animPhaseRef.current;

    const tilesW = w / tileSize;
    const tilesH = h / tileSize;
    camRef.current.x = Math.max(0, Math.min(state.width - 1, camRef.current.x));
    camRef.current.y = Math.max(0, Math.min(state.height - 1, camRef.current.y));

    const offsetPxX = Math.round((w / 2 - (camRef.current.x + 0.5) * tileSize) * dpr);
    const offsetPxY = Math.round((h / 2 - (camRef.current.y + 0.5) * tileSize) * dpr);
    const offsetX = offsetPxX / dpr;
    const offsetY = offsetPxY / dpr;

    const last = lastCamReportedRef.current;
    const camMoved =
      Math.abs(last.cx - camRef.current.x) > 0.15 ||
      Math.abs(last.cy - camRef.current.y) > 0.15 ||
      Math.abs(last.tilesW - tilesW) > 0.1 ||
      Math.abs(last.tilesH - tilesH) > 0.1;
    const nowCam = performance.now();
    if (camMoved && (!dragRef.current.dragging || nowCam - lastCamReportTimeRef.current >= 95)) {
      lastCamReportTimeRef.current = nowCam;
      lastCamReportedRef.current = { cx: camRef.current.x, cy: camRef.current.y, tilesW, tilesH };
      onCameraChange?.({ cx: camRef.current.x, cy: camRef.current.y, tilesW, tilesH });
    }

    // Rich antique-dark parchment background behind map shroud
    ctx.fillStyle = '#0d0a07';
    ctx.fillRect(0, 0, w, h);

    const human = state.players.find((p) => !p.isAI) ?? state.players[0];

    const startCol = Math.max(0, Math.floor(-offsetX / tileSize) - 2);
    const endCol = Math.min(state.width - 1, Math.ceil((w - offsetX) / tileSize) + 2);
    const startRow = Math.max(0, Math.floor(-offsetY / tileSize) - 2);
    const endRow = Math.min(state.height - 1, Math.ceil((h - offsetY) / tileSize) + 2);

    const tileAt = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
      return state.tiles[y * state.width + x];
    };

    const isExplored = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
      return Boolean(human.explored[y * state.width + x]);
    };

    const getBaseGroundForTile = (x: number, y: number): TerrainType => {
      for (let r = 1; r <= 3; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const nt = tileAt(x + dx, y + dy);
            if (nt && nt.terrain !== 'road' && nt.terrain !== 'water' && nt.terrain !== 'mountain') {
              return nt.terrain;
            }
          }
        }
      }
      return 'grass';
    };

    const getGroundBiome = (x: number, y: number): TerrainType => {
      const t = tileAt(x, y);
      if (!t) return 'grass';
      if (t.terrain === 'water') return 'water';
      if (t.terrain === 'road' || t.terrain === 'mountain') return getBaseGroundForTile(x, y);
      return t.terrain;
    };

    // ================= PASS 1 & 2: CACHED TERRAIN + FEATHERED BIOMES + BEACHES + ROADS CHUNKS =================
    const TERRAIN_SPAN = 6;
    const getTerrainImg = (t: TerrainType) => getCachedImage(`./assets/terrain/${t}.jpg`);

    // Track which terrain textures are loaded so chunks invalidate ONLY if map/zoom/dpr/terrain textures change
    let terrainLoadedMask = 0;
    for (let i = 0; i < TERRAIN_TYPES_FOR_MASK.length; i++) {
      if (getTerrainImg(TERRAIN_TYPES_FOR_MASK[i])) terrainLoadedMask |= 1 << i;
    }
    const cacheMeta = `${state.seed}|${state.width}x${state.height}|${tileSize}|${dpr}|${terrainLoadedMask}`;
    if (terrainCacheMetaRef.current !== cacheMeta) {
      terrainCacheMetaRef.current = cacheMeta;
      terrainChunkCacheRef.current.clear();
      fogChunkCacheRef.current.clear();
    }

    const drawContinuousTerrainOn = (
      targetCtx: CanvasRenderingContext2D,
      t: TerrainType,
      x: number,
      y: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number
    ) => {
      const img = getTerrainImg(t);
      if (img) {
        const cellSrc = img.width / TERRAIN_SPAN;
        const sx = (((x % TERRAIN_SPAN) + TERRAIN_SPAN) % TERRAIN_SPAN) * cellSrc;
        const sy = (((y % TERRAIN_SPAN) + TERRAIN_SPAN) % TERRAIN_SPAN) * cellSrc;
        targetCtx.drawImage(img, sx, sy, cellSrc, cellSrc, dx, dy, dw, dh);
      } else {
        const v = tileHash(x, y) % 8;
        targetCtx.drawImage(getMapAtlas().terrain[t][v], dx, dy, dw, dh);
      }
    };

    const BIOME_PRIORITY: Partial<Record<TerrainType, number>> = {
      dirt: 1,
      grass: 2,
      forest: 3,
      cursed: 4,
      volcanic: 5,
    };

    const isRoadLike = (x: number, y: number) => {
      const t = tileAt(x, y);
      return Boolean(t && (t.terrain === 'road' || t.townId));
    };

    const buildTerrainChunk = (chunkX: number, chunkY: number): HTMLCanvasElement => {
      const x0 = chunkX * CHUNK_TILES;
      const y0 = chunkY * CHUNK_TILES;
      const x1 = Math.min(state.width - 1, x0 + CHUNK_TILES - 1);
      const y1 = Math.min(state.height - 1, y0 + CHUNK_TILES - 1);
      const px0 = Math.round(x0 * tileSize * dpr);
      const py0 = Math.round(y0 * tileSize * dpr);
      const px1 = Math.round((x1 + 1) * tileSize * dpr);
      const py1 = Math.round((y1 + 1) * tileSize * dpr);

      const off = document.createElement('canvas');
      off.width = Math.max(1, px1 - px0);
      off.height = Math.max(1, py1 - py0);
      const cctx = off.getContext('2d');
      if (!cctx) return off;
      cctx.setTransform(dpr, 0, 0, dpr, x0 * tileSize * dpr - px0, y0 * tileSize * dpr - py0);

      const bufSz = Math.max(32, Math.ceil(tileSize));
      if (!featherCanvasRef.current) {
        featherCanvasRef.current = document.createElement('canvas');
      }
      const featherCanvas = featherCanvasRef.current;
      if (featherCanvas.width !== bufSz || featherCanvas.height !== bufSz) {
        featherCanvas.width = bufSz;
        featherCanvas.height = bufSz;
      }
      const fctx = featherCanvas.getContext('2d');

      // Pass 1a: Base continuous Nano Banana biome ground (slight +1.2 overlap guarantees 100% opaque chunk borders)
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = (x - x0) * tileSize;
          const py = (y - y0) * tileSize;
          const groundBiome = getGroundBiome(x, y);
          drawContinuousTerrainOn(cctx, groundBiome, x, y, px, py, tileSize + 1.2, tileSize + 1.2);
        }
      }

      // Pass 1b & 1c: Feathered biome transitions & painted coastal beaches (baked ONCE per chunk!)
      if (fctx) {
        const s = bufSz;
        const blendDepth = s * 0.48;
        const cornerRad = blendDepth;
        const drawTileSz = tileSize + 0.5;

        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const myBiome = getGroundBiome(x, y);
            if (myBiome === 'water') continue;
            const myPrio = BIOME_PRIORITY[myBiome] ?? 0;

            const nB = getGroundBiome(x, y - 1);
            const sB = getGroundBiome(x, y + 1);
            const wB = getGroundBiome(x - 1, y);
            const eB = getGroundBiome(x + 1, y);
            const nwB = getGroundBiome(x - 1, y - 1);
            const neB = getGroundBiome(x + 1, y - 1);
            const swB = getGroundBiome(x - 1, y + 1);
            const seB = getGroundBiome(x + 1, y + 1);

            const higherBiomes = new Set<TerrainType>();
            for (const nb of [nB, sB, wB, eB, nwB, neB, swB, seB]) {
              if (nb !== 'water' && (BIOME_PRIORITY[nb] ?? 0) > myPrio) {
                higherBiomes.add(nb);
              }
            }
            if (higherBiomes.size === 0) continue;

            const px = (x - x0) * tileSize;
            const py = (y - y0) * tileSize;
            const sortedHigher = Array.from(higherBiomes).sort(
              (a, b) => (BIOME_PRIORITY[a] ?? 0) - (BIOME_PRIORITY[b] ?? 0)
            );

            for (const nb of sortedHigher) {
              fctx.globalCompositeOperation = 'source-over';
              fctx.clearRect(0, 0, s, s);

              if (nB === nb) {
                const g = fctx.createLinearGradient(0, 0, 0, blendDepth);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                fctx.fillStyle = g;
                fctx.fillRect(0, 0, s, blendDepth);
              }
              if (sB === nb) {
                const g = fctx.createLinearGradient(0, s, 0, s - blendDepth);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                fctx.fillStyle = g;
                fctx.fillRect(0, s - blendDepth, s, blendDepth);
              }
              if (wB === nb) {
                const g = fctx.createLinearGradient(0, 0, blendDepth, 0);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                fctx.fillStyle = g;
                fctx.fillRect(0, 0, blendDepth, s);
              }
              if (eB === nb) {
                const g = fctx.createLinearGradient(s, 0, s - blendDepth, 0);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                fctx.fillStyle = g;
                fctx.fillRect(s - blendDepth, 0, blendDepth, s);
              }
              const corners: Array<[boolean, number, number]> = [
                [nwB === nb && nB !== nb && wB !== nb, 0, 0],
                [neB === nb && nB !== nb && eB !== nb, s, 0],
                [swB === nb && sB !== nb && wB !== nb, 0, s],
                [seB === nb && sB !== nb && eB !== nb, s, s],
              ];
              for (const [hasCorner, cx, cy] of corners) {
                if (!hasCorner) continue;
                const g = fctx.createRadialGradient(cx, cy, 0, cx, cy, cornerRad);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                fctx.fillStyle = g;
                fctx.fillRect(0, 0, s, s);
              }

              fctx.globalCompositeOperation = 'source-in';
              drawContinuousTerrainOn(fctx, nb, x, y, 0, 0, s, s);
              cctx.drawImage(featherCanvas, 0, 0, s, s, px, py, drawTileSz, drawTileSz);
            }
          }
        }

        // Pass 1c: Organic Painted Beach Shorelines & Shallow Turquoise Shelf
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const tile = state.tiles[y * state.width + x];
            if (tile.terrain !== 'water') continue;

            const px = (x - x0) * tileSize;
            const py = (y - y0) * tileSize;
            const isLand = (tx: number, ty: number) => {
              const nt = tileAt(tx, ty);
              return Boolean(nt && nt.terrain !== 'water');
            };

            const nL = isLand(x, y - 1);
            const sL = isLand(x, y + 1);
            const wL = isLand(x - 1, y);
            const eL = isLand(x + 1, y);
            const nwL = isLand(x - 1, y - 1);
            const neL = isLand(x + 1, y - 1);
            const swL = isLand(x - 1, y + 1);
            const seL = isLand(x + 1, y + 1);

            if (!(nL || sL || wL || eL || nwL || neL || swL || seL)) continue;

            const h = tileHash(x, y);
            const wobbleA = ((h % 11) - 5) * 0.012 * s;
            const wobbleB = (((h >> 4) % 11) - 5) * 0.012 * s;
            const shelf = s * 0.46;
            const sand = s * 0.24;

            cctx.save();
            cctx.beginPath();
            cctx.rect(px, py, drawTileSz, drawTileSz);
            cctx.clip();

            const drawCoastalGlow = (gx0: number, gy0: number, gx1: number, gy1: number) => {
              const g = cctx.createLinearGradient(gx0, gy0, gx1, gy1);
              g.addColorStop(0, 'rgba(64, 212, 224, 0.48)');
              g.addColorStop(0.55, 'rgba(42, 178, 206, 0.22)');
              g.addColorStop(1, 'rgba(30, 140, 180, 0)');
              cctx.fillStyle = g;
              cctx.fillRect(px, py, drawTileSz, drawTileSz);
            };
            if (nL) drawCoastalGlow(px, py, px, py + shelf);
            if (sL) drawCoastalGlow(px, py + tileSize, px, py + tileSize - shelf);
            if (wL) drawCoastalGlow(px, py, px + shelf, py);
            if (eL) drawCoastalGlow(px + tileSize, py, px + tileSize - shelf, py);

            const cornerGlows: Array<[boolean, number, number]> = [
              [nwL && !nL && !wL, px, py],
              [neL && !nL && !eL, px + tileSize, py],
              [swL && !sL && !wL, px, py + tileSize],
              [seL && !sL && !eL, px + tileSize, py + tileSize],
            ];
            for (const [on, cx, cy] of cornerGlows) {
              if (!on) continue;
              const g = cctx.createRadialGradient(cx, cy, 0, cx, cy, shelf * 1.05);
              g.addColorStop(0, 'rgba(64, 212, 224, 0.46)');
              g.addColorStop(0.55, 'rgba(42, 178, 206, 0.18)');
              g.addColorStop(1, 'rgba(30, 140, 180, 0)');
              cctx.fillStyle = g;
              cctx.fillRect(px, py, drawTileSz, drawTileSz);
            }
            cctx.restore();

            fctx.globalCompositeOperation = 'source-over';
            fctx.clearRect(0, 0, s, s);

            const paintEdgeBeach = (
              gx0: number,
              gy0: number,
              gx1: number,
              gy1: number,
              drawPath: () => void
            ) => {
              const g = fctx.createLinearGradient(gx0, gy0, gx1, gy1);
              g.addColorStop(0, 'rgba(255,255,255,1)');
              g.addColorStop(0.68, 'rgba(255,255,255,0.92)');
              g.addColorStop(0.88, 'rgba(255,255,255,0.45)');
              g.addColorStop(1, 'rgba(255,255,255,0)');
              fctx.fillStyle = g;
              fctx.beginPath();
              drawPath();
              fctx.closePath();
              fctx.fill();
            };

            if (nL) {
              paintEdgeBeach(0, 0, 0, sand + s * 0.08, () => {
                fctx.moveTo(0, 0);
                fctx.lineTo(s, 0);
                fctx.lineTo(s, sand + wobbleB);
                fctx.quadraticCurveTo(s * 0.5, sand + s * 0.07 + wobbleA, 0, sand - wobbleB);
              });
            }
            if (sL) {
              paintEdgeBeach(0, s, 0, s - sand - s * 0.08, () => {
                fctx.moveTo(0, s);
                fctx.lineTo(s, s);
                fctx.lineTo(s, s - sand + wobbleA);
                fctx.quadraticCurveTo(s * 0.5, s - sand - s * 0.07 + wobbleB, 0, s - sand - wobbleA);
              });
            }
            if (wL) {
              paintEdgeBeach(0, 0, sand + s * 0.08, 0, () => {
                fctx.moveTo(0, 0);
                fctx.lineTo(0, s);
                fctx.lineTo(sand + wobbleA, s);
                fctx.quadraticCurveTo(sand + s * 0.07 + wobbleB, s * 0.5, sand - wobbleA, 0);
              });
            }
            if (eL) {
              paintEdgeBeach(s, 0, s - sand - s * 0.08, 0, () => {
                fctx.moveTo(s, 0);
                fctx.lineTo(s, s);
                fctx.lineTo(s - sand + wobbleB, s);
                fctx.quadraticCurveTo(s - sand - s * 0.07 + wobbleA, s * 0.5, s - sand - wobbleB, 0);
              });
            }

            const beachCorners: Array<[boolean, number, number, number]> = [
              [nwL, 0, 0, nL && wL ? sand * 1.95 : sand * 1.25],
              [neL, s, 0, nL && eL ? sand * 1.95 : sand * 1.25],
              [swL, 0, s, sL && wL ? sand * 1.95 : sand * 1.25],
              [seL, s, s, sL && eL ? sand * 1.95 : sand * 1.25],
            ];
            for (const [on, cx, cy, rad] of beachCorners) {
              if (!on) continue;
              const g = fctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
              g.addColorStop(0, 'rgba(255,255,255,1)');
              g.addColorStop(0.68, 'rgba(255,255,255,0.9)');
              g.addColorStop(0.9, 'rgba(255,255,255,0.35)');
              g.addColorStop(1, 'rgba(255,255,255,0)');
              fctx.fillStyle = g;
              fctx.beginPath();
              fctx.arc(cx, cy, rad, 0, Math.PI * 2);
              fctx.fill();
            }

            const adjLandBiomes = [
              nL ? getGroundBiome(x, y - 1) : null,
              sL ? getGroundBiome(x, y + 1) : null,
              wL ? getGroundBiome(x - 1, y) : null,
              eL ? getGroundBiome(x + 1, y) : null,
              nwL ? getGroundBiome(x - 1, y - 1) : null,
              neL ? getGroundBiome(x + 1, y - 1) : null,
              swL ? getGroundBiome(x - 1, y + 1) : null,
              seL ? getGroundBiome(x + 1, y + 1) : null,
            ].filter((b): b is TerrainType => Boolean(b && b !== 'water'));

            const isDarkCoast =
              adjLandBiomes.length > 0 &&
              adjLandBiomes.every((b) => b === 'volcanic' || b === 'cursed');

            fctx.globalCompositeOperation = 'source-in';
            drawContinuousTerrainOn(fctx, isDarkCoast ? 'volcanic' : 'dirt', x, y, 0, 0, s, s);
            fctx.globalCompositeOperation = 'source-atop';
            fctx.fillStyle = isDarkCoast ? 'rgba(130, 118, 128, 0.28)' : 'rgba(246, 224, 168, 0.42)';
            fctx.fillRect(0, 0, s, s);

            cctx.drawImage(featherCanvas, 0, 0, s, s, px, py, drawTileSz, drawTileSz);

            const lip = s * 0.16;
            const edgeEntries: Array<['n' | 's' | 'w' | 'e', TerrainType]> = [];
            if (nL) edgeEntries.push(['n', getGroundBiome(x, y - 1)]);
            if (sL) edgeEntries.push(['s', getGroundBiome(x, y + 1)]);
            if (wL) edgeEntries.push(['w', getGroundBiome(x - 1, y)]);
            if (eL) edgeEntries.push(['e', getGroundBiome(x + 1, y)]);

            const byBiome = new Map<TerrainType, Array<'n' | 's' | 'w' | 'e'>>();
            for (const [dir, b] of edgeEntries) {
              if (b === 'water') continue;
              const arr = byBiome.get(b) ?? [];
              arr.push(dir);
              byBiome.set(b, arr);
            }

            for (const [b, dirs] of byBiome.entries()) {
              fctx.globalCompositeOperation = 'source-over';
              fctx.clearRect(0, 0, s, s);
              for (const dir of dirs) {
                if (dir === 'n') {
                  const g = fctx.createLinearGradient(0, 0, 0, lip);
                  g.addColorStop(0, 'rgba(255,255,255,0.96)');
                  g.addColorStop(1, 'rgba(255,255,255,0)');
                  fctx.fillStyle = g;
                  fctx.fillRect(0, 0, s, lip);
                } else if (dir === 's') {
                  const g = fctx.createLinearGradient(0, s, 0, s - lip);
                  g.addColorStop(0, 'rgba(255,255,255,0.96)');
                  g.addColorStop(1, 'rgba(255,255,255,0)');
                  fctx.fillStyle = g;
                  fctx.fillRect(0, s - lip, s, lip);
                } else if (dir === 'w') {
                  const g = fctx.createLinearGradient(0, 0, lip, 0);
                  g.addColorStop(0, 'rgba(255,255,255,0.96)');
                  g.addColorStop(1, 'rgba(255,255,255,0)');
                  fctx.fillStyle = g;
                  fctx.fillRect(0, 0, lip, s);
                } else if (dir === 'e') {
                  const g = fctx.createLinearGradient(s, 0, s - lip, 0);
                  g.addColorStop(0, 'rgba(255,255,255,0.96)');
                  g.addColorStop(1, 'rgba(255,255,255,0)');
                  fctx.fillStyle = g;
                  fctx.fillRect(s - lip, 0, lip, s);
                }
              }
              fctx.globalCompositeOperation = 'source-in';
              drawContinuousTerrainOn(fctx, b, x, y, 0, 0, s, s);
              cctx.drawImage(featherCanvas, 0, 0, s, s, px, py, drawTileSz, drawTileSz);
            }
          }
        }
      }

      // Pass 2: Seamless Cobblestone Roads (include 1-tile neighbor padding so shoulders join across chunk edges!)
      const roadSegments: Array<{ cx: number; cy: number; connected: Array<[number, number]> }> = [];
      const rx0 = Math.max(0, x0 - 1);
      const rx1 = Math.min(state.width - 1, x1 + 1);
      const ry0 = Math.max(0, y0 - 1);
      const ry1 = Math.min(state.height - 1, y1 + 1);
      for (let y = ry0; y <= ry1; y++) {
        for (let x = rx0; x <= rx1; x++) {
          const tile = state.tiles[y * state.width + x];
          if (tile.terrain !== 'road') continue;

          const cx = (x - x0 + 0.5) * tileSize;
          const cy = (y - y0 + 0.5) * tileSize;
          const dirs: Array<[number, number]> = [
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ];
          const connected: Array<[number, number]> = [];
          for (const [dx, dy] of dirs) {
            if (dx !== 0 && dy !== 0) {
              if (isRoadLike(x + dx, y + dy) && !isRoadLike(x + dx, y) && !isRoadLike(x, y + dy)) {
                connected.push([dx, dy]);
              }
            } else if (isRoadLike(x + dx, y + dy)) {
              connected.push([dx, dy]);
            }
          }
          roadSegments.push({ cx, cy, connected });
        }
      }

      if (roadSegments.length > 0) {
        const half = tileSize / 2;
        const rw = tileSize * 0.44;
        cctx.lineCap = 'round';
        cctx.lineJoin = 'round';

        const traceAllRoads = () => {
          cctx.beginPath();
          for (const seg of roadSegments) {
            cctx.moveTo(seg.cx, seg.cy);
            cctx.lineTo(seg.cx + 0.1, seg.cy);
            for (const [dx, dy] of seg.connected) {
              cctx.moveTo(seg.cx, seg.cy);
              cctx.lineTo(seg.cx + dx * half, seg.cy + dy * half);
            }
          }
        };

        cctx.strokeStyle = 'rgba(72, 50, 26, 0.85)';
        cctx.lineWidth = rw + 7;
        traceAllRoads();
        cctx.stroke();

        const roadImg = getTerrainImg('road');
        if (roadImg) {
          const pat = cctx.createPattern(roadImg, 'repeat');
          if (pat) {
            const mat = new DOMMatrix()
              .translate(-x0 * tileSize, -y0 * tileSize)
              .scale(tileSize / 160, tileSize / 160);
            pat.setTransform(mat);
            cctx.strokeStyle = pat;
          } else {
            cctx.strokeStyle = '#c4a674';
          }
        } else {
          cctx.strokeStyle = '#c4a674';
        }
        cctx.lineWidth = rw;
        traceAllRoads();
        cctx.stroke();
      }

      return off;
    };

    const startChunkX = Math.floor(startCol / CHUNK_TILES);
    const endChunkX = Math.floor(endCol / CHUNK_TILES);
    const startChunkY = Math.floor(startRow / CHUNK_TILES);
    const endChunkY = Math.floor(endRow / CHUNK_TILES);

    // Blit terrain chunks 1:1 on exact integer device pixels (zero sub-pixel seam lines at any DPR or pan!)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let cy = startChunkY; cy <= endChunkY; cy++) {
      for (let cx = startChunkX; cx <= endChunkX; cx++) {
        const x0 = cx * CHUNK_TILES;
        const y0 = cy * CHUNK_TILES;
        const x1 = Math.min(state.width - 1, x0 + CHUNK_TILES - 1);
        const y1 = Math.min(state.height - 1, y0 + CHUNK_TILES - 1);

        // Quick check: skip building/drawing terrain chunks that are 100% shrouded in fog!
        let anyExploredInChunk = false;
        for (let ty = y0; ty <= y1 && !anyExploredInChunk; ty++) {
          const rowBase = ty * state.width;
          for (let tx = x0; tx <= x1; tx++) {
            if (human.explored[rowBase + tx]) {
              anyExploredInChunk = true;
              break;
            }
          }
        }
        if (!anyExploredInChunk) continue;

        const key = `${cx},${cy}`;
        let chunkCanvas = terrainChunkCacheRef.current.get(key);
        if (!chunkCanvas) {
          chunkCanvas = buildTerrainChunk(cx, cy);
          if (terrainChunkCacheRef.current.size >= MAX_TERRAIN_CHUNKS) {
            const oldest = terrainChunkCacheRef.current.keys().next().value;
            if (oldest !== undefined) terrainChunkCacheRef.current.delete(oldest);
          }
          terrainChunkCacheRef.current.set(key, chunkCanvas);
        }
        const px0 = Math.round(x0 * tileSize * dpr);
        const py0 = Math.round(y0 * tileSize * dpr);
        ctx.drawImage(chunkCanvas, offsetPxX + px0, offsetPxY + py0);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // ================= PASS 3: 2.5D DEPTH-SORTED WORLD (ROW BY ROW!) =================
    // Drawing mountains, trees, objects, castles, and heroes row-by-row gives genuine 2.5D overlap!
    const objectsByRow = new Map<number, MapObject[]>();
    for (const obj of state.objects) {
      if (obj.consumed || obj.y < startRow - 1 || obj.y > endRow + 1 || obj.x < startCol - 1 || obj.x > endCol + 1)
        continue;
      if (!isExplored(obj.x, obj.y)) continue;
      const arr = objectsByRow.get(obj.y) ?? [];
      arr.push(obj);
      objectsByRow.set(obj.y, arr);
    }

    const townsByRow = new Map<number, typeof state.towns>();
    for (const town of state.towns) {
      if (town.y < startRow - 2 || town.y > endRow + 2 || town.x < startCol - 2 || town.x > endCol + 2) continue;
      if (!isExplored(town.x, town.y)) continue;
      const arr = townsByRow.get(town.y) ?? [];
      arr.push(town);
      townsByRow.set(town.y, arr);
    }

    const heroesByRow = new Map<number, Hero[]>();
    for (const hero of state.heroes) {
      if (hero.y < startRow - 1 || hero.y > endRow + 1 || hero.x < startCol - 1 || hero.x > endCol + 1) continue;
      if (!isExplored(hero.x, hero.y)) continue;
      const arr = heroesByRow.get(hero.y) ?? [];
      arr.push(hero);
      heroesByRow.set(hero.y, arr);
    }

    for (let y = startRow; y <= endRow; y++) {
      // 3a. Terrain Props (Mountains, Trees, Rocks, Lava, Bones) on this row
      for (let x = startCol; x <= endCol; x++) {
        if (!isExplored(x, y)) continue;
        const tile = state.tiles[y * state.width + x];
        const px = offsetX + x * tileSize;
        const py = offsetY + y * tileSize;
        const v = tileHash(x, y) % 8;

        if (tile.terrain === 'mountain') {
          const h = tileHash(x, y);
          const flip = (h & 1) === 1;
          const jitter = 0.94 + ((h >> 3) % 16) * 0.01;
          const sz = tileSize * 1.72 * jitter;
          const mtImg = getScaledSprite('./assets/props/mountain_peak.png', sz * dpr);

          const drawPeak = (cx: number, cy: number, size: number, flipped: boolean) => {
            if (mtImg) {
              ctx.save();
              ctx.translate(cx, cy);
              if (flipped) ctx.scale(-1, 1);
              ctx.drawImage(mtImg, -size / 2, -size / 2, size, size);
              ctx.restore();
            } else {
              const spr = getMapAtlas().mountains[v];
              ctx.drawImage(spr, cx - size / 2, cy - size / 2, size, size);
            }
          };

          // Primary alpine peak
          drawPeak(px + tileSize * 0.5, py + tileSize * 0.46, sz, flip);

          // Continuous interlocking alpine ridges between adjacent mountain tiles!
          const eastMt = tileAt(x + 1, y)?.terrain === 'mountain';
          const southMt = tileAt(x, y + 1)?.terrain === 'mountain';
          const seMt = tileAt(x + 1, y + 1)?.terrain === 'mountain';
          if (eastMt) {
            const rj = 0.92 + ((h >> 5) % 14) * 0.01;
            drawPeak(px + tileSize, py + tileSize * 0.54, tileSize * 1.48 * rj, !flip);
          }
          if (southMt) {
            const rj = 0.92 + ((h >> 7) % 14) * 0.01;
            drawPeak(px + tileSize * 0.5, py + tileSize * 0.96, tileSize * 1.52 * rj, ((h >> 2) & 1) === 1);
          }
          if (seMt && (eastMt || southMt)) {
            drawPeak(px + tileSize, py + tileSize * 0.98, tileSize * 1.5, ((h >> 4) & 1) === 1);
          }
        } else if (tile.decor === 'tree') {
          const isForestBiome = tile.terrain === 'forest';
          const h = tileHash(x, y);
          const flip = (h & 1) === 1;
          const jitter = 0.94 + ((h >>> 2) % 15) * 0.01;
          const forestVariants = [
            './assets/props/tree_forest_1.png',
            './assets/props/tree_forest_2.png',
            './assets/props/tree_forest_3.png',
            './assets/props/tree_forest_4.png',
          ];
          const primaryPath =
            tile.terrain === 'cursed'
              ? './assets/props/tree_dead.png'
              : isForestBiome
                ? forestVariants[(h >>> 3) % forestVariants.length]
                : './assets/props/tree_pine.png';
          const bridgePath =
            tile.terrain === 'cursed'
              ? './assets/props/tree_dead.png'
              : isForestBiome
                ? forestVariants[(h >>> 5) % 2] // Lush elderwood canopies for interlocking walls
                : './assets/props/tree_pine.png';

          // Towering scale on forest terrain so impassable thickets clearly dominate the lighter woodland floor
          const sz = tileSize * (isForestBiome ? 1.82 : 1.48) * jitter;

          const drawTree = (
            cx: number,
            cy: number,
            size: number,
            flipped: boolean,
            imgPath: string
          ) => {
            const img = getScaledSprite(imgPath, size * dpr);
            if (img) {
              // Grounded soft dark canopy shadow underneath impenetrable forest clusters
              if (isForestBiome) {
                ctx.fillStyle = 'rgba(7, 22, 10, 0.34)';
                ctx.beginPath();
                ctx.ellipse(cx, cy + size * 0.34, size * 0.38, size * 0.14, 0, 0, Math.PI * 2);
                ctx.fill();
              }
              if (flipped) {
                ctx.save();
                ctx.translate(cx, cy);
                ctx.scale(-1, 1);
                ctx.drawImage(img, -size / 2, -size / 2, size, size);
                ctx.restore();
              } else {
                ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
              }
            } else {
              const atlas = getMapAtlas();
              const pool =
                tile.terrain === 'cursed'
                  ? atlas.trees.cursed
                  : isForestBiome
                    ? atlas.trees.lush
                    : atlas.trees.pine;
              const spr = pool[v];
              const sw = size * 0.9;
              const sh = sw * (86 / 76);
              ctx.drawImage(spr, cx - sw / 2, cy - sh * 0.5, sw, sh);
            }
          };

          // Primary tree grove sprite (anchored higher on forest terrain for dramatic towering crowns!)
          const anchorY = isForestBiome ? py + tileSize * 0.34 : py + tileSize * 0.44;
          drawTree(px + tileSize * 0.5, anchorY, sz, flip, primaryPath);

          // Interlocking continuous woodland canopy between adjacent forest tiles!
          const eastTree = tileAt(x + 1, y)?.decor === 'tree';
          const southTree = tileAt(x, y + 1)?.decor === 'tree';
          const seTree = tileAt(x + 1, y + 1)?.decor === 'tree';
          const bridgeScale = isForestBiome ? 1.56 : 1.3;
          if (eastTree) {
            const rj = 0.92 + ((h >>> 5) % 14) * 0.01;
            drawTree(
              px + tileSize,
              anchorY + tileSize * 0.06,
              tileSize * bridgeScale * rj,
              !flip,
              bridgePath
            );
          }
          if (southTree) {
            const rj = 0.92 + ((h >>> 7) % 14) * 0.01;
            drawTree(
              px + tileSize * 0.5,
              anchorY + tileSize * 0.48,
              tileSize * (bridgeScale + 0.04) * rj,
              ((h >>> 3) & 1) === 1,
              bridgePath
            );
          }
          if (seTree && (eastTree || southTree)) {
            drawTree(
              px + tileSize,
              anchorY + tileSize * 0.5,
              tileSize * (bridgeScale + 0.02),
              ((h >>> 4) & 1) === 1,
              bridgePath
            );
          }
        } else if (tile.decor === 'rock') {
          const rockPath =
            tile.terrain === 'volcanic'
              ? './assets/props/obs_crystal.png'
              : tile.terrain === 'cursed'
                ? './assets/props/obs_pillar.png'
                : './assets/props/obs_boulder.png';
          const sz = tileSize * 0.92;
          const rockImg = getScaledSprite(rockPath, sz * dpr);
          if (rockImg) {
            ctx.drawImage(rockImg, px + (tileSize - sz) / 2, py + tileSize - sz * 0.9, sz, sz);
          } else {
            const spr = getMapAtlas().rocks[v];
            ctx.drawImage(spr, px, py - tileSize * 0.06, tileSize, tileSize);
          }
        } else if (tile.decor === 'lava') {
          const sz = tileSize * 0.86;
          const crystalImg = getScaledSprite('./assets/props/obs_crystal.png', sz * dpr);
          if (crystalImg) {
            ctx.drawImage(crystalImg, px + (tileSize - sz) / 2, py + tileSize - sz * 0.9, sz, sz);
          } else {
            const spr = getMapAtlas().lava[v];
            ctx.drawImage(spr, px, py, tileSize, tileSize);
          }
        } else if (tile.decor === 'bones') {
          const sz = tileSize * 0.88;
          const pillarImg = getScaledSprite('./assets/props/obs_pillar.png', sz * dpr);
          if (pillarImg) {
            ctx.drawImage(pillarImg, px + (tileSize - sz) / 2, py + tileSize - sz * 0.9, sz, sz);
          } else {
            const spr = getMapAtlas().bones[0];
            ctx.drawImage(spr, px, py, tileSize, tileSize);
          }
        }
      }

      // 3b. Map Objects on this row
      const rowObjs = objectsByRow.get(y);
      if (rowObjs) {
        const selHeroForMarks = state.heroes.find((h) => h.id === state.selectedHeroId) ?? null;
        for (const obj of rowObjs) {
          const px = offsetX + obj.x * tileSize;
          const py = offsetY + obj.y * tileSize;
          const spr = objectSpritePath(obj);
          const scale =
            obj.type === 'mine' || obj.type === 'external_dwelling' || obj.type === 'vault'
              ? 1.28
              : obj.type === 'watchtower'
                ? 1.18
                : obj.type === 'monster'
                  ? 1.12
                  : obj.type === 'resource_pile'
                    ? 0.84
                    : obj.type === 'artifact'
                      ? 0.88
                      : 1.02;
          const img = spr ? getScaledSprite(spr, tileSize * scale * dpr) : null;

          const isVisitedLandmark =
            ((obj.type === 'stat_shrine' || obj.type === 'obelisk') &&
              Boolean(selHeroForMarks?.visitedObjects.includes(obj.id))) ||
            (obj.type === 'watchtower' && Boolean(obj.visitedByPlayerIds?.includes(human.id))) ||
            (obj.type === 'windmill' && Boolean(obj.visitedThisWeek)) ||
            (obj.type === 'fountain_luck' && Boolean(selHeroForMarks && selHeroForMarks.tempLuckBonus >= 1));

          // Ground contact shadow
          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.beginPath();
          ctx.ellipse(px + tileSize / 2, py + tileSize * 0.78, tileSize * 0.34, tileSize * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();

          // Soft warm golden shimmer behind unvisited shrines, obelisks, watchtowers, vaults, windmills, luck fountains & artifacts
          if (
            obj.type === 'artifact' ||
            obj.type === 'vault' ||
            ((obj.type === 'stat_shrine' ||
              obj.type === 'obelisk' ||
              obj.type === 'watchtower' ||
              obj.type === 'fountain_luck' ||
              obj.type === 'windmill') &&
              !isVisitedLandmark)
          ) {
            const pulse = 0.55 + 0.35 * Math.sin(animPhase * 0.35 + obj.x + obj.y);
            const glow = ctx.createRadialGradient(
              px + tileSize / 2,
              py + tileSize * 0.5,
              3,
              px + tileSize / 2,
              py + tileSize * 0.5,
              tileSize * 0.5
            );
            glow.addColorStop(0, `rgba(254, 240, 138, ${0.65 * pulse})`);
            glow.addColorStop(1, 'rgba(234, 179, 8, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(px + tileSize / 2, py + tileSize * 0.5, tileSize * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }

          if (img) {
            const srcW = 'naturalWidth' in img ? img.naturalWidth : img.width;
            const srcH = 'naturalHeight' in img ? img.naturalHeight : img.height;
            const aspect = srcW / Math.max(1, srcH);
            const drawH = tileSize * scale;
            const drawW = obj.type === 'watchtower' ? drawH * aspect : drawH;
            ctx.drawImage(img, px + (tileSize - drawW) / 2, py + tileSize - drawH * 0.9, drawW, drawH);
          } else {
            // Shimmering glowing relic / resource medallion!
            const pulse = 0.65 + 0.35 * Math.sin(animPhase * 0.4 + obj.x);
            if (obj.type === 'artifact') {
              const g = ctx.createRadialGradient(
                px + tileSize / 2,
                py + tileSize / 2,
                2,
                px + tileSize / 2,
                py + tileSize / 2,
                tileSize * 0.48
              );
              g.addColorStop(0, `rgba(254, 240, 138, ${0.75 * pulse})`);
              g.addColorStop(1, 'rgba(234, 179, 8, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(px + tileSize / 2, py + tileSize / 2, tileSize * 0.48, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = 'rgba(28, 19, 12, 0.78)';
            ctx.strokeStyle = obj.type === 'artifact' ? '#fde047' : '#b58932';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px + tileSize / 2, py + tileSize / 2, tileSize * 0.32, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.font = `${Math.round(tileSize * 0.44)}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const icon =
              obj.type === 'monster'
                ? '⚔️'
                : obj.type === 'artifact'
                  ? ARTIFACTS[obj.artifactId ?? '']?.icon ?? '👑'
                  : obj.type === 'campfire'
                    ? '🔥'
                    : obj.resourceType === 'gold'
                      ? '🪙'
                      : obj.resourceType === 'wood'
                        ? '🪵'
                        : obj.resourceType === 'ore'
                          ? '🪨'
                          : obj.resourceType === 'crystal'
                            ? '💎'
                            : obj.resourceType === 'gems'
                              ? '💠'
                              : obj.resourceType === 'mercury'
                                ? '🧪'
                                : '🌋';
            ctx.fillText(icon, px + tileSize / 2, py + tileSize / 2 + 1);
          }

          // Animated Waving Faction Pennant Flag on Owned Mines & External Dwellings!
          if ((obj.type === 'mine' || obj.type === 'external_dwelling') && obj.ownerId) {
            const owner = state.players.find((p) => p.id === obj.ownerId);
            if (owner) {
              const wave = Math.sin(animPhase * 0.55 + obj.x) * 2.5;
              ctx.fillStyle = '#e5e7eb';
              ctx.fillRect(px + tileSize * 0.74, py + 2, 2.5, tileSize * 0.46);
              ctx.fillStyle = owner.hexColor;
              ctx.beginPath();
              ctx.moveTo(px + tileSize * 0.76, py + 3);
              ctx.quadraticCurveTo(px + tileSize * 0.9, py + 6 + wave, px + tileSize * 1.02, py + 9 - wave * 0.6);
              ctx.lineTo(px + tileSize * 0.76, py + 17);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = '#111';
              ctx.lineWidth = 0.8;
              ctx.stroke();
            }
          }
        }
      }

      // 3c. Castles / Towns on this row
      const rowTowns = townsByRow.get(y);
      if (rowTowns) {
        for (const town of rowTowns) {
          const px = offsetX + town.x * tileSize;
          const py = offsetY + town.y * tileSize;
          const f = FACTIONS[town.faction];
          const sz = tileSize * 1.78;
          const img = getScaledSprite(f.castleSprite, sz * dpr);
          const owner = town.ownerId ? state.players.find((p) => p.id === town.ownerId) : null;

          // Ground shadow + royal faction halo
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.beginPath();
          ctx.ellipse(px + tileSize / 2, py + tileSize * 0.76, tileSize * 0.74, tileSize * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();

          if (owner) {
            ctx.strokeStyle = owner.hexColor;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.ellipse(px + tileSize / 2, py + tileSize * 0.76, tileSize * 0.72, tileSize * 0.32, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          if (img) {
            ctx.drawImage(img, px + (tileSize - sz) / 2, py + tileSize - sz * 0.85, sz, sz);
          }

          // Engraved Town Nameplate Ribbon
          ctx.font = 'bold 11px Cinzel, serif';
          const tw = ctx.measureText(town.name).width + 18;
          const rx = px + tileSize / 2 - tw / 2;
          const ry = py + tileSize - 3;
          ctx.fillStyle = 'rgba(22, 15, 9, 0.92)';
          ctx.fillRect(rx, ry, tw, 17);
          ctx.strokeStyle = owner ? owner.hexColor : '#cbd5e1';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(rx, ry, tw, 17);
          ctx.fillStyle = '#fef3c7';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(town.name, px + tileSize / 2, ry + 8.5);
        }
      }

      // 3d. Mounted Heroes on this row (with smooth sub-tile horseback glide + gallop bob!)
      const rowHeroes = heroesByRow.get(y);
      if (rowHeroes) {
        const nowPerf = performance.now();
        for (const hero of rowHeroes) {
          let drawX = hero.x;
          let drawY = hero.y;
          let bobY = 0;
          const anim = heroAnimRef.current.get(hero.id);
          if (anim) {
            const p = Math.min(1, (nowPerf - anim.startTime) / 140);
            drawX = anim.fromX + (anim.toX - anim.fromX) * p;
            drawY = anim.fromY + (anim.toY - anim.fromY) * p;
            bobY = -Math.sin(p * Math.PI) * 3.5;
          }

          const px = offsetX + drawX * tileSize;
          const py = offsetY + drawY * tileSize;
          const owner = state.players.find((p) => p.id === hero.ownerId);
          const isSelected = hero.id === state.selectedHeroId;

          // Ground shadow
          ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
          ctx.beginPath();
          ctx.ellipse(px + tileSize / 2, py + tileSize * 0.76, tileSize * 0.42, tileSize * 0.18, 0, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            const pulse = 1 + Math.sin(animPhase * 0.45) * 0.08;
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.ellipse(
              px + tileSize / 2,
              py + tileSize * 0.76,
              tileSize * 0.46 * pulse,
              tileSize * 0.22 * pulse,
              0,
              0,
              Math.PI * 2
            );
            ctx.stroke();
          }

          if (owner) {
            ctx.fillStyle = `${owner.hexColor}55`;
            ctx.beginPath();
            ctx.ellipse(px + tileSize / 2, py + tileSize * 0.76, tileSize * 0.36, tileSize * 0.16, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          const sz = tileSize * 1.28;
          const img = getScaledSprite(FACTIONS[hero.faction].heroSprite, sz * dpr);
          if (img) {
            ctx.save();
            ctx.translate(px + tileSize / 2, py + tileSize / 2 - 5 + bobY);
            if (hero.facing === 'left') ctx.scale(-1, 1);
            ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
            ctx.restore();
          }
        }
      }
    }

    // ================= PASS 4: DIRECTIONAL ARROW PATH =================
    if (plannedPath.length > 0) {
      const selHero = state.heroes.find((h) => h.id === state.selectedHeroId);
      plannedPath.forEach((step, idx) => {
        const px = offsetX + (step.x + 0.5) * tileSize;
        const py = offsetY + (step.y + 0.5) * tileSize;
        const isLast = idx === plannedPath.length - 1;
        const color = step.dayIndex === 0 ? '#4ade80' : step.dayIndex === 1 ? '#facc15' : '#f87171';

        if (isLast) {
          const destTile = state.tiles[step.y * state.width + step.x];
          const destObj = destTile?.objectId
            ? state.objects.find((o) => o.id === destTile.objectId && !o.consumed)
            : null;
          const isCombatDest = Boolean(
            state.heroes.some((h) => h.x === step.x && h.y === step.y && h.ownerId !== human.id) ||
              state.towns.some((t) => t.x === step.x && t.y === step.y && t.ownerId !== human.id) ||
              (destObj &&
                (destObj.type === 'monster' ||
                  destObj.type === 'vault' ||
                  (destObj.type === 'external_dwelling' &&
                    destObj.ownerId !== human.id &&
                    Boolean(destObj.monsterStack))))
          );

          if (isCombatDest) {
            // Classic HOMM Crossed Swords combat destination emblem!
            const r = tileSize * 0.34;
            ctx.save();
            ctx.translate(px, py);

            // Subtle dark crimson backing disc + day-tier outer ring
            ctx.fillStyle = 'rgba(26, 8, 6, 0.78)';
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#140c06';
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = color;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
            ctx.stroke();

            // Draw two gleaming crossed steel blades with golden crossguards & pommels
            const drawSword = (rot: number) => {
              ctx.save();
              ctx.rotate(rot);
              const bladeTop = -r * 0.88;
              const guardY = r * 0.34;
              const pommelY = r * 0.78;
              const bw = Math.max(2.1, r * 0.14);

              // Blade outline + bright steel fill
              ctx.beginPath();
              ctx.moveTo(0, bladeTop);
              ctx.lineTo(bw, bladeTop + r * 0.24);
              ctx.lineTo(bw * 0.85, guardY);
              ctx.lineTo(-bw * 0.85, guardY);
              ctx.lineTo(-bw, bladeTop + r * 0.24);
              ctx.closePath();
              ctx.fillStyle = '#f1f5f9';
              ctx.strokeStyle = '#0f0906';
              ctx.lineWidth = 2.2;
              ctx.lineJoin = 'round';
              ctx.stroke();
              ctx.fill();

              // Center blade highlight spine
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(0, bladeTop + r * 0.2);
              ctx.lineTo(0, guardY - 1);
              ctx.stroke();

              // Leather grip
              ctx.strokeStyle = '#0f0906';
              ctx.lineWidth = bw * 2.1;
              ctx.beginPath();
              ctx.moveTo(0, guardY);
              ctx.lineTo(0, pommelY);
              ctx.stroke();
              ctx.strokeStyle = '#92400e';
              ctx.lineWidth = bw * 1.1;
              ctx.beginPath();
              ctx.moveTo(0, guardY);
              ctx.lineTo(0, pommelY);
              ctx.stroke();

              // Golden crossguard
              const gw = r * 0.38;
              ctx.strokeStyle = '#0f0906';
              ctx.lineWidth = Math.max(3.6, r * 0.22);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(-gw, guardY);
              ctx.lineTo(gw, guardY);
              ctx.stroke();
              ctx.strokeStyle = '#facc15';
              ctx.lineWidth = Math.max(2.1, r * 0.13);
              ctx.beginPath();
              ctx.moveTo(-gw, guardY);
              ctx.lineTo(gw, guardY);
              ctx.stroke();

              // Golden pommel
              ctx.fillStyle = '#facc15';
              ctx.strokeStyle = '#0f0906';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(0, pommelY, Math.max(2, r * 0.13), 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            };

            drawSword(-Math.PI / 4);
            drawSword(Math.PI / 4);
            ctx.restore();
          } else {
            // Glowing destination reticle for standard movement
            ctx.strokeStyle = '#140c06';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(px, py, tileSize * 0.3, 0, Math.PI * 2);
            ctx.stroke();

            ctx.strokeStyle = color;
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(px, py, tileSize * 0.3, 0, Math.PI * 2);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(px - 7, py - 7);
            ctx.lineTo(px + 7, py + 7);
            ctx.moveTo(px + 7, py - 7);
            ctx.lineTo(px - 7, py + 7);
            ctx.stroke();
          }

          // Multi-day journey badge whenever destination cannot be reached today
          if (step.dayIndex >= 1) {
            const totalDays = step.dayIndex + 1;
            const label = `${totalDays} days`;
            ctx.save();
            ctx.font = 'bold 12px Cinzel, Georgia, serif';
            const tw = ctx.measureText(label).width;
            const padX = 8;
            const bw = tw + padX * 2;
            const bh = 20;
            const placeBelow = py - tileSize * 0.42 - bh < 10;
            const bx = Math.max(6, Math.min(w - bw - 6, px - bw / 2));
            const by = placeBelow ? py + tileSize * 0.42 : py - tileSize * 0.42 - bh;

            // Pill background + crisp border matching day-tier color
            ctx.fillStyle = 'rgba(18, 12, 7, 0.92)';
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, bh, 5);
            ctx.fill();
            ctx.stroke();

            // Subtle pointer notch toward destination reticle
            const tipX = Math.max(bx + 7, Math.min(bx + bw - 7, px));
            ctx.fillStyle = color;
            ctx.beginPath();
            if (placeBelow) {
              ctx.moveTo(tipX - 4, by);
              ctx.lineTo(tipX + 4, by);
              ctx.lineTo(tipX, by - 4);
            } else {
              ctx.moveTo(tipX - 4, by + bh);
              ctx.lineTo(tipX + 4, by + bh);
              ctx.lineTo(tipX, by + bh + 4);
            }
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
            ctx.restore();
          }
        } else {
          // Directional chevron pointing toward next step!
          const prev = idx === 0 ? selHero ?? step : plannedPath[idx - 1];
          const next = plannedPath[idx + 1];
          const angle = Math.atan2(next.y - prev.y, next.x - prev.x);

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(angle);
          ctx.fillStyle = color;
          ctx.strokeStyle = '#1a120a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.lineTo(-5, -6);
          ctx.lineTo(-2, 0);
          ctx.lineTo(-5, 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      });
    }

    // ================= PASS 5: CACHED SOFT FEATHERED SHROUD / FOG OF WAR =================
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let cy = startChunkY; cy <= endChunkY; cy++) {
      for (let cx = startChunkX; cx <= endChunkX; cx++) {
        const x0 = cx * CHUNK_TILES;
        const y0 = cy * CHUNK_TILES;
        const x1 = Math.min(state.width - 1, x0 + CHUNK_TILES - 1);
        const y1 = Math.min(state.height - 1, y0 + CHUNK_TILES - 1);
        const px0 = Math.round(x0 * tileSize * dpr);
        const py0 = Math.round(y0 * tileSize * dpr);
        const px1 = Math.round((x1 + 1) * tileSize * dpr);
        const py1 = Math.round((y1 + 1) * tileSize * dpr);
        const offW = Math.max(1, px1 - px0);
        const offH = Math.max(1, py1 - py0);

        // Fast scan + FNV hash over chunk + 1-tile border to skip fully-explored or fully-shrouded chunks!
        let allExploredWithBorder = true;
        let anyExploredInside = false;
        let fogHash = 2166136261 >>> 0;
        for (let ty = y0 - 1; ty <= y1 + 1; ty++) {
          for (let tx = x0 - 1; tx <= x1 + 1; tx++) {
            const exp = isExplored(tx, ty) ? 1 : 0;
            if (!exp) allExploredWithBorder = false;
            if (exp && tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) {
              anyExploredInside = true;
            }
            fogHash = Math.imul(fogHash ^ exp, 16777619) >>> 0;
          }
        }

        if (allExploredWithBorder) continue;
        if (!anyExploredInside) {
          // One fast integer rect covers any overhanging trees/mountains from neighboring explored chunks!
          ctx.fillStyle = '#0d0a07';
          ctx.fillRect(offsetPxX + px0, offsetPxY + py0, offW, offH);
          continue;
        }

        const fogKey = `${cx},${cy}|${fogHash}`;
        let fogCanvas = fogChunkCacheRef.current.get(fogKey);
        if (!fogCanvas) {
          fogCanvas = document.createElement('canvas');
          fogCanvas.width = offW;
          fogCanvas.height = offH;
          const fgCtx = fogCanvas.getContext('2d');
          if (fgCtx) {
            fgCtx.setTransform(dpr, 0, 0, dpr, x0 * tileSize * dpr - px0, y0 * tileSize * dpr - py0);
            const fade = tileSize * 0.42;
            for (let y = y0; y <= y1; y++) {
              for (let x = x0; x <= x1; x++) {
                const px = (x - x0) * tileSize;
                const py = (y - y0) * tileSize;
                if (!isExplored(x, y)) {
                  fgCtx.fillStyle = '#0d0a07';
                  fgCtx.fillRect(px - 0.5, py - 0.5, tileSize + 1, tileSize + 1);
                  continue;
                }
                const fogN = !isExplored(x, y - 1);
                const fogS = !isExplored(x, y + 1);
                const fogW = !isExplored(x - 1, y);
                const fogE = !isExplored(x + 1, y);

                if (fogN) {
                  const g = fgCtx.createLinearGradient(px, py, px, py + fade);
                  g.addColorStop(0, 'rgba(13, 10, 7, 0.92)');
                  g.addColorStop(1, 'rgba(13, 10, 7, 0)');
                  fgCtx.fillStyle = g;
                  fgCtx.fillRect(px, py, tileSize + 0.5, fade);
                }
                if (fogS) {
                  const g = fgCtx.createLinearGradient(px, py + tileSize, px, py + tileSize - fade);
                  g.addColorStop(0, 'rgba(13, 10, 7, 0.92)');
                  g.addColorStop(1, 'rgba(13, 10, 7, 0)');
                  fgCtx.fillStyle = g;
                  fgCtx.fillRect(px, py + tileSize - fade, tileSize + 0.5, fade);
                }
                if (fogW) {
                  const g = fgCtx.createLinearGradient(px, py, px + fade, py);
                  g.addColorStop(0, 'rgba(13, 10, 7, 0.92)');
                  g.addColorStop(1, 'rgba(13, 10, 7, 0)');
                  fgCtx.fillStyle = g;
                  fgCtx.fillRect(px, py, fade, tileSize + 0.5);
                }
                if (fogE) {
                  const g = fgCtx.createLinearGradient(px + tileSize, py, px + tileSize - fade, py);
                  g.addColorStop(0, 'rgba(13, 10, 7, 0.92)');
                  g.addColorStop(1, 'rgba(13, 10, 7, 0)');
                  fgCtx.fillStyle = g;
                  fgCtx.fillRect(px + tileSize - fade, py, fade, tileSize + 0.5);
                }
              }
            }
          }
          if (fogChunkCacheRef.current.size >= MAX_FOG_CHUNKS) {
            const oldest = fogChunkCacheRef.current.keys().next().value;
            if (oldest !== undefined) fogChunkCacheRef.current.delete(oldest);
          }
          fogChunkCacheRef.current.set(fogKey, fogCanvas);
        }

        ctx.drawImage(fogCanvas, offsetPxX + px0, offsetPxY + py0);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  // Trigger a clean canvas redraw whenever game state, path, zoom, or pause state changes
  useEffect(() => {
    if (!paused) scheduleDraw();
  }, [state, plannedPath, tileSize, paused, scheduleDraw]);

  const screenToTile = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const offsetX = rect.width / 2 - (camRef.current.x + 0.5) * tileSize;
    const offsetY = rect.height / 2 - (camRef.current.y + 0.5) * tileSize;
    const tx = Math.floor((mx - offsetX) / tileSize);
    const ty = Math.floor((my - offsetY) / tileSize);
    if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;
    return { x: tx, y: ty };
  };

  const describeTile = (tx: number, ty: number): string => {
    const human = state.players.find((p) => !p.isAI) ?? state.players[0];
    if (!human.explored[ty * state.width + tx]) return 'Unexplored Shroud';

    const hero = state.heroes.find((h) => h.x === tx && h.y === ty);
    if (hero) {
      const owner = state.players.find((p) => p.id === hero.ownerId);
      return `${hero.name} (Lv.${hero.level} ${hero.title || FACTIONS[hero.faction].name}) — ${owner?.name ?? ''}`;
    }

    const town = state.towns.find((t) => t.x === tx && t.y === ty);
    if (town) {
      const owner = town.ownerId ? state.players.find((p) => p.id === town.ownerId)?.name : 'Neutral';
      return `🏰 ${town.name} (${FACTIONS[town.faction].name} Town • ${owner})`;
    }

    const tile = state.tiles[ty * state.width + tx];
    if (tile.objectId) {
      const obj = state.objects.find((o) => o.id === tile.objectId && !o.consumed);
      if (obj) {
        if (obj.type === 'monster' && obj.monsterStack) {
          const u = UNITS[obj.monsterStack.unitId];
          const selHero: Hero | undefined = state.heroes.find((h) => h.id === state.selectedHeroId);
          let threat = '';
          if (selHero) {
            const myStr = estimateArmyStrength(selHero.army, selHero);
            const mStr = estimateArmyStrength([obj.monsterStack]);
            const ratio = mStr / Math.max(1, myStr);
            threat =
              ratio < 0.45
                ? ' • Threat: Easy'
                : ratio < 0.85
                  ? ' • Threat: Fair'
                  : ratio < 1.35
                    ? ' • Threat: Challenging'
                    : ' • Threat: Deadly!';
          }
          return `${formatStackGroupPhrase(obj.monsterStack.count, u.plural)}${threat}`;
        }
        if (obj.type === 'watchtower') {
          const seen = Boolean(obj.visitedByPlayerIds?.includes(human.id));
          return `Watchtower • ${seen ? 'Already Scouted' : 'Reveals Vast Area'}`;
        }
        if (obj.type === 'external_dwelling' && obj.dwellingUnitId) {
          const du = UNITS[obj.dwellingUnitId];
          const owner = obj.ownerId ? state.players.find((p) => p.id === obj.ownerId)?.name : 'Guarded';
          return `${obj.name} (${du.plural} · ${owner}${obj.ownerId === human.id ? ` · ${obj.availableCount ?? 0} avail` : ''})`;
        }
        if (obj.type === 'vault') {
          return `${obj.name} • Guarded Treasure Vault (Gold & Legendary Relic!)`;
        }
        if (obj.type === 'mine') {
          const owner = obj.ownerId ? state.players.find((p) => p.id === obj.ownerId)?.name : 'Unclaimed';
          return `⛏️ ${obj.name} (${owner})`;
        }
        if (obj.type === 'artifact' && obj.artifactId) {
          const art = ARTIFACTS[obj.artifactId];
          return `${art.icon} ${art.name} (${art.description})`;
        }
        const selHero: Hero | undefined = state.heroes.find((h) => h.id === state.selectedHeroId);
        if (obj.type === 'stat_shrine' || obj.type === 'obelisk') {
          const visited = Boolean(selHero?.visitedObjects.includes(obj.id));
          return `${obj.name} • ${visited ? `Visited by ${selHero!.name}` : 'Not Visited'}`;
        }
        if (obj.type === 'windmill') {
          return `${obj.name} • ${obj.visitedThisWeek ? 'Visited this week' : 'Ready this week'}`;
        }
        if (obj.type === 'fountain_luck') {
          const blessed = Boolean(selHero && selHero.tempLuckBonus >= 1);
          return `${obj.name} • ${blessed ? 'Already Blessed' : 'Not Visited'}`;
        }
        if (obj.type === 'magic_well') {
          const full = Boolean(selHero && selHero.mana >= selHero.maxMana);
          return `${obj.name} • ${full ? 'Mana Full' : 'Restores Mana'}`;
        }
        return obj.name;
      }
    }

    return `${tile.terrain[0].toUpperCase() + tile.terrain.slice(1)} (${tx}, ${ty})`;
  };

  const showTimedInfo = (text: string) => {
    setHoverInfo(text);
    if (infoClearTimerRef.current !== null) window.clearTimeout(infoClearTimerRef.current);
    if (text) {
      infoClearTimerRef.current = window.setTimeout(() => setHoverInfo(''), 4200);
    }
  };

  const clearLongPress = () => {
    if (touchRef.current.longPressTimer !== null) {
      window.clearTimeout(touchRef.current.longPressTimer);
      touchRef.current.longPressTimer = null;
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    dragRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      camStartX: camRef.current.x,
      camStartY: camRef.current.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    if (dragRef.current.dragging) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragRef.current.moved = true;
        camRef.current.x = dragRef.current.camStartX - dx / tileSize;
        camRef.current.y = dragRef.current.camStartY - dy / tileSize;
        scheduleDraw();
      }
      return;
    }
    const pos = screenToTile(e.clientX, e.clientY);
    setHoverInfo(pos ? describeTile(pos.x, pos.y) : '');
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.dragging = false;
    if (wasMoved) {
      scheduleDraw();
    } else {
      const pos = screenToTile(e.clientX, e.clientY);
      if (pos) onTileClick(pos.x, pos.y);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    const pos = screenToTile(e.clientX, e.clientY);
    if (pos) onTileDoubleClick(pos.x, pos.y);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    clearLongPress();
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      touchRef.current = {
        ...touchRef.current,
        active: true,
        moved: true,
        pinching: true,
        longPressed: false,
        pinchStartDist: Math.max(10, dist),
        pinchStartTileSize: tileSize,
        pinchMidX: (t0.clientX + t1.clientX) / 2,
        pinchMidY: (t0.clientY + t1.clientY) / 2,
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        longPressTimer: null,
      };
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const startX = t.clientX;
      const startY = t.clientY;
      touchRef.current = {
        ...touchRef.current,
        active: true,
        moved: false,
        pinching: false,
        longPressed: false,
        startX,
        startY,
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        longPressTimer: window.setTimeout(() => {
          const pos = screenToTile(startX, startY);
          if (pos) {
            touchRef.current.longPressed = true;
            showTimedInfo(describeTile(pos.x, pos.y));
          }
        }, 420),
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchRef.current.active) return;
    if (e.touches.length === 2) {
      clearLongPress();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      if (!touchRef.current.pinching) {
        touchRef.current.pinching = true;
        touchRef.current.moved = true;
        touchRef.current.pinchStartDist = Math.max(10, dist);
        touchRef.current.pinchStartTileSize = tileSize;
        touchRef.current.pinchMidX = midX;
        touchRef.current.pinchMidY = midY;
        touchRef.current.camStartX = camRef.current.x;
        touchRef.current.camStartY = camRef.current.y;
        return;
      }
      const scale = dist / touchRef.current.pinchStartDist;
      const nextTile = Math.round(
        Math.max(28, Math.min(84, touchRef.current.pinchStartTileSize * scale))
      );
      if (nextTile !== tileSize) setTileSize(nextTile);
      const dx = midX - touchRef.current.pinchMidX;
      const dy = midY - touchRef.current.pinchMidY;
      camRef.current.x = touchRef.current.camStartX - dx / nextTile;
      camRef.current.y = touchRef.current.camStartY - dy / nextTile;
      scheduleDraw();
      return;
    }
    if (e.touches.length === 1 && !touchRef.current.pinching) {
      const t = e.touches[0];
      const dx = t.clientX - touchRef.current.startX;
      const dy = t.clientY - touchRef.current.startY;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        clearLongPress();
        touchRef.current.moved = true;
        camRef.current.x = touchRef.current.camStartX - dx / tileSize;
        camRef.current.y = touchRef.current.camStartY - dy / tileSize;
        scheduleDraw();
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    clearLongPress();
    lastTouchEndRef.current = Date.now();
    if (e.touches.length === 0) {
      const { moved, pinching, longPressed, startX, startY } = touchRef.current;
      touchRef.current.active = false;
      touchRef.current.pinching = false;
      if (!moved && !pinching && !longPressed) {
        const changed = e.changedTouches[0];
        const cx = changed ? changed.clientX : startX;
        const cy = changed ? changed.clientY : startY;
        const pos = screenToTile(cx, cy);
        if (pos) {
          showTimedInfo(describeTile(pos.x, pos.y));
          onTileClick(pos.x, pos.y);
        }
      }
    }
  };

  const zoomPct = Math.round((tileSize / defaultTileSize) * 100);
  const humanPlayer = state.players.find((p) => !p.isAI) ?? state.players[0];
  const myHeroes = state.heroes.filter((h) => h.ownerId === humanPlayer.id);
  const selectedHero = myHeroes.find((h) => h.id === state.selectedHeroId) ?? myHeroes[0] ?? null;
  const heroIdx = selectedHero ? myHeroes.findIndex((h) => h.id === selectedHero.id) : -1;
  const canCycleHero = myHeroes.length > 1 && heroIdx >= 0 && Boolean(onSelectHero);
  const cycleHero = (delta: number) => {
    if (!canCycleHero || !onSelectHero) return;
    const nextIdx = (heroIdx + delta + myHeroes.length) % myHeroes.length;
    onSelectHero(myHeroes[nextIdx].id);
  };
  const heroPillSwipe = useHorizontalSwipe({
    enabled: canCycleHero,
    stopPropagation: true,
    onSwipeLeft: () => cycleHero(1),
    onSwipeRight: () => cycleHero(-1),
  });
  const selectedHeroEff = selectedHero ? getHeroEffectiveStats(selectedHero) : null;

  const myTowns = state.towns.filter((t) => t.ownerId === humanPlayer.id);
  const selectedTown = myTowns.find((t) => t.id === selectedTownPillId) ?? myTowns[0] ?? null;
  const townIdx = selectedTown ? myTowns.findIndex((t) => t.id === selectedTown.id) : -1;
  const canCycleTown = myTowns.length > 1 && townIdx >= 0;
  const cycleTown = (delta: number) => {
    if (!canCycleTown) return;
    const nextTown = myTowns[(townIdx + delta + myTowns.length) % myTowns.length];
    setSelectedTownPillId(nextTown.id);
    onJumpCamera?.(nextTown.x, nextTown.y);
  };
  const townPillSwipe = useHorizontalSwipe({
    enabled: !isMobile && canCycleTown,
    stopPropagation: true,
    onSwipeLeft: () => cycleTown(1),
    onSwipeRight: () => cycleTown(-1),
  });

  const pillWidth = isMobile ? 'min(220px, calc(100vw - 148px))' : 244;

  return (
    <div ref={containerRef} className="map-viewport">
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
          cursor: dragRef.current.dragging ? 'grabbing' : 'pointer',
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.dragging = false;
          setHoverInfo('');
        }}
        onDoubleClick={handleDoubleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      />

      {/* Upper-Left Floating Stack: Shared Hero Pill (mobile + desktop) + Town Pill (desktop) */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 8,
          width: pillWidth,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          zIndex: 12,
          pointerEvents: 'none',
        }}
      >
        {/* Shared Selected Hero Pill — fixed width, swipeable via touch or mouse, stacked Move/Mana bars + key stats + all 7 creature slots */}
        {selectedHero && selectedHeroEff && onOpenHeroModal && (
          <div
            className="hmm-panel"
            onClick={(e) => {
              e.stopPropagation();
              if (heroPillSwipe.consumeSwiped()) return;
              onOpenHeroModal();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            {...heroPillSwipe.handlers}
            role="button"
            aria-label={`Open ${selectedHero.name}${canCycleHero ? ' (swipe left or right to switch hero)' : ''}`}
            style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              padding: '5px 6px',
              cursor: 'pointer',
              touchAction: 'none',
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <img
                src={selectedHero.portrait}
                alt={selectedHero.name}
                draggable={false}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 4,
                  border: '1.5px solid #eab308',
                  objectFit: 'cover',
                  flexShrink: 0,
                  display: 'block',
                }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: '1 1 auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 5, minWidth: 0 }}>
                  <div
                    className="font-heading"
                    style={{
                      fontSize: isMobile ? 11.5 : 12.5,
                      color: '#fde047',
                      fontWeight: 700,
                      lineHeight: 1.1,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {selectedHero.name}
                  </div>
                  {canCycleHero && (
                    <span
                      className="font-heading"
                      style={{
                        fontSize: 10,
                        color: '#cbb793',
                        fontWeight: 700,
                        lineHeight: 1,
                        flexShrink: 0,
                      }}
                    >
                      {heroIdx + 1}/{myHeroes.length}
                    </span>
                  )}
                </div>

                {/* Stacked Green Move & Blue Mana Bars on Left + Key Primary Stats on Right */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <div
                    style={{
                      width: isMobile ? 46 : 56,
                      flexShrink: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                    title={`Move ${getDisplayMovement(selectedHero.movement)}/${selectedHeroEff.maxMovement} · Mana ${selectedHero.mana}/${selectedHeroEff.maxMana}`}
                  >
                    <div style={{ height: 5, background: '#111', borderRadius: 3, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${
                            getDisplayMovement(selectedHero.movement) === 0
                              ? 0
                              : Math.min(100, (selectedHero.movement / selectedHeroEff.maxMovement) * 100)
                          }%`,
                          height: '100%',
                          background: '#4ade80',
                        }}
                      />
                    </div>
                    <div style={{ height: 5, background: '#111', borderRadius: 3, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (selectedHero.mana / selectedHeroEff.maxMana) * 100)}%`,
                          height: '100%',
                          background: '#38bdf8',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      flex: '1 1 auto',
                      minWidth: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                      gap: 2,
                      textAlign: 'center',
                      lineHeight: 1,
                    }}
                  >
                    {(
                      [
                        ['ATK', selectedHeroEff.attack, '#fca5a5'],
                        ['DEF', selectedHeroEff.defense, '#93c5fd'],
                        ['PWR', selectedHeroEff.spellPower, '#d8b4fe'],
                        ['KNW', selectedHeroEff.knowledge, '#67e8f9'],
                      ] as const
                    ).map(([lbl, val, col]) => (
                      <div key={lbl} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                        <span style={{ fontSize: 7.5, color: '#bfa982', fontWeight: 700, letterSpacing: '0.02em' }}>
                          {lbl}
                        </span>
                        <span style={{ fontSize: 11, color: col, fontWeight: 700 }}>{val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* All 7 creature slots always visible across full pill width, icons scaled cleanly */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: 2,
                width: '100%',
              }}
            >
              {selectedHero.army.map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    position: 'relative',
                    aspectRatio: '1 / 1',
                    borderRadius: 3,
                    background:
                      s && s.count > 0
                        ? 'radial-gradient(circle, #2b1f15 0%, #140d09 100%)'
                        : 'rgba(14, 9, 5, 0.45)',
                    border:
                      s && s.count > 0
                        ? '1px solid rgba(181, 137, 50, 0.72)'
                        : '1px solid rgba(120, 88, 34, 0.28)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {s && s.count > 0 && (
                    <>
                      <img
                        src={UNITS[s.unitId].sprite}
                        alt={UNITS[s.unitId].name}
                        draggable={false}
                        style={{ width: '86%', height: '86%', objectFit: 'contain', display: 'block' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          right: 0,
                          bottom: 0,
                          background: 'rgba(13, 8, 4, 0.94)',
                          borderTopLeftRadius: 2,
                          color: '#fef3c7',
                          fontSize: 8,
                          fontWeight: 700,
                          lineHeight: 1.05,
                          padding: '0 2px',
                        }}
                      >
                        {s.count}
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Desktop Town Pill — right below Hero Pill, identical width, mouse-swipeable across owned towns */}
        {!isMobile && selectedTown && onOpenTown && (() => {
          const dailyGold = selectedTown.buildings.includes('city_hall')
            ? 2500
            : selectedTown.buildings.includes('town_hall')
              ? 1000
              : 500;
          const garrisonCount = selectedTown.garrison.reduce((sum, s) => sum + (s ? s.count : 0), 0);
          const availUnitsCount = Object.values(selectedTown.availableUnits).reduce((a, b) => a + (b || 0), 0);
          const townMaxed = isTownMaxedOut(selectedTown);
          const townBuildDot = getTownBuildDotStatus(state, selectedTown);
          const f = FACTIONS[selectedTown.faction];
          const visitingHero =
            (selectedTown.visitingHeroId
              ? state.heroes.find((h) => h.id === selectedTown.visitingHeroId)
              : null) ??
            state.heroes.find(
              (h) => h.ownerId === selectedTown.ownerId && h.x === selectedTown.x && h.y === selectedTown.y
            ) ??
            null;

          type BuildingPillSlot = {
            key: string;
            sprite: string;
            label: string;
            level: number;
            maxLevel: number;
          };

          const hallLv = selectedTown.buildings.includes('city_hall')
            ? 2
            : selectedTown.buildings.includes('town_hall')
              ? 1
              : 0;
          const fortLv = selectedTown.buildings.includes('castle')
            ? 3
            : selectedTown.buildings.includes('citadel')
              ? 2
              : selectedTown.buildings.includes('fort')
                ? 1
                : 0;
          const mageLv = selectedTown.buildings.includes('mage_guild_3')
            ? 3
            : selectedTown.buildings.includes('mage_guild_2')
              ? 2
              : selectedTown.buildings.includes('mage_guild_1')
                ? 1
                : 0;
          const hasTavern = selectedTown.buildings.includes('tavern');
          const hasMarket = selectedTown.buildings.includes('marketplace');

          const civicSlots: BuildingPillSlot[] = [
            {
              key: 'hall',
              sprite: getTownBuildingSprite(selectedTown.faction, hallLv === 2 ? 'city_hall' : 'town_hall'),
              label: hallLv === 2 ? 'City Hall (+2,500g/day)' : hallLv === 1 ? 'Town Hall (+1,000g/day)' : 'Town Hall — Not built',
              level: hallLv,
              maxLevel: 2,
            },
            {
              key: 'fort',
              sprite: getTownBuildingSprite(
                selectedTown.faction,
                fortLv === 3 ? 'castle' : fortLv === 2 ? 'citadel' : 'fort'
              ),
              label:
                fortLv === 3
                  ? 'Castle (Lv. 3 Fortification)'
                  : fortLv === 2
                    ? 'Citadel (Lv. 2 Fortification)'
                    : fortLv === 1
                      ? 'Fort (Lv. 1 Fortification)'
                      : 'Fort — Not built',
              level: fortLv,
              maxLevel: 3,
            },
            {
              key: 'mage',
              sprite: getTownBuildingSprite(
                selectedTown.faction,
                mageLv === 3 ? 'mage_guild_3' : mageLv === 2 ? 'mage_guild_2' : 'mage_guild_1'
              ),
              label: mageLv > 0 ? `Mage Guild Lv. ${mageLv}/3` : 'Mage Guild — Not built',
              level: mageLv,
              maxLevel: 3,
            },
            {
              key: 'tavern',
              sprite: getTownBuildingSprite(selectedTown.faction, 'tavern'),
              label: hasTavern ? 'Tavern (Built)' : 'Tavern — Not built',
              level: hasTavern ? 1 : 0,
              maxLevel: 1,
            },
            {
              key: 'market',
              sprite: getTownBuildingSprite(selectedTown.faction, 'marketplace'),
              label: hasMarket ? 'Marketplace (Built)' : 'Marketplace — Not built',
              level: hasMarket ? 1 : 0,
              maxLevel: 1,
            },
          ];

          const dwellingSlots: BuildingPillSlot[] = ([1, 2, 3, 4, 5, 6] as const).map((tier) => {
            const bId = `dwelling_${tier}` as BuildingId;
            const built = selectedTown.buildings.includes(bId);
            const upgLv = getTownDwellingLevel(selectedTown, tier);
            const maxUpg = getMaxDwellingUpgradeLevel(selectedTown.faction, tier);
            const unitId = getTownActiveUnitId(selectedTown, tier);
            const unitName = UNITS[unitId]?.plural ?? `Tier ${tier}`;
            return {
              key: bId,
              sprite: getTownBuildingSprite(selectedTown.faction, bId),
              label: built
                ? `${f.dwellingNames[tier - 1]} — ${unitName}${maxUpg > 0 ? ` (Lv. ${1 + upgLv}/${1 + maxUpg})` : ''}`
                : `${f.dwellingNames[tier - 1]} (T${tier}) — Not built`,
              level: built ? 1 + upgLv : 0,
              maxLevel: 1 + maxUpg,
            };
          });

          const renderBuildingSlot = (slot: BuildingPillSlot) => {
            const built = slot.level > 0;
            const maxedSlot = built && slot.level >= slot.maxLevel;
            return (
              <DelayedTooltip key={slot.key} content={slot.label}>
                <div
                  style={{
                    position: 'relative',
                    height: 26,
                    borderRadius: 3,
                    background: built
                      ? 'radial-gradient(circle, #352517 0%, #150e09 100%)'
                      : 'rgba(14, 9, 5, 0.48)',
                    border: maxedSlot
                      ? '1px solid rgba(212, 166, 58, 0.82)'
                      : built
                        ? '1px solid rgba(156, 118, 48, 0.65)'
                        : '1px solid rgba(120, 88, 34, 0.24)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <img
                    src={slot.sprite}
                    alt={slot.label}
                    draggable={false}
                    style={{
                      width: '88%',
                      height: '88%',
                      objectFit: 'contain',
                      display: 'block',
                      opacity: built ? 1 : 0.24,
                      filter: built ? undefined : 'grayscale(0.95)',
                    }}
                  />
                  {built && slot.maxLevel > 1 && (
                    <div
                      style={{
                        position: 'absolute',
                        right: 1,
                        bottom: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        padding: '1px 2px',
                        borderRadius: 3,
                        background: 'rgba(10, 7, 4, 0.88)',
                      }}
                    >
                      {Array.from({ length: slot.maxLevel }).map((_, i) => (
                        <span
                          key={i}
                          style={{
                            width: 3.5,
                            height: 3.5,
                            borderRadius: '50%',
                            background:
                              i < slot.level
                                ? maxedSlot
                                  ? '#4ade80'
                                  : '#fde047'
                                : 'rgba(203, 213, 225, 0.28)',
                            boxShadow:
                              i < slot.level
                                ? maxedSlot
                                  ? '0 0 3px rgba(74, 222, 128, 0.8)'
                                  : '0 0 3px rgba(253, 224, 71, 0.7)'
                                : undefined,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </DelayedTooltip>
            );
          };

          return (
            <div
              className="hmm-panel"
              onClick={(e) => {
                e.stopPropagation();
                if (townPillSwipe.consumeSwiped()) return;
                onOpenTown(selectedTown.id);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              {...townPillSwipe.handlers}
              role="button"
              aria-label={`Open ${selectedTown.name}${canCycleTown ? ' (swipe left or right to switch town)' : ''}`}
              style={{
                position: 'relative',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: '5px 6px',
                cursor: 'pointer',
                touchAction: 'none',
                pointerEvents: 'auto',
              }}
            >
              {townBuildDot && (
                <span
                  className={`mobile-badge-dot ${
                    townBuildDot === 'green' ? 'mobile-badge-dot-green' : 'mobile-badge-dot-red'
                  }`}
                  style={{ top: 5, right: 5 }}
                  aria-hidden="true"
                />
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 4,
                    border: '1.5px solid #b58932',
                    background: 'radial-gradient(circle, #2b1f15 0%, #140d09 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={f.castleSprite}
                    alt={selectedTown.name}
                    draggable={false}
                    style={{ width: 30, height: 30, objectFit: 'contain', display: 'block' }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: '1 1 auto' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 5,
                      minWidth: 0,
                      paddingRight: townBuildDot ? 12 : 0,
                    }}
                  >
                    <div
                      className="font-heading"
                      style={{
                        fontSize: 12.5,
                        color: '#fde047',
                        fontWeight: 700,
                        lineHeight: 1.1,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {selectedTown.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      {townMaxed && (
                        <span style={{ fontSize: 9.5, color: '#86efac', fontWeight: 700, lineHeight: 1 }}>
                          Maxed
                        </span>
                      )}
                      {canCycleTown && (
                        <span
                          className="font-heading"
                          style={{
                            fontSize: 10,
                            color: '#cbb793',
                            fontWeight: 700,
                            lineHeight: 1,
                          }}
                        >
                          {townIdx + 1}/{myTowns.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Key Town Numbers: Daily Gold · Total Garrison Troops · Total Available Troops */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 4,
                      fontSize: 11,
                      lineHeight: 1.1,
                      color: '#e5d4b3',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ color: '#fde047', fontWeight: 700 }}>+{dailyGold.toLocaleString()}g</span>
                    <span style={{ color: garrisonCount > 0 ? '#93c5fd' : '#94a3b8', fontWeight: 600 }}>
                      {garrisonCount} garr
                    </span>
                    <span style={{ color: availUnitsCount > 0 ? '#86efac' : '#94a3b8', fontWeight: 600 }}>
                      {availUnitsCount} avail
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 1: 5 Core Civic / Defense / Magic Buildings (same width & gap as Row 2) + Visiting Hero portrait */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                  gap: 2,
                  width: '100%',
                  alignItems: 'center',
                }}
              >
                {civicSlots.map(renderBuildingSlot)}
                <div
                  style={{
                    height: 26,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                  }}
                >
                  {visitingHero && onOpenHeroModal && (
                    <DelayedTooltip
                      content={`${visitingHero.name} (Lv.${visitingHero.level}) — Click to open Hero Sheet`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (townPillSwipe.consumeSwiped()) return;
                          onOpenHeroModal(visitingHero.id);
                        }}
                        aria-label={`Open visiting hero ${visitingHero.name}`}
                        style={{
                          width: 26,
                          height: 26,
                          padding: 0,
                          borderRadius: 4,
                          border: '1.5px solid #d4a63a',
                          background: '#140d09',
                          overflow: 'hidden',
                          cursor: 'pointer',
                          flexShrink: 0,
                          display: 'block',
                          boxShadow: '0 0 6px rgba(212, 166, 58, 0.35)',
                        }}
                      >
                        <img
                          src={visitingHero.portrait}
                          alt={visitingHero.name}
                          draggable={false}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            objectPosition: 'center top',
                            display: 'block',
                          }}
                        />
                      </button>
                    </DelayedTooltip>
                  )}
                </div>
              </div>

              {/* Row 2: 6 Creature Dwellings T1–T6 (with upgrade level pips) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                  gap: 2,
                  width: '100%',
                }}
              >
                {dwellingSlots.map(renderBuildingSlot)}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Map Zoom Controls */}
      <div
        className="hmm-panel map-zoom-controls"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: isMobile ? 8 : 10,
          right: isMobile ? 'max(8px, env(safe-area-inset-right))' : 10,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: 4,
          zIndex: 12,
        }}
      >
        <DelayedTooltip content="Zoom Out (-)">
          <button
            className="hmm-btn hmm-btn-sm"
            style={{ padding: isMobile ? '4px 10px' : '2px 9px', fontSize: 15, lineHeight: 1.1 }}
            disabled={tileSize <= 28}
            onClick={() => setTileSize((prev) => Math.max(28, prev - 6))}
          >
            −
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Reset Zoom (0)">
          <button
            className="hmm-btn hmm-btn-sm"
            style={{
              padding: isMobile ? '5px 7px' : '3px 7px',
              fontSize: 12,
              minWidth: 44,
              fontFamily: 'Crimson Pro, Georgia, serif',
              fontWeight: 700,
            }}
            onClick={() => setTileSize(defaultTileSize)}
          >
            {zoomPct}%
          </button>
        </DelayedTooltip>
        <DelayedTooltip content="Zoom In (+)">
          <button
            className="hmm-btn hmm-btn-sm"
            style={{ padding: isMobile ? '4px 10px' : '2px 9px', fontSize: 15, lineHeight: 1.1 }}
            disabled={tileSize >= 84}
            onClick={() => setTileSize((prev) => Math.min(84, prev + 6))}
          >
            +
          </button>
        </DelayedTooltip>
      </div>

      {hoverInfo && <div className="map-tooltip-bar">{hoverInfo}</div>}
    </div>
  );
};
