import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BRAIN_DIR = process.env.RAW_ASSETS_DIR || path.resolve('raw_assets');
const OUT_DIR = path.resolve('public/assets');
const UNITS_DIR = path.join(OUT_DIR, 'units');
const OBJECTS_DIR = path.join(OUT_DIR, 'objects');
const PROPS_DIR = path.join(OUT_DIR, 'props');
const RESOURCES_DIR = path.join(OUT_DIR, 'resources');
const SIEGE_DIR = path.join(OUT_DIR, 'siege');
const ARTIFACTS_DIR = path.join(OUT_DIR, 'artifacts');
const TOWNS_DIR = path.join(OUT_DIR, 'towns');

for (const dir of [UNITS_DIR, OBJECTS_DIR, PROPS_DIR, RESOURCES_DIR, SIEGE_DIR, ARTIFACTS_DIR, TOWNS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function findLatest(prefix) {
  const files = fs
    .readdirSync(BRAIN_DIR)
    .filter((f) => f.startsWith(prefix) && (f.endsWith('.jpg') || f.endsWith('.png')))
    .sort();
  if (files.length === 0) throw new Error(`Missing artifact starting with ${prefix}`);
  return path.join(BRAIN_DIR, files[files.length - 1]);
}

/**
 * Flood-fill from cell edges to remove pure/near-white background ONLY on the exterior,
 * preserving internal white armor/highlights/snow/teeth! Applies 2-pass anti-alias fringe softening.
 */
async function extractSpriteCell(
  inputPath,
  left,
  top,
  width,
  height,
  outPath,
  { outSize = 256, flop = false, pad = 6, modulate = null, tint = null, whiteThresh = 228 } = {}
) {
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
    return min >= whiteThresh && max - min <= 28;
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

  // Also clear interior pure-white holes enclosed by arms/legs/bowstrings/rings/handles
  // that are purely near-white (min >= 242, sat <= 10) and form a region of >= 40 pixels
  const holeVisited = new Uint8Array(w * h);
  const holeQueue = new Int32Array(w * h);
  for (let startIdx = 0; startIdx < w * h; startIdx++) {
    if (bgMask[startIdx] || holeVisited[startIdx]) continue;
    const sp = startIdx * 4;
    const sr = data[sp], sg = data[sp + 1], sb = data[sp + 2];
    if (Math.min(sr, sg, sb) < 245 || Math.max(sr, sg, sb) - Math.min(sr, sg, sb) > 10) continue;

    let hHead = 0;
    let hTail = 0;
    holeVisited[startIdx] = 1;
    holeQueue[hTail++] = startIdx;
    while (hHead < hTail) {
      const cur = holeQueue[hHead++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const neighbors = [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const ni = ny * w + nx;
        if (bgMask[ni] || holeVisited[ni]) continue;
        const np = ni * 4;
        const nr = data[np], ng = data[np + 1], nb = data[np + 2];
        if (Math.min(nr, ng, nb) >= 242 && Math.max(nr, ng, nb) - Math.min(nr, ng, nb) <= 12) {
          holeVisited[ni] = 1;
          holeQueue[hTail++] = ni;
        }
      }
    }
    // Only remove sizable pure-white interior cutouts (avoids specular glints on gems/eyes)
    if (hTail >= 90) {
      for (let k = 0; k < hTail; k++) {
        bgMask[holeQueue[k]] = 1;
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // 2-pass anti-alias fringe softening for light pixels touching bgMask
  for (let pass = 0; pass < 2; pass++) {
    const newlyCleared = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (bgMask[idx]) continue;
        const touchesBg =
          bgMask[idx - 1] || bgMask[idx + 1] || bgMask[idx - w] || bgMask[idx + w];
        if (!touchesBg) continue;
        const p = idx * 4;
        const lum = (data[p] + data[p + 1] + data[p + 2]) / 3;
        const sat = Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
        if (lum > 218 && sat < 30) {
          data[p + 3] = 0;
          newlyCleared.push(idx);
        } else if (lum > 188 && sat < 34) {
          data[p + 3] = Math.round(data[p + 3] * 0.42);
        }
      }
    }
    for (const idx of newlyCleared) bgMask[idx] = 1;
  }

  // Tight bounding box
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
    throw new Error(`Empty sprite extracted for ${outPath}`);
  }

  const cropPad = 4;
  const cropL = Math.max(0, minX - cropPad);
  const cropT = Math.max(0, minY - cropPad);
  const cropW = Math.min(w - cropL, maxX - minX + 1 + cropPad * 2);
  const cropH = Math.min(h - cropT, maxY - minY + 1 + cropPad * 2);

  let pipeline = sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({
    left: cropL,
    top: cropT,
    width: cropW,
    height: cropH,
  });

  if (flop) pipeline = pipeline.flop();
  if (modulate) pipeline = pipeline.modulate(modulate);
  if (tint) pipeline = pipeline.tint(tint);

  await pipeline
    .resize(outSize - pad * 2, outSize - pad * 2, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function sliceGrid(prefix, cols, rows, items, outDir, opts = {}) {
  const src = findLatest(prefix);
  const meta = await sharp(src).metadata();
  const cw = Math.floor(meta.width / cols);
  const ch = Math.floor(meta.height / rows);

  for (const item of items) {
    const [fileName, col, row, itemOpts = {}] = item;
    await extractSpriteCell(src, col * cw, row * ch, cw, ch, path.join(outDir, fileName), {
      ...opts,
      ...itemOpts,
    });
    console.log(`✓ ${path.basename(outDir)}/${fileName}`);
  }
}

async function main() {
  // 1. Knight Units (3x2)
  await sliceGrid(
    'knight_faction_sprites_3x2_',
    3,
    2,
    [
      ['squire.png', 0, 0],
      ['archer.png', 1, 0],
      ['pikeman.png', 2, 0],
      ['swordsman.png', 0, 1],
      ['cavalier.png', 1, 1],
      ['paladin.png', 2, 1],
    ],
    UNITS_DIR,
    { outSize: 256 }
  );

  // 2. Warlock Units (3x2)
  await sliceGrid(
    'warlock_sprites_sheet_',
    3,
    2,
    [
      ['centaur.png', 0, 0],
      ['gargoyle.png', 1, 0],
      ['griffin.png', 2, 0],
      ['minotaur.png', 0, 1],
      ['hydra.png', 1, 1],
      ['black_dragon.png', 2, 1],
    ],
    UNITS_DIR,
    { outSize: 256 }
  );

  // 3. Necromancer Units (3x2)
  await sliceGrid(
    'necromancer_sprite_sheet_',
    3,
    2,
    [
      ['skeleton.png', 0, 0],
      ['zombie.png', 1, 0],
      ['mummy.png', 2, 0],
      ['vampire.png', 0, 1],
      ['lich.png', 1, 1],
      ['bone_dragon.png', 2, 1],
    ],
    UNITS_DIR,
    { outSize: 256 }
  );

  // 4. Adventure Map Mines & Landmarks (4x2)
  await sliceGrid(
    'landmarks_spritesheet_',
    4,
    2,
    [
      ['mine_wood.png', 0, 0],
      ['mine_ore.png', 1, 0],
      ['mine_rare.png', 2, 0],
      ['mine_gold.png', 3, 0],
      ['chest.png', 0, 1],
      ['windmill.png', 1, 1],
      ['magic_well.png', 2, 1],
      ['shrine.png', 3, 1],
    ],
    OBJECTS_DIR,
    { outSize: 256 }
  );

  // 5. Adventure Map Trees/Mountains & Combat Obstacles (4x2)
  await sliceGrid(
    'nature_props_spritesheet_',
    4,
    2,
    [
      ['tree_oak.png', 0, 0],
      ['tree_pine.png', 1, 0],
      ['tree_dead.png', 2, 0],
      ['mountain_peak.png', 3, 0, { whiteThresh: 244 }], // preserve snow caps!
      ['obs_boulder.png', 0, 1],
      ['obs_log.png', 1, 1],
      ['obs_crystal.png', 2, 1],
      ['obs_pillar.png', 3, 1],
    ],
    PROPS_DIR,
    { outSize: 256 }
  );

  // 6. All 7 Resource Icons + Artifact Relic Pedestal (4x2)
  await sliceGrid(
    'resource_sprites_',
    4,
    2,
    [
      ['gold.png', 0, 0],
      ['wood.png', 1, 0],
      ['ore.png', 2, 0],
      ['mercury.png', 3, 0],
      ['sulfur.png', 0, 1],
      ['crystal.png', 1, 1],
      ['gems.png', 2, 1],
      ['relic_pedestal.png', 3, 1],
    ],
    RESOURCES_DIR,
    { outSize: 192, pad: 4 }
  );

  // 7. Castle Siege Battlefield Structures (3x2)
  await sliceGrid(
    'siege_structures_sheet_v2_',
    3,
    2,
    [
      ['wall.png', 0, 0, { flop: true }], // flip to match left-facing gatehouse!
      ['gatehouse.png', 1, 0],
      ['breach.png', 2, 0],
      ['tower.png', 0, 1],
      ['catapult.png', 1, 1],
      ['moat.png', 2, 1],
    ],
    SIEGE_DIR,
    { outSize: 280, pad: 4 }
  );

  // 8. Unique Artifacts Sheet 1 (5x2)
  await sliceGrid(
    'artifacts_sheet_v2_',
    5,
    2,
    [
      ['centaur_axe.png', 0, 0],
      ['blackshard_blade.png', 0, 0, { modulate: { brightness: 0.72, saturation: 1.35, hue: 250 } }],
      ['titans_gladius.png', 1, 0],
      ['lions_shield.png', 2, 0],
      ['buckler_oak.png', 3, 0],
      ['pixel_king_crown.png', 4, 0],
      ['crown_magi.png', 4, 0, { modulate: { brightness: 0.96, saturation: 1.15, hue: 190 } }],
      ['helm_alabaster.png', 0, 1],
      ['breastplate_brimstone.png', 1, 1],
      ['armor_wonder.png', 2, 1],
      ['dragon_scale_armor.png', 2, 1, { modulate: { brightness: 0.65, saturation: 1.4, hue: 300 } }],
      ['nomad_sandals.png', 3, 1],
      ['boots_speed.png', 4, 1],
    ],
    ARTIFACTS_DIR,
    { outSize: 192, pad: 4 }
  );

  // 9. Unique Artifacts Sheet 2 (5x2)
  await sliceGrid(
    'artifact_icons_sheet_',
    5,
    2,
    [
      ['wings_valkyrie.png', 0, 0],
      ['cape_velocity.png', 1, 0],
      ['ring_clover.png', 2, 0],
      ['ring_magi.png', 3, 0],
      ['amulet_fortune.png', 4, 0],
      ['badge_courage.png', 0, 1],
      ['gilded_chalice.png', 1, 1],
      ['golden_goose.png', 2, 1],
      ['orb_of_tempest.png', 3, 1],
      ['tome_of_arcana.png', 4, 1],
    ],
    ARTIFACTS_DIR,
    { outSize: 192, pad: 4 }
  );

  // 10. Save Empty Scenic Town Landscapes (ready for layered buildings!)
  for (const [prefix, outName] of [
    ['knight_town_empty_valley_', 'town_knight_empty.jpg'],
    ['sorceress_sylvan_grove_empty_bg_', 'town_sorceress_empty.jpg'],
  ]) {
    const src = findLatest(prefix);
    await sharp(src)
      .resize(1280, 720, { fit: 'cover' })
      .jpeg({ quality: 88, mozjpeg: true })
      .toFile(path.join(TOWNS_DIR, outName));
    console.log(`✓ towns/${outName}`);
  }

  console.log('\n🎉 All Nano Banana sheets sliced and saved cleanly!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
