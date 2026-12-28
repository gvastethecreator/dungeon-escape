import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { Floor, FloorScenes } from "./FloorScenes";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { collectRoomWallSeats, type WallSeat } from "./PropPlacement";
import { SceneGeometry } from "./SceneGeometry";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import { furnace } from "./IronFurnace";

// The back of each bay is the wall plane. +Z faces into the room. Keep
// the hot surfaces in one draw separate from the torch-lit structure.
export class WallBays {
  readonly shell = new SceneGeometry();
  readonly glow = new SceneGeometry();
  readonly frame = new THREE.Matrix4();
  private readonly pose = new THREE.Object3D();
  private readonly parts = new Map<string, THREE.BufferGeometry>();

  part(
    g: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    roll = 0,
    pitch = 0,
    yaw = 0,
    hot = false,
  ) {
    const pose = this.pose;
    pose.rotation.set(pitch, yaw, roll, "ZXY");
    pose.position.set(x, y, z);
    pose.updateMatrix();
    if (!g.boundingBox) g.computeBoundingBox();
    (hot ? this.glow : this.shell).append(g, pose.matrix.premultiply(this.frame), color);
  }
  block(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    topScale = 1,
    hot = false,
  ) {
    const key = [w, h, d, topScale].join(",");
    let g = this.parts.get(key);
    if (!g) {
      g = bevelBoxGeometry([w, h, d], Math.min(0.032, w * 0.17, h * 0.17, d * 0.17), { topScale });
      this.parts.set(key, g);
    }
    this.part(g, color, x, y, z, roll, 0, 0, hot);
  }
  finish(x: number, z: number) {
    this.shell.endCell(x, z);
    this.glow.endCell(x, z);
  }
}

export function dressBays(
  floor: Floor,
  effects: FloorScenes,
  { life, material }: NonNullable<Floor["bays"]>,
) {
  const { dungeon, tile, occupancy, height } = floor;
  const bays = new WallBays();
  const blocked =
    Bit.Solid |
    Bit.Object |
    Bit.Hazard |
    Bit.Objective |
    Bit.WallDecoration |
    Bit.CeilingDecoration;
  const place = ({ cell, intoDx: dx, intoDy: dz }: WallSeat) => {
    const p = gridToWorld(dungeon, cell, tile);
    const x = p.x - (dx * tile) / 2,
      z = p.z - (dz * tile) / 2,
      yaw = Math.atan2(dx, dz);
    bays.frame.makeRotationY(yaw).setPosition(x, 0, z);
    furnace(bays, height);
    bays.finish(x, z);
    const bounds = new THREE.Box3(
      new THREE.Vector3(-0.91, 0, 0),
      new THREE.Vector3(0.91, height, 0.48),
    );
    floor.solid(bounds.applyMatrix4(bays.frame), cell);
    const position = new THREE.Vector3(x + dx * 1.04, 1.46, z + dz * 1.04);
    life.corners.push({
      site: { x, z, yaw },
      position,
      wall: true,
      passage: 18,
      overhead: false,
      fracture: false,
      gain: 0,
    });
  };
  // Face the first furnace back towards the arrival ladder. Elsewhere,
  // pick an unoccupied wall away from the room's existing sources.
  const clear = ({ x, y }: WallSeat["cell"]) =>
    !occupancy.hasAny(x, y, blocked) &&
    !dungeon.decoration?.some(
      (d) => d.x === x && d.y === y && (d.kind === "lake" || d.kind === "pool"),
    );
  for (const room of dungeon.rooms) {
    const arrival = room.role === "entrance";
    const aim = arrival ? dungeon.exit : room.center;
    const seats = collectRoomWallSeats(dungeon, room).filter((s) => clear(s.cell));
    let best = -Infinity,
      chosen;
    for (const seat of seats) {
      const { cell, intoDx, intoDy } = seat;
      const p = gridToWorld(dungeon, cell, tile);
      const reach = Math.min(8, ...life.sites.map((s) => Math.hypot(s.x - p.x, s.z - p.z)));
      const distance = Math.hypot(cell.x - aim.x, cell.y - aim.y);
      const facing = intoDx * (room.center.x - aim.x) + intoDy * (room.center.y - aim.y);
      const score = arrival ? facing - 3 * distance : reach - distance * 0.5;
      if (score > best) {
        best = score;
        chosen = seat;
      }
    }
    if (chosen) place(chosen);
  }
  effects.batch(bays.shell, material, "Furnace iron", floor);
  effects.batch(
    bays.glow,
    new THREE.MeshBasicMaterial({ vertexColors: true, map: material.roughnessMap }),
    "Kiln coals",
    floor,
  );
}
