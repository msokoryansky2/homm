import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const UNITS_DIR = path.resolve('public/assets/units');

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/**
 * Generates an upgraded variant sprite by recoloring armor/scales/cloaks in HSL space
 * and adding subtle gilded/colored rim sheen along bright edges while preserving clean alpha!
 */
async function makeVariant(srcFile, dstFile, transformPixel, rimColor = null) {
  const srcPath = path.join(UNITS_DIR, srcFile);
  const dstPath = path.join(UNITS_DIR, dstFile);
  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const out = Buffer.from(data);

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const a = data[p + 3];
    if (a < 10) continue;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const [hh, ss, ll] = rgbToHsl(r, g, b);
    const [nr, ng, nb] = transformPixel(r, g, b, hh, ss, ll);
    out[p] = Math.max(0, Math.min(255, Math.round(nr)));
    out[p + 1] = Math.max(0, Math.min(255, Math.round(ng)));
    out[p + 2] = Math.max(0, Math.min(255, Math.round(nb)));
  }

  // Optional subtle crisp colored highlight rim on edge pixels adjacent to transparency
  if (rimColor) {
    const [rr, rg, rb, strength] = rimColor;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (out[p + 3] < 160) continue;
        const border =
          data[(idx - 1) * 4 + 3] < 40 ||
          data[(idx + 1) * 4 + 3] < 40 ||
          data[(idx - w) * 4 + 3] < 40;
        if (border) {
          out[p] = Math.min(255, Math.round(out[p] * (1 - strength) + rr * strength));
          out[p + 1] = Math.min(255, Math.round(out[p + 1] * (1 - strength) + rg * strength));
          out[p + 2] = Math.min(255, Math.round(out[p + 2] * (1 - strength) + rb * strength));
        }
      }
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toFile(dstPath);
  console.log(`Generated ${dstFile} from ${srcFile}`);
}

// Helper: detect human skin tones so faces stay natural
function isSkin(h, s, l) {
  return h >= 12 && h <= 40 && s >= 0.18 && s <= 0.62 && l >= 0.42 && l <= 0.82;
}

async function main() {
  // === WARLOCK DRAGONS (Green -> Red -> Black) ===
  // Green Dragon: transform dark obsidian scales into rich forest-emerald green + golden belly!
  await makeVariant(
    'black_dragon.png',
    'green_dragon.png',
    (r, g, b, h, s, l) => {
      // Glowing eyes/fire accents (warm yellow/orange/red) -> warm golden amber
      if (s > 0.45 && (h < 50 || h > 330) && l > 0.28) {
        return hslToRgb(42, Math.min(1, s * 1.1), Math.min(0.85, l * 1.15));
      }
      // Dark obsidian scales -> lush emerald forest dragon scales!
      if (l < 0.72) {
        const nl = Math.min(0.68, l * 1.48 + 0.06);
        return hslToRgb(132 + (l * 18), 0.56, nl);
      }
      return hslToRgb(95, 0.35, l);
    },
    [134, 239, 172, 0.25]
  );

  // Red Dragon: transform dark obsidian scales into fiery crimson-ruby + molten amber belly!
  await makeVariant(
    'black_dragon.png',
    'red_dragon.png',
    (r, g, b, h, s, l) => {
      if (s > 0.45 && (h < 50 || h > 330) && l > 0.3) {
        return hslToRgb(46, 0.95, Math.min(0.88, l * 1.2));
      }
      if (l < 0.72) {
        const nl = Math.min(0.64, l * 1.45 + 0.06);
        return hslToRgb(4 + l * 16, 0.72, nl);
      }
      return hslToRgb(35, 0.55, l);
    },
    [252, 165, 165, 0.28]
  );

  // === KNIGHT UPGRADES ===
  // Ranger: royal forest-emerald cloak & golden bow trim
  await makeVariant(
    'archer.png',
    'ranger.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 185 && h <= 265 && s > 0.16) return hslToRgb(145, Math.min(0.8, s * 1.15), l * 0.95);
      if (s < 0.22 && l > 0.32 && l < 0.78) return hslToRgb(45, 0.48, Math.min(0.86, l * 1.12));
      return hslToRgb(h, Math.min(1, s * 1.12), Math.min(0.95, l * 1.04));
    },
    [253, 224, 71, 0.28]
  );

  // Veteran Pikeman: deep royal-blue & burnished gold armor trim
  await makeVariant(
    'pikeman.png',
    'veteran_pikeman.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (s < 0.18 && l > 0.35 && l < 0.82) return hslToRgb(44, 0.52, Math.min(0.88, l * 1.1));
      if (h >= 190 && h <= 255) return hslToRgb(220, Math.min(0.92, s * 1.35), l * 0.92);
      return hslToRgb(h, Math.min(1, s * 1.15), Math.min(0.95, l * 1.05));
    },
    [250, 204, 21, 0.3]
  );

  // Master Swordsman: imperial crimson-and-gold gilded plate
  await makeVariant(
    'swordsman.png',
    'master_swordsman.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 185 && h <= 260 && s > 0.16) return hslToRgb(355, Math.min(0.85, s * 1.3), l * 0.96);
      if (s < 0.2 && l > 0.42 && l < 0.85) return hslToRgb(45, 0.56, Math.min(0.9, l * 1.1));
      return hslToRgb(h, Math.min(1, s * 1.15), Math.min(0.95, l * 1.04));
    },
    [253, 224, 71, 0.32]
  );

  // Champion: bright royal-gold & crimson tournament barding
  await makeVariant(
    'cavalier.png',
    'champion.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 190 && h <= 260 && s > 0.18) return hslToRgb(352, Math.min(0.88, s * 1.25), Math.min(0.7, l * 1.05));
      if (s < 0.22 && l > 0.4 && l < 0.86) return hslToRgb(46, 0.58, Math.min(0.92, l * 1.12));
      return hslToRgb(h, Math.min(1, s * 1.14), Math.min(0.95, l * 1.06));
    },
    [254, 240, 138, 0.34]
  );

  // Crusader: gleaming sunlit gold-plated paladin!
  await makeVariant(
    'paladin.png',
    'crusader.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 185 && h <= 260 && s > 0.15) return hslToRgb(355, Math.min(0.88, s * 1.25), l);
      if (s < 0.28 && l > 0.26 && l < 0.88) return hslToRgb(45, 0.68, Math.min(0.9, l * 1.15));
      return hslToRgb(44, Math.min(0.9, s * 1.2), Math.min(0.92, l * 1.08));
    },
    [254, 249, 195, 0.4]
  );

  // === SORCERESS UPGRADES ===
  // Battle Dwarf: crimson-bronze warplate & gleaming steel axe
  await makeVariant(
    'dwarf.png',
    'battle_dwarf.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 75 && h <= 170 && s > 0.15) return hslToRgb(12, Math.min(0.82, s * 1.3), l * 0.96);
      if (s < 0.22 && l > 0.32 && l < 0.82) return hslToRgb(38, 0.55, Math.min(0.88, l * 1.1));
      return hslToRgb(h, Math.min(1, s * 1.18), Math.min(0.94, l * 1.04));
    },
    [251, 191, 36, 0.3]
  );

  // Grand Elf: royal emerald-teal & gilded golden bow/trim
  await makeVariant(
    'elf.png',
    'grand_elf.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 80 && h <= 165 && s > 0.18) return hslToRgb(178, Math.min(0.85, s * 1.2), Math.min(0.75, l * 1.08));
      if (h >= 18 && h <= 45 && l < 0.55) return hslToRgb(44, Math.min(0.88, s * 1.28), Math.min(0.78, l * 1.22));
      return hslToRgb(h, Math.min(1, s * 1.12), Math.min(0.95, l * 1.05));
    },
    [167, 243, 208, 0.32]
  );

  // Greater Druid: celestial royal-indigo & glowing gold archdruid robes
  await makeVariant(
    'druid.png',
    'greater_druid.png',
    (r, g, b, h, s, l) => {
      if (isSkin(h, s, l)) return [r, g, b];
      if (h >= 70 && h <= 170 && s > 0.14) return hslToRgb(255, Math.min(0.78, s * 1.3), Math.min(0.78, l * 1.1));
      if (h >= 20 && h <= 55 && l < 0.55) return hslToRgb(46, Math.min(0.85, s * 1.25), Math.min(0.8, l * 1.18));
      return hslToRgb(h, Math.min(1, s * 1.15), Math.min(0.95, l * 1.06));
    },
    [196, 181, 253, 0.35]
  );

  // === WARLOCK MINOTAUR KING ===
  await makeVariant(
    'minotaur.png',
    'minotaur_king.png',
    (r, g, b, h, s, l) => {
      if (s < 0.24 && l > 0.32 && l < 0.85) return hslToRgb(44, 0.68, Math.min(0.88, l * 1.15));
      if (h >= 0 && h <= 42 && l > 0.2) return hslToRgb(8, Math.min(0.85, s * 1.3), Math.min(0.72, l * 1.06));
      return hslToRgb(h, Math.min(1, s * 1.18), Math.min(0.94, l * 1.05));
    },
    [253, 224, 71, 0.36]
  );

  // === NECROMANCER UPGRADES ===
  // Mutant Zombie: toxic plague-emerald & bruised necrotic violet
  await makeVariant(
    'zombie.png',
    'mutant_zombie.png',
    (r, g, b, h, s, l) => {
      if (h >= 60 && h <= 175) return hslToRgb(138, Math.min(0.88, s * 1.45), Math.min(0.75, l * 1.15));
      return hslToRgb(275, Math.min(0.58, s * 1.3 + 0.15), Math.min(0.8, l * 1.05));
    },
    [74, 222, 128, 0.32]
  );

  // Royal Mummy: gilded pharaoh-gold & lapis-blue royal wrappings
  await makeVariant(
    'mummy.png',
    'royal_mummy.png',
    (r, g, b, h, s, l) => {
      if (l > 0.45 && s < 0.4) return hslToRgb(45, 0.65, Math.min(0.88, l * 1.1));
      if (l <= 0.45 && l > 0.15) return hslToRgb(220, 0.62, Math.min(0.58, l * 1.25));
      return hslToRgb(44, Math.min(0.85, s * 1.25), Math.min(0.9, l * 1.08));
    },
    [250, 204, 21, 0.35]
  );

  // Vampire Lord: royal crimson-scarlet cloak & gleaming silver-gold trim
  await makeVariant(
    'vampire.png',
    'vampire_lord.png',
    (r, g, b, h, s, l) => {
      if (l > 0.65 && s < 0.25) return [r, g, b]; // keep pale face
      if (h >= 220 || h <= 20) return hslToRgb(350, Math.min(0.92, s * 1.4 + 0.18), Math.min(0.68, l * 1.18));
      if (l > 0.32 && l < 0.72 && s < 0.3) return hslToRgb(44, 0.55, Math.min(0.86, l * 1.15));
      return hslToRgb(h, Math.min(1, s * 1.2), Math.min(0.94, l * 1.06));
    },
    [248, 113, 113, 0.36]
  );

  // Power Lich: blazing arcane-violet robes & neon-emerald necrotic glow
  await makeVariant(
    'lich.png',
    'power_lich.png',
    (r, g, b, h, s, l) => {
      if (h >= 90 && h <= 185 && s > 0.25) return hslToRgb(145, 0.96, Math.min(0.82, l * 1.25));
      if (l > 0.22 && l < 0.78) return hslToRgb(278, Math.min(0.75, s * 1.35 + 0.22), Math.min(0.78, l * 1.12));
      return hslToRgb(h, Math.min(1, s * 1.25), Math.min(0.95, l * 1.08));
    },
    [168, 85, 247, 0.4]
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
