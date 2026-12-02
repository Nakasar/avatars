import type { VillageMap } from './map';

/**
 * Plus court chemin A* sur la grille (8 directions, sans couper les coins des obstacles).
 * Renvoie les cases à traverser, départ exclu, ou `null` si la destination est inaccessible.
 */
export function findPath(map: VillageMap, from: [number, number], to: [number, number], maxNodes = 6000): Array<[number, number]> | null {
  const [sx, sy] = from, [tx, ty] = to;
  if (map.isBlocked(tx, ty)) return null;
  if (sx === tx && sy === ty) return [];
  const W = map.w;
  const key = (x: number, y: number) => y * W + x;
  const g = new Map<number, number>();
  const parent = new Map<number, number>();
  const closed = new Set<number>();
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - tx), dy = Math.abs(y - ty);
    return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
  };
  // Tas binaire minimal sur f.
  const heap: Array<[number, number]> = [];
  const push = (n: number, f: number) => {
    heap.push([f, n]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top[1];
  };
  const start = key(sx, sy);
  g.set(start, 0);
  push(start, h(sx, sy));
  let explored = 0;
  while (heap.length) {
    const cur = pop();
    if (closed.has(cur)) continue;
    closed.add(cur);
    const cx = cur % W, cy = Math.floor(cur / W);
    if (cx === tx && cy === ty) {
      const path: Array<[number, number]> = [];
      let n = cur;
      while (n !== start) {
        path.push([n % W, Math.floor(n / W)]);
        n = parent.get(n)!;
      }
      return path.reverse();
    }
    if (++explored > maxNodes) return null;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (map.isBlocked(nx, ny)) continue;
        if (dx && dy && (map.isBlocked(cx + dx, cy) || map.isBlocked(cx, cy + dy))) continue;
        const nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const ng = g.get(cur)! + (dx && dy ? Math.SQRT2 : 1);
        if (ng < (g.get(nk) ?? Infinity)) {
          g.set(nk, ng);
          parent.set(nk, cur);
          push(nk, ng + h(nx, ny));
        }
      }
  }
  return null;
}
