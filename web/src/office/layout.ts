import type { Employee } from '../../../server/types';
import { entry, world, type Placement, type Point } from '../pixel/art';

export const stations = world.stations.slice(1) as Placement[];
export const capacity = stations.length;
export const [width, height] = world.world;
export type Seat = { employee: Employee; foot: Point; target: Point; index: number; desk: Placement };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const sortTeam = (staff: Employee[]) =>
  [...staff].sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner'));

export function arrange(team: (Employee|undefined)[], page: number): Seat[] {
  const [dx, dy] = window.mounttop.art.cast.seatOffset;
  return team.slice(page * capacity, (page + 1) * capacity).flatMap((employee, index) => {
    if(!employee)return [];
    const [, x, y] = stations[index];
    const key =
      employee.role === 'owner'
        ? 'desk.lead'
        : employee.role === 'frontend'
          ? 'desk.frontend'
          : employee.role === 'client'
            ? 'desk.devices'
            : employee.role === 'qa'
              ? index % 2
                ? 'desk.qa-green'
                : 'desk.qa'
              : index % 2
                ? 'desk.backend-green'
                : 'desk.backend';
    const [ax, ay] = entry('interior', key).approach!;
    return [{
      employee,
      foot: { x: x + dx, y: y + dy },
      target: { x: x + ax, y: y + ay + 5 },
      index,
      desk: [key, x, y],
    }];
  });
}

// A single world-space occupancy mask. Desks, chairs and walls share their art pivots.
const blocked = new Uint8Array(width * height);
function obstacle([key, x, y]: Placement) {
  const meta = entry('interior', key);
  if (meta.chairOffset) obstacle(['chair.desk', x + meta.chairOffset[0], y + meta.chairOffset[1]]);
  const shape = meta.foot;
  if (!shape) return;
  for (let j = Math.min(...shape.map((p) => p[1])); j <= Math.max(...shape.map((p) => p[1])); j++) {
    const edges: number[] = [];
    shape.forEach(([u, v], i) => {
      const [s, t] = shape[(i + 1) % shape.length];
      if (v !== t && j >= Math.min(v, t) && j <= Math.max(v, t))
        edges.push(u + ((j - v) * (s - u)) / (t - v));
    });
    const left = Math.max(0, x + Math.floor(Math.min(...edges)) - 7),
      right = Math.min(width, x + Math.ceil(Math.max(...edges)) + 8);
    if (right > left)
      for (let row = Math.max(0, y + j - 3); row <= Math.min(height - 1, y + j + 3); row++)
        blocked.fill(1, row * width + left, row * width + right);
  }
}
for (const obj of [...world.objects, ...world.stations]) obstacle(obj as Placement);
export const free = (x: number, y: number) =>
  x >= 16 &&
  x <= width - 16 &&
  y >= world.walkable[1] &&
  y <= height - 9 &&
  !blocked[Math.round(y) * width + Math.round(x)];

// Clicks on furniture resolve to the nearest reachable floor sample, not an endless walk.
export function route(from: Point, to: Point): Point[] {
  const step = 3;
  const start = Math.round(from.y) * width + Math.round(from.x);
  const prev = new Int32Array(width * height).fill(-1);
  const queue = [start];
  prev[start] = start;
  let end = start,
    best = Infinity;
  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i],
      x = pos % width,
      y = Math.floor(pos / width);
    const d = (x - to.x) ** 2 + (y - to.y) ** 2;
    if (d < best) {
      best = d;
      end = pos;
      if (d <= 5) break;
    }
    for (const offset of [step, -step, width * step, -width * step]) {
      const j = pos + offset;
      if (prev[j] === -1 && free(j % width, Math.floor(j / width))) {
        prev[j] = pos;
        queue.push(j);
      }
    }
  }
  const path: Point[] = [];
  for (let i = end; i !== start; i = prev[i]) path.push({ x: i % width, y: Math.floor(i / width) });
  return path.reverse();
}
