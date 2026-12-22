import path from 'node:path';
import sharp from 'sharp';

const BRAIN = process.env.RAW_ASSETS_DIR || path.resolve('raw_assets');
const OUT = path.resolve('public/assets/units');

async function extractUnitCell(srcPath, left, top, width, height, outPath, { clearInteriorHoles = false } = {}) {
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
    return min >= 232 && max - min <= 24;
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

  // Optionally clear large interior pure-white triangles (e.g., Grand Elf bowstring loops!)
  if (clearInteriorHoles) {
    const seen = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (bgMask[i] || seen[i]) continue;
      const p = i * 4;
      if (data[p] >= 242 && data[p + 1] >= 242 && data[p + 2] >= 242) {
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
            if (Math.min(data[np], data[np + 1], data[np + 2]) >= 230 && Math.max(data[np], data[np + 1], data[np + 2]) - Math.min(data[np], data[np + 1], data[np + 2]) <= 22) {
              seen[ni] = 1;
              stk.push(ni);
            }
          }
        }
        if (comp.length >= 250) {
          for (const idx of comp) bgMask[idx] = 1;
        }
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) data[i * 4 + 3] = 0;
  }

  // Soft fringe feathering
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx]) continue;
      if (bgMask[idx - 1] || bgMask[idx + 1] || bgMask[idx - w] || bgMask[idx + w]) {
        const p = idx * 4;
        const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
        if (lum > 205) {
          data[p + 3] = Math.round(data[p + 3] * (lum > 224 ? 0.25 : 0.6));
        }
      }
    }
  }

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
  const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: minX, top: minY, width: cropW, height: cropH })
    .resize(244, 244, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: { width: 256, height: 256, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: trimmed, left: 6, top: 6 }])
    .png()
    .toFile(outPath);

  console.log('Sliced', path.basename(outPath));
}

async function main() {
  const sheets = [
    {
      file: 'upg_grid_2_elite_upgraded_v2_1797775991425.jpg',
      cells: [
        { name: 'crusader.png', r: 0, c: 0 },
        { name: 'battle_dwarf.png', r: 0, c: 1 },
        { name: 'grand_elf.png', r: 1, c: 0, clearInteriorHoles: true },
        { name: 'greater_druid.png', r: 1, c: 1 },
      ],
    },
    {
      file: 'upg_grid_3_warlock_necro_upgraded_1797775971654.jpg',
      cells: [
        { name: 'minotaur_king.png', r: 0, c: 0 },
        { name: 'royal_mummy.png', r: 0, c: 1 },
        { name: 'vampire_lord.png', r: 1, c: 0 },
        { name: 'power_lich.png', r: 1, c: 1 },
      ],
    },
    {
      file: 'upg_grid_4_dragons_zombie_upgraded_v3_1797776030458.jpg',
      cells: [
        { name: 'green_dragon.png', r: 0, c: 0 },
        { name: 'red_dragon.png', r: 0, c: 1 },
        { name: 'mutant_zombie.png', r: 1, c: 0 },
        { name: 'black_dragon.png', r: 1, c: 1 },
      ],
    },
  ];

  for (const s of sheets) {
    const src = path.join(BRAIN, s.file);
    const meta = await sharp(src).metadata();
    const cw = Math.floor(meta.width / 2);
    const ch = Math.floor(meta.height / 2);
    for (const cell of s.cells) {
      await extractUnitCell(
        src,
        cell.c * cw,
        cell.r * ch,
        cw,
        ch,
        path.join(OUT, cell.name),
        { clearInteriorHoles: Boolean(cell.clearInteriorHoles) }
      );
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
