import { vent } from "./RoomDrafts";
import { MathUtils } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { gateApproach } from "./GatePassage";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import type { RoomMotes } from "./RoomMotes";
import type { ScenePlace } from "./ScenePlaces";

// Keep the ends thin and the central opening close to the light sample.
export function moltenSeam(
  motes: RoomMotes,
  x: number,
  z: number,
  yaw: number,
  alpha: number,
  time: number,
) {
  const bend = Math.sin(x + z * 3.7);
  const span = 0.79 + 0.25 * Math.sin(x * 2.71 + z);
  motes.add(
    "seam",
    x,
    0.007,
    z,
    Math.sin(x * 3.7 + z) > 0 ? span : -span,
    0.29 + 0.12 * bend,
    yaw + 0.44 * bend,
    0,
    bend > 0 ? 0xffab42 : 0xff762f,
    alpha,
  );
  if (!time) return;
  // Separate brief spits of slag from the slow airborne ash.
  const phase = (time * 0.61 + Math.abs(x * 0.31 + z * 0.73)) % 1;
  if (phase > 0.38) return;
  const t = phase / 0.38,
    spread = 0.13 * t;
  const size = 0.017 * (1 - t * t);
  motes.add(
    "ember",
    x + spread * bend,
    0.027 + 0.61 * t - 0.26 * t * t,
    z - spread * Math.cos(yaw),
    size,
    size * 1.85,
    yaw,
    1.42,
    0xffaa41,
    alpha,
  );
}

// The visible aperture and its contribution to the local light grid share a seat.
export class FireTraces {
  readonly sources: {
    kind:
      | "grate"
      | "cinders"
      | "vault"
      | "fissure"
      | "flue"
      | "kiln"
      | "coal"
      | "pot"
      | "duct"
      | "hearth";
    x: number;
    y: number;
    z: number;
    yaw: number;
    socket?: { x: number; y: number; z: number };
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
    ceiling: number,
    fixtures?: FireTraces["sources"],
  ) {
    const molten = mood === "molten";
    for (const cell of cells) {
      const { x, y } = cell;
      if (
        occupancy.hasAny(x, y, Bit.Solid | Bit.Objective | Bit.Object | Bit.Hazard) ||
        isProtectedTraversalCell(dungeon, cell) ||
        dungeon.decoration?.some((d) => d.x === x && d.y === y)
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
          kind: molten ? "fissure" : "cinders",
          x: p.x + dx * tile * 0.39,
          z: p.z + dz * tile * 0.39,
          y: 0.14,
          yaw: Math.atan2(dx, dz),
          power: molten ? 3.7 : 2.45,
          radius: molten ? 3.45 : 3.1,
          tint: molten ? 0xff7b2d : 0xff6533,
          gain: 0,
        });
        break;
      }
    }
    if (fixtures) this.sources.push(...fixtures);
    if (!molten) {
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
    if (dungeon.options.circuit === "campaign") {
      const dx = Math.sign(dungeon.exit.x - dungeon.spawn.x),
        dz = Math.sign(dungeon.exit.y - dungeon.spawn.y);
      const x = dungeon.spawn.x + 3 * dx,
        y = dungeon.spawn.y + 3 * dz;
      if (dungeon.decoration?.some((d) => d.kind === "pool" && d.x === x && d.y === y)) {
        for (const side of [-1, 1]) {
          // The crossing can widen by a tile on either side of the lava.
          // Use the narrow jamb before the pool or the wall beside its dry bank.
          const right = side * dz,
            down = -side * dx;
          const seat = !dungeon.grid[y - dz + down]?.[x - dx + right]
            ? { x: x - dx, y: y - dz }
            : dungeon.grid[y + down]?.[x + right]
              ? { x: x + right, y: y + down }
              : { x, y };
          if (!dungeon.grid[seat.y]?.[seat.x] || dungeon.grid[seat.y + down]?.[seat.x + right])
            continue;
          const p = gridToWorld(dungeon, seat, tile);
          const inset = side * (tile * 0.5 - 0.025);
          this.sources.push({
            kind: "flue",
            x: p.x + inset * dz,
            z: p.z - inset * dx,
            y: 0.76,
            yaw: Math.atan2(-side * dz, side * dx),
            power: 4.1,
            radius: 3,
            tint: 0xff6425,
            gain: 0,
          });
        }
      }
    }
    // Give each vault one fault off the key axis. Keep its light up at the stone.
    for (const room of dungeon.rooms) {
      if (room.role !== "room") continue;
      const turn = (room.id + dungeon.seedHash) & 3;
      for (let i = 0; i < 8; i++) {
        const yaw = ((i + turn) * Math.PI) / 2,
          offset = i < 4 ? 2 : 1;
        const x = room.center.x + Math.round(Math.sin(yaw)) * offset,
          y = room.center.y + Math.round(Math.cos(yaw)) * offset;
        if (
          !dungeon.grid[y]?.[x] ||
          occupancy.hasAny(x, y, Bit.CeilingDecoration | Bit.Solid) ||
          isProtectedTraversalCell(dungeon, { x, y })
        )
          continue;
        const p = gridToWorld(dungeon, { x, y }, tile);
        this.sources.push({
          kind: "vault",
          x: p.x,
          y: ceiling - 0.54,
          z: p.z,
          yaw: yaw + 0.39 * Math.sin(p.x + p.z),
          power: 3.6,
          radius: 0,
          tint: 0xff702e,
          gain: 0,
        });
        break;
      }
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
      // Reduced motion builds a single batch for the entire floor.
      const gain = reduced ? 0.84 : p.gain;
      if (!gain) continue;
      if (p.kind === "hearth") {
        motes.add("vent", p.x, p.y, p.z, 0.61, 0.52, p.yaw, Math.PI / 2, 0xffc451, gain);
      } else if (p.kind === "duct") {
        motes.add("vent", p.x, p.y, p.z, 0.23, 0.14, p.yaw, 0, 0xffbb45, gain);
        const age = (time + Math.abs(p.x + p.z)) % 3.9;
        if (!reduced && age < 0.74) {
          const y = p.y - 4.9 * age * age;
          const fade = gain * MathUtils.smoothstep(y, 0.15, 1);
          motes.add("ember", p.x, y, p.z, 0.036, 0.055 + age * 0.13, p.yaw, 1.57, 0xffb336, fade);
        }
      } else if (p.kind === "pot") {
        const rim = p.socket!.y - 0.08;
        if (!reduced) vent(motes, p.x, rim, p.z, time, 0.81, "heat");
        motes.add("lichen", p.x, rim - 0.04, p.z, 0.68, 0.68, p.yaw, 0, 0xffba40, gain);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const lift = (time * 0.82 + i * 0.34 + Math.abs(p.x)) % 1;
          if (!reduced && i < 3 && lift < 0.87) {
            const size = 0.038 * (1 - lift);
            motes.add(
              "ember",
              p.x + 0.51 * Math.sin(a + lift),
              rim + lift * 0.79,
              p.z + 0.51 * Math.cos(a + lift),
              size,
              size * 2.4,
              a + time,
              1.38,
              0xffb93a,
              gain,
            );
          }
          motes.add(
            "seam",
            p.x + 0.68 * Math.sin(a),
            rim - 0.035,
            p.z + 0.68 * Math.cos(a),
            0.38,
            0.116,
            a,
            Math.PI / 2,
            0xff9f2f,
            gain,
          );
        }
      } else if (p.kind === "coal") {
        const tip = p.socket!;
        motes.add("seam", tip.x, tip.y, tip.z, 0.43, 0.16, p.yaw, Math.PI / 2, 0xff6b22, gain);
        motes.add("lichen", tip.x, tip.y, tip.z, 0.26, 0.15, p.yaw, Math.PI / 2, 0xff8125, gain);
        if (reduced) continue;
        // Scales of char tumble off the exposed break. The edge cools first,
        // then the whole flake disappears into the ash before touching down.
        for (let i = 0; i < 4; i++) {
          const age = (time * 0.46 + Math.abs(p.x * 0.31 + p.z * 0.19) + i * 0.14) % 1.95;
          if (age >= 1) continue;
          const a = p.x + i * 2.45;
          const x = tip.x + 0.14 * Math.cos(a) + age * 0.28 * Math.sin(9 * age + a);
          const z = tip.z + 0.13 * Math.sin(a) + age * 0.19 * Math.cos(13 * age + a);
          const y = tip.y - (tip.y - 0.07) * Math.pow(age, 1.37);
          const fade = gain * (1 - MathUtils.smoothstep(age, 0.74, 1));
          const roll = age * 8 + a;
          const size = 0.041 + 0.013 * Math.sin(a);
          motes.add("ash", x, y, z, size, 0.6 * size, roll, roll * 1.31, 0xdfc1a3, fade);
          if (i !== 1 && age < 0.76)
            motes.add(
              "ember",
              x,
              y,
              z,
              size * 0.75,
              size,
              roll,
              1.5,
              0xff7b22,
              fade * (1 - age / 0.76),
            );
        }
      } else if (p.kind === "kiln") {
        motes.add("vent", p.x, p.y, p.z, 0.28, 0.36, p.yaw, Math.PI / 2, 0xffbd64, gain);
      } else if (p.kind === "flue") {
        motes.add("vent", p.x, p.y, p.z, 0.51, 0.29, p.yaw, Math.PI / 2, 0xff8d37, gain);
      } else if (p.kind === "fissure") {
        motes.add(
          "seam",
          p.x,
          0.012,
          p.z,
          0.85 + 0.17 * Math.sin(p.x + p.z),
          0.24,
          p.yaw + 0.16 * Math.cos(p.x - p.z),
          0,
          0xff8526,
          gain,
        );
      } else if (p.kind === "vault") {
        const span = 1.12 + 0.26 * Math.sin(p.x * 3 + p.z);
        motes.add("seam", p.x, p.y + 0.515, p.z, span, 0.47, p.yaw, 0, 0xff6326, 0.83 * gain);
        motes.add(
          "seam",
          p.x + 0.58 * Math.cos(p.yaw),
          p.y + 0.513,
          p.z - 0.58 * Math.sin(p.yaw),
          -0.49,
          0.25,
          p.yaw + 0.74,
          0,
          0xff9e44,
          0.6 * gain,
        );
      } else if (p.kind === "cinders") {
        if (!reduced) vent(motes, p.x, 0.035, p.z, time, 0.57, "smoke");
        motes.add("contact", p.x, 0.01, p.z, 0.79, 0.37, p.yaw, 0, 0x110b0a, 0.86);
        motes.add("lichen", p.x, 0.017, p.z, 0.48, 0.19, p.yaw, 0, 0xe5350e, gain);
        if (reduced) continue;
        for (let i = 0; i < 5; i++) {
          const u = 0.24 * Math.sin(i * 2.4 + p.x),
            v = 0.08 * Math.cos(i * 3 + p.z);
          const rise = (time * 0.56 + i * 0.32 + Math.abs(p.z)) % 1;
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
            gain *
              (1 - MathUtils.smoothstep(lift, 0.13, 0.32)) *
              (0.8 + 0.2 * Math.sin(time * 3 + i + p.z)),
          );
        }
      } else if (p.socket) {
        // The forged grate already has bars. The other outlets need a plate.
        const wave = Math.sin(time * 2.4 + p.z + Math.sin(time * 3.5 + p.x) * 0.53);
        // The carbon plate stays underfoot. Only fade it at the outer
        // limit of the grate's light, before the source is culled.
        motes.add(
          "clinker",
          p.x,
          0.044,
          p.z,
          1.12,
          0.79,
          p.yaw,
          0,
          0xff6414,
          0.88 * MathUtils.smoothstep(gain, 0, 0.82),
        );
        const pulse = 0.28 * wave;
        motes.add(
          "plume",
          p.x + pulse * Math.cos(p.yaw),
          0.048,
          p.z - pulse * Math.sin(p.yaw),
          0.63,
          0.73,
          p.yaw,
          0,
          0xff971c,
          0.74 + 0.17 * wave,
        );
        if (!reduced) vent(motes, p.x, 0.057, p.z, time, 1.17, "heat");
      } else motes.add("vent", p.x, 0.015, p.z, 0.42, 0.21, p.yaw, 0, 0xff9c54, gain);
    }
  }
}
