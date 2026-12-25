import { GameState, Hero, TerrainType } from './types';

export interface PathStep {
  x: number;
  y: number;
  cost: number;
  cumulativeCost: number;
  dayIndex: number; // 0 = reachable today, 1 = tomorrow, 2+ = later
}

export const LAST_STEP_GRACE_MP = 0.5;

export function getDisplayMovement(movement: number): number {
  return movement >= LAST_STEP_GRACE_MP - 0.001 ? Math.max(1, Math.floor(movement)) : 0;
}

export function annotatePathDays(
  rawSteps: Array<{ x: number; y: number; cost: number }>,
  currentMovement: number,
  maxMovement: number
): PathStep[] {
  const steps: PathStep[] = [];
  let cum = 0;
  let remMove = currentMovement;
  let dayIdx = 0;
  for (const s of rawSteps) {
    cum += s.cost;
    if (s.cost > remMove + 0.001) {
      if (remMove >= LAST_STEP_GRACE_MP - 0.001) {
        // Last-step grace: hero with >= 0.5mp left can finish one final step today (spending all remaining mp)
        remMove = 0;
      } else {
        dayIdx += 1;
        remMove = Math.max(0, Number((maxMovement - s.cost).toFixed(2)));
      }
    } else {
      remMove = Math.max(0, Number((remMove - s.cost).toFixed(2)));
    }
    steps.push({
      x: s.x,
      y: s.y,
      cost: s.cost,
      cumulativeCost: cum,
      dayIndex: dayIdx,
    });
  }
  return steps;
}

export function getTileMoveCost(terrain: TerrainType, hero: Hero, diagonal: boolean): number {
  let base = 1.0;
  if (terrain === 'road') base = 0.5;
  else if (terrain === 'grass' || terrain === 'dirt') base = 1.0;
  else if (terrain === 'forest' || terrain === 'volcanic' || terrain === 'cursed') {
    const pathfinding = hero.skills.pathfinding ?? 0;
    const penalty = 0.35;
    const reduction = pathfinding === 3 ? 1 : pathfinding === 2 ? 0.65 : pathfinding === 1 ? 0.35 : 0;
    base = 1.0 + penalty * (1 - reduction);
  }
  return diagonal ? base * 1.41 : base;
}

export function tileKey(x: number, y: number, width: number): number {
  return y * width + x;
}

function isHostileTransitObject(
  obj: GameState['objects'][number],
  heroOwnerId: string
): boolean {
  if (obj.consumed) return false;
  if (obj.type === 'monster') return true;
  if (obj.type === 'external_dwelling' && obj.ownerId !== heroOwnerId && Boolean(obj.monsterStack)) return true;
  if (obj.type === 'vault' && Boolean(obj.vaultArmy && obj.vaultArmy.length > 0)) return true;
  return false;
}

export function isTileBlockedForTransit(
  state: GameState,
  x: number,
  y: number,
  destX: number,
  destY: number,
  movingHero: Hero
): boolean {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return true;
  const tile = state.tiles[y * state.width + x];
  if (!tile.passable) return true;

  const isDest = x === destX && y === destY;
  if (isDest) return false;

  // Cannot walk straight through monsters, guarded dwellings/vaults, non-owned towns, or other heroes
  const otherHero = state.heroes.find((h) => h.id !== movingHero.id && h.x === x && h.y === y);
  if (otherHero) return true;

  if (tile.townId) {
    const town = state.towns.find((t) => t.id === tile.townId);
    if (town && town.ownerId !== movingHero.ownerId) return true;
  }

  if (tile.objectId) {
    const obj = state.objects.find((o) => o.id === tile.objectId && !o.consumed);
    if (obj && isHostileTransitObject(obj, movingHero.ownerId)) return true;
  }
  return false;
}

export function findAdventurePath(
  state: GameState,
  hero: Hero,
  destX: number,
  destY: number
): PathStep[] | null {
  if (hero.x === destX && hero.y === destY) return [];
  if (destX < 0 || destY < 0 || destX >= state.width || destY >= state.height) return null;

  const destTile = state.tiles[destY * state.width + destX];
  if (!destTile.passable) return null;

  // Allow clicking & transiting only explored tiles for human players (AI ignores fog of war)
  const owner = state.players.find((p) => p.id === hero.ownerId);
  const restrictToExplored = Boolean(owner && !owner.isAI);
  if (restrictToExplored && !owner!.explored[destY * state.width + destX]) {
    return null;
  }

  const w = state.width;
  const h = state.height;
  const total = w * h;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  // Precompute O(1) transit-blocked mask (impassable tiles, fog for humans, other heroes, enemy/neutral towns, monsters & guarded dwellings/vaults)
  const blocked = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (!state.tiles[i].passable || (restrictToExplored && !owner!.explored[i])) {
      blocked[i] = 1;
    }
  }
  for (let i = 0; i < state.heroes.length; i++) {
    const oh = state.heroes[i];
    if (oh.id !== hero.id) blocked[oh.y * w + oh.x] = 1;
  }
  for (let i = 0; i < state.towns.length; i++) {
    const t = state.towns[i];
    if (t.ownerId !== hero.ownerId) blocked[t.y * w + t.x] = 1;
  }
  for (let i = 0; i < state.objects.length; i++) {
    const obj = state.objects[i];
    if (isHostileTransitObject(obj, hero.ownerId)) {
      blocked[obj.y * w + obj.x] = 1;
    }
  }

  const startIdx = hero.y * w + hero.x;
  const destIdx = destY * w + destX;
  blocked[destIdx] = 0; // Always allow arriving on the destination tile

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(destX - hero.x, destY - hero.y) * 0.5;

  // True O(log N) binary min-heap keyed by fScore[tileIdx]
  const heap: number[] = [startIdx];
  const heapPos = new Int32Array(total).fill(-1);
  heapPos[startIdx] = 0;

  const swap = (i: number, j: number) => {
    const ti = heap[i];
    const tj = heap[j];
    heap[i] = tj;
    heap[j] = ti;
    heapPos[tj] = i;
    heapPos[ti] = j;
  };

  const siftUp = (i: number) => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[i]] < fScore[heap[p]]) {
        swap(i, p);
        i = p;
      } else {
        break;
      }
    }
  };

  const siftDown = (i: number) => {
    const len = heap.length;
    while (true) {
      const l = (i << 1) + 1;
      const r = l + 1;
      let smallest = i;
      if (l < len && fScore[heap[l]] < fScore[heap[smallest]]) smallest = l;
      if (r < len && fScore[heap[r]] < fScore[heap[smallest]]) smallest = r;
      if (smallest !== i) {
        swap(i, smallest);
        i = smallest;
      } else {
        break;
      }
    }
  };

  const pushOrUpdate = (idx: number) => {
    const pos = heapPos[idx];
    if (pos === -1) {
      const ni = heap.length;
      heap.push(idx);
      heapPos[idx] = ni;
      siftUp(ni);
    } else {
      siftUp(pos);
    }
  };

  const popMin = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    heapPos[top] = -1;
    if (heap.length > 0) {
      heap[0] = last;
      heapPos[last] = 0;
      siftDown(0);
    }
    return top;
  };

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  while (heap.length > 0) {
    const curr = popMin();
    if (curr === destIdx) {
      // Reconstruct path using exact tile move costs (avoiding Float32 subtraction drift)
      const rawSteps: Array<{ x: number; y: number; cost: number }> = [];
      let cur = destIdx;
      while (cur !== startIdx) {
        const prev = cameFrom[cur];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const px = prev % w;
        const py = (prev - px) / w;
        const stepCost = getTileMoveCost(state.tiles[cur].terrain, hero, cx !== px && cy !== py);
        rawSteps.push({ x: cx, y: cy, cost: stepCost });
        cur = prev;
      }
      rawSteps.reverse();

      return annotatePathDays(rawSteps, hero.movement, hero.maxMovement);
    }

    closed[curr] = 1;
    const cx = curr % w;
    const cy = (curr - cx) / w;

    for (let d = 0; d < 8; d++) {
      const dx = dirs[d][0];
      const dy = dirs[d][1];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (closed[nIdx] || blocked[nIdx]) continue;

      // Avoid diagonal corner squeezing through two impassable or unexplored orthogonals
      if (dx !== 0 && dy !== 0) {
        const o1 = cy * w + nx;
        const o2 = ny * w + cx;
        const b1 = !state.tiles[o1].passable || (restrictToExplored && !owner!.explored[o1]);
        const b2 = !state.tiles[o2].passable || (restrictToExplored && !owner!.explored[o2]);
        if (b1 && b2) continue;
      }

      const stepCost = getTileMoveCost(state.tiles[nIdx].terrain, hero, dx !== 0 && dy !== 0);
      const tentativeG = gScore[curr] + stepCost;

      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = curr;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(destX - nx, destY - ny) * 0.5;
        pushOrUpdate(nIdx);
      }
    }
  }

  return null;
}
