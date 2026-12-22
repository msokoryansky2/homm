import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.join(
  process.env.RAW_ASSETS_DIR || path.resolve('raw_assets'),
  'castle_siege_wall_spritesheet_v3.jpg'
);
const OUT_DIR = path.resolve('public/assets/siege');

fs.mkdirSync(OUT_DIR, { recursive: true });

async function extractVerticalPiece(inputPath, left, top, width, height, outPath, whiteThresh = 232) {
  const { data, info } = await sharp(inputPath)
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
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const min = Math.min(r, g, b);
    const max = Math.max(r, g, b);
    return min >= whiteThresh && max - min <= 26;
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

  // Soft fringe feathering around background boundary
  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx]) continue;
      let bgAdj = 0;
      if (bgMask[idx - 1]) bgAdj++;
      if (bgMask[idx + 1]) bgAdj++;
      if (bgMask[idx - w]) bgAdj++;
      if (bgMask[idx + w]) bgAdj++;
      if (bgAdj > 0) {
        const p = idx * 4;
        const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
        if (lum > 205) {
          data[p + 3] = Math.round(data[p + 3] * (lum > 224 ? 0.25 : 0.6));
        }
      }
    }
  }

  // Tight bounding box of non-transparent pixels
  let minX = w,
    minY = h,
    maxX = 0,
    maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cropW = Math.max(1, maxX - minX + 1);
  const cropH = Math.max(1, maxY - minY + 1);
  const buf = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: minX, top: minY, width: cropW, height: cropH })
    .png()
    .toBuffer();

  await sharp(buf).toFile(outPath);
  const meta = await sharp(outPath).metadata();
  console.log(`Saved ${path.basename(outPath)} (${meta.width}x${meta.height})`);
}

async function main() {
  const meta = await sharp(SRC).metadata();
  const W = meta.width;
  const H = meta.height;
  console.log(`Source sheet: ${W}x${H}`);

  // 4 evenly spaced columns across 16:9 sheet — check exact horizontal bands
  const cols = [
    { name: 'wall_v_intact.png', x0: 0.0, x1: 0.24 },
    { name: 'wall_v_cracked.png', x0: 0.24, x1: 0.48 },
    { name: 'wall_v_breach.png', x0: 0.48, x1: 0.75 },
    { name: 'tower_v.png', x0: 0.75, x1: 1.0 },
  ];

  for (const c of cols) {
    const left = Math.round(c.x0 * W);
    const right = Math.round(c.x1 * W);
    await extractVerticalPiece(SRC, left, 0, right - left, H, path.join(OUT_DIR, c.name));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
