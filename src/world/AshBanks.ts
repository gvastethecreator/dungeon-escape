import { Matrix4, Object3D, type Group } from "three";
import type { DungeonData, GridCell } from "../dungeon/types";
import { gridToWorld } from "../dungeon/gridCollision";
import { salvagePart } from "./AbandonedPlaces";
import { charredBeam } from "./AshTimber";
import type { BurntHalls } from "./BurntHalls";
import type { Floor } from "./FloorScenes";
import type { SceneGeometry } from "./SceneGeometry";

// Flakes collect on a shallow wedge against the masonry. Keep the high
// edge at the wall and taper to grit well short of the travel lane.
export function ashBank(
  floor: Floor,
  stone: SceneGeometry,
  halls: BurntHalls,
  cell: GridCell,
  dx: number,
  dz: number,
  corner: boolean,
) {
  const { dungeon, tile } = floor;
  const left = dungeon.grid[cell.y + dz - dx]?.[cell.x + dx + dz];
  const right = dungeon.grid[cell.y + dz + dx]?.[cell.x + dx - dz];
  const high = left !== right;
  if (!high && (!corner || (cell.x + cell.y) % 2 === 0)) return;
  const p = gridToWorld(dungeon, cell, tile);
  const x = p.x + dx * tile * 0.5,
    z = p.z + dz * tile * 0.5,
    yaw = Math.atan2(dx, dz);
  const frame = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const pose = new Object3D(),
    chip = salvagePart("chip");
  const phase = x * 2.7 + z * 7;
  const entrance = high && Math.hypot(cell.x - dungeon.spawn.x, cell.y - dungeon.spawn.y) < 4;
  const scale = entrance ? 1.27 : high ? 0.79 : 0.56;
  if (entrance) {
    pose.position.set(left ? -0.28 : 0.35, -0.06, -0.12);
    pose.rotation.y = phase;
    pose.scale.set(1.27, left ? 0.73 : 1.45, 1.16);
    pose.updateMatrix();
    stone.append(salvagePart("rocks"), pose.matrix.premultiply(frame), 0xfff5eb);
  }
  for (let i = 0; i < (entrance ? 21 : 5); i++) {
    const f = Math.sin(phase + i * 23);
    const u = i < 2 ? f * 0.26 : Math.cos(phase + i * 4) * 0.94;
    const size = scale * (i < 2 ? 1 : (1 - Math.abs(u) * 0.78) * (0.36 + 0.18 * f));
    pose.position.set(u, -0.028 * size, -(i < 2 ? 0.035 : (0.08 + i * 0.018) * scale));
    pose.rotation.set(-0.45, f * 0.29, f * 0.13, "YXZ");
    pose.scale.set((i < 2 ? 11 : 5) * size, (i === 0 ? 10 : 6) * size, 6.4 * size);
    pose.updateMatrix();
    stone.append(
      chip,
      pose.matrix.premultiply(frame),
      i === 0 ? 0xb0a9aa : i % 2 ? 0xd0c8ca : 0xf2edee,
    );
  }
  if (left && !right && (entrance || (!corner && Math.cos(phase) > 0.68))) {
    charredBeam(halls.fittings, frame, 0.63, 0.19, -0.57, 0.115, -0.49, 0.212, true);
    halls.fittings.endCell(x, z);
  }
  stone.endCell(x, z);
}

export function ashGate(
  floor: Floor,
  halls: BurntHalls,
  fall: { x: number; z: number; yaw: number },
) {
  const frame = new Matrix4().makeRotationY(fall.yaw).setPosition(fall.x, 0, fall.z);
  charredBeam(halls.fittings, frame, -0.49, 0.11, 0.45, 0.17, 0.32, 0.19, true);
  halls.fittings.endCell(fall.x, fall.z);
  floor.rim(fall.x, fall.z, fall.yaw);
}

// Reuse a secondary skylight over the break, keeping the nearest grate
// and the remaining room pools in place.
export function ashOpening(dungeon: DungeonData, tile: number, beam: Group) {
  const dx = Math.sign(dungeon.exit.x - dungeon.spawn.x),
    dz = Math.sign(dungeon.exit.y - dungeon.spawn.y);
  if (Math.abs(dx) + Math.abs(dz) !== 1) return;
  if (Math.hypot(dungeon.exit.x - dungeon.spawn.x, dungeon.exit.y - dungeon.spawn.y) < 7) return;
  const cell = { x: dungeon.spawn.x + 5 * dx, y: dungeon.spawn.y + 5 * dz };
  if (!dungeon.grid[cell.y]?.[cell.x]) return;
  const p = gridToWorld(dungeon, cell, tile);
  beam.position.x = p.x + 0.5 * dz;
  beam.position.z = p.z - 0.5 * dx;
  beam.userData.leak = true;
}
