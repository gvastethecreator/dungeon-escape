import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { gateApproach } from "./GatePassage";
import type { RoomLife } from "./RoomLife";
import type { RoomMotes } from "./RoomMotes";

// One short gust, with a quiet interval between bursts.
export function grateSparks(motes: RoomMotes, x: number, z: number, time: number) {
  const phase = (time + Math.abs(x * 0.37 + z)) % 3.7;
  for (let i = 0; i < 4; i++) {
    const age = phase - i * 0.09;
    if (age <= 0 || age >= 1) continue;
    const size = 0.011 * Math.sin(age * Math.PI);
    const angle = x + i * 2.4;
    motes.add(
      "ember",
      x + 0.18 * Math.cos(angle + age),
      0.04 + age * (1.18 - 0.13 * i),
      z + 0.16 * Math.sin(angle + age * 2),
      size,
      size * 2.4,
      angle,
      1.52,
      i % 2 ? 0xff7428 : 0xffb24d,
      0.94 - age * 0.67,
    );
  }
}

// Floor-bound sources share the room mote atlas and the six pooled prop lights.
// Unlike distant room bounce, these remain visible when stepped over.
export function addPassageLights(
  mood: "obsidian" | "iron" | "frost" | "sunken",
  life: RoomLife,
  dungeon: DungeonData,
  tile: number,
  occupancy: FloorOccupancyGrid,
) {
  const iron = mood === "iron";
  const cold = mood === "frost" || mood === "sunken";
  function source(x: number, z: number, yaw: number, power: number, high = false) {
    life.corners.push({
      site: { x, z, yaw },
      position: new THREE.Vector3(x, high ? 2.12 : 0.54, z),
      passage: power,
      overhead: high,
      fracture: mood === "obsidian",
      gain: 0,
    });
  }

  const topology = dungeon.topology;
  if (cold) {
    if (!topology) return;
    // Pick out alternating shoulders of the walkable route. The local pools
    // catch the jambs and the edges of the ice or water between ceiling shafts.
    const add = (x: number, z: number, yaw: number, high = true) => {
      for (const corner of life.corners) {
        if (corner.passage && (corner.site.x - x) ** 2 + (corner.site.z - z) ** 2 < 4.5 ** 2)
          return;
      }
      source(x, z, yaw, high ? (mood === "frost" ? 11 : 18) : 9, high);
    };
    for (const { cell, outside, outDx, outDy } of topology.doorways) {
      // In flooded halls the elevated path starts one tile past the jamb.
      const p = gridToWorld(dungeon, mood === "sunken" ? outside : cell, tile);
      const side = (cell.x + cell.y) % 2 ? 0.84 : -0.84;
      add(p.x + side * outDy, p.z - side * outDx, Math.atan2(outDx, outDy));
    }
    // Keep the low algae glow on the room side of the arch.
    if (mood === "sunken") {
      for (const { cell, outDx, outDy } of topology.doorways) {
        const x = cell.x - 2 * outDx;
        const y = cell.y - 2 * outDy;
        if (!dungeon.grid[y]?.[x]) continue;
        const p = gridToWorld(dungeon, { x, y }, tile);
        add(p.x - outDy, p.z + outDx, Math.atan2(outDx, outDy), false);
      }
    }
    if (!topology.routes) return;
    for (const path of topology.routes) {
      for (let i = 1; i < path.length; i++) {
        const cell = path[i]!;
        if (!topology.corridors[cell.y * dungeon.width + cell.x]) continue;
        const p = gridToWorld(dungeon, cell, tile);
        const prev = path[i - 1]!;
        const dx = cell.x - prev.x;
        const dz = cell.y - prev.y;
        const side = i % 2 ? 0.73 : -0.73;
        add(p.x + dz * side, p.z - dx * side, Math.atan2(dx, dz));
      }
    }
    return;
  }

  // The closed gate is recessed behind the two returns. Rake the lock from
  // the approach side and leave the walking line between the two sources.
  const gate = gridToWorld(dungeon, dungeon.exit, tile);
  const { yaw } = gateApproach(dungeon);
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  for (const side of [-1, 1]) {
    source(
      gate.x + s * 0.96 + c * side,
      gate.z + c * 0.96 - s * side,
      iron ? yaw : yaw + side * 0.28,
      iron ? 14 : 12,
    );
  }

  if (!topology?.routes) return;
  const clear = (x: number, y: number) =>
    !occupancy.hasAny(x, y, Bit.Hazard | Bit.Objective | Bit.Object | Bit.Solid) &&
    !dungeon.decoration?.some(
      (d) => d.x === x && d.y === y && (d.kind === "pool" || d.kind === "lake"),
    );
  if (!iron) {
    // Prefer a single unlit return over a second row of parallel seams.
    // Only larger chambers and the gate hall need this extra grazing light.
    for (const room of dungeon.rooms) {
      if (room.role !== "exit" && (room.role !== "room" || Math.max(room.width, room.height) < 7))
        continue;
      let best = 3.4 ** 2;
      let seat;
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) {
          if (
            !dungeon.grid[y]?.[x] ||
            topology.roomIds[y * dungeon.width + x] !== room.id ||
            !clear(x, y)
          )
            continue;
          if (room.role === "exit" && (x - dungeon.exit.x) * s + (y - dungeon.exit.y) * c < -0.5)
            continue;
          const dx = !dungeon.grid[y]?.[x - 1] ? -1 : !dungeon.grid[y]?.[x + 1] ? 1 : 0;
          const dz = !dungeon.grid[y - 1]?.[x] ? -1 : !dungeon.grid[y + 1]?.[x] ? 1 : 0;
          if (!dx && !dz) continue;
          const p = gridToWorld(dungeon, { x, y }, tile);
          p.x += 0.43 * dx;
          p.z += 0.43 * dz;
          let gap = Infinity;
          for (const { site } of life.corners)
            gap = Math.min(gap, (site.x - p.x) ** 2 + (site.z - p.z) ** 2);
          for (const site of life.sites)
            gap = Math.min(gap, (site.x - p.x) ** 2 + (site.z - p.z) ** 2);
          if (gap <= best) continue;
          best = gap;
          seat = { ...p, yaw: Math.atan2(dx, dz) };
        }
      }
      if (seat) source(seat.x, seat.z, seat.yaw, 5.2);
    }
    for (const mouth of topology.doorways) {
      if (mouth.roomId !== dungeon.entranceRoomId || !clear(mouth.cell.x, mouth.cell.y)) continue;
      const p = gridToWorld(dungeon, mouth.cell, tile);
      const { outDx, outDy } = mouth;
      source(p.x + outDy * 0.72, p.z - outDx * 0.72, Math.atan2(outDx, outDy) + Math.PI / 2, 7);
    }
  } else {
    // Keep the first grate opposite the maintenance ladder, off the travel line.
    const entry = gridToWorld(dungeon, dungeon.spawn, tile);
    const ladder = life.sites.find((site) => site.kind === "arrival");
    const yaw = Math.atan2(gate.x - entry.x, gate.z - entry.z);
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    const side = ladder && (ladder.x - entry.x) * dz > (ladder.z - entry.z) * dx ? -1 : 1;
    const cell = {
      x: dungeon.spawn.x + Math.round(dx + side * dz),
      y: dungeon.spawn.y + Math.round(dz - side * dx),
    };
    if (dungeon.grid[cell.y]?.[cell.x] && clear(cell.x, cell.y)) {
      const p = gridToWorld(dungeon, cell, tile);
      source(p.x, p.z, yaw, 6);
    }
  }

  for (const [index, route] of topology.routes.entries()) {
    const run = route.filter(({ x, y }) => topology.corridors[y * dungeon.width + x]);
    if (!run.length || (iron && run.length < 2)) continue;
    const middle = Math.floor(run.length / 2);
    const far = run[run.length - 2]!;
    const seats =
      run.length >= 5 ? [1, clear(far.x, far.y) ? run.length - 2 : run.length - 1] : [middle];
    let side = (index + dungeon.seedHash) % 2 ? 1 : -1;
    for (const i of seats) {
      const cell = run[i]!;
      if (!clear(cell.x, cell.y)) continue;
      const p = gridToWorld(dungeon, cell, tile);
      const prev = run[i - 1] ?? route[route.indexOf(cell) - 1];
      if (!prev) continue;
      const angle = Math.atan2(cell.x - prev.x, cell.y - prev.y);
      source(
        p.x + side * 0.68 * Math.cos(angle),
        p.z - side * 0.68 * Math.sin(angle),
        angle + Math.PI / 2,
        iron ? 6.5 : 8,
      );
      side *= -1;
    }
  }
}
