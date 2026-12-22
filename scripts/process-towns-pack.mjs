import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BRAIN_DIR = process.env.RAW_ASSETS_DIR || path.resolve('raw_assets');
const TOWNS_DIR = path.resolve('public/assets/towns');

const BUILDING_IDS_4X4 = [
  ['town_hall', 0, 0],
  ['city_hall', 1, 0],
  ['fort', 2, 0],
  ['citadel', 3, 0],
  ['castle', 0, 1],
  ['tavern', 1, 1],
  ['marketplace', 2, 1],
  ['mage_guild_1', 3, 1],
  ['mage_guild_2', 0, 2],
  ['mage_guild_3', 1, 2],
  ['dwelling_1', 2, 2],
  ['dwelling_2', 3, 2],
  ['dwelling_3', 0, 3],
  ['dwelling_4', 1, 3],
  ['dwelling_5', 2, 3],
  ['dwelling_6', 3, 3],
];

function findLatest(prefix) {
  const files = fs
    .readdirSync(BRAIN_DIR)
    .filter((f) => f.startsWith(prefix) && (f.endsWith('.jpg') || f.endsWith('.png')))
    .sort();
  if (files.length === 0) throw new Error(`Missing artifact starting with ${prefix}`);
  return path.join(BRAIN_DIR, files[files.length - 1]);
}

async function extractBuildingCell(inputPath, left, top, width, height, outPath) {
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
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const min = Math.min(r, g, b);
    const max = Math.max(r, g, b);
    return min >= 234 && max - min <= 22;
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

  // Clear sizable enclosed pure-white gaps (inside archways, fence openings, floating mage rings)
  const holeVisited = new Uint8Array(w * h);
  const holeQueue = new Int32Array(w * h);
  for (let startIdx = 0; startIdx < w * h; startIdx++) {
    if (bgMask[startIdx] || holeVisited[startIdx]) continue;
    const sp = startIdx * 4;
    const sr = data[sp], sg = data[sp + 1], sb = data[sp + 2];
    if (Math.min(sr, sg, sb) < 246 || Math.max(sr, sg, sb) - Math.min(sr, sg, sb) > 10) continue;

    let hHead = 0;
    let hTail = 0;
    holeVisited[startIdx] = 1;
    holeQueue[hTail++] = startIdx;
    while (hHead < hTail) {
      const cur = holeQueue[hHead++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (const [nx, ny] of [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ]) {
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const ni = ny * w + nx;
        if (bgMask[ni] || holeVisited[ni]) continue;
        const np = ni * 4;
        const nr = data[np], ng = data[np + 1], nb = data[np + 2];
        if (Math.min(nr, ng, nb) >= 244 && Math.max(nr, ng, nb) - Math.min(nr, ng, nb) <= 12) {
          holeVisited[ni] = 1;
          holeQueue[hTail++] = ni;
        }
      }
    }
    if (hTail >= 110) {
      for (let k = 0; k < hTail; k++) bgMask[holeQueue[k]] = 1;
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) data[i * 4 + 3] = 0;
  }

  // 2-pass smooth anti-alias fringe softening
  for (let pass = 0; pass < 2; pass++) {
    const newlyCleared = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (bgMask[idx]) continue;
        const touchesBg = bgMask[idx - 1] || bgMask[idx + 1] || bgMask[idx - w] || bgMask[idx + w];
        if (!touchesBg) continue;
        const p = idx * 4;
        const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
        const sat = Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
        if (lum > 224 && sat < 26) {
          data[p + 3] = 0;
          newlyCleared.push(idx);
        } else if (lum > 196 && sat < 30) {
          data[p + 3] = Math.round(data[p + 3] * 0.45);
        }
      }
    }
    for (const idx of newlyCleared) bgMask[idx] = 1;
  }

  // Tight bounding box preserving natural aspect ratio!
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    throw new Error(`Empty building sprite for ${outPath}`);
  }

  const cropPad = 4;
  const cropL = Math.max(0, minX - cropPad);
  const cropT = Math.max(0, minY - cropPad);
  const cropW = Math.min(w - cropL, maxX - minX + 1 + cropPad * 2);
  const cropH = Math.min(h - cropT, maxY - minY + 1 + cropPad * 2);

  await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: cropL, top: cropT, width: cropW, height: cropH })
    .resize(360, 360, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function main() {
  fs.mkdirSync(TOWNS_DIR, { recursive: true });

  // 1. Save remaining 2 Empty Town Landscapes (Knight & Sorceress are already saved!)
  for (const [prefix, outName] of [
    ['warlock_obsidian_spire_empty_valley_', 'town_warlock_empty.jpg'],
    ['necromancer_moorland_empty_', 'town_necromancer_empty.jpg'],
  ]) {
    const src = findLatest(prefix);
    await sharp(src)
      .resize(1280, 720, { fit: 'cover' })
      .jpeg({ quality: 88, mozjpeg: true })
      .toFile(path.join(TOWNS_DIR, outName));
    console.log(`✓ towns/${outName}`);
  }

  // 2. Slice all 4 faction 4x4 building sheets (64 unique transparent PNG buildings!)
  const factionSheets = [
    ['knight', 'knight_town_buildings_sheet_v2_'],
    ['sorceress', 'sorceress_buildings_spritesheet_final_'],
    ['warlock', 'warlock_town_buildings_sheet_'],
    ['necromancer', 'necromancer_town_buildings_sheet_'],
  ];

  for (const [faction, prefix] of factionSheets) {
    const src = findLatest(prefix);
    const meta = await sharp(src).metadata();
    const cw = Math.floor(meta.width / 4);
    const ch = Math.floor(meta.height / 4);
    const outDir = path.join(TOWNS_DIR, faction);
    fs.mkdirSync(outDir, { recursive: true });

    for (const [bid, col, row] of BUILDING_IDS_4X4) {
      await extractBuildingCell(src, col * cw, row * ch, cw, ch, path.join(outDir, `${bid}.png`));
      console.log(`✓ towns/${faction}/${bid}.png`);
    }
  }

  console.log('\n🏰 All 4 empty landscapes & all 64 transparent town buildings sliced cleanly!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
