import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ASSETS = path.resolve('public/assets');
const OUT = path.join(ASSETS, 'terrain');
fs.mkdirSync(OUT, { recursive: true });

/**
 * Creates a truly seamless tileable 512x512 painted texture from a rectangular crop
 * of a Nano Banana painting using mirrored/offset diamond-weighted cross-blending
 * (eliminates visible seams AND avoids cheap-looking mirror butterflies!).
 */
async function makeSeamlessTexture(srcPath, crop, outPath, tintMod = null) {
  const SIZE = 512;

  // Step 1: Extract rich ground crop and resize to SIZE x SIZE
  let pipeline = sharp(srcPath).extract(crop).resize(SIZE, SIZE, { fit: 'fill' });
  if (tintMod) {
    pipeline = pipeline.modulate(tintMod);
  }
  const { data: src } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true });

  // Step 2: Blend original with half-shifted (SIZE/2, SIZE/2) copy using smooth radial/cosine mask
  // At borders of original (where seam would be), weight goes smoothly to 0 -> shifted copy (continuous there!) takes over.
  // At center of original (where shifted copy's seam sits), weight goes smoothly to 1 -> original takes over.
  const out = Buffer.alloc(SIZE * SIZE * 3);
  const half = SIZE >> 1;

  for (let y = 0; y < SIZE; y++) {
    // Cosine bell: 0 at y=0 and y=SIZE-1, 1 at y=SIZE/2
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * y) / SIZE);
    const sy = (y + half) % SIZE;

    for (let x = 0; x < SIZE; x++) {
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / SIZE);
      const sx = (x + half) % SIZE;

      // Smooth center weight vs edge weight
      const wOrig = wx * wy;
      const wShift = (1 - wx) * (1 - wy);
      const wSum = wOrig + wShift;
      const a = wSum > 0.0001 ? wOrig / wSum : 0.5;
      const b = 1 - a;

      // iHoriz = (y, sx) has seams at y=0 and x=half -> weight (1 - wx) * wy
      // iVert  = (sy, x) has seams at y=half and x=0 -> weight wx * (1 - wy)
      const wHoriz = (1 - wx) * wy;
      const wVert = wx * (1 - wy);
      const total = wOrig + wShift + wHoriz + wVert; // always === 1.0!

      const iOrig = (y * SIZE + x) * 3;
      const iShift = (sy * SIZE + sx) * 3;
      const iHoriz = (y * SIZE + sx) * 3;
      const iVert = (sy * SIZE + x) * 3;

      for (let ch = 0; ch < 3; ch++) {
        // Weighted blend across all 4 offset phases -> mathematically 100% C1 seamless!
        const val =
          (src[iOrig + ch] * wOrig +
            src[iShift + ch] * wShift +
            src[iHoriz + ch] * wHoriz +
            src[iVert + ch] * wVert) /
          total;
        out[iOrig + ch] = Math.max(0, Math.min(255, Math.round(val)));
      }
    }
  }

  await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } })
    .sharpen({ sigma: 0.9 })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(outPath);

  console.log('✓ Seamless Nano Banana terrain:', path.basename(outPath));
}

async function main() {
  // All battle_*.jpg and town_*.jpg are 1280x720
  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_grass.jpg'),
    { left: 160, top: 360, width: 880, height: 340 },
    path.join(OUT, 'grass.jpg'),
    { saturation: 1.08, brightness: 1.0 }
  );

  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_forest.jpg'),
    { left: 160, top: 340, width: 920, height: 360 },
    path.join(OUT, 'forest.jpg'),
    { saturation: 1.05, brightness: 0.96 }
  );

  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_volcanic.jpg'),
    { left: 160, top: 350, width: 920, height: 350 },
    path.join(OUT, 'volcanic.jpg'),
    { saturation: 1.12, brightness: 1.04 }
  );

  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_cursed.jpg'),
    { left: 140, top: 360, width: 960, height: 340 },
    path.join(OUT, 'cursed.jpg'),
    { saturation: 1.05, brightness: 1.06 }
  );

  // Warm dirt road/earth synthesized from cursed earth shifted warm ochre
  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_cursed.jpg'),
    { left: 220, top: 370, width: 760, height: 320 },
    path.join(OUT, 'dirt.jpg'),
    { brightness: 1.32, saturation: 1.25, hue: -25 }
  );

  // Cobblestone road synthesized from pure cobblestone lane in town_knight.jpg
  await makeSeamlessTexture(
    path.join(ASSETS, 'town_knight.jpg'),
    { left: 892, top: 642, width: 72, height: 72 },
    path.join(OUT, 'road.jpg'),
    { brightness: 1.05, saturation: 1.08 }
  );

  // Pure sparkling painted water from Knight town's sunlit river channel (rock-free!)
  await makeSeamlessTexture(
    path.join(ASSETS, 'town_knight.jpg'),
    { left: 448, top: 654, width: 92, height: 58 },
    path.join(OUT, 'water.jpg'),
    { saturation: 1.24, brightness: 0.98 }
  );

  // Rocky highland ground under mountains from volcanic peaks
  await makeSeamlessTexture(
    path.join(ASSETS, 'battle_volcanic.jpg'),
    { left: 280, top: 300, width: 700, height: 320 },
    path.join(OUT, 'mountain.jpg'),
    { saturation: 0.75, brightness: 1.1 }
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
