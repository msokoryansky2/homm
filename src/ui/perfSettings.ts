export type PerfMode = 'fast' | 'balanced' | 'high';

export interface PerfProfile {
  mode: PerfMode;
  maxDpr: number;
  combatActiveFps: number;
  combatIdleFps: number;
  /** Number of strip-mesh slices for winged/swaying combat sprites (0 = fast transform-only) */
  combatWingStrips: number;
  /** Whether to run strip-mesh deformation during idle combat stance */
  combatIdleStripMesh: boolean;
  /** Adventure map ambient shimmer/flag redraw interval in ms */
  mapAmbientMs: number;
  /** Adventure map hero walk slide FPS */
  mapMoveFps: number;
  /** Title screen animated backdrop FPS */
  titleFps: number;
  /** Strip width/height in source px for waving flag/cape/hair on title screen */
  titleStripPx: number;
}

const STORAGE_KEY = 'hires_medium_might_perf_mode_v1';

const PROFILES: Record<PerfMode, PerfProfile> = {
  fast: {
    mode: 'fast',
    maxDpr: 1,
    combatActiveFps: 24,
    combatIdleFps: 4,
    combatWingStrips: 0,
    combatIdleStripMesh: false,
    mapAmbientMs: 380,
    mapMoveFps: 24,
    titleFps: 18,
    titleStripPx: 6,
  },
  balanced: {
    mode: 'balanced',
    maxDpr: 1.5,
    combatActiveFps: 30,
    combatIdleFps: 10,
    combatWingStrips: 6,
    combatIdleStripMesh: false,
    mapAmbientMs: 240,
    mapMoveFps: 30,
    titleFps: 24,
    titleStripPx: 4,
  },
  high: {
    mode: 'high',
    maxDpr: 2,
    combatActiveFps: 60,
    combatIdleFps: 24,
    combatWingStrips: 10,
    combatIdleStripMesh: true,
    mapAmbientMs: 160,
    mapMoveFps: 60,
    titleFps: 30,
    titleStripPx: 3,
  },
};

function detectSoftwareOrLowPowerEnv(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

  // Check Linux ARM (e.g. Linux-in-Android / proot / Crostini on ARM tablets)
  const ua = navigator.userAgent || '';
  const plat = (navigator.platform || '').toLowerCase();
  const isLinuxArm =
    (/linux/i.test(ua) && /(aarch64|arm64|armv[678])/i.test(ua + ' ' + plat)) ||
    /android/i.test(ua);

  // Probe WebGL renderer once to detect software rasterizers (llvmpipe, SwiftShader, softpipe, etc.)
  let isSoftwareGpu = false;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const gl =
      (c.getContext('webgl') as WebGLRenderingContext | null) ||
      (c.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      isSoftwareGpu = true;
    } else {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = String(
        (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || ''
      ).toLowerCase();
      if (
        renderer.includes('llvmpipe') ||
        renderer.includes('softpipe') ||
        renderer.includes('swrast') ||
        renderer.includes('swiftshader') ||
        renderer.includes('software') ||
        renderer.includes('microsoft basic render') ||
        renderer.includes('virgl')
      ) {
        isSoftwareGpu = true;
      }
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }
  } catch {
    // Ignore probe errors
  }

  return isSoftwareGpu || isLinuxArm;
}

const autoDetectedLowEnd = detectSoftwareOrLowPowerEnv();

function loadInitialMode(): PerfMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'fast' || saved === 'balanced' || saved === 'high') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return autoDetectedLowEnd ? 'fast' : 'balanced';
}

let currentMode: PerfMode = loadInitialMode();
const listeners = new Set<() => void>();

function syncRootClass(mode: PerfMode): void {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.classList.remove('perf-fast', 'perf-balanced', 'perf-high');
  el.classList.add(`perf-${mode}`);
}

syncRootClass(currentMode);

export function getPerfMode(): PerfMode {
  return currentMode;
}

export function getPerfProfile(): PerfProfile {
  return PROFILES[currentMode];
}

export function isAutoDetectedLowEnd(): boolean {
  return autoDetectedLowEnd;
}

export function getEffectiveDpr(): number {
  if (typeof window === 'undefined') return 1;
  return Math.min(window.devicePixelRatio || 1, PROFILES[currentMode].maxDpr);
}

export function setPerfMode(mode: PerfMode): void {
  if (currentMode === mode) return;
  currentMode = mode;
  syncRootClass(mode);
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  for (const fn of listeners) fn();
}

export function cyclePerfMode(): PerfMode {
  const order: PerfMode[] = ['fast', 'balanced', 'high'];
  const next = order[(order.indexOf(currentMode) + 1) % order.length];
  setPerfMode(next);
  return next;
}

export function subscribePerfMode(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const PERF_MODE_LABELS: Record<PerfMode, { label: string; short: string; desc: string }> = {
  fast: {
    label: 'Fast (Tablet / Eco)',
    short: 'Fast',
    desc: '1x resolution, 24fps combat, minimal idle redraws & lightweight CSS for maximum smoothness on tablets and software rendering.',
  },
  balanced: {
    label: 'Balanced',
    short: 'Balanced',
    desc: '1.5x max resolution, 30fps combat animations & cached map chunks for smooth play with crisp visuals.',
  },
  high: {
    label: 'High Quality',
    short: 'High',
    desc: 'Up to 2x Retina resolution, 60fps combat animations & full cloth/wing mesh detail.',
  },
};
