import sharp from 'sharp';
import path from 'node:path';

const SRC = 'public/assets/siege/tower_v.png';
const OUT_CITADEL = 'public/assets/siege/tower_v_citadel.png';
const OUT_FORT = 'public/assets/siege/tower_v_fort.png';
const PREVIEW = path.resolve('raw_assets/tower_tiers_preview.png');

/**
 * Perspective-aware cylindrical masonry splice:
 * Removes a vertical band of height `removeH` along a curved elliptical seam
 * matching the cylinder's stone-course curvature so bricks align naturally.
 */
async function buildShortenedTower(srcPath, outPath, { seamYCenter, removeH, arcPx = 22, featherPx = 7, scaleWidth = 1.0, trimSpire = false }) {
  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const newH = h - removeH;
  const out = Buffer.alloc(w * newH * 4, 0);

  const cx = w * 0.5;
  const halfCylinderW = w * 0.36; // radius of stone shaft

  const sampleBilinear = (x, y) => {
    const clampedY = Math.max(0, Math.min(h - 1, y));
    const y0 = Math.floor(clampedY);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = clampedY - y0;
    const i0 = (y0 * w + x) * 4;
    const i1 = (y1 * w + x) * 4;
    return [
      data[i0] * (1 - fy) + data[i1] * fy,
      data[i0 + 1] * (1 - fy) + data[i1 + 1] * fy,
      data[i0 + 2] * (1 - fy) + data[i1 + 2] * fy,
      data[i0 + 3] * (1 - fy) + data[i1 + 3] * fy,
    ];
  };

  for (let y = 0; y < newH; y++) {
    for (let x = 0; x < w; x++) {
      // Elliptical curve: higher at left/right cylinder edges, lowest at front center
      const nx = Math.min(1.05, Math.abs(x - cx) / halfCylinderW);
      const seamY = seamYCenter - arcPx * (nx * nx);

      let rgba;
      if (y < seamY - featherPx) {
        rgba = sampleBilinear(x, y);
      } else if (y > seamY + featherPx) {
        rgba = sampleBilinear(x, y + removeH);
      } else {
        // Smooth cosine blend across curved mortar line
        const t = (y - (seamY - featherPx)) / (featherPx * 2);
        const wBot = 0.5 - 0.5 * Math.cos(t * Math.PI);
        const topPx = sampleBilinear(x, y);
        const botPx = sampleBilinear(x, y + removeH);
        // Avoid semi-transparent ghost outside cylinder silhouette
        if (topPx[3] < 20 || botPx[3] < 20) {
          rgba = t < 0.5 ? topPx : botPx;
        } else {
          rgba = [
            topPx[0] * (1 - wBot) + botPx[0] * wBot,
            topPx[1] * (1 - wBot) + botPx[1] * wBot,
            topPx[2] * (1 - wBot) + botPx[2] * wBot,
            topPx[3] * (1 - wBot) + botPx[3] * wBot,
          ];
        }
      }

      // Optionally trim tall golden spire finial into a modest brass roof cap on Level 1 Fort
      if (trimSpire && y < 44) {
        const dx = x - cx;
        const capTop = 37 + (dx * dx) * 0.08;
        if (y < capTop - 1.5) {
          rgba[3] = 0;
        } else if (y < capTop + 0.5 && rgba[3] > 60) {
          // Crisp dark ink outline matching the rest of the sprite
          rgba = [48, 38, 28, rgba[3]];
        }
      }

      const oi = (y * w + x) * 4;
      out[oi] = Math.round(rgba[0]);
      out[oi + 1] = Math.round(rgba[1]);
      out[oi + 2] = Math.round(rgba[2]);
      out[oi + 3] = Math.round(rgba[3]);
    }
  }

  let pipeline = sharp(out, { raw: { width: w, height: newH, channels: 4 } }).trim();
  if (scaleWidth !== 1.0) {
    const trimmed = await pipeline.toBuffer({ resolveWithObject: true });
    const rw = Math.round(trimmed.info.width * scaleWidth);
    const rh = Math.round(trimmed.info.height * scaleWidth);
    pipeline = sharp(trimmed.data).resize(rw, rh, { kernel: 'lanczos3' });
  }
  await pipeline.png().toFile(outPath);
  const meta = await sharp(outPath).metadata();
  console.log(`Generated ${outPath}: ${meta.width}x${meta.height}`);
}

await buildShortenedTower(SRC, OUT_CITADEL, {
  seamYCenter: 408,
  removeH: 92,
  arcPx: 28,
  featherPx: 4,
  scaleWidth: 1.0,
  trimSpire: false,
});

await buildShortenedTower(SRC, OUT_FORT, {
  seamYCenter: 326,
  removeH: 172,
  arcPx: 28,
  featherPx: 4,
  scaleWidth: 1.0,
  trimSpire: true,
});

// Build side-by-side preview aligned at bottom baseline
const fortM = await sharp(OUT_FORT).metadata();
const citM = await sharp(OUT_CITADEL).metadata();
const casM = await sharp(SRC).metadata();

const pad = 28;
const canvasW = fortM.width + citM.width + casM.width + pad * 4;
const canvasH = casM.height + pad * 2;

await sharp({
  create: { width: canvasW, height: canvasH, channels: 4, background: { r: 28, g: 34, b: 24, alpha: 1 } },
})
  .composite([
    { input: OUT_FORT, left: pad, top: canvasH - pad - fortM.height },
    { input: OUT_CITADEL, left: pad * 2 + fortM.width, top: canvasH - pad - citM.height },
    { input: SRC, left: pad * 3 + fortM.width + citM.width, top: canvasH - pad - casM.height },
  ])
  .png()
  .toFile(PREVIEW);

console.log('Saved preview to', PREVIEW);
