import { TerrainType } from '../engine/types';

/**
 * Procedural Painterly Offscreen Tile & Prop Atlas.
 * Pre-renders lush multi-layered gouache terrain tiles (4 variations per biome)
 * and 2.5D storybook trees, mountains, rocks, and landmarks onto offscreen canvases
 * so the Adventure Map renders at 60fps with rich fairytale depth instead of flat squares.
 */

const TILE_PX = 64;
const VARIANTS = 8;

function hash2d(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export interface MapAtlas {
  terrain: Record<TerrainType, HTMLCanvasElement[]>;
  trees: {
    lush: HTMLCanvasElement[];
    pine: HTMLCanvasElement[];
    cursed: HTMLCanvasElement[];
  };
  mountains: HTMLCanvasElement[];
  rocks: HTMLCanvasElement[];
  lava: HTMLCanvasElement[];
  bones: HTMLCanvasElement[];
}

let cachedAtlas: MapAtlas | null = null;

function createTerrainTile(terrain: TerrainType, v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE_PX, TILE_PX);
  const s = v * 97 + terrain.charCodeAt(0) * 13;

  const baseColors: Record<TerrainType, [string, string, string, string]> = {
    // [base, sunlit patch, shadow patch, accent speck]
    grass: ['#4e8f35', '#65aa43', '#3b7427', '#86c954'],
    forest: ['#2e6935', '#3d8041', '#1f4f28', '#569c4f'],
    volcanic: ['#463848', '#5c4959', '#2f2433', '#7a4b45'],
    cursed: ['#34403c', '#45544d', '#242d2b', '#4b6b5d'],
    dirt: ['#8f6d42', '#a88352', '#6f512d', '#bfa06d'],
    road: ['#bda172', '#d4ba8c', '#9c8054', '#e3cea6'],
    water: ['#1d6ea3', '#2d89c2', '#13517d', '#7cd1f9'],
    mountain: ['#505549', '#616658', '#3c4038', '#787b75'],
  };

  const [base, light, dark, accent] = baseColors[terrain];
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE_PX, TILE_PX);

  // Painterly dappled gouache blotches (seamless wrap across edges!)
  for (let i = 0; i < 18; i++) {
    const px = hash2d(i, 1, s) * TILE_PX;
    const py = hash2d(i, 2, s) * TILE_PX;
    const rx = 8 + hash2d(i, 3, s) * 16;
    const ry = 5 + hash2d(i, 4, s) * 11;
    const rot = hash2d(i, 5, s) * Math.PI;
    ctx.fillStyle = i % 2 === 0 ? light : dark;
    ctx.globalAlpha = 0.24 + hash2d(i, 6, s) * 0.16;

    // Draw wrapped copies so edges tile seamlessly
    for (const ox of [-TILE_PX, 0, TILE_PX]) {
      for (const oy of [-TILE_PX, 0, TILE_PX]) {
        if (px + ox + rx < 0 || px + ox - rx > TILE_PX || py + oy + ry < 0 || py + oy - ry > TILE_PX) continue;
        ctx.beginPath();
        ctx.ellipse(px + ox, py + oy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;

  // Biome-specific micro-details
  if (terrain === 'grass' || terrain === 'forest') {
    // Painterly grass tufts
    for (let i = 0; i < 16; i++) {
      const gx = 4 + hash2d(i, 10, s) * (TILE_PX - 8);
      const gy = 8 + hash2d(i, 11, s) * (TILE_PX - 10);
      ctx.strokeStyle = i % 3 === 0 ? accent : dark;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2.5, gy - 5);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 0.5, gy - 6);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 3, gy - 4.5);
      ctx.stroke();
    }
    // Tiny sunlit clover/wildflowers on select grass tiles (25% for natural organic spread)
    if (terrain === 'grass' && v % 4 === 0) {
      const flowerColors = ['#fef08a', '#ffffff', '#f9a8d4', '#93c5fd'];
      for (let i = 0; i < 4; i++) {
        const fx = 6 + hash2d(i, 20, s) * (TILE_PX - 12);
        const fy = 6 + hash2d(i, 21, s) * (TILE_PX - 12);
        ctx.fillStyle = flowerColors[(i + v) % flowerColors.length];
        ctx.beginPath();
        ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Mossy forest leaf litter
    if (terrain === 'forest') {
      for (let i = 0; i < 10; i++) {
        const lx = hash2d(i, 30, s) * TILE_PX;
        const ly = hash2d(i, 31, s) * TILE_PX;
        ctx.fillStyle = i % 2 === 0 ? '#6a8e3f' : '#1b3d20';
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 3.5, 1.8, hash2d(i, 32, s) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  } else if (terrain === 'volcanic') {
    // Basalt cracks & subtle ember veins
    ctx.strokeStyle = '#1b141e';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      const x1 = hash2d(i, 40, s) * TILE_PX;
      const y1 = hash2d(i, 41, s) * TILE_PX;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (hash2d(i, 42, s) - 0.5) * 24, y1 + (hash2d(i, 43, s) - 0.5) * 24);
      ctx.stroke();
    }
    // Warm obsidian pebbles & tiny ember glow
    for (let i = 0; i < 8; i++) {
      const px = hash2d(i, 44, s) * TILE_PX;
      const py = hash2d(i, 45, s) * TILE_PX;
      ctx.fillStyle = i === 0 && v === 0 ? '#f97316' : '#6c5a70';
      ctx.beginPath();
      ctx.arc(px, py, i === 0 && v === 0 ? 2 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (terrain === 'cursed') {
    // Eerie withered turf & ghostly lichen patches
    for (let i = 0; i < 12; i++) {
      const gx = hash2d(i, 50, s) * TILE_PX;
      const gy = hash2d(i, 51, s) * TILE_PX;
      ctx.strokeStyle = i % 3 === 0 ? '#5c7c6c' : '#1b2421';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 4);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 2, gy - 4.5);
      ctx.stroke();
    }
  } else if (terrain === 'water') {
    // Soft painted wave shimmer
    for (let i = 0; i < 7; i++) {
      const wx = 6 + hash2d(i, 60, s) * (TILE_PX - 18);
      const wy = 8 + hash2d(i, 61, s) * (TILE_PX - 14);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(186, 230, 253, 0.42)' : 'rgba(12, 58, 94, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 6, wy - 2.5, wx + 13, wy);
      ctx.stroke();
    }
  } else if (terrain === 'dirt') {
    for (let i = 0; i < 12; i++) {
      const px = hash2d(i, 70, s) * TILE_PX;
      const py = hash2d(i, 71, s) * TILE_PX;
      ctx.fillStyle = i % 2 === 0 ? accent : dark;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(px, py, 2.8, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  return c;
}

function createLushTreeSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(76, 86);
  const s = v * 31 + 7;

  // Ground shadow
  ctx.fillStyle = 'rgba(10, 22, 8, 0.38)';
  ctx.beginPath();
  ctx.ellipse(40, 74, 24, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Draw a mini fairytale grove of 2-3 overlapping oaks!
  const drawOak = (cx: number, cy: number, sc: number) => {
    // Trunk with bark highlight
    ctx.fillStyle = '#4e2f16';
    ctx.strokeStyle = '#241409';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 5 * sc, cy + 20 * sc);
    ctx.quadraticCurveTo(cx - 3 * sc, cy + 6 * sc, cx - 3 * sc, cy);
    ctx.lineTo(cx + 4 * sc, cy);
    ctx.quadraticCurveTo(cx + 4 * sc, cy + 8 * sc, cx + 7 * sc, cy + 20 * sc);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7c4d25';
    ctx.fillRect(cx - 2 * sc, cy + 2 * sc, 2.5 * sc, 15 * sc);

    // Canopy shadow base
    const puffs = [
      [-12, 0, 13],
      [12, 1, 12],
      [0, -9, 15],
      [-7, -11, 12],
      [8, -10, 12],
      [0, 3, 13],
    ];
    ctx.fillStyle = '#154722';
    for (const [dx, dy, r] of puffs) {
      ctx.beginPath();
      ctx.arc(cx + dx * sc, cy + (dy + 2) * sc, r * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    // Mid emerald foliage
    ctx.fillStyle = '#247332';
    for (const [dx, dy, r] of puffs) {
      ctx.beginPath();
      ctx.arc(cx + dx * sc, cy + dy * sc, r * 0.9 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sunlit golden-green crown highlights (top-left light source)
    ctx.fillStyle = '#53a843';
    for (const [dx, dy, r] of [
      [-8, -12, 9],
      [2, -14, 10],
      [-13, -3, 7],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + dx * sc, cy + dy * sc, r * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#89cc56';
    ctx.beginPath();
    ctx.arc(cx - 5 * sc, cy - 14 * sc, 5.5 * sc, 0, Math.PI * 2);
    ctx.fill();
  };

  drawOak(26 + hash2d(1, v, s) * 6, 44, 0.78);
  drawOak(52 - hash2d(2, v, s) * 6, 48, 0.74);
  drawOak(38, 52, 0.95);
  return c;
}

function createPineTreeSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(76, 86);

  ctx.fillStyle = 'rgba(8, 20, 10, 0.4)';
  ctx.beginPath();
  ctx.ellipse(39, 75, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawPine = (cx: number, baseY: number, h: number, w: number) => {
    ctx.fillStyle = '#4a2b14';
    ctx.fillRect(cx - 3, baseY - 12, 6, 13);

    const tiers = 4;
    for (let t = 0; t < tiers; t++) {
      const ty = baseY - 10 - t * (h * 0.21);
      const tw = w * (1 - t * 0.2);
      const th = h * 0.34;
      // Dark right/bottom side
      ctx.fillStyle = '#124026';
      ctx.beginPath();
      ctx.moveTo(cx, ty - th);
      ctx.lineTo(cx + tw, ty);
      ctx.lineTo(cx - tw, ty);
      ctx.closePath();
      ctx.fill();
      // Sunlit left slope
      ctx.fillStyle = t >= 2 ? '#348a47' : '#216937';
      ctx.beginPath();
      ctx.moveTo(cx, ty - th);
      ctx.lineTo(cx + tw * 0.15, ty);
      ctx.lineTo(cx - tw, ty);
      ctx.closePath();
      ctx.fill();
      // Crisp dark outline
      ctx.strokeStyle = '#0c2617';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, ty - th);
      ctx.lineTo(cx + tw, ty);
      ctx.lineTo(cx - tw, ty);
      ctx.closePath();
      ctx.stroke();
    }
  };

  drawPine(23 + (v % 2) * 4, 67, 46, 15);
  drawPine(53 - (v % 2) * 3, 69, 44, 14);
  drawPine(38, 75, 56, 18);
  return c;
}

function createCursedTreeSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(76, 86);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(38, 74, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gnarled dead gothic oak with eerie teal mist wisps
  ctx.strokeStyle = '#1a191c';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 74);
  ctx.quadraticCurveTo(34 + (v % 2) * 6, 54, 38, 36);
  ctx.stroke();

  ctx.strokeStyle = '#47434a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(38, 73);
  ctx.quadraticCurveTo(35 + (v % 2) * 5, 54, 38, 36);
  ctx.stroke();

  // Twisted skeletal branches
  const branches = [
    [38, 44, 18, 28, 12, 18],
    [38, 40, 56, 26, 64, 15],
    [38, 36, 30, 18, 24, 10],
    [38, 36, 48, 18, 54, 9],
  ];
  for (const [x0, y0, cx1, cy1, x2, y2] of branches) {
    ctx.strokeStyle = '#1a191c';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx1, cy1, x2, y2);
    ctx.stroke();
    ctx.strokeStyle = '#5c5863';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx1, cy1, x2, y2);
    ctx.stroke();
  }

  // Subtle ghostly green lichen glow
  ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
  ctx.beginPath();
  ctx.arc(38, 30, 18, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function createMountainSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(86, 86);

  const drawPeak = (px: number, py: number, baseW: number, h: number, snow: boolean) => {
    const leftX = px - baseW / 2;
    const rightX = px + baseW / 2;
    const baseY = py;
    const tipY = py - h;

    // Shadow right face
    const gradR = ctx.createLinearGradient(px, tipY, rightX, baseY);
    gradR.addColorStop(0, '#5b5e70');
    gradR.addColorStop(1, '#313340');
    ctx.fillStyle = gradR;
    ctx.beginPath();
    ctx.moveTo(px, tipY);
    ctx.lineTo(rightX, baseY);
    ctx.lineTo(px - baseW * 0.08, baseY + 3);
    ctx.closePath();
    ctx.fill();

    // Sunlit warm-stone left face
    const gradL = ctx.createLinearGradient(leftX, baseY, px, tipY);
    gradL.addColorStop(0, '#706861');
    gradL.addColorStop(0.55, '#998e82');
    gradL.addColorStop(1, '#b8b0a6');
    ctx.fillStyle = gradL;
    ctx.beginPath();
    ctx.moveTo(px, tipY);
    ctx.lineTo(px - baseW * 0.06, baseY + 3);
    ctx.lineTo(leftX, baseY);
    ctx.closePath();
    ctx.fill();

    // Jagged crag ridge line
    ctx.strokeStyle = '#252630';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(px, tipY);
    ctx.lineTo(rightX, baseY);
    ctx.stroke();

    // Snowcap with shaded right half
    if (snow) {
      const sy = tipY + h * 0.34;
      const swL = baseW * 0.19;
      const swR = baseW * 0.19;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(px, tipY + 1);
      ctx.lineTo(px - swL, sy);
      ctx.lineTo(px - swL * 0.35, sy - 4);
      ctx.lineTo(px, sy + 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(px, tipY + 1);
      ctx.lineTo(px + swR, sy);
      ctx.lineTo(px + swR * 0.35, sy - 3);
      ctx.lineTo(px, sy + 2);
      ctx.closePath();
      ctx.fill();
    }
  };

  // Overlapping foothills + grand snow peak mountain cluster
  drawPeak(24 + (v % 2) * 5, 76, 42, 42, false);
  drawPeak(62 - (v % 2) * 4, 77, 42, 46, v % 2 === 0);
  drawPeak(43 + (v % 3 - 1) * 3, 79, 58, 66, true);
  return c;
}

function createRockSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(34, 46, 20, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main mossy boulder
  const grad = ctx.createLinearGradient(16, 20, 48, 48);
  grad.addColorStop(0, '#cbd5e1');
  grad.addColorStop(0.45, '#64748b');
  grad.addColorStop(1, '#334155');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, 44);
  ctx.lineTo(18, 26);
  ctx.lineTo(34 + (v % 2) * 4, 18);
  ctx.lineTo(49, 28);
  ctx.lineTo(52, 44);
  ctx.quadraticCurveTo(32, 49, 14, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Moss cap
  ctx.fillStyle = '#4d7c0f';
  ctx.beginPath();
  ctx.ellipse(29, 24, 9, 4, -0.2, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function createLavaSprite(v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(64, 64);
  // Dark basalt rim
  ctx.fillStyle = '#271a24';
  ctx.beginPath();
  ctx.ellipse(32, 36, 24, 14, (v % 2) * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Glowing magma pool
  const g = ctx.createRadialGradient(32, 35, 3, 32, 35, 20);
  g.addColorStop(0, '#fef08a');
  g.addColorStop(0.5, '#f97316');
  g.addColorStop(1, '#b91c1c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(32, 36, 18, 10, (v % 2) * 0.2, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function createBonesSprite(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(64, 64);
  // Weathered ribcage & skull relic in cursed lands
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(32, 44, 18, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#292524';
  ctx.fillStyle = '#e7e5e4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(28, 34, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(25, 33, 2, 0, Math.PI * 2);
  ctx.arc(31, 33, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(36, 40);
  ctx.lineTo(50, 32);
  ctx.moveTo(38, 32);
  ctx.lineTo(48, 42);
  ctx.stroke();
  return c;
}

export function getMapAtlas(): MapAtlas {
  if (cachedAtlas) return cachedAtlas;
  const terrains: TerrainType[] = [
    'grass',
    'forest',
    'volcanic',
    'cursed',
    'dirt',
    'road',
    'water',
    'mountain',
  ];
  const terrainMap = {} as Record<TerrainType, HTMLCanvasElement[]>;
  for (const t of terrains) {
    terrainMap[t] = Array.from({ length: VARIANTS }, (_, v) => createTerrainTile(t, v));
  }

  cachedAtlas = {
    terrain: terrainMap,
    trees: {
      lush: Array.from({ length: VARIANTS }, (_, v) => createLushTreeSprite(v)),
      pine: Array.from({ length: VARIANTS }, (_, v) => createPineTreeSprite(v)),
      cursed: Array.from({ length: VARIANTS }, (_, v) => createCursedTreeSprite(v)),
    },
    mountains: Array.from({ length: VARIANTS }, (_, v) => createMountainSprite(v)),
    rocks: Array.from({ length: VARIANTS }, (_, v) => createRockSprite(v)),
    lava: Array.from({ length: VARIANTS }, (_, v) => createLavaSprite(v)),
    bones: [createBonesSprite()],
  };
  return cachedAtlas;
}
