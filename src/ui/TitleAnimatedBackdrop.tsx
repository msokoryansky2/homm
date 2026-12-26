import React, { useEffect, useRef } from 'react';
import { getEffectiveDpr, getPerfProfile } from './perfSettings';

const IMG_W = 1280;
const IMG_H = 720;

// Exact ROI of extracted public/assets/title_flag.png inside title_key_art_base.jpg (1280x720)
const FLAG_X0 = 60;
const FLAG_Y0 = 74;
const FLAG_W = 334;
const FLAG_H = 174;
const FLAG_PAD_Y = 34;

// Exact ROI of extracted public/assets/title_hair.png inside title_key_art_base.jpg (1280x720)
const HAIR_X0 = 430;
const HAIR_Y0 = 338;
const HAIR_W = 66;
const HAIR_H = 72;
const HAIR_PAD_Y = 14;

// Exact ROI of extracted public/assets/title_plume.png inside title_key_art_base.jpg (1280x720)
const PLUME_X0 = 202;
const PLUME_Y0 = 202;
const PLUME_W = 80;
const PLUME_H = 56;
const PLUME_PAD_Y = 12;

// Exact ROI of extracted public/assets/title_cape.png inside title_key_art_base.jpg (1280x720)
const CAPE_X0 = 72;
const CAPE_Y0 = 286;
const CAPE_W = 174;
const CAPE_H = 130;
const CAPE_PAD_Y = 18;

// Exact ROI of extracted public/assets/title_tail.png inside title_key_art_base.jpg (1280x720)
const TAIL_X0 = 58;
const TAIL_Y0 = 410;
const TAIL_W = 112;
const TAIL_H = 158;
const TAIL_PAD_X = 12;

// Exact ROIs of extracted Sorceress dress sleeves inside title_key_art_base.jpg (1280x720)
const SLEEVE_R_X0 = 524;
const SLEEVE_R_Y0 = 374;
const SLEEVE_R_W = 46;
const SLEEVE_R_H = 76;
const SLEEVE_L_X0 = 412;
const SLEEVE_L_Y0 = 408;
const SLEEVE_L_W = 66;
const SLEEVE_L_H = 84;
const SLEEVE_PAD = 10;

// Exact ROI & shoulder socket pivots of extracted 3-part Sky Dragon inside title_key_art_base.jpg (1280x720)
const DRAGON_X0 = 1020;
const DRAGON_Y0 = 102;
const DRAGON_W = 204;
const DRAGON_H = 140;
const DRAGON_BODY_PIVOT_X = 96; // torso center inside 204x140
const DRAGON_BODY_PIVOT_Y = 96;
const DRAGON_WL_PIVOT_X = 88; // far-side left wing shoulder socket (1108, 184)
const DRAGON_WL_PIVOT_Y = 82;
const DRAGON_WR_PIVOT_X = 104; // near-side right wing shoulder socket (1124, 185)
const DRAGON_WR_PIVOT_Y = 83;

// Exact center of the Sorceress's glowing crystal staff orb in 1280x720 coordinates
const ORB_X = 607;
const ORB_Y = 278;

// Exact ROI of pixel-matched foreground occluder (gate jamb, near bridge parapet, pine tree, eastern foliage)
const ROAD_OCC_X0 = 994;
const ROAD_OCC_Y0 = 504;
const ROAD_OCC_W = 220;
const ROAD_OCC_H = 164;

interface RoadSample {
  s: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

interface RoadRoute {
  samples: RoadSample[];
  totalLen: number;
}

function buildSmoothRoadRoute(pts: ReadonlyArray<readonly [number, number]>): RoadRoute {
  // Catmull-Rom spline subdivision -> arc-length parameterized table for silky smooth motion around bends
  const dense: Array<{ x: number; y: number }> = [];
  const n = pts.length;
  const subSteps = 10;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < subSteps; k++) {
      const t = k / subSteps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dense.push({ x, y });
    }
  }
  dense.push({ x: pts[n - 1][0], y: pts[n - 1][1] });

  const samples: RoadSample[] = [];
  let accum = 0;
  for (let i = 0; i < dense.length; i++) {
    if (i > 0) {
      accum += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    }
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    const tx = dx / len;
    const ty = dy / len;
    samples.push({ s: accum, x: dense[i].x, y: dense[i].y, tx, ty, nx: -ty, ny: tx });
  }
  return { samples, totalLen: accum };
}

function sampleRoadRoute(route: RoadRoute, sRaw: number): RoadSample {
  const { samples, totalLen } = route;
  const s = Math.max(0, Math.min(totalLen, sRaw));
  // Binary search in monotonic arc-length table
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(1e-5, b.s - a.s);
  const f = clamp01((s - a.s) / span);
  const tx = a.tx + (b.tx - a.tx) * f;
  const ty = a.ty + (b.ty - a.ty) * f;
  const tLen = Math.max(1e-4, Math.hypot(tx, ty));
  const utx = tx / tLen;
  const uty = ty / tLen;
  return {
    s,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: utx,
    ty: uty,
    nx: -uty,
    ny: utx,
  };
}

// Traced centerlines of Castle Gate -> Stone Bridge -> Crossroads -> Valley S-Curve & Eastern Woodland Fork
// Sweeping rounded bends at the fork & lower hairpin so 3D carts and horses turn gracefully without sharp kinks!
const CASTLE_ROAD_ROUTES: readonly RoadRoute[] = [
  buildSmoothRoadRoute([
    [1004, 526.2],
    [1010, 528.8],
    [1024, 534.0],
    [1044, 541.5],
    [1064, 549.0],
    [1084, 556.5],
    [1096, 562.0],
    [1107, 570.0],
    [1118, 578.0],
    [1126, 583.5],
    [1128.5, 588.8],
    [1123.5, 594.5],
    [1114.5, 601.5],
    [1103.5, 609.0],
    [1096.5, 616.5],
    [1095.5, 623.5],
    [1099.8, 630.5],
    [1107.5, 638.0],
    [1116.5, 644.5],
    [1124.0, 649.5],
  ]),
  buildSmoothRoadRoute([
    [1004, 526.2],
    [1010, 528.8],
    [1024, 534.0],
    [1044, 541.5],
    [1064, 549.0],
    [1084, 556.5],
    [1096, 562.0],
    [1107, 570.0],
    [1118, 578.0],
    [1131, 585.2],
    [1146, 589.0],
    [1161, 593.0],
    [1177, 597.0],
    [1192, 600.0],
  ]),
];

// Ground-plane 3D camera projection helper: maps screen tangent (vx, vy) to true 3D heading (ux, uz)
// so carts and horses rotate smoothly in 3D around bends with zero 2D mirror-flip snaps!
const ROAD_CAM_PITCH = 0.48;

function smoothRoadHeading(
  route: RoadRoute,
  s: number,
  dir: 1 | -1,
  halfWindow = 5.5,
  steerBias = 0
): { ux: number; uz: number } {
  const a = sampleRoadRoute(route, s - halfWindow);
  const b = sampleRoadRoute(route, s + halfWindow);
  let dx = (b.x - a.x) * dir;
  let dy = (b.y - a.y) * dir;
  const baseLen = Math.max(1e-4, Math.hypot(dx, dy));
  dx /= baseLen;
  dy /= baseLen;
  // Blend gentle lateral steering yaw so horses & 3D carts visibly nose into their overtaking arc!
  if (Math.abs(steerBias) > 0.001) {
    const mid = sampleRoadRoute(route, s);
    dx += mid.nx * steerBias;
    dy += mid.ny * steerBias;
  }
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  const vx = dx / len;
  const vy = dy / len;
  const rawZ = vy / ROAD_CAM_PITCH;
  const gLen = Math.max(1e-4, Math.hypot(vx, rawZ));
  return { ux: vx / gLen, uz: rawZ / gLen };
}

type RoadTravelerKind = 'walker' | 'pair' | 'rider' | 'cart';

interface RoadTraveler {
  kind: RoadTravelerKind;
  routeIdx: 0 | 1;
  dir: 1 | -1; // +1: leaving castle -> valley, -1: valley -> entering castle
  s: number; // arc-length along route in image pixels
  speed: number; // base image px/sec before perspective foreshortening
  curLane: number; // smoothed lateral offset (in persp-normalized road units) for fluid overtaking & passing!
  phase: number; // gait/wheel animation phase
  waitTimer: number; // >0 while waiting offstage before next departure
  cloakColor: string;
  cloakHi: string;
  cloak2Color: string;
  horseColor: string;
  horseDark: string;
  canopyColor: string;
  hasLance: boolean;
}

const CLOAK_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#2b5185', '#689de0'], // royal knight blue
  ['#96312c', '#d9695b'], // heraldic crimson
  ['#33613c', '#6ba670'], // woodland emerald
  ['#8c6626', '#d9b159'], // merchant ochre-gold
  ['#6e4328', '#a8744d'], // traveler russet
  ['#57426b', '#9378ad'], // royal plum
];

const HORSE_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#683d24', '#3f2213'], // chestnut
  ['#4a2f1e', '#2c1a10'], // dark bay
  ['#cfc5b4', '#9c9282'], // dapple white
  ['#7d5434', '#4d311c'], // warm sorrel
];

const CANOPY_PALETTES = ['#e2d5b9', '#d6c6a4', '#e8dec6', '#cebc98'] as const;

function roadPerspective(y: number): number {
  return 0.94 + clamp01((y - 525) / 120) * 0.74;
}

function roadBaseCruiseLane(s: number, dir: 1 | -1, kind: RoadTravelerKind): number {
  // Narrower stone bridge (s < 96) vs wider dirt valley road (s > 106), smoothly blended!
  const bridgeBlend = clamp01((s - 90) / 18);
  const bridgeLane = kind === 'walker' || kind === 'pair' ? 1.15 : 0.88;
  const dirtLane = kind === 'walker' || kind === 'pair' ? 2.25 : 1.55;
  return dir * (bridgeLane + (dirtLane - bridgeLane) * bridgeBlend);
}

function roadHalfWidthLimit(s: number): number {
  const bridgeBlend = clamp01((s - 90) / 18);
  return 1.65 + (3.65 - 1.65) * bridgeBlend;
}

function travelerBodyHalfWidth(kind: RoadTravelerKind): number {
  if (kind === 'cart') return 1.25;
  if (kind === 'rider') return 0.9;
  if (kind === 'pair') return 0.85;
  return 0.6;
}

function drawTinyWalker(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  facing: number,
  p: number,
  gaitPhase: number,
  cloak: string,
  cloakHi: string,
  hasStaff: boolean,
  alpha: number
) {
  const bob = Math.abs(Math.sin(gaitPhase)) * 0.36 * p;
  const stride = Math.sin(gaitPhase) * 0.62 * p;
  const footY = wy;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft warm-slate contact shadow
  ctx.fillStyle = 'rgba(26, 20, 14, 0.34)';
  ctx.beginPath();
  ctx.ellipse(wx + 0.5 * p, footY + 0.15 * p, 1.35 * p, 0.45 * p, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tiny striding legs
  ctx.strokeStyle = '#2d2219';
  ctx.lineWidth = Math.max(0.55, 0.52 * p);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wx - 0.15 * p, footY - 1.3 * p - bob);
  ctx.lineTo(wx + stride, footY - 0.05 * p);
  ctx.moveTo(wx + 0.15 * p, footY - 1.3 * p - bob);
  ctx.lineTo(wx - stride, footY - 0.05 * p);
  ctx.stroke();

  // Cloak / tunic silhouette
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(wx - 0.75 * p, footY - 1.05 * p - bob);
  ctx.lineTo(wx - 0.48 * p, footY - 3.05 * p - bob);
  ctx.lineTo(wx + 0.52 * p, footY - 3.05 * p - bob);
  ctx.lineTo(wx + 0.78 * p, footY - 1.05 * p - bob);
  ctx.closePath();
  ctx.fill();

  // Sunlit upper-left shoulder rim highlight (matches sunset sky lighting!)
  ctx.fillStyle = cloakHi;
  ctx.fillRect(wx - 0.52 * p, footY - 2.95 * p - bob, 0.55 * p, 1.2 * p);

  // Tiny head
  ctx.fillStyle = '#d7b590';
  ctx.beginPath();
  ctx.arc(wx + 0.05 * facing * p, footY - 3.62 * p - bob, 0.58 * p, 0, Math.PI * 2);
  ctx.fill();
  // Hair / hood cap
  ctx.fillStyle = '#3b281c';
  ctx.beginPath();
  ctx.arc(wx - 0.05 * facing * p, footY - 3.82 * p - bob, 0.52 * p, Math.PI, Math.PI * 2);
  ctx.fill();

  // Occasional walking staff / guard spear
  if (hasStaff) {
    ctx.strokeStyle = '#7c5d3b';
    ctx.lineWidth = Math.max(0.42, 0.34 * p);
    ctx.beginPath();
    ctx.moveTo(wx + 0.65 * facing * p, footY - 0.2 * p);
    ctx.lineTo(wx + 0.92 * facing * p, footY - 4.4 * p - bob);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTinyHorse3D(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  ux: number,
  uz: number,
  p: number,
  trotPhase: number,
  coat: string,
  coatDark: string,
  withRider: { cloak: string; cloakHi: string; hasLance: boolean } | null,
  alpha: number
) {
  const bob = Math.sin(trotPhase * 2) * 0.26 * p;
  const fStride = Math.sin(trotPhase) * 0.82;
  const bStride = Math.sin(trotPhase + Math.PI * 0.85) * 0.82;
  const headNod = Math.sin(trotPhase * 2 - 0.5) * 0.14;
  const capeWave = Math.sin(trotPhase * 2) * 0.24;

  // True 3D projection around (hx, hy): fwd along (ux, uz), right along (-uz, ux), up strictly vertical
  const P = (fwd: number, right: number, up: number) => ({
    x: hx + (fwd * ux - right * uz) * p,
    y: hy + ((fwd * uz + right * ux) * ROAD_CAM_PITCH - up) * p,
    d: fwd * uz + right * ux,
  });

  ctx.save();
  ctx.globalAlpha = alpha;

  // 3D ground shadow ellipse aligned smoothly with horse yaw!
  ctx.fillStyle = 'rgba(26, 20, 14, 0.36)';
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pt = P(Math.cos(a) * 2.4 + 0.35, Math.sin(a) * 1.05 + 0.25, -0.1);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.fill();

  const parts: Array<{ d: number; draw: () => void }> = [];

  // 4 depth-sorted 3D horse legs
  const legSpecs = [
    { fwd: 1.12, right: 0.44, stride: fStride },
    { fwd: 1.12, right: -0.44, stride: -fStride * 0.85 },
    { fwd: -1.15, right: 0.44, stride: bStride },
    { fwd: -1.15, right: -0.44, stride: -bStride * 0.85 },
  ];
  for (const lg of legSpecs) {
    const hip = P(lg.fwd, lg.right, 1.92 + bob / p);
    const hoof = P(lg.fwd + lg.stride, lg.right, 0.02);
    const isFar = hip.d < 0;
    parts.push({
      d: hip.d - 0.15,
      draw: () => {
        ctx.strokeStyle = isFar ? coatDark : coat;
        ctx.lineWidth = Math.max(0.55, 0.5 * p);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hip.x, hip.y);
        ctx.lineTo(hoof.x, hoof.y);
        ctx.stroke();
      },
    });
  }

  // Swishing 3D tail
  {
    const tRoot = P(-1.72, 0, 2.6 + bob / p);
    const tMid = P(-2.35, Math.sin(trotPhase) * 0.22, 2.05 + bob / p);
    const tTip = P(-2.25, Math.sin(trotPhase) * 0.32, 1.2 + bob / p);
    parts.push({
      d: tRoot.d,
      draw: () => {
        ctx.strokeStyle = coatDark;
        ctx.lineWidth = Math.max(0.52, 0.48 * p);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tRoot.x, tRoot.y);
        ctx.quadraticCurveTo(tMid.x, tMid.y, tTip.x, tTip.y);
        ctx.stroke();
      },
    });
  }

  // 3D depth-sorted horse torso segments (rump, barrel, chest) -> smoothly foreshortens in front/rear/3/4 views!
  const segs = [
    { fwd: -1.05, rX: 1.05, rY: 0.92, up: 2.46 },
    { fwd: 0.0, rX: 1.02, rY: 0.9, up: 2.42 },
    { fwd: 1.05, rX: 1.04, rY: 0.94, up: 2.52 },
  ];
  for (const sg of segs) {
    const c = P(sg.fwd, 0, sg.up + bob / p);
    const btm = P(sg.fwd, 0, sg.up - 0.38 + bob / p);
    parts.push({
      d: c.d,
      draw: () => {
        ctx.fillStyle = coat;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, sg.rX * p, sg.rY * p, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = coatDark;
        ctx.beginPath();
        ctx.ellipse(btm.x, btm.y, sg.rX * 0.8 * p, sg.rY * 0.36 * p, 0, 0, Math.PI * 2);
        ctx.fill();
      },
    });
  }

  // Arched 3D horse neck & head
  {
    const nBase = P(1.25, 0, 2.68 + bob / p);
    const nTop = P(2.05, 0, 4.02 + bob / p - headNod);
    const muzzle = P(2.72, 0, 3.45 + bob / p - headNod);
    const jaw = P(2.42, 0, 3.1 + bob / p - headNod);
    const throat = P(1.65, 0, 2.28 + bob / p);
    parts.push({
      d: P(1.95, 0, 3.4).d,
      draw: () => {
        ctx.fillStyle = coat;
        ctx.beginPath();
        ctx.moveTo(nBase.x, nBase.y);
        ctx.lineTo(nTop.x, nTop.y);
        ctx.lineTo(muzzle.x, muzzle.y);
        ctx.lineTo(jaw.x, jaw.y);
        ctx.lineTo(throat.x, throat.y);
        ctx.closePath();
        ctx.fill();
        // Subtle darker mane line along neck crest
        ctx.strokeStyle = coatDark;
        ctx.lineWidth = Math.max(0.45, 0.36 * p);
        ctx.beginPath();
        ctx.moveTo(nBase.x, nBase.y);
        ctx.lineTo(nTop.x, nTop.y);
        ctx.stroke();
      },
    });
  }

  // Harness collar for draft horse (if pulling a wagon)
  if (!withRider) {
    const colTop = P(1.38, 0, 3.15 + bob / p);
    const colL = P(1.52, -0.52, 2.45 + bob / p);
    const colR = P(1.52, 0.52, 2.45 + bob / p);
    parts.push({
      d: P(1.5, 0, 2.6).d + 0.25,
      draw: () => {
        ctx.strokeStyle = '#382213';
        ctx.lineWidth = Math.max(0.55, 0.44 * p);
        ctx.beginPath();
        ctx.moveTo(colL.x, colL.y);
        ctx.lineTo(colTop.x, colTop.y);
        ctx.lineTo(colR.x, colR.y);
        ctx.stroke();
      },
    });
  }

  // Prominent 3D Medieval Rider (cloak, surcoat, steel helm, reins & upright fluttering lance!)
  if (withRider) {
    const saddle = P(-0.12, 0, 3.05 + bob / p);
    const capeTopL = P(-0.45, -0.55, 4.95 + bob / p);
    const capeTopR = P(-0.45, 0.55, 4.95 + bob / p);
    const capeBtmL = P(-2.05, -0.62, 3.15 + bob / p + capeWave);
    const capeBtmR = P(-2.05, 0.62, 3.15 + bob / p + capeWave);

    // Flowing cape depth-sorted behind rider shoulders (naturally shows FULL back of cloak when riding away!)
    parts.push({
      d: P(-1.05, 0, 4.0).d + 0.05,
      draw: () => {
        ctx.fillStyle = withRider.cloak;
        ctx.beginPath();
        ctx.moveTo(capeTopL.x, capeTopL.y);
        ctx.lineTo(capeTopR.x, capeTopR.y);
        ctx.lineTo(capeBtmR.x, capeBtmR.y);
        ctx.lineTo(capeBtmL.x, capeBtmL.y);
        ctx.closePath();
        ctx.fill();
      },
    });

    // Rider torso, saddle blanket, sunlit chest highlight, helm & lance
    const headPos = P(-0.02, 0, 5.72 + bob / p);
    const handPos = P(0.45, 0.35, 4.15 + bob / p);
    const bitPos = P(2.3, 0, 3.45 + bob / p - headNod);
    const lanceBase = P(0.32, 0.48, 3.7 + bob / p);
    const lanceTip = P(1.05, 0.52, 8.25 + bob / p);
    const penTail = P(-0.45, 0.52, 7.65 + bob / p + capeWave * 0.6);
    const penLow = P(0.95, 0.52, 7.25 + bob / p);

    parts.push({
      d: saddle.d + 0.12,
      draw: () => {
        // Saddle blanket accent
        ctx.fillStyle = withRider.cloakHi;
        ctx.fillRect(saddle.x - 0.85 * p, saddle.y - 0.15 * p, 1.7 * p, 0.45 * p);

        // Rider leg/boot on visible side
        const sideSign = ux >= 0 ? 1 : -1;
        const bootTop = P(-0.05, 0.55 * sideSign, 3.0 + bob / p);
        const bootLow = P(0.18, 0.58 * sideSign, 1.85 + bob / p);
        ctx.strokeStyle = '#2a1d14';
        ctx.lineWidth = Math.max(0.55, 0.46 * p);
        ctx.beginPath();
        ctx.moveTo(bootTop.x, bootTop.y);
        ctx.lineTo(bootLow.x, bootLow.y);
        ctx.stroke();

        // Rider surcoat torso
        ctx.fillStyle = withRider.cloak;
        ctx.beginPath();
        ctx.moveTo(saddle.x - 0.66 * p, saddle.y + 0.18 * p);
        ctx.lineTo(saddle.x - 0.6 * p, saddle.y - 2.1 * p);
        ctx.lineTo(saddle.x + 0.6 * p, saddle.y - 2.1 * p);
        ctx.lineTo(saddle.x + 0.66 * p, saddle.y + 0.18 * p);
        ctx.closePath();
        ctx.fill();

        // Crisp sunlit upper-left highlight
        ctx.fillStyle = withRider.cloakHi;
        ctx.fillRect(saddle.x - 0.56 * p, saddle.y - 2.02 * p, 0.64 * p, 1.15 * p);

        // Reins to horse bit
        ctx.strokeStyle = '#332114';
        ctx.lineWidth = Math.max(0.35, 0.24 * p);
        ctx.beginPath();
        ctx.moveTo(handPos.x, handPos.y);
        ctx.lineTo(bitPos.x, bitPos.y);
        ctx.stroke();

        // Rider head / glinting steel knight helm
        ctx.fillStyle = withRider.hasLance ? '#dde4ec' : '#e2c097';
        ctx.beginPath();
        ctx.arc(headPos.x, headPos.y, 0.66 * p, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = withRider.hasLance ? '#7e8b99' : '#3d291c';
        ctx.beginPath();
        ctx.arc(headPos.x, headPos.y - 0.16 * p, 0.58 * p, Math.PI * 0.95, Math.PI * 2.05);
        ctx.fill();

        // Upright knight lance + fluttering heraldic pennant!
        if (withRider.hasLance) {
          ctx.strokeStyle = '#ddd0b6';
          ctx.lineWidth = Math.max(0.48, 0.36 * p);
          ctx.beginPath();
          ctx.moveTo(lanceBase.x, lanceBase.y);
          ctx.lineTo(lanceTip.x, lanceTip.y);
          ctx.stroke();
          ctx.fillStyle = withRider.cloakHi;
          ctx.beginPath();
          ctx.moveTo(lanceTip.x, lanceTip.y);
          ctx.lineTo(penTail.x, penTail.y);
          ctx.lineTo(penLow.x, penLow.y);
          ctx.closePath();
          ctx.fill();
        }
      },
    });
  }

  parts.sort((a, b) => a.d - b.d);
  for (let i = 0; i < parts.length; i++) parts[i].draw();
  ctx.restore();
}

function drawTinyWagon3D(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  hx: number,
  hy: number,
  ux: number,
  uz: number,
  hUx: number,
  hUz: number,
  p: number,
  wheelAngle: number,
  canopyColor: string,
  driverCloak: string,
  alpha: number
) {
  const jolt = Math.sin(wheelAngle * 2.2) * 0.12;
  const halfW = 1.15;
  const bedRear = -2.45;
  const bedFront = 2.25;
  const cRear = -2.42;
  const cFront = 1.55;
  const bedBtm = 1.05 + jolt;
  const bedTop = 2.25 + jolt;
  const archSpring = 3.55 + jolt;
  const archPeak = 4.65 + jolt;

  // True 3D projection for wagon local (fwd, right, up)
  const P = (fwd: number, right: number, up: number) => ({
    x: wx + (fwd * ux - right * uz) * p,
    y: wy + ((fwd * uz + right * ux) * ROAD_CAM_PITCH - up) * p,
    d: fwd * uz + right * ux,
  });

  // Helper for draft horse attachment points in horse's own 3D frame!
  const HP = (fwd: number, right: number, up: number) => ({
    x: hx + (fwd * hUx - right * hUz) * p,
    y: hy + ((fwd * hUz + right * hUx) * ROAD_CAM_PITCH - up) * p,
  });

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. 3D projected ground shadow under wagon
  ctx.fillStyle = 'rgba(24, 18, 12, 0.36)';
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pt = P(Math.cos(a) * 2.85 + 0.25, Math.sin(a) * 1.45 + 0.25, -0.05);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.fill();

  // Helper to draw a true 3D perspective spoked wheel at (fwd, right, radius)
  const drawWheel3D = (wFwd: number, wRight: number, r: number, spinDir: number) => {
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const pt = P(wFwd + Math.cos(a) * r, wRight, r + Math.sin(a) * r);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(32, 22, 14, 0.34)';
    ctx.fill();
    ctx.strokeStyle = '#332215';
    ctx.lineWidth = Math.max(0.55, 0.42 * p);
    ctx.stroke();

    // 2 rotating 3D cross-spokes
    ctx.strokeStyle = '#7e5a38';
    ctx.lineWidth = Math.max(0.36, 0.26 * p);
    for (let k = 0; k < 2; k++) {
      const a = wheelAngle * spinDir + k * Math.PI * 0.5;
      const p1 = P(wFwd - Math.cos(a) * r * 0.85, wRight, r - Math.sin(a) * r * 0.85);
      const p2 = P(wFwd + Math.cos(a) * r * 0.85, wRight, r + Math.sin(a) * r * 0.85);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  };

  // Which side & end face the camera?
  // Starboard (+halfW) faces camera when ux > 0; Port (-halfW) faces camera when ux < 0
  const nearSide = ux >= 0 ? halfW : -halfW;
  const farSide = -nearSide;
  const spinDir = ux >= 0 ? 1 : -1;

  // 2. Twin wooden hitch shafts linking wagon front corners to draft horse harness!
  const sL1 = P(bedFront, -0.58, bedBtm + 0.55);
  const sR1 = P(bedFront, 0.58, bedBtm + 0.55);
  const sL2 = HP(1.25, -0.52, 2.32);
  const sR2 = HP(1.25, 0.52, 2.32);
  ctx.strokeStyle = '#5a3a20';
  ctx.lineWidth = Math.max(0.52, 0.4 * p);
  ctx.beginPath();
  ctx.moveTo(sL1.x, sL1.y);
  ctx.lineTo(sL2.x, sL2.y);
  ctx.moveTo(sR1.x, sR1.y);
  ctx.lineTo(sR2.x, sR2.y);
  ctx.stroke();

  // 3. Far-side wheels (behind wagon body)
  drawWheel3D(-1.55, farSide * 1.06, 1.06, spinDir);
  drawWheel3D(1.52, farSide * 1.06, 0.92, spinDir);

  // 4. 3D Wooden Wagon Bed (visible side panel + visible front/rear board!)
  const drawQuad = (
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number },
    fill: string
  ) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fill();
  };

  // Visible wooden side panel
  drawQuad(
    P(bedRear, nearSide, bedBtm),
    P(bedFront, nearSide, bedBtm),
    P(bedFront, nearSide, bedTop),
    P(bedRear, nearSide, bedTop),
    '#5e3b21'
  );
  // Warm sunlit wood rail along top edge of bed
  drawQuad(
    P(bedRear, nearSide, bedTop - 0.28),
    P(bedFront, nearSide, bedTop - 0.28),
    P(bedFront, nearSide, bedTop),
    P(bedRear, nearSide, bedTop),
    '#8c5f37'
  );
  // Visible front or rear wooden tailgate board (seamlessly appears as wagon turns toward/away from camera!)
  if (uz > 0.05) {
    drawQuad(
      P(bedFront, -halfW, bedBtm),
      P(bedFront, halfW, bedBtm),
      P(bedFront, halfW, bedTop),
      P(bedFront, -halfW, bedTop),
      '#6d4728'
    );
  } else if (uz < -0.05) {
    drawQuad(
      P(bedRear, -halfW, bedBtm),
      P(bedRear, halfW, bedBtm),
      P(bedRear, halfW, bedTop),
      P(bedRear, -halfW, bedTop),
      '#4f311b'
    );
  }

  // 5. Tiny driver sitting on front bench (drawn behind canopy if going away, in front of canopy if coming toward us!)
  const drawDriver = () => {
    const drv = P(1.88, 0.05, bedTop);
    const reinsEnd = HP(2.15, 0, 3.5);
    // Reins to draft horse
    ctx.strokeStyle = 'rgba(54, 34, 18, 0.7)';
    ctx.lineWidth = Math.max(0.32, 0.22 * p);
    ctx.beginPath();
    ctx.moveTo(drv.x, drv.y - 0.85 * p);
    ctx.lineTo(reinsEnd.x, reinsEnd.y);
    ctx.stroke();

    ctx.fillStyle = driverCloak;
    ctx.fillRect(drv.x - 0.45 * p, drv.y - 1.28 * p, 0.9 * p, 1.28 * p);
    ctx.fillStyle = '#dbb892';
    ctx.beginPath();
    ctx.arc(drv.x, drv.y - 1.65 * p, 0.44 * p, 0, Math.PI * 2);
    ctx.fill();
  };
  if (uz < 0) drawDriver();

  // 6. True 3D Arched Barrel-Vault Canvas Canopy (6-segment curved arch extruded from cRear to cFront!)
  const archPts = (fwd: number) => {
    const arr: Array<{ x: number; y: number; d: number }> = [];
    // Left base -> curved vault arch -> right base
    arr.push(P(fwd, -halfW, bedTop - 0.05));
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      const a = Math.PI - (k / steps) * Math.PI; // PI -> 0
      const r = Math.cos(a) * halfW;
      const u = archSpring + Math.sin(a) * (archPeak - archSpring);
      arr.push(P(fwd, r, u));
    }
    arr.push(P(fwd, halfW, bedTop - 0.05));
    return arr;
  };
  const backRing = archPts(cRear);
  const frontRing = archPts(cFront);

  // Fill every strip of the 3D vaulted canvas shell, sorted back-to-front by strip depth!
  const shellQuads: Array<{ d: number; idx: number; shade: number }> = [];
  for (let k = 0; k < backRing.length - 1; k++) {
    const avgD = (backRing[k].d + backRing[k + 1].d + frontRing[k].d + frontRing[k + 1].d) * 0.25;
    // Top vault segments brightest, vertical lower side panels slightly warmer/shaded
    const isTop = k >= 2 && k <= 5;
    shellQuads.push({ d: avgD, idx: k, shade: isTop ? 0 : 1 });
  }
  shellQuads.sort((a, b) => a.d - b.d);
  for (const q of shellQuads) {
    const k = q.idx;
    drawQuad(backRing[k], frontRing[k], frontRing[k + 1], backRing[k + 1], canopyColor);
    if (q.shade > 0) {
      drawQuad(
        backRing[k],
        frontRing[k],
        frontRing[k + 1],
        backRing[k + 1],
        'rgba(105, 86, 60, 0.24)'
      );
    }
  }

  // Subtle 3D canvas rib hoops along the vaulted roof
  ctx.strokeStyle = 'rgba(116, 94, 66, 0.42)';
  ctx.lineWidth = Math.max(0.35, 0.28 * p);
  for (const frac of [0.33, 0.67]) {
    const ring = archPts(cRear + (cFront - cRear) * frac);
    ctx.beginPath();
    for (let k = 0; k < ring.length; k++) {
      if (k === 0) ctx.moveTo(ring[k].x, ring[k].y);
      else ctx.lineTo(ring[k].x, ring[k].y);
    }
    ctx.stroke();
  }

  // Visible front OR rear arched canvas opening (dark interior shadow — makes 3D rotation immediately pop!)
  const openRing = uz > 0.14 ? frontRing : uz < -0.14 ? backRing : null;
  if (openRing) {
    // Outer canvas rim
    ctx.fillStyle = canopyColor;
    ctx.beginPath();
    for (let k = 0; k < openRing.length; k++) {
      if (k === 0) ctx.moveTo(openRing[k].x, openRing[k].y);
      else ctx.lineTo(openRing[k].x, openRing[k].y);
    }
    ctx.closePath();
    ctx.fill();
    // Recessed dark interior opening inside the arched canvas hoops
    const endFwd = uz > 0 ? cFront : cRear;
    ctx.fillStyle = '#332519';
    ctx.beginPath();
    const inSteps = 6;
    const baseL = P(endFwd, -halfW * 0.76, bedTop + 0.05);
    ctx.moveTo(baseL.x, baseL.y);
    for (let k = 0; k <= inSteps; k++) {
      const a = Math.PI - (k / inSteps) * Math.PI;
      const pt = P(
        endFwd,
        Math.cos(a) * halfW * 0.76,
        archSpring - 0.1 + Math.sin(a) * (archPeak - archSpring - 0.22)
      );
      ctx.lineTo(pt.x, pt.y);
    }
    const baseR = P(endFwd, halfW * 0.76, bedTop + 0.05);
    ctx.lineTo(baseR.x, baseR.y);
    ctx.closePath();
    ctx.fill();
  }

  // Driver sits in front of the front canvas arch when coming toward us!
  if (uz >= 0) drawDriver();

  // 7. Near-side wheels (drawn cleanly on top of the visible wagon side!)
  drawWheel3D(-1.55, nearSide * 1.06, 1.06, spinDir);
  drawWheel3D(1.52, nearSide * 1.06, 0.92, spinDir);

  ctx.restore();
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  rotation: number,
  color: string,
  alpha: number
) {
  if (alpha <= 0.01 || outerR <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

interface TitleAnimatedBackdropProps {
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

export const TitleAnimatedBackdrop: React.FC<TitleAnimatedBackdropProps> = ({ scrollContainerRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollContainerRefLatest = useRef(scrollContainerRef);
  scrollContainerRefLatest.current = scrollContainerRef;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseImg = new Image();
    const flagImg = new Image();
    const hairImg = new Image();
    const plumeImg = new Image();
    const capeImg = new Image();
    const tailImg = new Image();
    const sleeveRImg = new Image();
    const sleeveULImg = new Image();
    const sleeveLLImg = new Image();
    const dragonBodyImg = new Image();
    const dragonWingLImg = new Image();
    const dragonWingRImg = new Image();
    const roadOccImg = new Image();
    let baseReady = false;
    let flagReady = false;
    let hairReady = false;
    let plumeReady = false;
    let capeReady = false;
    let tailReady = false;
    let sleeveRReady = false;
    let sleeveULReady = false;
    let sleeveLLReady = false;
    let dragonBodyReady = false;
    let dragonWingLReady = false;
    let dragonWingRReady = false;
    let roadOccReady = false;
    baseImg.onload = () => {
      baseReady = true;
    };
    flagImg.onload = () => {
      flagReady = true;
    };
    hairImg.onload = () => {
      hairReady = true;
    };
    plumeImg.onload = () => {
      plumeReady = true;
    };
    capeImg.onload = () => {
      capeReady = true;
    };
    tailImg.onload = () => {
      tailReady = true;
    };
    sleeveRImg.onload = () => {
      sleeveRReady = true;
    };
    sleeveULImg.onload = () => {
      sleeveULReady = true;
    };
    sleeveLLImg.onload = () => {
      sleeveLLReady = true;
    };
    dragonBodyImg.onload = () => {
      dragonBodyReady = true;
    };
    dragonWingLImg.onload = () => {
      dragonWingLReady = true;
    };
    dragonWingRImg.onload = () => {
      dragonWingRReady = true;
    };
    roadOccImg.onload = () => {
      roadOccReady = true;
    };
    baseImg.src = './assets/title_key_art_base.jpg';
    flagImg.src = './assets/title_flag.png';
    hairImg.src = './assets/title_hair.png';
    plumeImg.src = './assets/title_plume.png';
    capeImg.src = './assets/title_cape.png';
    tailImg.src = './assets/title_tail.png';
    sleeveRImg.src = './assets/title_sleeve_r.png';
    sleeveULImg.src = './assets/title_sleeve_ul.png';
    sleeveLLImg.src = './assets/title_sleeve_ll.png';
    dragonBodyImg.src = './assets/title_dragon_body.png';
    dragonWingLImg.src = './assets/title_dragon_wing_l.png';
    dragonWingRImg.src = './assets/title_dragon_wing_r.png';
    roadOccImg.src = './assets/title_road_occluder.png';

    // Small reusable offscreen buffers for crisp 1px-2px wave columns/rows!
    const flagBuf = document.createElement('canvas');
    flagBuf.width = FLAG_W + 24;
    flagBuf.height = FLAG_H + FLAG_PAD_Y * 2;
    const fctx = flagBuf.getContext('2d');

    const hairBuf = document.createElement('canvas');
    hairBuf.width = HAIR_W + 14;
    hairBuf.height = HAIR_H + HAIR_PAD_Y * 2;
    const hctx = hairBuf.getContext('2d');

    const plumeBuf = document.createElement('canvas');
    plumeBuf.width = PLUME_W + 14;
    plumeBuf.height = PLUME_H + PLUME_PAD_Y * 2;
    const pctx = plumeBuf.getContext('2d');

    const capeBuf = document.createElement('canvas');
    capeBuf.width = CAPE_W + 16;
    capeBuf.height = CAPE_H + CAPE_PAD_Y * 2;
    const cctx = capeBuf.getContext('2d');

    const tailBuf = document.createElement('canvas');
    tailBuf.width = TAIL_W + TAIL_PAD_X * 2;
    tailBuf.height = TAIL_H + 10;
    const tctx = tailBuf.getContext('2d');

    const sleeveRBuf = document.createElement('canvas');
    sleeveRBuf.width = SLEEVE_R_W + SLEEVE_PAD * 2;
    sleeveRBuf.height = SLEEVE_R_H + 10;
    const srctx = sleeveRBuf.getContext('2d');

    const sleeveLBuf = document.createElement('canvas');
    sleeveLBuf.width = SLEEVE_L_W + SLEEVE_PAD * 2;
    sleeveLBuf.height = SLEEVE_L_H + SLEEVE_PAD * 2;
    const slctx = sleeveLBuf.getContext('2d');

    // Stateful organic stardust pool for the Sorceress's wisp (zero phase-beating clumps; continuous random emission!)
    interface WispMote {
      u: number; // 0..1 progress along wisp (<0 means brief random emission delay before appearing)
      speed: number; // progress per second
      lane: number; // -1..+1 symmetric normal offset across the painted wisp
      wobbleAmp: number;
      wobbleFreq: number;
      phase: number;
      twinkleFreq: number;
      isGold: boolean;
      bloomsToStar: boolean;
      bloomAt: number; // u threshold where the speck gracefully blooms into a tiny star before fading out
      starPeakSize: number;
      speckSize: number;
      rotDir: number;
    }

    const spawnWispMote = (initialStagger?: number): WispMote => ({
      u: initialStagger !== undefined ? initialStagger : -Math.random() * 0.25,
      speed: 0.085 + Math.random() * 0.065,
      lane: (Math.random() - 0.5) * 2,
      wobbleAmp: 1.8 + Math.random() * 2.8,
      wobbleFreq: 0.8 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      twinkleFreq: 2.8 + Math.random() * 3.8,
      isGold: Math.random() < 0.28,
      bloomsToStar: Math.random() < 0.72,
      bloomAt: 0.48 + Math.random() * 0.24,
      starPeakSize: 2.6 + Math.random() * 2.2,
      speckSize: 0.55 + Math.random() * 0.5,
      rotDir: Math.random() < 0.5 ? 1 : -1,
    });

    const wispMotes: WispMote[] = Array.from({ length: 34 }, (_, idx) =>
      spawnWispMote((idx + Math.random() * 0.85) / 34)
    );

    // Stateful two-way medieval traffic traveling between the distant Castle Gate, Stone Bridge & Winding Valley Road!
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const makeTraveler = (
      forcedKind?: RoadTravelerKind,
      forcedDir?: 1 | -1,
      forcedRoute?: 0 | 1,
      initialFrac?: number
    ): RoadTraveler => {
      const roll = Math.random();
      const kind: RoadTravelerKind =
        forcedKind ?? (roll < 0.30 ? 'cart' : roll < 0.64 ? 'rider' : roll < 0.84 ? 'walker' : 'pair');
      const routeIdx: 0 | 1 = forcedRoute ?? (Math.random() < 0.74 ? 0 : 1);
      const dir: 1 | -1 = forcedDir ?? (Math.random() < 0.5 ? 1 : -1);
      const route = CASTLE_ROAD_ROUTES[routeIdx];
      const horse = pick(HORSE_PALETTES);
      // Pair bright contrasting cloak colors for riders so every horseman reads sharply against their mount!
      const cloak =
        kind === 'rider'
          ? pick(CLOAK_PALETTES.slice(0, 4))
          : pick(CLOAK_PALETTES);
      const cloak2 = pick(CLOAK_PALETTES);
      // 3 distinct travel paces so riders overtake carts & pedestrians, and carts overtake walkers!
      const speed =
        kind === 'rider'
          ? 10.0 + Math.random() * 2.2 // brisk canter / courier gallop (fastest)
          : kind === 'cart'
            ? 4.4 + Math.random() * 0.9 // steady merchant wagon roll (medium)
            : 1.35 + Math.random() * 0.45; // leisurely unhurried stroll (~1/3 previous speed)
      const startS =
        initialFrac !== undefined
          ? initialFrac * route.totalLen
          : dir === 1
            ? 0
            : route.totalLen;
      return {
        kind,
        routeIdx,
        dir,
        s: startS,
        speed,
        curLane: roadBaseCruiseLane(startS, dir, kind),
        phase: Math.random() * Math.PI * 2,
        waitTimer: initialFrac !== undefined ? 0 : 0.9 + Math.random() * 2.8,
        cloakColor: cloak[0],
        cloakHi: cloak[1],
        cloak2Color: cloak2[0],
        horseColor: horse[0],
        horseDark: horse[1],
        canopyColor: pick(CANOPY_PALETTES),
        hasLance: kind === 'rider' ? Math.random() < 0.78 : Math.random() < 0.45,
      };
    };

    // Pre-populate 9 gracefully staggered travelers across both directions & forks so overtaking happens organically!
    const travelers: RoadTraveler[] = [
      makeTraveler('cart', 1, 0, 0.22), // merchant wagon rolling across the stone bridge outbound
      makeTraveler('rider', 1, 0, 0.08), // fast knight leaving castle gate, catching up to overtake the wagon!
      makeTraveler('walker', 1, 0, 0.52), // villager strolling slowly down the winding valley road
      makeTraveler('cart', -1, 0, 0.74), // covered cart climbing the sunlit winding bend toward castle
      makeTraveler('rider', -1, 0, 0.90), // fast mounted courier coming from pine woods to overtake the cart!
      makeTraveler('pair', -1, 0, 0.36), // pair of slow pedestrians walking uphill toward the stone bridge
      makeTraveler('walker', -1, 1, 0.78), // villager walking slowly out of eastern woodland trail
      makeTraveler('rider', 1, 1, 0.48), // scout cantering out along the eastern fork
      makeTraveler('cart', -1, 1, 0.62), // supply cart rolling in from eastern woods
    ];

    let rafId = 0;
    let running = true;
    let lastDrawMs = 0;
    let lastNowMs = performance.now();

    const render = (nowMs: number) => {
      if (!running) return;
      rafId = window.requestAnimationFrame(render);
      if (document.hidden || !baseReady) return;

      const perf = getPerfProfile();
      const minFrameMs = 1000 / Math.max(10, perf.titleFps);
      if (lastDrawMs > 0 && nowMs - lastDrawMs < minFrameMs - 2) return;
      lastDrawMs = nowMs;

      const dt = Math.min(0.09, Math.max(0.001, (nowMs - lastNowMs) * 0.001));
      lastNowMs = nowMs;

      const dpr = getEffectiveDpr();
      const stripPx = Math.max(2, perf.titleStripPx);
      const scroller = scrollContainerRefLatest.current?.current ?? null;
      const vw = scroller ? scroller.clientWidth : window.innerWidth;
      const vh = scroller ? scroller.clientHeight : window.innerHeight;
      if (vw <= 0 || vh <= 0) return;
      const targetW = Math.round(vw * dpr);
      const targetH = Math.round(vh * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Exact CSS `background-size: cover` transform, shifted by mobile background-pan scroll when active!
      const scale = Math.max(vw / IMG_W, vh / IMG_H);
      const drawW = IMG_W * scale;
      const drawH = IMG_H * scale;
      let ox = (vw - drawW) * 0.5;
      let oy = (vh - drawH) * 0.5;
      if (scroller) {
        const maxScrollX = Math.max(0, drawW - vw);
        const maxScrollY = Math.max(0, drawH - vh);
        ox = -Math.max(0, Math.min(maxScrollX, scroller.scrollLeft));
        oy = -Math.max(0, Math.min(maxScrollY, scroller.scrollTop));
      }

      const t = nowMs * 0.001;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      // 1. Clean sunset sky & heroes key-art base
      ctx.drawImage(baseImg, ox, oy, drawW, drawH);

      // 1b. Miniature Two-Way Castle Traffic (pedestrians, mounted riders & horse-drawn covered wagons across bridge & valley road!)
      {
        const drawList: Array<{ y: number; draw: () => void }> = [];

        for (let i = 0; i < travelers.length; i++) {
          const tr = travelers[i];
          if (tr.waitTimer > 0) {
            tr.waitTimer -= dt;
            if (tr.waitTimer <= 0) {
              // Avoid bunching right on top of a same-direction traveler near the spawn gate/woods!
              const route = CASTLE_ROAD_ROUTES[tr.routeIdx];
              const spawnS = tr.dir === 1 ? 0 : route.totalLen;
              const tooClose = travelers.some(
                (other, j) =>
                  j !== i &&
                  other.waitTimer <= 0 &&
                  other.dir === tr.dir &&
                  (other.routeIdx === tr.routeIdx || spawnS === 0) &&
                  Math.abs(other.s - spawnS) < 24
              );
              if (tooClose) {
                tr.waitTimer = 1.6;
                continue;
              }
            } else {
              continue;
            }
          }

          const route = CASTLE_ROAD_ROUTES[tr.routeIdx];
          const curSample = sampleRoadRoute(route, tr.s);
          const curPersp = roadPerspective(curSample.y);

          // Fluid spatial steering: swing smoothly around slower travelers during overtaking
          // AND give courteous side-by-side clearance to oncoming travelers!
          const baseLane = roadBaseCruiseLane(tr.s, tr.dir, tr.kind);
          let targetLane = baseLane;
          let speedYield = 1.0;
          const myHalfW = travelerBodyHalfWidth(tr.kind);
          const laneLimit = roadHalfWidthLimit(tr.s);
          const onBridge = tr.s < 98;

          // Check if an oncoming traveler is right next to us (courtesy outward shift!)
          let oncomingNearby = false;
          for (let j = 0; j < travelers.length; j++) {
            if (j === i) continue;
            const other = travelers[j];
            if (other.waitTimer > 0) continue;
            const sharedTrack = other.routeIdx === tr.routeIdx || (tr.s < 146 && other.s < 146);
            if (!sharedTrack) continue;

            const ds = (other.s - tr.s) * tr.dir; // >0 means other is ahead of me
            const absDist = Math.abs(ds);
            const otherHalfW = travelerBodyHalfWidth(other.kind);

            if (other.dir !== tr.dir) {
              // Oncoming traffic: both politely shift slightly outward so they pass cleanly side-by-side!
              if (absDist < 26) {
                oncomingNearby = true;
                const u = clamp01(1 - absDist / 26);
                const bell = u * u * (3 - 2 * u);
                const desiredGap = myHalfW + otherHalfW + (onBridge ? 0.55 : 0.95);
                const curGap = Math.abs(targetLane - other.curLane);
                if (curGap < desiredGap) {
                  targetLane += tr.dir * (desiredGap - curGap) * 0.72 * bell;
                }
              }
            } else if (tr.speed > other.speed + 0.5) {
              // Same direction & I am faster -> anticipate early (-18..+28) and steer smoothly around them!
              if (ds > -20 && ds < 28) {
                const u = ds >= 0 ? clamp01(1 - ds / 28) : clamp01(1 + ds / 20);
                const bell = u * u * (3 - 2 * u);
                const passGap = myHalfW + otherHalfW + (onBridge ? 0.6 : 1.05);
                // Prefer swinging around the road-center side (-tr.dir) of the slower traveler!
                let passLane = other.curLane - tr.dir * passGap;
                // If an oncoming traveler is blocking center lane on the narrow bridge, yield briefly until clear!
                if (onBridge && oncomingNearby && ds > 2 && ds < 16) {
                  speedYield = Math.min(speedYield, 0.45);
                  passLane = baseLane;
                } else if (Math.abs(passLane) > laneLimit) {
                  // Fallback: swing around the outer side if center is tighter
                  passLane = other.curLane + tr.dir * passGap;
                }
                targetLane = targetLane + (passLane - targetLane) * bell;
              }
            } else if (other.speed > tr.speed + 0.5 && absDist < 20) {
              // Slower traveler gently gives a tiny courteous step toward the outer shoulder as someone overtakes!
              const u = clamp01(1 - absDist / 20);
              const bell = u * u * (3 - 2 * u);
              targetLane += tr.dir * (onBridge ? 0.28 : 0.55) * bell;
            }
          }

          targetLane = Math.max(-laneLimit, Math.min(laneLimit, targetLane));
          // Smooth steering damping so every lane change is a graceful curved arc (never a sudden snap!)
          const laneDelta = targetLane - tr.curLane;
          tr.curLane += laneDelta * Math.min(1, dt * 4.2);
          const steerBias = Math.max(-0.32, Math.min(0.32, laneDelta * 0.22));

          // True 3D foreshortened travel speed (slower near castle gate & along steep camera-axis turns!)
          const midHead = smoothRoadHeading(route, tr.s, tr.dir, 6.0, steerBias);
          const foreshorten = Math.hypot(midHead.ux, midHead.uz * ROAD_CAM_PITCH);
          const stepDs = tr.speed * speedYield * (0.72 + 0.28 * curPersp) * (0.55 + 0.45 * foreshorten) * dt;
          tr.s += tr.dir * stepDs;
          tr.phase += stepDs * (tr.kind === 'cart' ? 0.85 : tr.kind === 'rider' ? 1.15 : 2.35);

          if (tr.s < -4 || tr.s > route.totalLen + 4) {
            travelers[i] = makeTraveler();
            continue;
          }

          const sample = sampleRoadRoute(route, tr.s);
          const persp = roadPerspective(sample.y);
          const lanePx = tr.curLane * persp;
          const imgX = sample.x + sample.nx * lanePx;
          const imgY = sample.y + sample.ny * lanePx;

          // Smooth fade inside the dark castle archway (s=0..7) and deep behind the far foliage (last 7px)
          const gateFade = clamp01(tr.s / 7.5);
          const endFade = clamp01((route.totalLen - tr.s) / 7.0);
          // Subtle atmospheric perspective so distant castle-gate travelers sit gently in the golden haze
          const hazeAlpha = 0.84 + 0.14 * clamp01((sample.y - 525) / 95);
          const alpha = gateFade * endFade * hazeAlpha;
          if (alpha <= 0.02) continue;

          // World-to-screen mapping & smooth 3D heading (including gentle overtaking steer yaw!)
          const heading = smoothRoadHeading(route, tr.s, tr.dir, 6.0, steerBias);
          const facing = heading.ux >= 0 ? 1 : -1;
          const p = persp * scale;
          const sx = ox + imgX * scale;
          const sy = oy + imgY * scale;

          if (tr.kind === 'walker') {
            drawList.push({
              y: imgY,
              draw: () =>
                drawTinyWalker(ctx, sx, sy, facing, p, tr.phase, tr.cloakColor, tr.cloakHi, tr.hasLance, alpha),
            });
          } else if (tr.kind === 'pair') {
            // Two tiny companions walking slightly staggered side-by-side!
            const backS = sampleRoadRoute(route, tr.s - tr.dir * 2.4 * persp * foreshorten);
            const backLanePx = (tr.curLane - tr.dir * 0.82) * roadPerspective(backS.y);
            const bx = ox + (backS.x + backS.nx * backLanePx) * scale;
            const by = oy + (backS.y + backS.ny * backLanePx) * scale;
            const bp = roadPerspective(backS.y) * scale;
            drawList.push({
              y: backS.y + backS.ny * backLanePx,
              draw: () =>
                drawTinyWalker(ctx, bx, by, facing, bp, tr.phase + 1.9, tr.cloak2Color, tr.cloakHi, false, alpha),
            });
            drawList.push({
              y: imgY,
              draw: () =>
                drawTinyWalker(ctx, sx, sy, facing, p, tr.phase, tr.cloakColor, tr.cloakHi, tr.hasLance, alpha),
            });
          } else if (tr.kind === 'rider') {
            drawList.push({
              y: imgY,
              draw: () =>
                drawTinyHorse3D(
                  ctx,
                  sx,
                  sy,
                  heading.ux,
                  heading.uz,
                  p,
                  tr.phase,
                  tr.horseColor,
                  tr.horseDark,
                  { cloak: tr.cloakColor, cloakHi: tr.cloakHi, hasLance: tr.hasLance },
                  alpha
                ),
            });
          } else {
            // Articulated 3D Horse-Drawn Covered Wagon: rigid-body foreshortened harness spacing through every bend!
            const horseS = tr.s + tr.dir * 3.55 * persp * foreshorten;
            const wagonS = tr.s - tr.dir * 2.35 * persp * foreshorten;
            const horseSample = sampleRoadRoute(route, horseS);
            const wagonSample = sampleRoadRoute(route, wagonS);
            const hPersp = roadPerspective(horseSample.y);
            const wPersp = roadPerspective(wagonSample.y);
            const hLanePx = tr.curLane * hPersp;
            const wLanePx = tr.curLane * wPersp;
            const hImgX = horseSample.x + horseSample.nx * hLanePx;
            const hImgY = horseSample.y + horseSample.ny * hLanePx;
            const wImgX = wagonSample.x + wagonSample.nx * wLanePx;
            const wImgY = wagonSample.y + wagonSample.ny * wLanePx;

            const hx = ox + hImgX * scale;
            const hy = oy + hImgY * scale;
            const wx = ox + wImgX * scale;
            const wy = oy + wImgY * scale;
            const hHead = smoothRoadHeading(route, horseS, tr.dir, 6.5, steerBias);
            const wHead = smoothRoadHeading(route, wagonS, tr.dir, 7.5, steerBias * 0.65);
            const hp = hPersp * scale;
            const wp = wPersp * scale;

            // Depth-sort 3D horse vs 3D wagon naturally depending on whether coming downhill or climbing uphill!
            drawList.push({
              y: hImgY,
              draw: () =>
                drawTinyHorse3D(
                  ctx,
                  hx,
                  hy,
                  hHead.ux,
                  hHead.uz,
                  hp,
                  tr.phase,
                  tr.horseColor,
                  tr.horseDark,
                  null,
                  alpha
                ),
            });
            drawList.push({
              y: wImgY,
              draw: () =>
                drawTinyWagon3D(
                  ctx,
                  wx,
                  wy,
                  hx,
                  hy,
                  wHead.ux,
                  wHead.uz,
                  hHead.ux,
                  hHead.uz,
                  wp,
                  tr.phase * 0.9,
                  tr.canopyColor,
                  tr.cloakColor,
                  alpha
                ),
            });
          }
        }

        // Painter's depth order (farther/higher Y first -> nearer/lower Y on top)
        drawList.sort((a, b) => a.y - b.y);
        for (let i = 0; i < drawList.length; i++) {
          drawList[i].draw();
        }

        // Exact-pixel foreground occluder (gatehouse left jamb, near stone bridge parapet, tall pine tree, eastern foliage!)
        if (roadOccReady) {
          ctx.drawImage(
            roadOccImg,
            ox + ROAD_OCC_X0 * scale,
            oy + ROAD_OCC_Y0 * scale,
            ROAD_OCC_W * scale,
            ROAD_OCC_H * scale
          );
        }
      }

      // Shared mountain wind gust envelope so the Knight's banner AND Sorceress's hair move in one unified breeze!
      const gust = 0.8 + 0.2 * Math.sin(t * 0.65);

      // 2. Knight's Waving Swallowtail Banner (adaptive strip width -> 5-6x fewer drawImage calls!)
      if (flagReady && fctx) {
        fctx.clearRect(0, 0, flagBuf.width, flagBuf.height);
        fctx.imageSmoothingEnabled = true;
        const strips = Math.max(24, Math.floor(FLAG_W / stripPx));
        const srcStep = FLAG_W / strips;
        const polePinX = FLAG_W - 14;

        for (let i = 0; i < strips; i++) {
          const sx = i * srcStep;
          const xCenter = sx + srcStep * 0.5;
          const u = clamp01((polePinX - xCenter) / (FLAG_W - 22));
          const envelope = Math.pow(u, 1.45) * gust;
          const dy = Math.sin(u * 4.2 - t * 2.6) * 8.5 * envelope;

          fctx.drawImage(
            flagImg,
            sx,
            0,
            srcStep,
            FLAG_H,
            12 + sx,
            FLAG_PAD_Y + dy,
            srcStep + 0.5,
            FLAG_H
          );
        }

        ctx.drawImage(
          flagBuf,
          ox + (FLAG_X0 - 12) * scale,
          oy + (FLAG_Y0 - FLAG_PAD_Y) * scale,
          flagBuf.width * scale,
          flagBuf.height * scale
        );
      }

      // 2b. Sorceress's Flowing Golden Hair
      if (hairReady && hctx) {
        hctx.clearRect(0, 0, hairBuf.width, hairBuf.height);
        hctx.imageSmoothingEnabled = true;
        const strips = Math.max(10, Math.ceil(HAIR_W / stripPx));
        const srcStep = HAIR_W / strips;
        const rootPinX = HAIR_W - 8;

        for (let i = 0; i < strips; i++) {
          const sx = i * srcStep;
          const xCenter = sx + srcStep * 0.5;
          const u = clamp01((rootPinX - xCenter) / (HAIR_W - 12));
          const env = Math.pow(u, 1.42) * gust;
          const dy = Math.sin(u * 4.4 - t * 2.6 + 0.4) * 4.0 * env;

          hctx.drawImage(
            hairImg,
            sx,
            0,
            srcStep,
            HAIR_H,
            7 + sx,
            HAIR_PAD_Y + dy,
            srcStep + 0.5,
            HAIR_H
          );
        }

        ctx.drawImage(
          hairBuf,
          ox + (HAIR_X0 - 7) * scale,
          oy + (HAIR_Y0 - HAIR_PAD_Y) * scale,
          hairBuf.width * scale,
          hairBuf.height * scale
        );
      }

      // 2c. Knight's Helmet Plume
      if (plumeReady && pctx) {
        pctx.clearRect(0, 0, plumeBuf.width, plumeBuf.height);
        pctx.imageSmoothingEnabled = true;
        const strips = Math.max(12, Math.ceil(PLUME_W / stripPx));
        const srcStep = PLUME_W / strips;
        const crestPinX = PLUME_W - 12;

        for (let i = 0; i < strips; i++) {
          const sx = i * srcStep;
          const xCenter = sx + srcStep * 0.5;
          const u = clamp01((crestPinX - xCenter) / (PLUME_W - 16));
          const env = Math.pow(u, 1.48) * gust;
          const dy = Math.sin(u * 4.0 - t * 2.6 + 0.25) * 3.0 * env;

          pctx.drawImage(
            plumeImg,
            sx,
            0,
            srcStep,
            PLUME_H,
            7 + sx,
            PLUME_PAD_Y + dy,
            srcStep + 0.5,
            PLUME_H
          );
        }

        ctx.drawImage(
          plumeBuf,
          ox + (PLUME_X0 - 7) * scale,
          oy + (PLUME_Y0 - PLUME_PAD_Y) * scale,
          plumeBuf.width * scale,
          plumeBuf.height * scale
        );
      }

      // 2d. Knight's Billowing Royal-Blue Cape
      if (capeReady && cctx) {
        cctx.clearRect(0, 0, capeBuf.width, capeBuf.height);
        cctx.imageSmoothingEnabled = true;
        const strips = Math.max(20, Math.ceil(CAPE_W / stripPx));
        const srcStep = CAPE_W / strips;
        const shoulderPinX = CAPE_W - 14;

        for (let i = 0; i < strips; i++) {
          const sx = i * srcStep;
          const xCenter = sx + srcStep * 0.5;
          const u = clamp01((shoulderPinX - xCenter) / (CAPE_W - 18));
          const env = Math.pow(u, 1.52) * gust;
          const dy = Math.sin(u * 4.2 - t * 2.6 - 0.2) * 6.0 * env;

          cctx.drawImage(
            capeImg,
            sx,
            0,
            srcStep,
            CAPE_H,
            8 + sx,
            CAPE_PAD_Y + dy,
            srcStep + 0.5,
            CAPE_H
          );
        }

        ctx.drawImage(
          capeBuf,
          ox + (CAPE_X0 - 8) * scale,
          oy + (CAPE_Y0 - CAPE_PAD_Y) * scale,
          capeBuf.width * scale,
          capeBuf.height * scale
        );
      }

      // 2e. Horse's White Flowing Tail
      if (tailReady && tctx) {
        tctx.clearRect(0, 0, tailBuf.width, tailBuf.height);
        tctx.imageSmoothingEnabled = true;
        const pinY = 14;
        const rowStep = stripPx;
        for (let y = 0; y < TAIL_H; y += rowStep) {
          const sh = Math.min(rowStep, TAIL_H - y);
          const u = clamp01((y + sh * 0.5 - pinY) / (TAIL_H - pinY));
          const env = Math.pow(u, 1.48) * gust;
          const dx = Math.sin(u * 3.4 - t * 2.6 - 0.35) * 3.0 * env;
          tctx.drawImage(tailImg, 0, y, TAIL_W, sh, TAIL_PAD_X + dx, 5 + y, TAIL_W, sh + 0.5);
        }
        ctx.drawImage(
          tailBuf,
          ox + (TAIL_X0 - TAIL_PAD_X) * scale,
          oy + (TAIL_Y0 - 5) * scale,
          tailBuf.width * scale,
          tailBuf.height * scale
        );
      }

      // 2f. Sorceress's Right Hanging Bell-Sleeve
      if (sleeveRReady && srctx) {
        srctx.clearRect(0, 0, sleeveRBuf.width, sleeveRBuf.height);
        srctx.imageSmoothingEnabled = true;
        const pinY = 12;
        const rowStep = stripPx;
        for (let y = 0; y < SLEEVE_R_H; y += rowStep) {
          const sh = Math.min(rowStep, SLEEVE_R_H - y);
          const u = clamp01((y + sh * 0.5 - pinY) / (SLEEVE_R_H - pinY));
          const env = Math.pow(u, 1.48) * gust;
          const dx = Math.sin(u * 3.2 - t * 2.6 + 0.55) * 2.4 * env;
          srctx.drawImage(sleeveRImg, 0, y, SLEEVE_R_W, sh, SLEEVE_PAD + dx, 5 + y, SLEEVE_R_W, sh + 0.5);
        }
        ctx.drawImage(
          sleeveRBuf,
          ox + (SLEEVE_R_X0 - SLEEVE_PAD) * scale,
          oy + (SLEEVE_R_Y0 - 5) * scale,
          sleeveRBuf.width * scale,
          sleeveRBuf.height * scale
        );
      }

      // 2g. Sorceress's Left Billowing Dress Sleeve Wings
      if ((sleeveULReady || sleeveLLReady) && slctx) {
        slctx.clearRect(0, 0, sleeveLBuf.width, sleeveLBuf.height);
        slctx.imageSmoothingEnabled = true;
        const step = stripPx;
        if (sleeveULReady) {
          const pinX = 44;
          for (let x = 0; x < SLEEVE_L_W; x += step) {
            const sw = Math.min(step, SLEEVE_L_W - x);
            const u = clamp01((pinX - (x + sw * 0.5)) / pinX);
            const env = Math.pow(u, 1.48) * gust;
            const dy = Math.sin(u * 3.6 - t * 2.6 + 0.3) * 2.2 * env;
            slctx.drawImage(sleeveULImg, x, 0, sw, SLEEVE_L_H, SLEEVE_PAD + x, SLEEVE_PAD + dy, sw + 0.5, SLEEVE_L_H);
          }
        }
        if (sleeveLLReady) {
          const pinY = 36;
          for (let y = 0; y < SLEEVE_L_H; y += step) {
            const sh = Math.min(step, SLEEVE_L_H - y);
            const u = clamp01((y + sh * 0.5 - pinY) / (SLEEVE_L_H - pinY));
            const env = Math.pow(u, 1.48) * gust;
            const dx = Math.sin(u * 3.2 - t * 2.6 + 0.45) * 2.2 * env;
            slctx.drawImage(sleeveLLImg, 0, y, SLEEVE_L_W, sh, SLEEVE_PAD + dx, SLEEVE_PAD + y, SLEEVE_L_W, sh + 0.5);
          }
        }
        ctx.drawImage(
          sleeveLBuf,
          ox + (SLEEVE_L_X0 - SLEEVE_PAD) * scale,
          oy + (SLEEVE_L_Y0 - SLEEVE_PAD) * scale,
          sleeveLBuf.width * scale,
          sleeveLBuf.height * scale
        );
      }

      // 2h. Hovering & Wing-Beating Sky Dragon (3-part articulated shoulder-pivoted wingbeat + aerodynamic hover!)
      if (dragonBodyReady && dragonWingLReady && dragonWingRReady) {
        const wingPhase = t * 2.55;
        // Asymmetric dragon stroke: powerful slightly faster downstroke, graceful lingering upstroke (+1 = up, -1 = down)
        const beat = Math.sin(wingPhase - 0.24 * Math.sin(wingPhase));
        const downFrac = (1 - beat) * 0.5; // 0 at top of upstroke -> 1 at bottom of downstroke!

        // Aerodynamic hover lift (lags wing downstroke slightly so body rises as wings push air downward!)
        const hoverY = Math.sin(wingPhase - 1.1) * 5.2;
        const hoverX = Math.sin(t * 0.62) * 3.8;
        const bodyPitch = Math.sin(wingPhase - 0.6) * 0.032;

        // World-space origin of the hovering dragon body pivot
        const bodyWorldX = ox + (DRAGON_X0 + DRAGON_BODY_PIVOT_X + hoverX) * scale;
        const bodyWorldY = oy + (DRAGON_Y0 + DRAGON_BODY_PIVOT_Y + hoverY) * scale;

        ctx.save();
        ctx.translate(bodyWorldX, bodyWorldY);
        ctx.rotate(bodyPitch);

        // Pass 1: Far-side Left Wing (pivoted cleanly at its shoulder socket, behind the dragon's back!)
        {
          const relX = (DRAGON_WL_PIVOT_X - DRAGON_BODY_PIVOT_X) * scale;
          const relY = (DRAGON_WL_PIVOT_Y - DRAGON_BODY_PIVOT_Y) * scale;
          // Left wing sweeps from raised (-0.08 rad) downward (+0.42 rad counterclockwise around shoulder!)
          const rotL = 0.06 - downFrac * 0.44;
          const squashL = 1 - downFrac * 0.14;
          ctx.save();
          ctx.translate(relX, relY);
          ctx.rotate(rotL);
          ctx.scale(1, squashL);
          ctx.drawImage(
            dragonWingLImg,
            -DRAGON_WL_PIVOT_X * scale,
            -DRAGON_WL_PIVOT_Y * scale,
            DRAGON_W * scale,
            DRAGON_H * scale
          );
          ctx.restore();
        }

        // Pass 2: Dragon Body, Head, Legs & Tail (with subtle undulating tail tip!)
        ctx.drawImage(
          dragonBodyImg,
          -DRAGON_BODY_PIVOT_X * scale,
          -DRAGON_BODY_PIVOT_Y * scale,
          DRAGON_W * scale,
          DRAGON_H * scale
        );

        // Pass 3: Near-side Right Wing (pivoted cleanly at its near shoulder socket, sweeping powerfully across the sky!)
        {
          const relX = (DRAGON_WR_PIVOT_X - DRAGON_BODY_PIVOT_X) * scale;
          const relY = (DRAGON_WR_PIVOT_Y - DRAGON_BODY_PIVOT_Y) * scale;
          // Right wing sweeps from proud high upstroke (-0.08 rad) down into a strong deep downstroke (+0.54 rad!)
          const rotR = -0.06 + downFrac * 0.56;
          const squashR = 1 - downFrac * 0.18;
          ctx.save();
          ctx.translate(relX, relY);
          ctx.rotate(rotR);
          ctx.scale(1, squashR);
          ctx.drawImage(
            dragonWingRImg,
            -DRAGON_WR_PIVOT_X * scale,
            -DRAGON_WR_PIVOT_Y * scale,
            DRAGON_W * scale,
            DRAGON_H * scale
          );
          ctx.restore();
        }

        ctx.restore();
      }

      // 3. Sorceress's Shimmering Crystal Staff Orb & Flowing Arcane Ribbon!
      const orbCx = ox + ORB_X * scale;
      const orbCy = oy + ORB_Y * scale;
      const pulse = 0.84 + 0.16 * Math.sin(t * 2.3) + 0.08 * Math.sin(t * 4.9 + 1.1);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 3a. Soft breathing prismatic cyan-white aura around the crystal
      const auraR = 66 * scale * pulse;
      const auraGrad = ctx.createRadialGradient(orbCx, orbCy, 2 * scale, orbCx, orbCy, auraR);
      auraGrad.addColorStop(0, `rgba(240, 249, 255, ${(0.55 * pulse).toFixed(3)})`);
      auraGrad.addColorStop(0.24, `rgba(125, 211, 252, ${(0.34 * pulse).toFixed(3)})`);
      auraGrad.addColorStop(0.62, `rgba(56, 189, 248, ${(0.12 * pulse).toFixed(3)})`);
      auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(orbCx, orbCy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // 3b. Counter-rotating faceted diamond flare rays right on the crystal heart
      const rayPulse1 = 0.72 + 0.28 * Math.sin(t * 3.1);
      const rayPulse2 = 0.68 + 0.32 * Math.cos(t * 2.4 + 0.7);
      drawFourPointStar(
        ctx,
        orbCx,
        orbCy,
        44 * scale * rayPulse1,
        2.6 * scale,
        t * 0.22,
        '#e0f2fe',
        0.58 * rayPulse1
      );
      drawFourPointStar(
        ctx,
        orbCx,
        orbCy,
        28 * scale * rayPulse2,
        2.0 * scale,
        Math.PI * 0.25 - t * 0.34,
        '#fef9c3',
        0.46 * rayPulse2
      );

      // 3c. Orbiting & gently rising crystalline shimmer sparkles around the orb
      for (let i = 0; i < 10; i++) {
        const seed = i * 1.6180339;
        const life = (t * (0.28 + (i % 3) * 0.08) + seed) % 1;
        const fade = Math.sin(life * Math.PI);
        const angle = seed * Math.PI * 2 + t * (i % 2 === 0 ? 0.55 : -0.45);
        const dist = (14 + life * 48 + (i % 3) * 9) * scale;
        const sx = orbCx + Math.cos(angle) * dist * 0.85;
        const sy = orbCy + Math.sin(angle) * dist * 0.72 - life * 16 * scale;
        const twinkle = 0.55 + 0.45 * Math.sin(t * 7.2 + i * 2.7);
        const starSz = (4.2 + (i % 3) * 2.2) * scale * twinkle;

        drawFourPointStar(
          ctx,
          sx,
          sy,
          starSz,
          starSz * 0.22,
          t * 0.8 + i,
          i % 3 === 0 ? '#fef08a' : '#e0f2fe',
          fade * 0.75 * twinkle
        );
      }

      // 3d. Continuous organic stardust hugging the painted cyan wisp — specks blossom into tiny stars before fading!
      // Exact cubic Bezier centerline traced directly on title_key_art_base.jpg:
      // P0(608, 286) -> P1(636, 326) -> P2(618, 376) -> P3(554, 408)
      for (let i = 0; i < wispMotes.length; i++) {
        const m = wispMotes[i];
        m.u += m.speed * dt;
        if (m.u >= 1) {
          wispMotes[i] = spawnWispMote();
          continue;
        }
        if (m.u < 0) continue;

        const u = m.u;
        const inv = 1 - u;

        const b0 = inv * inv * inv;
        const b1 = 3 * inv * inv * u;
        const b2 = 3 * inv * u * u;
        const b3 = u * u * u;
        const baseRx = b0 * 608 + b1 * 636 + b2 * 618 + b3 * 554;
        const baseRy = b0 * 286 + b1 * 326 + b2 * 376 + b3 * 408;

        // Tangent -> unit normal so stardust spreads evenly left, directly over, and right of the wisp!
        const tx = 3 * inv * inv * (636 - 608) + 6 * inv * u * (618 - 636) + 3 * u * u * (554 - 618);
        const ty = 3 * inv * inv * (326 - 286) + 6 * inv * u * (376 - 326) + 3 * u * u * (408 - 376);
        const tLen = Math.max(1, Math.hypot(tx, ty));
        const nx = -ty / tLen;
        const ny = tx / tLen;

        const spread = m.lane * (9 + Math.sin(u * Math.PI) * 5.5);
        const wobble = Math.sin(t * m.wobbleFreq + m.phase) * m.wobbleAmp;

        const px = ox + (baseRx + nx * (spread + wobble)) * scale;
        const py = oy + (baseRy + ny * (spread + wobble)) * scale;

        // Smooth fade-in near crystal, gentle sparkle-out at tail
        const fadeIn = Math.min(1, u / 0.14);
        const fadeOut = u > 0.8 ? Math.max(0, (1 - u) / 0.2) : 1;
        const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * m.twinkleFreq + m.phase), 1.6);
        const alpha = fadeIn * fadeOut * (0.34 + 0.66 * twinkle) * 0.9;
        if (alpha <= 0.03) continue;

        const starColor = m.isGold ? '#fef08a' : '#f0f9ff';

        if (m.bloomsToStar && u >= m.bloomAt) {
          // Smoothly bloom from pinpoint speck -> crisp tiny 4-point twinkling star -> fade out!
          const bloomT = clamp01((u - m.bloomAt) / Math.max(0.08, 1 - m.bloomAt));
          const bloomCurve = Math.sin(bloomT * Math.PI); // grows cleanly then shrinks into final twinkle!
          const starSz = (1.1 + m.starPeakSize * bloomCurve) * Math.min(scale, 1.45) * (0.72 + 0.28 * twinkle);
          const rot = m.phase + t * 0.65 * m.rotDir;
          drawFourPointStar(ctx, px, py, starSz, starSz * 0.2, rot, starColor, Math.min(1, alpha * 1.12));
        } else {
          // Ultra-fine razor-crisp stardust speck
          const r = Math.min(1.15, m.speckSize * Math.min(scale, 1.3));
          ctx.fillStyle = m.isGold
            ? `rgba(254, 240, 138, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(224, 242, 254, ${(alpha * 0.92).toFixed(3)})`;
          ctx.fillRect(px - r, py - r, r * 2, r * 2);
        }
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  );
};
