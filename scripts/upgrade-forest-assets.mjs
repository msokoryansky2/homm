import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ASSETS = path.resolve('public/assets');
const TERRAIN_DIR = path.join(ASSETS, 'terrain');
const PROPS_DIR = path.join(ASSETS, 'props');

/**
 * Optional (--terrain): Rebuild walkable forest terrain (forest.jpg) from grass.jpg
 * for a lighter sunlit mossy-emerald woodland floor.
 */
async function buildLighterForestTerrain() {
  const grassPath = path.join(TERRAIN_DIR, 'grass.jpg');
  const origForestPath = path.join(TERRAIN_DIR, 'forest.jpg');

  const mossyBase = await sharp(grassPath)
    .resize(512, 512)
    .modulate({
      brightness: 0.96,
      saturation: 0.88,
      hue: 26,
    })
    .linear([0.92, 1.0, 0.98], [4, 6, 8])
    .toBuffer();

  const softDapple = await sharp(origForestPath)
    .resize(512, 512)
    .blur(2.4)
    .modulate({
      brightness: 1.55,
      saturation: 0.72,
      hue: 10,
    })
    .ensureAlpha(0.28)
    .png()
    .toBuffer();

  await sharp(mossyBase)
    .composite([{ input: softDapple, blend: 'over' }])
    .modulate({ brightness: 1.04, saturation: 0.95 })
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(origForestPath);

  console.log('✓ Updated public/assets/terrain/forest.jpg');
}

/**
 * Load a prop sprite cleanly, optionally softening its outer 6px left/right edge
 * (prevents any straight vertical seam from tree_oak.png's original sprite-sheet crop).
 */
async function prepProp(fileName, width, height, opts = {}) {
  const {
    flop = false,
    brightness = 1.0,
    saturation = 1.0,
    hue = 0,
    contrast = 1.0,
    featherSides = false,
  } = opts;

  let img = sharp(path.join(PROPS_DIR, fileName))
    .ensureAlpha()
    .resize(width, height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });

  if (flop) img = img.flop();
  if (brightness !== 1.0 || saturation !== 1.0 || hue !== 0) {
    img = img.modulate({ brightness, saturation, hue });
  }
  if (contrast !== 1.0) {
    const offset = 128 * (1 - contrast);
    img = img.linear(contrast, offset);
  }

  let buf = await img.png().toBuffer();

  if (featherSides) {
    const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <linearGradient id="m" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="white" stop-opacity="0"/>
          <stop offset="5%" stop-color="white" stop-opacity="1"/>
          <stop offset="95%" stop-color="white" stop-opacity="1"/>
          <stop offset="100%" stop-color="white" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#m)"/>
    </svg>`;
    buf = await sharp(buf)
      .composite([{ input: Buffer.from(maskSvg), blend: 'dest-in' }])
      .png()
      .toBuffer();
  }

  return buf;
}

/**
 * Build 4 distinct, towering, crisp ancient-forest thicket sprites (512x512).
 * Zero clipped edges, zero muddy halo — tall soaring silhouettes with rich dark-emerald
 * depth, warm ancient trunks, and mossy boulder/fallen-log undergrowth!
 */
async function buildImposingForestSprites() {
  const S = 512;
  const blank = () =>
    sharp({
      create: { width: S, height: S, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    });

  // ---- Variant 1: Towering Ancient Elder-Oak Spire ----
  // Tall deep-emerald pines framing a massive, richly shaded central ancient oak grove
  {
    const pineBackL = await prepProp('tree_pine.png', 290, 390, {
      flop: true,
      brightness: 0.72,
      saturation: 1.14,
      hue: 6,
      contrast: 1.12,
    });
    const pineBackR = await prepProp('tree_pine.png', 290, 390, {
      brightness: 0.68,
      saturation: 1.14,
      hue: 10,
      contrast: 1.12,
    });
    const pineApex = await prepProp('tree_pine.png', 320, 420, {
      brightness: 0.78,
      saturation: 1.18,
      hue: 8,
      contrast: 1.12,
    });
    const oakHero = await prepProp('tree_oak.png', 440, 445, {
      brightness: 0.88,
      saturation: 1.2,
      hue: 14,
      contrast: 1.14,
      featherSides: true,
    });

    await blank()
      .composite([
        { input: pineBackL, left: 10, top: 38 },
        { input: pineBackR, left: 212, top: 44 },
        { input: pineApex, left: 96, top: 2 },
        { input: oakHero, left: 36, top: 68 },
      ])
      .png()
      .toFile(path.join(PROPS_DIR, 'tree_forest_1.png'));
  }

  // ---- Variant 2: Soaring Twin-Crown Ancient Pines & Elderwood ----
  // Dramatic tall conifer spires rising high behind a rich dark-emerald oak canopy
  {
    const pineCenter = await prepProp('tree_pine.png', 360, 440, {
      brightness: 0.86,
      saturation: 1.18,
      hue: 6,
      contrast: 1.14,
    });
    const pineL = await prepProp('tree_pine.png', 310, 395, {
      flop: true,
      brightness: 0.76,
      saturation: 1.15,
      hue: 2,
      contrast: 1.12,
    });
    const pineR = await prepProp('tree_pine.png', 310, 395, {
      brightness: 0.74,
      saturation: 1.15,
      hue: 8,
      contrast: 1.12,
    });
    const oakFront = await prepProp('tree_oak.png', 410, 400, {
      flop: true,
      brightness: 0.9,
      saturation: 1.18,
      hue: 12,
      contrast: 1.14,
      featherSides: true,
    });

    await blank()
      .composite([
        { input: pineL, left: 4, top: 52 },
        { input: pineR, left: 198, top: 56 },
        { input: pineCenter, left: 76, top: 0 },
        { input: oakFront, left: 51, top: 112 },
      ])
      .png()
      .toFile(path.join(PROPS_DIR, 'tree_forest_2.png'));
  }

  // ---- Variant 3: Mossy Megalith & Great-Oak Barrier ----
  // Towering elder pine + grand oak grove anchored by a mossy stone outcrop at the roots
  {
    const pineL = await prepProp('tree_pine.png', 310, 405, {
      brightness: 0.78,
      saturation: 1.16,
      hue: 8,
      contrast: 1.12,
    });
    const pineR = await prepProp('tree_pine.png', 300, 395, {
      flop: true,
      brightness: 0.74,
      saturation: 1.14,
      hue: 4,
      contrast: 1.12,
    });
    const oakMain = await prepProp('tree_oak.png', 430, 425, {
      brightness: 0.86,
      saturation: 1.18,
      hue: 14,
      contrast: 1.14,
      featherSides: true,
    });
    const boulder = await prepProp('obs_boulder.png', 200, 175, {
      brightness: 0.9,
      saturation: 1.15,
      contrast: 1.08,
    });

    await blank()
      .composite([
        { input: pineL, left: 26, top: 12 },
        { input: pineR, left: 186, top: 20 },
        { input: oakMain, left: 41, top: 76 },
        { input: boulder, left: 156, top: 326 },
      ])
      .png()
      .toFile(path.join(PROPS_DIR, 'tree_forest_3.png'));
  }

  // ---- Variant 4: Ancient Gnarled Briar & Fallen Hollow Log ----
  // Reaching gnarled elder branches, tall flanking pines, dense oak canopy & mossy fallen log
  {
    const gnarledTop = await prepProp('tree_dead.png', 330, 355, {
      brightness: 0.7,
      saturation: 0.98,
      contrast: 1.12,
    });
    const pineL = await prepProp('tree_pine.png', 295, 385, {
      brightness: 0.78,
      saturation: 1.16,
      hue: 6,
      contrast: 1.12,
    });
    const pineR = await prepProp('tree_pine.png', 295, 385, {
      flop: true,
      brightness: 0.74,
      saturation: 1.14,
      hue: 10,
      contrast: 1.12,
    });
    const oakMain = await prepProp('tree_oak.png', 415, 415, {
      flop: true,
      brightness: 0.88,
      saturation: 1.2,
      hue: 15,
      contrast: 1.14,
      featherSides: true,
    });
    const fallenLog = await prepProp('obs_log.png', 225, 175, {
      brightness: 0.94,
      saturation: 1.15,
      contrast: 1.08,
    });

    await blank()
      .composite([
        { input: pineL, left: 12, top: 34 },
        { input: pineR, left: 205, top: 38 },
        { input: gnarledTop, left: 91, top: 4 },
        { input: oakMain, left: 48, top: 84 },
        { input: fallenLog, left: 142, top: 330 },
      ])
      .png()
      .toFile(path.join(PROPS_DIR, 'tree_forest_4.png'));
  }

  fs.copyFileSync(path.join(PROPS_DIR, 'tree_forest_1.png'), path.join(PROPS_DIR, 'tree_gnarled_oak.png'));
  console.log('✓ Regenerated crisp towering thicket variants (tree_forest_1..4.png)');
}

if (process.argv.includes('--terrain')) {
  await buildLighterForestTerrain();
}
await buildImposingForestSprites();
