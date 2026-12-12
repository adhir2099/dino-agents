import type { GridPoint } from './types';

interface AStarNode {
  x: number;
  y: number;
  g: number;
  f: number;
  parent: AStarNode | null;
}

const DIRS: ReadonlyArray<{ dx: number; dy: number; cost: number }> = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: Math.SQRT2 },
  { dx: 1, dy: -1, cost: Math.SQRT2 },
  { dx: -1, dy: 1, cost: Math.SQRT2 },
  { dx: -1, dy: -1, cost: Math.SQRT2 },
];

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
}

/**
 * Zero-dependency 8-way A* pathfinder with corner-cutting prevention.
 * Returns tile coordinates excluding the start tile and ending at goal (empty array if unreachable or already at goal).
 */
export function findPath(
  width: number,
  height: number,
  isWalkable: (x: number, y: number) => boolean,
  start: GridPoint,
  goal: GridPoint,
  maxIterations = 1200,
): GridPoint[] {
  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  const gx = Math.floor(goal.x);
  const gy = Math.floor(goal.y);

  if (sx === gx && sy === gy) return [];
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) return [];
  if (!isWalkable(gx, gy)) return [];

  const key = (x: number, y: number) => y * width + x;
  const open: AStarNode[] = [
    {
      x: sx,
      y: sy,
      g: 0,
      f: octileHeuristic(sx, sy, gx, gy),
      parent: null,
    },
  ];
  const bestG = new Map<number, number>([[key(sx, sy), 0]]);
  const closed = new Set<number>();

  let iterations = 0;
  while (open.length > 0 && iterations < maxIterations) {
    iterations++;

    // Find lowest f score
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if ((open[i]?.f ?? Infinity) < (open[bestIdx]?.f ?? Infinity)) {
        bestIdx = i;
      }
    }
    const current = open.splice(bestIdx, 1)[0]!;
    const curKey = key(current.x, current.y);

    if (current.x === gx && current.y === gy) {
      const path: GridPoint[] = [];
      let cursor: AStarNode | null = current;
      while (cursor && !(cursor.x === sx && cursor.y === sy)) {
        path.push({ x: cursor.x, y: cursor.y });
        cursor = cursor.parent;
      }
      path.reverse();
      return path;
    }

    closed.add(curKey);

    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

      const nKey = key(nx, ny);
      if (closed.has(nKey) || !isWalkable(nx, ny)) continue;

      // Prevent diagonal corner-cutting across blocked orthogonal neighbors
      if (dir.dx !== 0 && dir.dy !== 0) {
        if (!isWalkable(current.x + dir.dx, current.y) || !isWalkable(current.x, current.y + dir.dy)) {
          continue;
        }
      }

      const tentativeG = current.g + dir.cost;
      const prevBest = bestG.get(nKey);
      if (prevBest !== undefined && tentativeG >= prevBest) continue;

      bestG.set(nKey, tentativeG);
      open.push({
        x: nx,
        y: ny,
        g: tentativeG,
        f: tentativeG + octileHeuristic(nx, ny, gx, gy),
        parent: current,
      });
    }
  }

  return [];
}
