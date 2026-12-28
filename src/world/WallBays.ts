import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { RoomLife } from "./RoomLife";
import type { Floor, FloorScenes } from "./FloorScenes";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { collectRoomWallSeats, type WallSeat } from "./PropPlacement";
import { SceneGeometry } from "./SceneGeometry";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import { CrystalFaces, fault, geode } from "./ObsidianVeins";
import { addPassageLights } from "./PassageLights";
import { lineFoundry, RolledIron, ventFrames } from "./IronFoundry";
import { furnace, ironTruss, suspendedBasket } from "./IronFurnace";

// The back of each bay is the wall plane. +Z faces into the room. Keep
// the hot surfaces in one draw separate from the torch-lit structure.
export class WallBays {
  readonly shell: SceneGeometry;
  readonly glow: SceneGeometry;
  constructor(iron: boolean) {
    this.shell = iron ? new RolledIron() : new SceneGeometry();
    this.glow = iron ? new SceneGeometry() : new CrystalFaces();
  }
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

export function* dressBays(
  floor: Floor,
  effects: FloorScenes,
  { life, material }: NonNullable<Floor["bays"]>,
) {
  const { dungeon, tile, occupancy, height } = floor;
  const iron = floor.mood === "iron";
  const bays = new WallBays(iron);
  const blocked =
    Bit.Solid |
    Bit.Object |
    Bit.Hazard |
    Bit.Objective |
    Bit.WallDecoration |
    Bit.CeilingDecoration;
  const source = (
    x: number,
    z: number,
    yaw: number,
    position: THREE.Vector3,
    overhead: boolean,
  ) => {
    life.corners.push({
      site: { x, z, yaw },
      position,
      wall: true,
      passage: iron ? (overhead ? 41 : 26) : overhead ? 24 : 18,
      overhead,
      fracture: false,
      gain: 0,
    });
  };
  const roof = (
    x: number,
    z: number,
    yaw: number,
    width: number,
    phase: number,
    returning = false,
  ) => {
    bays.frame.makeRotationY(yaw).setPosition(x, 0, z);
    if (iron && !width) suspendedBasket(bays, height);
    else if (iron) ironTruss(bays, height, width, returning);
    else fault(bays, height, width, phase);
    bays.finish(x, z);
    source(x, z, yaw, new THREE.Vector3(x, height - (iron ? 0.87 : 1.54), z), true);
  };
  const place = ({ cell, intoDx: dx, intoDy: dz }: WallSeat, tall = false) => {
    const p = gridToWorld(dungeon, cell, tile);
    const x = p.x - (dx * tile) / 2,
      z = p.z - (dz * tile) / 2,
      yaw = Math.atan2(dx, dz);
    bays.frame.makeRotationY(yaw).setPosition(x, 0, z);
    const variation = cell.x + cell.y + dungeon.seedHash;
    if (iron) furnace(bays, height, variation % 3 === 0);
    else geode(bays, variation % 2 ? 1 : -1, tall);
    bays.finish(x, z);
    const bounds = new THREE.Box3(
      new THREE.Vector3(-0.91, 0, 0),
      new THREE.Vector3(0.91, iron ? height : tall ? 3.32 : 2.34, 0.48),
    );
    floor.solid(bounds.applyMatrix4(bays.frame), cell);
    source(x, z, yaw, new THREE.Vector3(x + dx * 1.04, 1.46, z + dz * 1.04), false);
  };
  // Face the first bay back towards the arrival. Elsewhere,
  // pick an unoccupied wall away from the room's existing sources.
  const clear = ({ x, y }: WallSeat["cell"]) =>
    !occupancy.hasAny(x, y, blocked) &&
    !dungeon.decoration?.some(
      (d) => d.x === x && d.y === y && (d.kind === "lake" || d.kind === "pool"),
    );
  for (const room of dungeon.rooms) {
    yield;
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
    if (chosen) place(chosen, arrival || room.id % 3 === 1);
  }
  // Work across the carved centreline. Only span contiguous gallery
  // cells. Iron needs both walls. A ceiling fault can end at an existing
  // hanger, leaving that socket and its whole swing clear.
  const topology = dungeon.topology;
  const used = new Map<number, { x: number; z: number }>();
  const spans = new Set<number>();
  for (const mouth of topology?.doorways ?? []) {
    yield;
    if (!topology) continue;
    const previous = used.get(mouth.edgeIndex);
    const { outDx: dx, outDy: dz, outside } = mouth;
    // Leave enough space between crossings. On the far side of a long
    // hall, work back from the next room rather than the middle.
    for (const step of previous ? [0, 1] : [1, 0, 2]) {
      const cell = (i: number) => ({
        x: outside.x + dx * step + dz * i,
        y: outside.y + dz * step - dx * i,
      });
      const strip = [];
      for (let i = -3; i <= 3; i++) {
        const { x, y } = cell(i);
        if (!dungeon.grid[y]?.[x]) continue;
        if (
          !topology.corridors[y * dungeon.width + x] ||
          spans.has(y * dungeon.width + x) ||
          occupancy.hasAny(x, y, Bit.CeilingDecoration)
        )
          continue;
        strip.push(i);
      }
      if (!strip.includes(0)) continue;
      let a = 0,
        b = 0;
      while (strip.includes(a - 1)) a--;
      while (strip.includes(b + 1)) b++;
      const wall = (i: number) => !dungeon.grid[cell(i).y]?.[cell(i).x];
      const left = wall(a - 1);
      const right = wall(b + 1);
      if (b - a > 2 || (!left && !right)) continue;
      const pendant = iron && (!left || !right);
      if (pendant && !previous) continue;
      const { x, z } = gridToWorld(dungeon, cell(pendant ? 0 : (a + b) / 2), tile);
      if (previous && Math.hypot(x - previous.x, z - previous.z) < tile * 2.8) continue;
      const width = pendant ? 0 : (b - a + 1) * tile;
      roof(x, z, Math.atan2(dx, dz), width, mouth.edgeIndex + dungeon.seedHash, !!previous);
      // Wall details stay outside the walking line even where the
      // passage is only two cells wide.
      for (const side of [b, a]) {
        if (side === 0 || (side === b ? !right : !left) || !clear(cell(side))) continue;
        const p = gridToWorld(dungeon, cell(side), tile);
        if (
          iron &&
          life.corners.some(
            (c) => c.wall && !c.overhead && Math.hypot(c.site.x - p.x, c.site.z - p.z) < tile * 1.5,
          )
        )
          continue;
        place({ cell: cell(side), intoDx: -dz * Math.sign(side), intoDy: dx * Math.sign(side) });
        if (iron) break;
      }
      for (let i = a; i <= b; i++) {
        const { x, y } = cell(i);
        spans.add(y * dungeon.width + x);
      }
      used.set(mouth.edgeIndex, { x, z });
      break;
    }
  }
  if (!iron && topology) {
    // In the narrow return the wall itself hides the next chamber's
    // light. Follow the break into the stone above the opening.
    for (const { roomId, cell, outDx, outDy } of topology.doorways) {
      if (roomId !== dungeon.exitRoomId || occupancy.hasAny(cell.x, cell.y, Bit.CeilingDecoration))
        continue;
      if (
        dungeon.grid[cell.y + outDx]?.[cell.x - outDy] ||
        dungeon.grid[cell.y - outDx]?.[cell.x + outDy]
      )
        continue;
      const { x, z } = gridToWorld(dungeon, cell, tile);
      roof(x, z, Math.atan2(outDx, outDy), tile, dungeon.seedHash);
    }
  }
  if (iron) {
    material.emissiveIntensity = 0.68;
    material.roughness = 0.55;
    if (bays.shell instanceof RolledIron) {
      bays.shell.hot = bays.glow;
      // The hottest refractory shows through on the underside. Break up
      // the regular red panels with the same depth of fire as the grate.
      bays.glow.finishSurface = (g, start, end) => {
        const p = g.getAttribute("position"),
          c = g.getAttribute("color");
        for (let i = start; i < end; i++) {
          if (p.getY(i) < 2.1) continue;
          const heat = 1.5 + 0.59 * Math.sin(p.getX(i) * 13.7 + p.getZ(i) * 7.5);
          c.setXYZ(i, c.getX(i) * heat, c.getY(i) * heat * 1.61, c.getZ(i) * heat);
        }
      };
      yield* castingLadles(bays.shell, floor, life, spans);
    }
    yield* lineFoundry(bays, floor);
    addPassageLights("iron", life, dungeon, tile, occupancy);
    ventFrames(bays, life);
  }
  yield* effects.batch(bays.shell, material, iron ? "Furnace iron" : "Broken basalt", floor);
  yield* effects.batch(
    bays.glow,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      map: iron ? floor.materials.iron.roughnessMap : material.roughnessMap,
      color: iron ? new THREE.Color(1.74, 1.25, 1) : 0xffffff,
    }),
    iron ? "Kiln coals" : "Amethyst veins",
    floor,
  );
}

// Hang the casting load just beyond a traverse. A hot lining and its
// reflection on the plates share the existing iron and local light pools.
function* castingLadles(iron: RolledIron, floor: Floor, life: RoomLife, spans: Set<number>) {
  const { dungeon: g, tile, height, occupancy } = floor;
  const frame = new THREE.Matrix4();
  const hang = (x: number, y: number, size: number) => {
    if (
      !g.grid[y]?.[x] ||
      spans.has(y * g.width + x) ||
      occupancy.hasAny(x, y, Bit.CeilingDecoration | Bit.Objective | Bit.Solid)
    )
      return false;
    const p = gridToWorld(g, { x, y }, tile);
    if (life.corners.some((c) => c.wall && Math.hypot(c.site.x - p.x, c.site.z - p.z) < 2.1))
      return false;
    const bottom = 2.18 + 0.06 * Math.cos(x + y);
    frame
      .makeRotationY(x * 3.23 + y)
      .scale(new THREE.Vector3(size, size, size))
      .setPosition(p.x, bottom, p.z);
    iron.crucible(frame, 0.66, (height - bottom) / size);
    iron.endCell(p.x, p.z);
    life.corners.push({
      position: new THREE.Vector3(p.x, bottom - 0.36, p.z),
      site: { x: p.x, z: p.z, yaw: 0 },
      overhead: true,
      wall: true,
      fracture: false,
      gain: 0,
      passage: 72,
    });
    return true;
  };
  const { spawn, exit } = g;
  const ax = exit.x - spawn.x,
    az = exit.y - spawn.y;
  const dx = Math.abs(ax) > Math.abs(az) ? Math.sign(ax) : 0;
  const dz = dx ? 0 : Math.sign(az);
  for (const d of [5, 4, 3, 6]) {
    yield;
    if (hang(spawn.x + dx * d, spawn.y + dz * d, 1.49)) break;
  }
  for (const room of g.rooms) {
    if (room.role !== "room") continue;
    yield;
    const { x, y } = room.center;
    const side = room.id % 2 ? -1 : 1;
    // Keep the suspension away from the central route and its objectives.
    const offset = Math.min(room.id % 3 === 1 ? 3 : 2, Math.floor(room.height / 2));
    for (const [a, b] of [
      [side, -offset],
      [-side, -offset],
      [0, -offset],
      [side, -1],
      [-side, -1],
      [side, 1],
    ] as const)
      if (
        g.topology?.roomIds[(y + b) * g.width + x + a] === room.id &&
        hang(x + a, y + b, room.width > 5 ? 1.34 : 1.14)
      )
        break;
  }
}
