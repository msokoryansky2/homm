import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BRAIN = process.env.RAW_ASSETS_DIR || path.resolve('raw_assets');
const UNITS_OUT = path.resolve('public/assets/units');
const OBJECTS_OUT = path.resolve('public/assets/objects');
const PREVIEW_OUT = path.join(BRAIN, 'scratch/final_nano_wave_check.png');

async function extractCell(
  srcPath,
  left,
  top,
  width,
  height,
  outPath,
  { clearInteriorHoles = false, minHolePixels = 200, targetSize = 512, bgMin = 232, bgSat = 24 } = {}
) {
  const { data, info } = await sharp(srcPath)
    .extract({ left, top, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const visited = new Uint8Array(w * h);
  const bgMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const isNearWhite = (idx) => {
    const p = idx * 4;
    const r = data[p],
      g = data[p + 1],
      b = data[p + 2];
    const min = Math.min(r, g, b);
    const max = Math.max(r, g, b);
    return min >= bgMin && max - min <= bgSat;
  };

  const enqueue = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isNearWhite(idx)) {
      bgMask[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    enqueue(x + 1, y);
    enqueue(x - 1, y);
    enqueue(x, y + 1);
    enqueue(x, y - 1);
  }

  // Clear enclosed pure-white interior holes (e.g., Ranger bowstring loops & Watchtower timber struts)
  if (clearInteriorHoles) {
    const seen = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (bgMask[i] || seen[i]) continue;
      const p = i * 4;
      const min = Math.min(data[p], data[p + 1], data[p + 2]);
      const max = Math.max(data[p], data[p + 1], data[p + 2]);
      if (min >= 242 && max - min <= 14) {
        const comp = [];
        const stk = [i];
        seen[i] = 1;
        while (stk.length) {
          const cur = stk.pop();
          comp.push(cur);
          const cx = cur % w;
          const cy = (cur - cx) / w;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const ni = ny * w + nx;
            if (seen[ni] || bgMask[ni]) continue;
            const np = ni * 4;
            const nMin = Math.min(data[np], data[np + 1], data[np + 2]);
            const nMax = Math.max(data[np], data[np + 1], data[np + 2]);
            if (nMin >= 230 && nMax - nMin <= 22) {
              seen[ni] = 1;
              stk.push(ni);
            }
          }
        }
        if (comp.length >= minHolePixels) {
          for (const ci of comp) bgMask[ci] = 1;
        }
      }
    }
  }

  // Zero out alpha on background + smooth 1px anti-alias white fringe removal
  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // Soft fringe de-halo on pixels directly touching transparent background
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (bgMask[i]) continue;
      const touchesBg =
        bgMask[i - 1] || bgMask[i + 1] || bgMask[i - w] || bgMask[i + w];
      if (!touchesBg) continue;
      const p = i * 4;
      const r = data[p],
        g = data[p + 1],
        b = data[p + 2];
      const min = Math.min(r, g, b);
      const max = Math.max(r, g, b);
      if (min >= 205 && max - min <= 34) {
        const t = Math.min(1, (min - 195) / 50);
        data[p + 3] = Math.round(data[p + 3] * (1 - t * 0.85));
      }
    }
  }

  // Trim and fit into square transparent canvas with balanced padding
  const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 10 })
    .toBuffer({ resolveWithObject: true });

  const inner = Math.round(targetSize * 0.9);
  const scale = Math.min(inner / trimmed.info.width, inner / trimmed.info.height);
  const rw = Math.max(1, Math.round(trimmed.info.width * scale));
  const rh = Math.max(1, Math.round(trimmed.info.height * scale));
  const resized = await sharp(trimmed.data, {
    raw: { width: trimmed.info.width, height: trimmed.info.height, channels: 4 },
  })
    .resize(rw, rh, { kernel: 'lanczos3' })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: targetSize,
      height: targetSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: resized,
        left: Math.floor((targetSize - rw) / 2),
        top: Math.floor((targetSize - rh) / 2),
      },
    ])
    .png()
    .toFile(outPath);

  console.log(`Saved ${outPath} (${rw}x${rh} inside ${targetSize}x${targetSize})`);
}

async function main() {
  // 1. Final 4 Knight Upgraded Creatures
  const knightSrc = path.join(BRAIN, 'upgraded_knight_2x2_grid_v2_1797799258267.jpg');
  const km = await sharp(knightSrc).metadata();
  const kw = Math.floor(km.width / 2);
  const kh = Math.floor(km.height / 2);

  const knightCells = [
    { name: 'ranger.png', r: 0, c: 0, clearInteriorHoles: true, minHolePixels: 180 },
    { name: 'veteran_pikeman.png', r: 0, c: 1, clearInteriorHoles: true, minHolePixels: 80 },
    { name: 'master_swordsman.png', r: 1, c: 0, clearInteriorHoles: false },
    { name: 'champion.png', r: 1, c: 1, clearInteriorHoles: false },
  ];

  for (const cell of knightCells) {
    await extractCell(
      knightSrc,
      cell.c * kw,
      cell.r * kh,
      kw,
      kh,
      path.join(UNITS_OUT, cell.name),
      { clearInteriorHoles: cell.clearInteriorHoles, minHolePixels: cell.minHolePixels ?? 200, targetSize: 512 }
    );
  }

  // 2. 4 Bespoke Adventure Landmarks
  const landmarkSrc = path.join(BRAIN, 'adventure_landmarks_2x2_spritesheet_1797799215489.jpg');
  const lm = await sharp(landmarkSrc).metadata();
  const lw = Math.floor(lm.width / 2);
  const lh = Math.floor(lm.height / 2);

  const landmarkCells = [
    { name: 'dragon_utopia.png', r: 0, c: 0, clearInteriorHoles: false },
    { name: 'ancient_crypt.png', r: 0, c: 1, clearInteriorHoles: true, minHolePixels: 30 },
    { name: 'watchtower.png', r: 1, c: 0, clearInteriorHoles: true, minHolePixels: 30 },
    { name: 'campfire.png', r: 1, c: 1, clearInteriorHoles: false },
  ];

  for (const cell of landmarkCells) {
    await extractCell(
      landmarkSrc,
      cell.c * lw,
      cell.r * lh,
      lw,
      lh,
      path.join(OBJECTS_OUT, cell.name),
      {
        clearInteriorHoles: cell.clearInteriorHoles,
        minHolePixels: cell.minHolePixels ?? 200,
        targetSize: 384,
        bgMin: 206,
        bgSat: 20,
      }
    );
  }

  // Remove temporary workspace copy of input grid
  const tmpFile = path.resolve('scripts/_tmp_upg_grid_1_knight.jpg');
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);

  // Build 4x2 dark-green verification preview to inspect alpha cleanliness!
  const allOutputs = [
    ...knightCells.map((c) => path.join(UNITS_OUT, c.name)),
    ...landmarkCells.map((c) => path.join(OBJECTS_OUT, c.name)),
  ];
  const cellSz = 260;
  const composites = [];
  for (let i = 0; i < allOutputs.length; i++) {
    const buf = await sharp(allOutputs[i]).resize(cellSz - 16, cellSz - 16, { fit: 'inside' }).png().toBuffer();
    composites.push({
      input: buf,
      left: (i % 4) * cellSz + 8,
      top: Math.floor(i / 4) * cellSz + 8,
    });
  }
  await sharp({
    create: {
      width: cellSz * 4,
      height: cellSz * 2,
      channels: 4,
      background: { r: 28, g: 44, b: 30, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(PREVIEW_OUT);
  console.log('Verification sheet saved to', PREVIEW_OUT);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
