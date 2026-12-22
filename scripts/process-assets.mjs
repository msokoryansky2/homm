import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BRAIN_DIR = process.env.RAW_ASSETS_DIR || path.resolve('raw_assets');
const OUT_DIR = path.resolve('public/assets');
const UNITS_DIR = path.join(OUT_DIR, 'units');
const OBJECTS_DIR = path.join(OUT_DIR, 'objects');

fs.mkdirSync(UNITS_DIR, { recursive: true });
fs.mkdirSync(OBJECTS_DIR, { recursive: true });

function findArtifact(prefix) {
  const files = fs.readdirSync(BRAIN_DIR);
  const match = files.find((f) => f.startsWith(prefix) && f.endsWith('.jpg'));
  if (!match) throw new Error(`Missing artifact starting with ${prefix}`);
  return path.join(BRAIN_DIR, match);
}

/**
 * Flood-fill from cell edges to remove pure/near-white background ONLY on the exterior,
 * preserving internal white armor/coats/unicorns! Applies smooth edge feathering.
 */
async function extractSpriteCell(inputPath, left, top, width, height, outPath, outSize = 256) {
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
    // Bright low-saturation background pixel
    return min >= 228 && max - min <= 26;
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

  // Clear background pixels and softly feather 1-2px light fringe touching background
  for (let i = 0; i < w * h; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }
  // 2-pass anti-alias fringe softening for pixels adjacent to bgMask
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
        if (lum > 215 && sat < 32) {
          data[p + 3] = 0;
          newlyCleared.push(idx);
        } else if (lum > 185 && sat < 35) {
          data[p + 3] = Math.round(data[p + 3] * 0.45);
        }
      }
    }
    for (const idx of newlyCleared) bgMask[idx] = 1;
  }

  // Find tight non-transparent bounding box
  let minX = w, minY = h, maxX = 0, maxY = 0;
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

  if (maxX <= minX || maxY <= minY) {
    throw new Error(`Empty sprite extracted for ${outPath}`);
  }

  const pad = 4;
  const cropL = Math.max(0, minX - pad);
  const cropT = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropL, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropT, maxY - minY + 1 + pad * 2);

  await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: cropL, top: cropT, width: cropW, height: cropH })
    .resize(outSize - 16, outSize - 16, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({
      top: 8,
      bottom: 8,
      left: 8,
      right: 8,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function processScenes() {
  const scenes = [
    ['title_key_art_', 'title_key_art.jpg', 1280, 720],
    ['town_knight_', 'town_knight.jpg', 1280, 720],
    ['town_sorceress_', 'town_sorceress.jpg', 1280, 720],
    ['town_warlock_', 'town_warlock.jpg', 1280, 720],
    ['town_necromancer_', 'town_necromancer.jpg', 1280, 720],
    ['battle_grass_', 'battle_grass.jpg', 1280, 720],
    ['battle_forest_', 'battle_forest.jpg', 1280, 720],
    ['battle_volcanic_', 'battle_volcanic.jpg', 1280, 720],
    ['battle_cursed_', 'battle_cursed.jpg', 1280, 720],
  ];

  for (const [prefix, outName, w, h] of scenes) {
    const src = findArtifact(prefix);
    await sharp(src)
      .resize(w, h, { fit: 'cover' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(path.join(OUT_DIR, outName));
    console.log('✓ Scene:', outName);
  }
}

async function processHeroPortraits() {
  const sheets = [
    [
      'heroes_sheet_1_',
      ['hero_knight_1.jpg', 'hero_knight_2.jpg', 'hero_sorceress_1.jpg', 'hero_sorceress_2.jpg'],
    ],
    [
      'heroes_sheet_2_',
      ['hero_warlock_1.jpg', 'hero_warlock_2.jpg', 'hero_necromancer_1.jpg', 'hero_necromancer_2.jpg'],
    ],
  ];

  for (const [prefix, names] of sheets) {
    const src = findArtifact(prefix);
    const meta = await sharp(src).metadata();
    const halfW = Math.floor(meta.width / 2);
    const halfH = Math.floor(meta.height / 2);
    const inset = 12;

    const cells = [
      [inset, inset],
      [halfW + inset, inset],
      [inset, halfH + inset],
      [halfW + inset, halfH + inset],
    ];

    for (let i = 0; i < 4; i++) {
      await sharp(src)
        .extract({
          left: cells[i][0],
          top: cells[i][1],
          width: halfW - inset * 2,
          height: halfH - inset * 2,
        })
        .resize(256, 256, { fit: 'cover' })
        .jpeg({ quality: 88, mozjpeg: true })
        .toFile(path.join(OUT_DIR, names[i]));
      console.log('✓ Portrait:', names[i]);
    }
  }
}

async function processMapIconsSheet() {
  const src = findArtifact('map_icons_sheet_');
  const meta = await sharp(src).metadata();
  const cw = Math.floor(meta.width / 4);
  const ch = Math.floor(meta.height / 2);

  const row1 = ['castle_knight.png', 'castle_sorceress.png', 'castle_warlock.png', 'castle_necromancer.png'];
  const row2 = ['map_hero_knight.png', 'map_hero_sorceress.png', 'map_hero_warlock.png', 'map_hero_necromancer.png'];

  for (let c = 0; c < 4; c++) {
    await extractSpriteCell(src, c * cw, 0, cw, ch, path.join(OUT_DIR, row1[c]), 220);
    console.log('✓ Castle:', row1[c]);
    await extractSpriteCell(src, c * cw, ch, cw, ch, path.join(OUT_DIR, row2[c]), 180);
    console.log('✓ Map Hero:', row2[c]);
  }
}

async function processSorceressUnits() {
  const src = findArtifact('sorceress_faction_sprites_sheet_');
  const meta = await sharp(src).metadata();
  const cw = Math.floor(meta.width / 3);
  const ch = Math.floor(meta.height / 2);

  const names = [
    ['sprite.png', 0, 0],
    ['dwarf.png', 1, 0],
    ['elf.png', 2, 0],
    ['druid.png', 0, 1],
    ['unicorn.png', 1, 1],
    ['phoenix.png', 2, 1],
  ];

  for (const [name, col, row] of names) {
    await extractSpriteCell(src, col * cw, row * ch, cw, ch, path.join(UNITS_DIR, name), 256);
    console.log('✓ Sorceress Unit:', name);
  }
}

// Richly illustrated painted SVG sprites for Vanguard, Cinderhold, Duskveil units + Map Objects
function wrapSvg(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f1f5f9"/>
      <stop offset="45%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#334155"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#eab308"/>
      <stop offset="100%" stop-color="#854d0e"/>
    </linearGradient>
    <linearGradient id="blueCloth" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#1e3a8a"/>
    </linearGradient>
    <linearGradient id="crimson" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ef4444"/>
      <stop offset="100%" stop-color="#7f1d1d"/>
    </linearGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#b45309"/>
      <stop offset="100%" stop-color="#451a03"/>
    </linearGradient>
    <linearGradient id="obsidian" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4c1d95"/>
      <stop offset="50%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#09090b"/>
    </linearGradient>
    <linearGradient id="bone" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fefce8"/>
      <stop offset="55%" stop-color="#d6d3d1"/>
      <stop offset="100%" stop-color="#78716c"/>
    </linearGradient>
    <linearGradient id="skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fed7aa"/>
      <stop offset="100%" stop-color="#c28258"/>
    </linearGradient>
    <linearGradient id="hydraGreen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#34d399"/>
      <stop offset="55%" stop-color="#047857"/>
      <stop offset="100%" stop-color="#064e3b"/>
    </linearGradient>
    <radialGradient id="necroGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#6ee7b7"/>
      <stop offset="60%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#065f46" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fireGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="50%" stop-color="#f97316"/>
      <stop offset="100%" stop-color="#dc2626" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="stone" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#9ca3af"/>
      <stop offset="50%" stop-color="#4b5563"/>
      <stop offset="100%" stop-color="#1f2937"/>
    </linearGradient>
    <linearGradient id="horseBrown" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#a16207"/>
      <stop offset="60%" stop-color="#713f12"/>
      <stop offset="100%" stop-color="#422006"/>
    </linearGradient>
    <linearGradient id="zombieSkin" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#a3b18a"/>
      <stop offset="100%" stop-color="#4a5d3f"/>
    </linearGradient>
    <linearGradient id="mummyWrap" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f5e6c8"/>
      <stop offset="50%" stop-color="#d4b483"/>
      <stop offset="100%" stop-color="#8c6d46"/>
    </linearGradient>
    <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="3" stdDeviation="2" flood-color="#000" flood-opacity="0.35"/>
    </filter>
  </defs>
  <g filter="url(#ink)" stroke="#1a1410" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
    ${inner}
  </g>
</svg>`;
}

const ILLUSTRATED_UNITS = {
  // ================= KNIGHT =================
  squire: `
    <!-- Cape -->
    <path d="M98,94 L62,190 L98,185 Z" fill="url(#blueCloth)"/>
    <!-- Legs & boots -->
    <rect x="98" y="168" width="18" height="44" rx="5" fill="#475569"/>
    <rect x="128" y="168" width="18" height="44" rx="5" fill="#475569"/>
    <path d="M94,205 L122,205 L125,222 L92,222 Z" fill="url(#wood)"/>
    <path d="M126,205 L156,205 L162,222 L126,222 Z" fill="url(#wood)"/>
    <!-- Tunic & chainmail -->
    <path d="M90,94 L152,94 L158,174 L86,174 Z" fill="url(#blueCloth)"/>
    <path d="M94,132 L154,132 L154,146 L94,146 Z" fill="url(#wood)"/>
    <rect x="116" y="130" width="16" height="18" rx="3" fill="url(#gold)"/>
    <!-- Sword arm -->
    <path d="M148,108 L184,96 L188,112 L150,124 Z" fill="url(#steel)"/>
    <path d="M180,98 L224,44 L232,52 L190,106 Z" fill="url(#steel)"/>
    <line x1="176" y1="88" x2="198" y2="108" stroke="url(#gold)" stroke-width="6"/>
    <!-- Head & helm -->
    <circle cx="124" cy="68" r="22" fill="url(#skin)"/>
    <path d="M100,66 Q124,34 148,66 L144,72 Q124,60 104,72 Z" fill="url(#steel)"/>
    <circle cx="132" cy="68" r="2.5" fill="#1a1410" stroke="none"/>
    <path d="M126,78 Q133,82 138,77" fill="none" stroke="#1a1410" stroke-width="2"/>
    <!-- Heater Shield -->
    <path d="M88,104 L138,104 L138,150 Q138,180 113,192 Q88,180 88,150 Z" fill="url(#wood)"/>
    <path d="M95,111 L131,111 L131,148 Q131,171 113,182 Q95,171 95,148 Z" fill="url(#blueCloth)"/>
    <path d="M113,118 L113,172 M99,142 L127,142" stroke="url(#gold)" stroke-width="6"/>
  `,

  archer: `
    <!-- Quiver -->
    <path d="M78,86 L96,78 L108,142 L90,148 Z" fill="url(#wood)"/>
    <line x1="78" y1="68" x2="86" y2="88" stroke="#fef08a" stroke-width="3"/>
    <line x1="87" y1="65" x2="93" y2="86" stroke="#ef4444" stroke-width="3"/>
    <!-- Legs -->
    <path d="M92,164 L82,222 L102,222 L112,168 Z" fill="#1e3a5f"/>
    <path d="M122,164 L138,222 L158,222 L138,164 Z" fill="#1e3a5f"/>
    <!-- Tunic -->
    <path d="M88,92 L144,92 L146,168 L84,168 Z" fill="#15803d"/>
    <path d="M92,92 L138,92 L136,136 L94,136 Z" fill="url(#blueCloth)"/>
    <rect x="86" y="132" width="58" height="12" fill="url(#wood)"/>
    <!-- Head & feathered cap -->
    <circle cx="118" cy="68" r="20" fill="url(#skin)"/>
    <path d="M94,62 Q118,36 146,56 L136,68 Q114,56 96,68 Z" fill="#166534"/>
    <path d="M96,52 Q72,30 62,48 Q80,50 96,58 Z" fill="#ef4444"/>
    <circle cx="127" cy="68" r="2.5" fill="#1a1410" stroke="none"/>
    <!-- Drawn Longbow -->
    <path d="M174,46 Q216,114 174,188" fill="none" stroke="url(#wood)" stroke-width="9"/>
    <path d="M174,48 L128,112 L174,186" fill="none" stroke="#e2e8f0" stroke-width="2.2"/>
    <!-- Arms & Arrow -->
    <path d="M134,104 L194,106 L194,120 L134,118 Z" fill="#15803d"/>
    <line x1="126" y1="112" x2="226" y2="112" stroke="#78350f" stroke-width="4.5"/>
    <polygon points="222,104 242,112 222,120" fill="url(#steel)"/>
  `,

  pikeman: `
    <!-- Cape -->
    <path d="M88,90 L52,196 L94,190 Z" fill="url(#crimson)"/>
    <!-- Armored Legs -->
    <rect x="88" y="162" width="22" height="58" rx="6" fill="url(#steel)"/>
    <rect x="122" y="162" width="22" height="58" rx="6" fill="url(#steel)"/>
    <!-- Plate Cuirass & Blue Tabard -->
    <path d="M82,88 L148,88 L152,166 L78,166 Z" fill="url(#steel)"/>
    <path d="M96,94 L134,94 L138,176 L92,176 Z" fill="url(#blueCloth)"/>
    <path d="M115,104 L115,156 M103,124 L127,124" stroke="url(#gold)" stroke-width="5"/>
    <!-- Pauldrons -->
    <ellipse cx="86" cy="98" rx="18" ry="14" fill="url(#steel)"/>
    <ellipse cx="144" cy="98" rx="18" ry="14" fill="url(#steel)"/>
    <!-- Steel Kettle Helm -->
    <circle cx="116" cy="64" r="19" fill="url(#skin)"/>
    <path d="M84,60 Q116,28 148,60 L152,68 Q116,58 80,68 Z" fill="url(#steel)"/>
    <circle cx="125" cy="64" r="2.5" fill="#1a1410" stroke="none"/>
    <!-- Halberd/Pike -->
    <line x1="112" y1="226" x2="212" y2="28" stroke="url(#wood)" stroke-width="8"/>
    <path d="M206,36 L224,12 L218,54 Z" fill="url(#steel)"/>
    <path d="M196,52 Q232,54 226,86 Q204,78 190,68 Z" fill="url(#steel)"/>
    <!-- Gauntlet holding shaft -->
    <circle cx="152" cy="146" r="11" fill="url(#steel)"/>
    <circle cx="176" cy="100" r="11" fill="url(#steel)"/>
  `,

  swordsman: `
    <!-- Flowing Blue Cloak -->
    <path d="M84,84 L38,204 L92,196 Z" fill="url(#blueCloth)"/>
    <!-- Greaves -->
    <path d="M86,162 L110,162 L114,224 L82,224 Z" fill="url(#steel)"/>
    <path d="M124,162 L148,162 L156,224 L122,224 Z" fill="url(#steel)"/>
    <!-- Heavy Plate Torso -->
    <path d="M78,84 L154,84 L158,168 L74,168 Z" fill="url(#steel)"/>
    <path d="M88,92 L144,92 L140,148 L92,148 Z" fill="url(#gold)" opacity="0.28" stroke="none"/>
    <path d="M82,142 L152,142" stroke="url(#gold)" stroke-width="6"/>
    <!-- Massive Pauldrons -->
    <path d="M62,96 Q84,72 104,98 L94,120 L66,114 Z" fill="url(#steel)"/>
    <path d="M132,96 Q152,72 174,98 L166,118 L138,118 Z" fill="url(#steel)"/>
    <!-- Great Helm & Red Plume -->
    <path d="M108,36 Q82,12 64,40 Q88,46 106,52 Z" fill="url(#crimson)"/>
    <path d="M96,46 Q118,32 140,46 L142,84 L96,84 Z" fill="url(#steel)"/>
    <rect x="110" y="60" width="26" height="6" rx="2" fill="#0f172a"/>
    <!-- Broadsword raised -->
    <path d="M164,104 L228,36 L236,46 L176,114 Z" fill="url(#steel)"/>
    <line x1="158" y1="92" x2="184" y2="118" stroke="url(#gold)" stroke-width="7"/>
    <!-- Kite Shield -->
    <path d="M84,104 L144,104 L142,166 Q114,202 86,166 Z" fill="url(#blueCloth)"/>
    <path d="M84,104 L144,104 L142,166 Q114,202 86,166 Z" fill="none" stroke="url(#gold)" stroke-width="6"/>
    <polygon points="114,120 122,140 138,140 125,152 130,170 114,158 98,170 103,152 90,140 106,140" fill="url(#gold)"/>
  `,

  cavalier: `
    <!-- Warhorse body -->
    <path d="M56,142 Q66,112 128,118 L168,114 Q192,118 190,148 L178,174 L74,174 Z" fill="url(#horseBrown)"/>
    <!-- Tail -->
    <path d="M56,142 Q26,154 34,192 Q50,178 64,160 Z" fill="#291507"/>
    <!-- Galloping Legs -->
    <path d="M74,168 L52,224 L68,224 L90,172 Z" fill="url(#horseBrown)"/>
    <path d="M98,170 L106,224 L120,224 L112,172 Z" fill="url(#horseBrown)"/>
    <path d="M158,166 L192,218 L206,210 L172,160 Z" fill="url(#horseBrown)"/>
    <path d="M144,168 L164,224 L178,224 L158,168 Z" fill="url(#horseBrown)"/>
    <!-- Royal Blue Caparison -->
    <path d="M62,134 L182,126 L184,178 L142,164 L106,178 L58,168 Z" fill="url(#blueCloth)"/>
    <path d="M62,134 L182,126 L184,178 L142,164 L106,178 L58,168 Z" fill="none" stroke="url(#gold)" stroke-width="4"/>
    <!-- Horse Neck & Armored Head -->
    <path d="M164,124 L190,74 L218,92 L212,116 L184,138 Z" fill="url(#horseBrown)"/>
    <path d="M188,74 L220,90 L214,108 L184,96 Z" fill="url(#steel)"/>
    <path d="M196,74 Q212,50 226,64" fill="none" stroke="url(#crimson)" stroke-width="8"/>
    <!-- Knight Rider -->
    <path d="M92,72 L138,72 L144,132 L88,132 Z" fill="url(#steel)"/>
    <path d="M88,76 L46,120 L84,118 Z" fill="url(#blueCloth)"/>
    <path d="M98,42 Q118,26 136,42 L138,72 L98,72 Z" fill="url(#steel)"/>
    <path d="M104,34 Q76,12 58,36 Q84,42 104,44 Z" fill="url(#gold)"/>
    <!-- Couched Striped Jousting Lance -->
    <polygon points="82,102 246,84 246,92 82,116" fill="url(#blueCloth)"/>
    <polygon points="150,95 190,90 190,98 150,105" fill="url(#gold)"/>
    <polygon points="210,88 248,84 248,92 210,96" fill="url(#steel)"/>
  `,

  paladin: `
    <!-- Radiant Golden Halo Aura -->
    <circle cx="128" cy="110" r="96" fill="url(#fireGlow)" opacity="0.22" stroke="none"/>
    <!-- Royal White & Gold Cape -->
    <path d="M74,80 L30,214 L96,204 Z" fill="#f8fafc"/>
    <path d="M74,80 L30,214 L96,204 Z" fill="none" stroke="url(#gold)" stroke-width="5"/>
    <!-- Armored Legs -->
    <path d="M86,162 L112,162 L114,226 L82,226 Z" fill="url(#steel)"/>
    <path d="M126,162 L152,162 L160,226 L124,226 Z" fill="url(#steel)"/>
    <!-- Ornate Gold-Trimmed Plate -->
    <path d="M76,78 L158,78 L162,166 L72,166 Z" fill="url(#steel)"/>
    <path d="M96,84 L138,84 L142,178 L92,178 Z" fill="#f8fafc"/>
    <path d="M117,96 L117,162 M100,122 L134,122" stroke="url(#gold)" stroke-width="8"/>
    <!-- Winged Pauldrons -->
    <path d="M56,92 Q80,62 104,90 L92,116 L60,110 Z" fill="url(#gold)"/>
    <path d="M132,90 Q156,62 180,92 L172,112 L140,116 Z" fill="url(#gold)"/>
    <!-- Winged Paladin Helm -->
    <path d="M96,44 Q118,26 140,44 L142,80 L96,80 Z" fill="url(#gold)"/>
    <path d="M94,54 L62,22 L76,56 L58,44 L88,68 Z" fill="#f8fafc"/>
    <path d="M142,54 L174,22 L160,56 L178,44 L148,68 Z" fill="#f8fafc"/>
    <rect x="108" y="56" width="24" height="6" rx="2" fill="#0f172a"/>
    <!-- Glowing Golden Greatsword -->
    <path d="M168,104 L236,22 L244,32 L180,114 Z" fill="url(#gold)"/>
    <line x1="158" y1="88" x2="192" y2="120" stroke="url(#gold)" stroke-width="8"/>
    <!-- Crested Holy Shield -->
    <path d="M78,104 L138,104 L136,166 Q108,204 80,166 Z" fill="url(#gold)"/>
    <path d="M86,112 L130,112 L128,162 Q108,192 88,162 Z" fill="url(#blueCloth)"/>
    <circle cx="108" cy="144" r="14" fill="url(#gold)"/>
  `,

  // ================= WARLOCK =================
  centaur: `
    <!-- Horse hindquarters -->
    <path d="M54,140 Q74,116 148,124 L170,152 L160,174 L68,174 Z" fill="url(#horseBrown)"/>
    <path d="M54,142 Q26,160 36,198 Q54,182 62,158 Z" fill="#291507"/>
    <!-- Four Legs -->
    <path d="M70,168 L54,224 L68,224 L84,172 Z" fill="url(#horseBrown)"/>
    <path d="M92,170 L98,224 L112,224 L106,172 Z" fill="url(#horseBrown)"/>
    <path d="M138,168 L148,224 L162,224 L152,170 Z" fill="url(#horseBrown)"/>
    <path d="M156,166 L184,220 L196,214 L168,162 Z" fill="url(#horseBrown)"/>
    <!-- Muscular Torso -->
    <path d="M114,72 L156,74 L158,132 L112,130 Z" fill="url(#skin)"/>
    <path d="M112,120 L162,124 L160,136 L110,134 Z" fill="url(#gold)"/>
    <path d="M118,74 L154,114" stroke="url(#wood)" stroke-width="8"/>
    <!-- Head & Wild Mane -->
    <path d="M110,42 Q126,24 148,42 L144,74 L112,74 Z" fill="#3b1d0c"/>
    <circle cx="136" cy="54" r="17" fill="url(#skin)"/>
    <circle cx="144" cy="52" r="2.5" fill="#1a1410" stroke="none"/>
    <!-- Recurve Bow & Aiming Arms -->
    <path d="M178,44 Q220,90 182,144" fill="none" stroke="url(#wood)" stroke-width="8"/>
    <path d="M178,46 L142,92 L182,142" fill="none" stroke="#e2e8f0" stroke-width="2"/>
    <path d="M148,84 L196,86 L196,98 L148,96 Z" fill="url(#skin)"/>
    <line x1="140" y1="92" x2="232" y2="92" stroke="#78350f" stroke-width="4.5"/>
    <polygon points="226,84 244,92 226,100" fill="url(#steel)"/>
  `,

  gargoyle: `
    <!-- Bat-like Stone Wings -->
    <path d="M112,102 L40,36 L58,92 L34,116 L76,124 L98,132 Z" fill="url(#stone)"/>
    <path d="M138,100 L210,34 L194,90 L216,116 L176,124 L150,130 Z" fill="url(#stone)"/>
    <!-- Crouched Muscular Stone Body -->
    <path d="M84,174 L68,220 L92,220 L108,182 Z" fill="url(#stone)"/>
    <path d="M150,174 L172,220 L194,220 L168,180 Z" fill="url(#stone)"/>
    <path d="M90,104 L164,104 L174,178 L80,178 Z" fill="url(#stone)"/>
    <!-- Clawed Forearms -->
    <path d="M154,114 L204,132 L214,158 L194,152 L152,134 Z" fill="url(#stone)"/>
    <path d="M96,118 L66,154 L78,166 L108,136 Z" fill="url(#stone)"/>
    <!-- Horned Demon Head -->
    <path d="M114,68 L92,38 L122,62 Z" fill="#1f2937"/>
    <path d="M150,68 L174,38 L142,62 Z" fill="#1f2937"/>
    <ellipse cx="134" cy="84" rx="26" ry="22" fill="url(#stone)"/>
    <!-- Glowing Amber Eyes & Fangs -->
    <ellipse cx="126" cy="80" rx="5" ry="3.5" fill="#fbbf24" stroke="none"/>
    <ellipse cx="146" cy="80" rx="5" ry="3.5" fill="#fbbf24" stroke="none"/>
    <path d="M120,96 L126,104 L132,96 L140,104 L148,96" fill="#e5e7eb" stroke-width="2"/>
  `,

  griffin: `
    <!-- Majestic Feathered Wings -->
    <path d="M112,108 Q50,24 22,64 Q44,86 30,104 Q56,112 46,128 Q80,130 112,132 Z" fill="#f5e6c8"/>
    <path d="M126,104 Q114,20 158,34 Q146,66 174,64 Q158,92 178,96 Q150,114 134,122 Z" fill="#e5cfa3"/>
    <!-- Tawny Lion Body & Tail -->
    <path d="M56,154 Q30,144 34,182 Q44,190 54,180" fill="none" stroke="#b45309" stroke-width="7"/>
    <ellipse cx="116" cy="152" rx="56" ry="30" fill="#d97706"/>
    <!-- Lion Hind Legs -->
    <path d="M74,168 L58,224 L76,224 L92,174 Z" fill="#b45309"/>
    <path d="M98,172 L96,224 L114,224 L114,174 Z" fill="#b45309"/>
    <!-- Eagle Talons Forelegs -->
    <path d="M148,162 L182,216 L202,216 L166,158 Z" fill="#f59e0b"/>
    <path d="M158,144 L214,158 L222,172 L202,168 L160,158 Z" fill="#f59e0b"/>
    <!-- White Eagle Chest & Head -->
    <path d="M132,126 Q158,82 192,88 Q206,108 186,138 L148,154 Z" fill="#fef3c7"/>
    <!-- Fierce Beak & Crest -->
    <path d="M192,86 L226,98 L210,114 L188,108 Z" fill="url(#gold)"/>
    <path d="M162,84 L144,64 L172,74 L158,56 L184,78 Z" fill="#fef3c7"/>
    <circle cx="186" cy="94" r="4" fill="#1a1410" stroke="none"/>
    <circle cx="187" cy="93" r="1.5" fill="#fbbf24" stroke="none"/>
  `,

  minotaur: `
    <!-- Hooved Legs -->
    <path d="M80,164 L68,224 L96,224 L106,170 Z" fill="#7c2d12"/>
    <path d="M132,164 L146,224 L174,224 L156,168 Z" fill="#7c2d12"/>
    <rect x="66" y="212" width="30" height="14" rx="4" fill="#1c1917"/>
    <rect x="146" y="212" width="30" height="14" rx="4" fill="#1c1917"/>
    <!-- Loincloth & Bronze Belt -->
    <path d="M84,156 L156,156 L152,196 L88,196 Z" fill="url(#crimson)"/>
    <rect x="78" y="148" width="84" height="16" rx="4" fill="url(#gold)"/>
    <!-- Massive Muscular Bull Torso -->
    <path d="M62,80 Q120,56 176,82 L162,154 L78,154 Z" fill="#9a3412"/>
    <!-- Bronze Pauldrons -->
    <ellipse cx="70" cy="96" rx="22" ry="18" fill="url(#gold)"/>
    <ellipse cx="168" cy="96" rx="22" ry="18" fill="url(#gold)"/>
    <!-- Bull Head & Giant Curved Horns -->
    <path d="M98,54 Q62,36 70,12 Q84,36 108,42 Z" fill="url(#bone)"/>
    <path d="M148,54 Q186,36 178,12 Q164,36 138,42 Z" fill="url(#bone)"/>
    <path d="M98,48 L148,48 L156,88 Q124,104 94,88 Z" fill="#7c2d12"/>
    <ellipse cx="128" cy="86" rx="16" ry="10" fill="#431407"/>
    <circle cx="128" cy="94" r="8" fill="none" stroke="url(#gold)" stroke-width="4"/>
    <circle cx="114" cy="64" r="3.5" fill="#fbbf24" stroke="none"/>
    <circle cx="140" cy="64" r="3.5" fill="#fbbf24" stroke="none"/>
    <!-- Giant Labrys Double-Bladed Axe -->
    <line x1="126" y1="218" x2="216" y2="34" stroke="url(#wood)" stroke-width="10"/>
    <path d="M188,56 Q160,34 176,12 Q206,36 206,52 Z" fill="url(#steel)"/>
    <path d="M214,68 Q248,66 244,102 Q212,92 204,76 Z" fill="url(#steel)"/>
    <circle cx="166" cy="130" r="14" fill="#9a3412"/>
  `,

  hydra: `
    <!-- Thick Scaled Reptilian Body & Tail -->
    <path d="M40,188 Q16,164 44,148 Q56,170 76,174 Z" fill="url(#hydraGreen)"/>
    <ellipse cx="114" cy="176" rx="68" ry="38" fill="url(#hydraGreen)"/>
    <path d="M62,196 L52,226 L78,226 L86,202 Z" fill="#065f46"/>
    <path d="M138,196 L154,226 L180,226 L162,198 Z" fill="#065f46"/>
    <!-- 5 Snaking Serpent Necks & Fanged Heads -->
    <path d="M94,154 Q66,94 84,54" fill="none" stroke="#047857" stroke-width="18"/>
    <path d="M112,150 Q106,86 132,36" fill="none" stroke="#059669" stroke-width="18"/>
    <path d="M132,150 Q154,96 184,58" fill="none" stroke="#047857" stroke-width="18"/>
    <path d="M148,158 Q186,124 214,96" fill="none" stroke="#10b981" stroke-width="17"/>
    <path d="M156,172 Q196,158 224,142" fill="none" stroke="#059669" stroke-width="16"/>
    <!-- 5 Dragon/Serpent Heads -->
    <g fill="url(#hydraGreen)">
      <path d="M74,46 L108,40 L106,62 L76,62 Z"/>
      <path d="M122,26 L160,24 L154,48 L122,46 Z"/>
      <path d="M174,48 L214,48 L206,70 L174,68 Z"/>
      <path d="M204,88 L242,92 L232,112 L202,108 Z"/>
      <path d="M214,132 L248,140 L238,158 L210,152 Z"/>
    </g>
    <!-- Glowing Yellow Eyes -->
    <g fill="#fde047" stroke="none">
      <circle cx="94" cy="48" r="3"/>
      <circle cx="144" cy="34" r="3.5"/>
      <circle cx="196" cy="56" r="3.5"/>
      <circle cx="226" cy="98" r="3.5"/>
      <circle cx="234" cy="142" r="3"/>
    </g>
  `,

  black_dragon: `
    <!-- Ember Glow Behind Throat -->
    <circle cx="206" cy="90" r="46" fill="url(#fireGlow)" opacity="0.45" stroke="none"/>
    <!-- Giant Tattered Bat Wings -->
    <path d="M114,122 L28,24 L42,92 L18,124 L68,128 L98,144 Z" fill="url(#obsidian)"/>
    <path d="M134,116 L156,16 L206,56 L176,84 L198,108 L150,126 Z" fill="url(#obsidian)"/>
    <!-- Spiked Tail -->
    <path d="M68,184 Q20,196 24,226 Q56,222 86,198 Z" fill="url(#obsidian)"/>
    <!-- Colossal Armored Dragon Body -->
    <ellipse cx="122" cy="166" rx="58" ry="34" fill="url(#obsidian)"/>
    <path d="M90,184 Q124,196 164,180" fill="none" stroke="#7c3aed" stroke-width="6"/>
    <!-- Clawed Legs -->
    <path d="M84,186 L68,230 L94,230 L104,192 Z" fill="#18181b"/>
    <path d="M148,184 L168,230 L194,230 L170,186 Z" fill="#18181b"/>
    <!-- Muscular Curved Neck & Horned Dragon Skull -->
    <path d="M150,148 Q174,104 196,74 L218,86 Q198,124 172,162 Z" fill="url(#obsidian)"/>
    <path d="M188,68 L164,34 L200,58 Z" fill="#6b21a8"/>
    <path d="M188,66 L246,72 L238,94 L200,96 L186,84 Z" fill="#18181b"/>
    <!-- Fiery Maw & Crimson Eyes -->
    <path d="M206,90 L242,88 L234,104 L202,98 Z" fill="#f97316"/>
    <ellipse cx="212" cy="76" rx="5" ry="3" fill="#ef4444" stroke="none"/>
  `,

  // ================= NECROMANCER =================
  skeleton: `
    <!-- Skeletal Legs -->
    <line x1="104" y1="160" x2="94" y2="222" stroke="url(#bone)" stroke-width="9"/>
    <line x1="136" y1="160" x2="148" y2="222" stroke="url(#bone)" stroke-width="9"/>
    <!-- Pelvis & Ribcage -->
    <path d="M96,154 L144,154 L138,170 L102,170 Z" fill="url(#bone)"/>
    <line x1="120" y1="92" x2="120" y2="156" stroke="url(#bone)" stroke-width="8"/>
    <path d="M96,100 Q120,108 144,100 M98,116 Q120,124 142,116 M102,132 Q120,140 138,132" fill="none" stroke="url(#bone)" stroke-width="7"/>
    <!-- Sword Arm & Rusted Scimitar -->
    <path d="M144,102 L180,114" stroke="url(#bone)" stroke-width="8"/>
    <path d="M178,114 Q214,88 228,44 Q238,54 224,94 Q206,120 182,122 Z" fill="url(#steel)"/>
    <!-- Skull -->
    <circle cx="122" cy="64" r="22" fill="url(#bone)"/>
    <rect x="112" y="78" width="22" height="14" rx="4" fill="url(#bone)"/>
    <circle cx="116" cy="64" r="5" fill="#09090b" stroke="none"/>
    <circle cx="132" cy="64" r="5" fill="#09090b" stroke="none"/>
    <circle cx="116" cy="64" r="2" fill="#34d399" stroke="none"/>
    <circle cx="132" cy="64" r="2" fill="#34d399" stroke="none"/>
    <!-- Tattered Round Shield -->
    <circle cx="94" cy="134" r="32" fill="url(#wood)"/>
    <circle cx="94" cy="134" r="10" fill="url(#steel)"/>
  `,

  zombie: `
    <!-- Shambling Legs -->
    <path d="M88,162 L76,224 L104,224 L112,168 Z" fill="#3f3f46"/>
    <path d="M126,162 L144,224 L170,224 L148,164 Z" fill="#3f3f46"/>
    <!-- Ragged Tunic & Hunched Torso -->
    <path d="M78,86 L154,92 L152,172 L76,168 Z" fill="#4b5563"/>
    <path d="M84,162 L96,178 L112,164 L128,180 L146,164" fill="none" stroke="#1f2937" stroke-width="4"/>
    <!-- Outstretched Clawed Arms -->
    <path d="M144,104 L212,96 L216,114 L146,122 Z" fill="url(#zombieSkin)"/>
    <path d="M138,122 L202,130 L200,146 L134,138 Z" fill="url(#zombieSkin)"/>
    <!-- Hunched Decayed Head -->
    <ellipse cx="128" cy="68" rx="24" ry="25" fill="url(#zombieSkin)"/>
    <circle cx="136" cy="64" r="4" fill="#bef264" stroke="none"/>
    <path d="M124,80 L146,82 L142,90 L124,88 Z" fill="#18181b"/>
  `,

  mummy: `
    <!-- Wrapped Legs -->
    <path d="M90,162 L84,224 L110,224 L114,164 Z" fill="url(#mummyWrap)"/>
    <path d="M124,162 L136,224 L162,224 L146,164 Z" fill="url(#mummyWrap)"/>
    <!-- Trailing Bandages -->
    <path d="M84,114 Q46,136 52,172" fill="none" stroke="url(#mummyWrap)" stroke-width="8"/>
    <path d="M148,136 Q188,156 174,190" fill="none" stroke="url(#mummyWrap)" stroke-width="7"/>
    <!-- Wrapped Torso & Royal Gold Collar -->
    <path d="M84,84 L152,84 L150,168 L86,168 Z" fill="url(#mummyWrap)"/>
    <path d="M88,108 L148,114 M88,128 L148,124 M88,148 L148,152" stroke="#785a32" stroke-width="3"/>
    <path d="M84,84 Q118,112 152,84 L146,104 Q118,124 90,104 Z" fill="url(#gold)"/>
    <!-- Reaching Cursed Arms -->
    <path d="M146,96 L206,86 L208,104 L148,114 Z" fill="url(#mummyWrap)"/>
    <path d="M144,116 L196,126 L194,142 L142,132 Z" fill="url(#mummyWrap)"/>
    <!-- Pharaoh Headpiece & Glowing Purple Eyes -->
    <path d="M92,48 Q120,24 148,48 L154,90 L86,90 Z" fill="url(#blueCloth)"/>
    <ellipse cx="122" cy="64" rx="20" ry="22" fill="url(#mummyWrap)"/>
    <rect x="112" y="58" width="24" height="10" rx="3" fill="#1e1b4b"/>
    <circle cx="118" cy="63" r="3" fill="#c084fc" stroke="none"/>
    <circle cx="131" cy="63" r="3" fill="#c084fc" stroke="none"/>
  `,

  vampire: `
    <!-- Swirling Gothic Cloak Wings -->
    <path d="M108,82 L24,62 L44,132 L26,204 L98,194 Z" fill="#18181b"/>
    <path d="M106,90 L42,84 L56,142 L46,192 L98,184 Z" fill="url(#crimson)"/>
    <!-- Aristocratic Outfit -->
    <path d="M92,162 L88,224 L112,224 L116,164 Z" fill="#18181b"/>
    <path d="M126,162 L138,224 L162,224 L148,164 Z" fill="#18181b"/>
    <path d="M88,88 L152,88 L154,166 L86,166 Z" fill="#18181b"/>
    <path d="M108,90 L132,90 L124,150 L116,150 Z" fill="url(#crimson)"/>
    <!-- High Victorian Collar -->
    <path d="M82,88 L68,42 L114,68 L158,42 L154,88 Z" fill="url(#crimson)"/>
    <!-- Pale Head & Slick Dark Hair -->
    <ellipse cx="124" cy="66" rx="20" ry="23" fill="#e2e8f0"/>
    <path d="M104,60 Q124,34 144,60 L140,50 L124,58 L108,50 Z" fill="#09090b"/>
    <circle cx="118" cy="64" r="3" fill="#ef4444" stroke="none"/>
    <circle cx="132" cy="64" r="3" fill="#ef4444" stroke="none"/>
    <!-- Lunging Clawed Arm -->
    <path d="M148,96 L208,78 L222,94 L204,102 L150,116 Z" fill="#18181b"/>
    <path d="M206,82 L226,74 M210,90 L230,86 M208,98 L226,98" stroke="#e2e8f0" stroke-width="3.5"/>
  `,

  lich: `
    <!-- Eerie Necrotic Aura -->
    <circle cx="196" cy="72" r="46" fill="url(#necroGlow)" opacity="0.65" stroke="none"/>
    <!-- Floating Ornate Robes -->
    <path d="M84,84 L152,84 L172,222 L132,208 L112,226 L68,210 Z" fill="url(#obsidian)"/>
    <path d="M108,86 L132,86 L140,210 L102,210 Z" fill="url(#gold)" opacity="0.45" stroke="none"/>
    <path d="M74,94 Q120,70 164,94 L154,118 L84,118 Z" fill="url(#gold)"/>
    <!-- Horned Crown & Skeletal Skull -->
    <path d="M98,52 L90,22 L110,42 L122,16 L134,42 L154,22 L146,52 Z" fill="url(#gold)"/>
    <ellipse cx="122" cy="64" rx="20" ry="22" fill="url(#bone)"/>
    <circle cx="115" cy="62" r="5" fill="#09090b" stroke="none"/>
    <circle cx="131" cy="62" r="5" fill="#09090b" stroke="none"/>
    <circle cx="115" cy="62" r="2.5" fill="#34d399" stroke="none"/>
    <circle cx="131" cy="62" r="2.5" fill="#34d399" stroke="none"/>
    <!-- Skull-Topped Death Staff -->
    <line x1="176" y1="224" x2="196" y2="76" stroke="#4c1d95" stroke-width="8"/>
    <circle cx="196" cy="68" r="18" fill="#10b981"/>
    <circle cx="196" cy="68" r="11" fill="url(#bone)"/>
    <path d="M148,108 L184,116" stroke="url(#bone)" stroke-width="8"/>
  `,

  bone_dragon: `
    <!-- Ghostly Emerald Ribcage Glow -->
    <circle cx="132" cy="158" r="52" fill="url(#necroGlow)" opacity="0.55" stroke="none"/>
    <!-- Skeletal Bat Wings -->
    <path d="M114,122 L28,26 L68,94 L32,120 L86,124 L110,144 Z" fill="none" stroke="url(#bone)" stroke-width="9"/>
    <path d="M134,114 L158,18 L206,58 L168,88 L194,110" fill="none" stroke="url(#bone)" stroke-width="8"/>
    <!-- Skeletal Tail -->
    <path d="M72,182 Q24,196 28,224" fill="none" stroke="url(#bone)" stroke-width="10"/>
    <!-- Spine & Ribcage -->
    <path d="M72,174 Q124,142 164,160" fill="none" stroke="url(#bone)" stroke-width="14"/>
    <path d="M96,154 Q102,190 116,184 M114,150 Q120,192 134,186 M132,150 Q138,192 152,184" fill="none" stroke="url(#bone)" stroke-width="8"/>
    <!-- Skeletal Legs -->
    <path d="M88,180 L72,226 L92,226" fill="none" stroke="url(#bone)" stroke-width="10"/>
    <path d="M150,180 L170,226 L192,226" fill="none" stroke="url(#bone)" stroke-width="10"/>
    <!-- Vertebrae Neck & Giant Dragon Skull -->
    <path d="M158,154 Q182,110 198,74" fill="none" stroke="url(#bone)" stroke-width="14"/>
    <path d="M186,64 L162,32 L198,54 Z" fill="url(#bone)"/>
    <path d="M186,64 L246,72 L238,94 L202,94 L186,82 Z" fill="url(#bone)"/>
    <path d="M202,96 L236,102 L228,112 L198,104 Z" fill="url(#bone)"/>
    <!-- Glowing Emerald Eyes -->
    <circle cx="212" cy="76" r="5" fill="#10b981" stroke="none"/>
    <circle cx="212" cy="76" r="2.5" fill="#ecfdf5" stroke="none"/>
  `,
};

const ILLUSTRATED_OBJECTS = {
  mine_wood: `
    <rect x="46" y="120" width="164" height="86" rx="8" fill="url(#wood)"/>
    <polygon points="32,126 128,54 224,126" fill="#78350f"/>
    <circle cx="194" cy="170" r="34" fill="#92400e"/>
    <circle cx="194" cy="170" r="14" fill="#38bdf8"/>
    <rect x="64" y="152" width="44" height="54" fill="#291507"/>
    <ellipse cx="144" cy="194" rx="22" ry="12" fill="#d97706"/>
    <ellipse cx="144" cy="178" rx="22" ry="12" fill="#b45309"/>
  `,
  mine_ore: `
    <path d="M28,210 L62,76 L132,44 L198,84 L228,210 Z" fill="url(#stone)"/>
    <path d="M84,210 L84,124 Q128,96 172,124 L172,210 Z" fill="#111827"/>
    <path d="M80,126 L176,126" stroke="url(#wood)" stroke-width="12"/>
    <line x1="88" y1="126" x2="88" y2="210" stroke="url(#wood)" stroke-width="12"/>
    <line x1="168" y1="126" x2="168" y2="210" stroke="url(#wood)" stroke-width="12"/>
    <rect x="102" y="176" width="52" height="28" rx="4" fill="url(#steel)"/>
    <polygon points="106,176 128,154 150,176" fill="#64748b"/>
  `,
  mine_rare: `
    <path d="M28,210 L64,74 L132,46 L196,82 L228,210 Z" fill="#312e81"/>
    <path d="M84,210 L84,126 Q128,98 172,126 L172,210 Z" fill="#09090b"/>
    <polygon points="62,140 78,86 98,142" fill="#ec4899"/>
    <polygon points="164,148 188,78 208,146" fill="#38bdf8"/>
    <polygon points="108,204 128,146 150,204" fill="#c084fc"/>
  `,
  mine_gold: `
    <path d="M28,210 L62,76 L132,44 L198,84 L228,210 Z" fill="#78350f"/>
    <path d="M84,210 L84,124 Q128,96 172,124 L172,210 Z" fill="#1c1917"/>
    <path d="M80,126 L176,126" stroke="url(#wood)" stroke-width="12"/>
    <polygon points="94,208 118,162 146,166 164,208" fill="url(#gold)"/>
    <circle cx="128" cy="182" r="14" fill="#fef08a" stroke="none"/>
  `,
  chest: `
    <rect x="44" y="108" width="168" height="102" rx="12" fill="url(#wood)"/>
    <path d="M44,116 Q128,54 212,116 Z" fill="#92400e"/>
    <rect x="44" y="114" width="168" height="16" fill="url(#gold)"/>
    <rect x="74" y="84" width="18" height="126" fill="url(#gold)"/>
    <rect x="164" y="84" width="18" height="126" fill="url(#gold)"/>
    <rect x="114" y="108" width="28" height="32" rx="5" fill="#fef08a"/>
    <circle cx="128" cy="124" r="5" fill="#451a03" stroke="none"/>
  `,
  windmill: `
    <polygon points="84,216 102,94 154,94 172,216" fill="#e7e5e4"/>
    <polygon points="94,98 128,54 162,98" fill="url(#crimson)"/>
    <rect x="114" y="168" width="28" height="48" rx="12" fill="url(#wood)"/>
    <line x1="50" y1="42" x2="206" y2="178" stroke="url(#wood)" stroke-width="10"/>
    <line x1="206" y1="42" x2="50" y2="178" stroke="url(#wood)" stroke-width="10"/>
    <polygon points="56,48 92,78 76,96 42,64" fill="#fef3c7"/>
    <polygon points="200,48 164,78 180,96 214,64" fill="#fef3c7"/>
    <polygon points="56,172 92,142 76,124 42,156" fill="#fef3c7"/>
    <polygon points="200,172 164,142 180,124 214,156" fill="#fef3c7"/>
    <circle cx="128" cy="110" r="12" fill="url(#gold)"/>
  `,
  magic_well: `
    <ellipse cx="128" cy="182" rx="74" ry="34" fill="url(#stone)"/>
    <ellipse cx="128" cy="166" rx="64" ry="26" fill="#38bdf8"/>
    <ellipse cx="128" cy="166" rx="44" ry="16" fill="#bae6fd" stroke="none"/>
    <rect x="64" y="84" width="14" height="86" fill="url(#wood)"/>
    <rect x="178" y="84" width="14" height="86" fill="url(#wood)"/>
    <polygon points="44,94 128,36 212,94" fill="url(#blueCloth)"/>
    <circle cx="128" cy="136" r="14" fill="#7dd3fc" opacity="0.7" stroke="none"/>
  `,
  shrine: `
    <circle cx="128" cy="116" r="82" fill="url(#fireGlow)" opacity="0.35" stroke="none"/>
    <rect x="58" y="192" width="140" height="28" rx="6" fill="url(#stone)"/>
    <polygon points="94,192 108,42 148,42 162,192" fill="url(#stone)"/>
    <polygon points="108,42 128,18 148,42" fill="url(#gold)"/>
    <path d="M128,74 L128,154 M112,102 L144,102 M116,130 L140,130" stroke="#fde047" stroke-width="7"/>
  `,
};

async function generateIllustratedAssets() {
  for (const [id, inner] of Object.entries(ILLUSTRATED_UNITS)) {
    const svg = Buffer.from(wrapSvg(inner));
    await sharp(svg).png().toFile(path.join(UNITS_DIR, `${id}.png`));
    console.log('✓ Illustrated Unit:', `${id}.png`);
  }
  for (const [id, inner] of Object.entries(ILLUSTRATED_OBJECTS)) {
    const svg = Buffer.from(wrapSvg(inner));
    await sharp(svg).resize(140, 140).png().toFile(path.join(OBJECTS_DIR, `${id}.png`));
    console.log('✓ Map Object:', `${id}.png`);
  }
}

async function main() {
  await processScenes();
  await processHeroPortraits();
  await processMapIconsSheet();
  await processSorceressUnits();
  await generateIllustratedAssets();
  console.log('\n🎉 All assets processed into public/assets!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
