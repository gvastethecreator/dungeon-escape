import { floodFill, WALL } from "../dungeon/generateDungeon";
import type { DungeonData } from "../dungeon/types";
import type { WorldCollider } from "../dungeon/gridCollision";
import type { Vector3Like } from "three";

type Point = Pick<Vector3Like, "x" | "z">;

// The last step on an actual path from spawn, including irregular exit rooms.
export function gateApproach(d: DungeonData) {
  const { x, y } = d.exit;
  const { distances } = floodFill(d.grid, d.spawn);
  const i = y * d.width + x;
  const step = distances[i]! - 1;
  for (const [u, v] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const) {
    if (distances[i + u + v * d.width] === step)
      return { x: x + u, y: y + v, yaw: Math.atan2(u, v) };
  }
  throw new Error("Gate has no approach from spawn");
}

export function gateRoute(d: DungeonData) {
  const front = gateApproach(d);
  const grid = d.grid.slice();
  grid[d.exit.y] = grid[d.exit.y]!.slice();
  grid[d.exit.y]![d.exit.x] = WALL;
  return { front, grid, distances: floodFill(grid, front).distances };
}

export function gateMasonry(p: Point, yaw: number, through = false): WorldCollider[] {
  const s = Math.round(Math.sin(yaw)),
    c = Math.round(Math.cos(yaw));
  function block(left: number, right: number, depth: number) {
    const x1 = p.x + c * left - s * 1.17,
      x2 = p.x + c * right + s * depth;
    const z1 = p.z - s * left - c * 1.17,
      z2 = p.z - s * right + c * depth;
    return {
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minZ: Math.min(z1, z2),
      maxZ: Math.max(z1, z2),
    };
  }
  return [
    block(-1.92, 1.92, through ? -1.02 : 0.09),
    block(-1.92, -1.12, 0.5),
    block(1.12, 1.92, 0.5),
  ];
}

export function facesGate(gate: Point, yaw: number, p: Point, aim: Point) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    dx = p.x - gate.x,
    dz = p.z - gate.z;
  return (
    dx * s + dz * c > 0 &&
    dx * aim.x + dz * aim.z < 0 &&
    Math.abs(dx * c - dz * s) < 0.8 &&
    aim.x * s + aim.z * c < -0.72
  );
}

export function entersGate(gate: Point, yaw: number, p: Point, aim: Point, from: Point) {
  if (!facesGate(gate, yaw, p, aim)) return false;
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const depth = (p.x - gate.x) * s + (p.z - gate.z) * c;
  const dx = from.x - p.x,
    dz = from.z - p.z;
  return depth <= 0.74 && dx * s + dz * c > Math.max(0.0001, Math.abs(dx * c - dz * s) * 0.75);
}
