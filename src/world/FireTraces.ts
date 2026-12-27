import { MathUtils } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { gateApproach } from "./GatePassage";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import type { RoomMotes } from "./RoomMotes";
import type { ScenePlace } from "./ScenePlaces";

// The visible aperture and its contribution to the local light grid share a seat.
export class FireTraces {
  readonly sources: {
    kind: "grate" | "cinders";
    x: number;
    y: number;
    z: number;
    yaw: number;
    power: number;
    radius: number;
    tint: number;
    gain: number;
  }[] = [];

  constructor(
    mood: "ash" | "molten",
    dungeon: DungeonData,
    tile: number,
    cells: readonly { x: number; y: number }[],
    occupancy: FloorOccupancyGrid,
    sites: readonly ScenePlace[],
  ) {
    if (mood === "ash") {
      for (const cell of cells) {
        const { x, y } = cell;
        if (
          occupancy.hasAny(x, y, Bit.Solid | Bit.Objective | Bit.Object | Bit.Hazard) ||
          isProtectedTraversalCell(dungeon, cell)
        )
          continue;
        if (
          dungeon.rooms.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)
        )
          continue;
        const p = gridToWorld(dungeon, cell, tile);
        if (this.sources.some((s) => (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < 7 ** 2)) continue;
        const sign = (x + y) % 2 ? 1 : -1;
        for (const [dx, dz] of [
          [sign, 0],
          [0, sign],
          [-sign, 0],
          [0, -sign],
        ] as const) {
          if (dungeon.grid[y + dz]?.[x + dx]) continue;
          this.sources.push({
            kind: "cinders",
            x: p.x + dx * tile * 0.39,
            z: p.z + dz * tile * 0.39,
            y: 0.14,
            yaw: Math.atan2(dx, dz),
            power: 2.45,
            radius: 3.1,
            tint: 0xff6533,
            gain: 0,
          });
          break;
        }
      }
      for (const { x, z, yaw, kind } of sites) {
        if (kind !== "workshop" && kind !== "store" && kind !== "archive" && kind !== "workbench")
          continue;
        this.sources.push({
          kind: "cinders",
          x: x + 0.48 * Math.sin(yaw),
          y: 0.16,
          z: z + 0.48 * Math.cos(yaw),
          yaw,
          power: 2.8,
          radius: 2.46,
          tint: 0xff6223,
          gain: 0,
        });
      }
      return;
    }
    // Hot slots on opposite flanks of the shrine, just behind the low scrap.
    for (const seat of dungeon.decoration ?? []) {
      if (seat.kind !== "weapon-rack" || Math.sin(seat.rot) * Math.cos(seat.rot) < 0) continue;
      const p = gridToWorld(dungeon, seat, tile);
      this.sources.push({
        kind: "grate",
        x: p.x - 0.67 * Math.sin(seat.rot),
        y: 0.27,
        z: p.z - 0.67 * Math.cos(seat.rot),
        yaw: seat.rot,
        power: 4.25,
        radius: 2.9,
        tint: 0xff8b40,
        gain: 0,
      });
    }
    const gate = gridToWorld(dungeon, dungeon.exit, tile);
    const { yaw } = gateApproach(dungeon);
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    // On the two stone feet, outside the walkable opening.
    for (const side of [-1, 1]) {
      this.sources.push({
        kind: "grate",
        x: gate.x + dx * 0.74 + dz * side * 1.49,
        y: 0.24,
        z: gate.z + dz * 0.74 - dx * side * 1.49,
        yaw,
        power: 6,
        radius: 3.6,
        tint: 0xff7530,
        gain: 0,
      });
    }
  }

  light(viewer: { x: number; z: number }, time: number) {
    for (const p of this.sources) {
      const d2 = (p.x - viewer.x) ** 2 + (p.z - viewer.z) ** 2;
      p.gain =
        (1 - MathUtils.smoothstep(d2, 100, 196)) * (0.91 + 0.09 * Math.sin(time * 2.4 + p.x + p.z));
    }
  }

  draw(motes: RoomMotes, time: number, reduced: boolean) {
    for (const p of this.sources) {
      if (!p.gain) continue;
      if (p.kind === "cinders") {
        motes.add("contact", p.x, 0.01, p.z, 0.79, 0.37, p.yaw, 0, 0x110b0a, 0.86);
        motes.add("lichen", p.x, 0.017, p.z, 0.48, 0.19, p.yaw, 0, 0xe5350e, p.gain);
        for (let i = 0; i < 5; i++) {
          const u = 0.24 * Math.sin(i * 2.4 + p.x),
            v = 0.08 * Math.cos(i * 3 + p.z);
          const rise = reduced ? 0 : (time * 0.56 + i * 0.32 + Math.abs(p.z)) % 1;
          const lift = i === 0 ? Math.max(0, rise - 0.54) * 0.74 : 0;
          motes.add(
            "ember",
            p.x + u * Math.cos(p.yaw) + v * Math.sin(p.yaw),
            0.022 + lift,
            p.z - u * Math.sin(p.yaw) + v * Math.cos(p.yaw),
            0.035,
            0.019,
            i,
            lift * 4.5,
            0xff8b31,
            p.gain *
              (1 - MathUtils.smoothstep(lift, 0.13, 0.32)) *
              (0.8 + 0.2 * Math.sin(time * 3 + i + p.z)),
          );
        }
      } else motes.add("vent", p.x, 0.015, p.z, 0.42, 0.21, p.yaw, 0, 0xff9c54, p.gain);
    }
  }
}
