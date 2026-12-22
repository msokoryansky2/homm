import { GameState, MapTile, NewGameConfig, TerrainType } from './types';

const STORAGE_KEY = 'hires_medium_might_saves_v1';
const RECENT_QUESTS_KEY = 'hires_medium_might_recent_quests_v1';
const MAX_RECENT_QUESTS = 10;
const AUTOSAVE_ID = 'autosave';
const PREV_AUTOSAVE_ID = 'autosave_prev';

export interface RecentQuestEntry extends NewGameConfig {
  startedAt: string;
}

export function listRecentQuestConfigs(): RecentQuestEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_QUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentQuestEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordQuestConfig(config: NewGameConfig): RecentQuestEntry[] {
  const existing = listRecentQuestConfigs();
  const entry: RecentQuestEntry = {
    ...config,
    startedAt: new Date().toISOString(),
  };
  const filtered = existing.filter(
    (q) =>
      !(
        q.seed === config.seed &&
        q.mapSize === config.mapSize &&
        q.playerFaction === config.playerFaction &&
        q.startingHeroTemplateId === config.startingHeroTemplateId &&
        q.aiCount === config.aiCount &&
        q.difficulty === config.difficulty &&
        (q.richness ?? 'normal') === (config.richness ?? 'normal') &&
        Boolean(q.revealMap) === Boolean(config.revealMap)
      )
  );
  const next = [entry, ...filtered].slice(0, MAX_RECENT_QUESTS);
  try {
    localStorage.setItem(RECENT_QUESTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors cleanly
  }
  return next;
}

const TERRAINS: TerrainType[] = [
  'grass',
  'forest',
  'volcanic',
  'cursed',
  'dirt',
  'road',
  'water',
  'mountain',
];
const DECORS: Array<NonNullable<MapTile['decor']> | null> = [
  null,
  'tree',
  'rock',
  'flower',
  'ruin',
  'lava',
  'bones',
];

export interface SaveSlotMeta {
  id: string;
  name: string;
  savedAt: string;
  day: number;
  week: number;
  month: number;
  faction: string;
  playerName: string;
  seed: number;
  mapSize: string;
}

interface CompactTilesPayload {
  /** RLE-encoded tile attributes: "<codeHex>:<count>,..." where code = terrain + decor*8 + passable*64 */
  rle: string;
  townTiles: Array<[number, string]>;
  objectTiles: Array<[number, string]>;
}

interface PackedGameState extends Omit<GameState, 'tiles' | 'players'> {
  _packedV: 1;
  packedTiles: CompactTilesPayload;
  players: Array<Omit<GameState['players'][number], 'explored'> & { exploredB64: string; exploredLen: number }>;
}

interface StoredSaveEntry {
  meta: SaveSlotMeta;
  state: GameState | PackedGameState;
}

function encodeBitsetB64(arr: number[]): string {
  const bytes = new Uint8Array(Math.ceil(arr.length / 8));
  for (let i = 0; i < arr.length; i++) {
    if (arr[i]) bytes[i >> 3] |= 1 << (i & 7);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBitsetB64(b64: string, len: number): number[] {
  const bin = atob(b64);
  const out = new Array<number>(len).fill(0);
  for (let i = 0; i < len; i++) {
    const byte = bin.charCodeAt(i >> 3) || 0;
    if (byte & (1 << (i & 7))) out[i] = 1;
  }
  return out;
}

function packGameState(state: GameState): PackedGameState {
  const townTiles: Array<[number, string]> = [];
  const objectTiles: Array<[number, string]> = [];
  const runs: string[] = [];

  let prevCode = -1;
  let runLen = 0;

  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    const tIdx = Math.max(0, TERRAINS.indexOf(t.terrain));
    const dIdx = Math.max(0, DECORS.indexOf(t.decor ?? null));
    const code = tIdx + dIdx * 8 + (t.passable ? 64 : 0);

    if (code === prevCode) {
      runLen++;
    } else {
      if (runLen > 0) runs.push(runLen === 1 ? prevCode.toString(36) : `${prevCode.toString(36)}:${runLen}`);
      prevCode = code;
      runLen = 1;
    }

    if (t.townId) townTiles.push([i, t.townId]);
    if (t.objectId) objectTiles.push([i, t.objectId]);
  }
  if (runLen > 0) runs.push(runLen === 1 ? prevCode.toString(36) : `${prevCode.toString(36)}:${runLen}`);

  const { tiles: _omitTiles, players, ...rest } = state;
  return {
    ...rest,
    _packedV: 1,
    packedTiles: {
      rle: runs.join(','),
      townTiles,
      objectTiles,
    },
    players: players.map(({ explored, ...pRest }) => ({
      ...pRest,
      exploredB64: encodeBitsetB64(explored),
      exploredLen: explored.length,
    })),
  };
}

function unpackGameState(raw: GameState | PackedGameState): GameState {
  if (!('_packedV' in raw)) {
    return JSON.parse(JSON.stringify(raw)) as GameState;
  }

  const w = raw.width;
  const total = raw.width * raw.height;
  const tiles: MapTile[] = new Array(total);
  let idx = 0;

  if (raw.packedTiles.rle) {
    const parts = raw.packedTiles.rle.split(',');
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      const colon = part.indexOf(':');
      const code = parseInt(colon === -1 ? part : part.slice(0, colon), 36);
      const count = colon === -1 ? 1 : parseInt(part.slice(colon + 1), 10);

      const passable = code >= 64;
      const rem = passable ? code - 64 : code;
      const terrain = TERRAINS[rem % 8] ?? 'grass';
      const decor = DECORS[Math.floor(rem / 8)] ?? null;

      for (let k = 0; k < count && idx < total; k++, idx++) {
        const x = idx % w;
        const y = (idx - x) / w;
        tiles[idx] = { x, y, terrain, decor, passable };
      }
    }
  }

  for (const [ti, townId] of raw.packedTiles.townTiles) {
    if (tiles[ti]) tiles[ti].townId = townId;
  }
  for (const [oi, objectId] of raw.packedTiles.objectTiles) {
    if (tiles[oi]) tiles[oi].objectId = objectId;
  }

  const { _packedV: _v, packedTiles: _pt, players, ...rest } = raw;
  const unpacked: GameState = {
    ...rest,
    tiles,
    players: players.map(({ exploredB64, exploredLen, ...pRest }) => ({
      ...pRest,
      explored: decodeBitsetB64(exploredB64, exploredLen),
    })),
  };

  return JSON.parse(JSON.stringify(unpacked)) as GameState;
}

function readAllSaves(): Record<string, StoredSaveEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StoredSaveEntry>;
  } catch {
    return {};
  }
}

function writeAllSaves(map: Record<string, StoredSaveEntry>): void {
  // Automatically compact any legacy unpacked save slots so huge 144x144 maps never hit localStorage quota!
  const compacted: Record<string, StoredSaveEntry> = {};
  for (const [k, entry] of Object.entries(map)) {
    if (!entry || !entry.state) continue;
    compacted[k] = '_packedV' in entry.state
      ? entry
      : { meta: entry.meta, state: packGameState(entry.state) };
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(compacted));
}

export function listSaveSlots(): SaveSlotMeta[] {
  const all = readAllSaves();
  const rank = (id: string) => (id === AUTOSAVE_ID ? 0 : id === PREV_AUTOSAVE_ID ? 1 : 2);
  return Object.values(all)
    .map((e) => e.meta)
    .sort((a, b) => {
      const ra = rank(a.id);
      const rb = rank(b.id);
      if (ra !== rb) return ra - rb;
      return b.savedAt.localeCompare(a.savedAt);
    });
}

export function saveGameToSlot(state: GameState, slotName: string, slotId?: string): SaveSlotMeta {
  const all = readAllSaves();
  const id = slotId ?? `slot_${Date.now()}`;
  const human = state.players.find((p) => !p.isAI) ?? state.players[0];
  const meta: SaveSlotMeta = {
    id,
    name: slotName.trim() || `M${state.month} W${state.week} D${state.day}`,
    savedAt: new Date().toISOString(),
    day: state.day,
    week: state.week,
    month: state.month,
    faction: human.faction,
    playerName: human.name,
    seed: state.seed,
    mapSize: state.mapSize,
  };
  all[id] = { meta, state: packGameState(state) };
  writeAllSaves(all);
  return meta;
}

export function autosaveGame(state: GameState): void {
  try {
    const all = readAllSaves();
    const prev = all[AUTOSAVE_ID];
    // Preserve previous day's autosave when rolling over to a new day (protects against AI-turn ambushes!)
    if (
      prev &&
      prev.meta.seed === state.seed &&
      (prev.meta.month !== state.month || prev.meta.week !== state.week || prev.meta.day !== state.day)
    ) {
      all[PREV_AUTOSAVE_ID] = {
        meta: {
          ...prev.meta,
          id: PREV_AUTOSAVE_ID,
          name: `Prev Day Autosave (M${prev.meta.month} W${prev.meta.week} D${prev.meta.day})`,
        },
        state: prev.state,
      };
    }

    const human = state.players.find((p) => !p.isAI) ?? state.players[0];
    all[AUTOSAVE_ID] = {
      meta: {
        id: AUTOSAVE_ID,
        name: `Autosave (M${state.month} W${state.week} D${state.day})`,
        savedAt: new Date().toISOString(),
        day: state.day,
        week: state.week,
        month: state.month,
        faction: human.faction,
        playerName: human.name,
        seed: state.seed,
        mapSize: state.mapSize,
      },
      state: packGameState(state),
    };
    writeAllSaves(all);
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadGameFromSlot(id: string): GameState | null {
  const all = readAllSaves();
  const entry = all[id];
  if (!entry) return null;
  return unpackGameState(entry.state);
}

export function deleteSaveSlot(id: string): void {
  const all = readAllSaves();
  delete all[id];
  writeAllSaves(all);
}

export function exportGameStateJson(state: GameState): void {
  const blob = new Blob([JSON.stringify(packGameState(state))], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HiresOfMediumMight_M${state.month}W${state.week}D${state.day}_seed${state.seed}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedGameState(jsonText: string): GameState {
  const parsed = JSON.parse(jsonText) as GameState | PackedGameState;
  if (!parsed || typeof parsed.width !== 'number' || !Array.isArray(parsed.players)) {
    throw new Error('Invalid save file format.');
  }
  if ('_packedV' in parsed) {
    return unpackGameState(parsed);
  }
  if (!Array.isArray(parsed.tiles)) {
    throw new Error('Invalid save file format.');
  }
  return parsed;
}
