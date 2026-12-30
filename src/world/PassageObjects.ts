import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { Floor } from "./FloorScenes";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { HallBay } from "./HallBay";
import { oakGrain } from "./OakFurniture";
import type { SceneGeometry } from "./SceneGeometry";

// Reuse the lit floor batches. Relief stays in the wall margin and the
// scatter at its foot is below a step. Never reserve a new collision cell.
export function* passageObjects(
  floor: Floor,
  fittings: SceneGeometry,
  props: SceneGeometry,
  mark: (x: number, z: number, w: number, d: number, yaw: number, color: number) => void,
) {
  const { dungeon: d, tile, mood } = floor;

  const forward = Math.atan2(d.exit.x - d.spawn.x, d.exit.y - d.spawn.y);
  const fx = Math.sin(forward),
    fz = Math.cos(forward);
  // Ceiling fixings stay above the route and outside the door clearance.
  // Match each shape to the lamps, vents or crystal in its surroundings.
  if (mood !== "ancient") {
    const start = gridToWorld(d, d.spawn, tile);
    for (const sign of [-1, 1]) {
      for (const step of [3.6, 2.8, 4.4, 2.35]) {
        const side = sign * 0.68;
        const u = step * fx + side * fz,
          v = step * fz - side * fx;
        const x = d.spawn.x + Math.round(u),
          y = d.spawn.y + Math.round(v);
        if (!d.grid[y]?.[x] || floor.occupancy.hasAny(x, y, Bit.CeilingDecoration | Bit.Solid))
          continue;
        const bay = new HallBay(
          fittings,
          props,
          start.x + tile * u,
          start.z + tile * v,
          forward + Math.PI,
        );
        pendant(bay, floor, sign);
        bay.finish(floor.site);
        yield;
        break;
      }
    }
  }
  let count = 0,
    processed = 0;
  const used = new Set<number>();
  for (const cell of floor.cells) {
    if (++processed % 128 === 0) yield;
    const { x, y } = cell;
    const u = x - d.spawn.x,
      v = y - d.spawn.y;
    const along = u * fx + v * fz,
      side = u * fz - v * fx;
    if (along < 0.5 || along > 7.5 || Math.abs(side) > 2.65) continue;
    if (
      floor.occupancy.getMask(x, y) &
      (Bit.Solid | Bit.Objective | Bit.Hazard | Bit.Object | Bit.WallDecoration)
    )
      continue;
    const group = (side < 0 ? -1 : 1) * Math.ceil(along / 2);
    if (used.has(group)) continue;
    const p = gridToWorld(d, cell, tile);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (d.grid[y + dz]?.[x + dx] || dx * u + dz * v < 0) continue;
      const yaw = Math.atan2(-dx, -dz);
      const a = p.x + (dx * tile) / 2 + dz * 0.56,
        b = p.z + (dz * tile) / 2 - dx * 0.56;
      if (floor.fires.some((f) => Math.hypot(f.root.position.x - a, f.root.position.z - b) < 0.79))
        continue;
      const bay = new HallBay(fittings, props, a, b, yaw);
      const seed = x * 71 + y * 37;
      const phase = Math.sin(seed);
      const iron = 0x9a8067,
        bright = 0xffc164;
      function metal(
        g: THREE.BufferGeometry,
        c: number,
        h: number,
        k: number,
        z: number,
        roll = 0,
        pitch = 0,
      ) {
        g.userData.bounce = mood === "ancient" ? 1 : 6;
        bay.geometry(oakGrain(g, true), c, h, k, z, roll, pitch);
      }
      const wheel = (i: number, r: number, h: number, c: number) =>
        metal(new THREE.TorusGeometry(r, 0.026, 6, 20), c, i, h, 0.141);
      if (count >= 2 && count % 2 === 0 && mood !== "backrooms") {
        bay.carved(
          mood === "sunken"
            ? "planks"
            : mood === "verdant" || mood === "fungal"
              ? "roots"
              : mood === "inferno"
                ? "bones"
                : "rocks",
          mood === "inferno" ? 0xb47d74 : 0xddc4a6,
          0,
          0,
          0.18,
          0.94,
          0.29,
          0.36,
        );
        bay.carved(
          mood === "inferno" ? "bones" : "shards",
          mood === "inferno" ? 0x9c6d66 : 0xffe5bd,
          0.24,
          0,
          0.37,
          0.59,
          0.08,
          0.22,
          phase,
        );
      } else if (mood === "inferno") {
        // Organic embedded bone spurs and vascular wall nodule gripping the passage.
        const h = 1.62 + phase * 0.16;
        metal(
          new THREE.SphereGeometry(0.29, 8, 6).scale(1.18, 1.38, 0.42),
          0x84292e,
          0,
          h,
          0.055,
          phase * 0.2,
        );
        metal(
          new THREE.SphereGeometry(0.19, 7, 5).scale(1.3, 0.88, 0.48),
          0xa63a3e,
          0.14 * phase,
          h - 0.18,
          0.085,
          -phase * 0.25,
        );
        for (let j = -1; j <= 1; j++) {
          const tilt = j * 0.36 + phase * 0.14;
          const len = 0.56 - Math.abs(j) * 0.08;
          metal(
            new THREE.ConeGeometry(0.058, len, 6),
            0xc4b5a3,
            j * 0.16,
            h + 0.12 + Math.abs(j) * 0.05,
            0.125,
            tilt,
            0.34,
          );
          metal(
            new THREE.CylinderGeometry(0.014, 0.022, len * 1.15, 5),
            0xb06858,
            j * 0.2,
            h - 0.28,
            0.092,
            -tilt * 0.55,
          );
        }
        bay.carved("bones", 0xa87c72, 0, 0, 0.19, 0.78, 0.19, 0.35);
      } else if (mood === "backrooms") {
        // Slotted steel mail pockets. A few envelopes have slipped out.
        bay.rail(0x494032, 0, 1.28, 0.04, 0.58, 0.94, 0.08);
        for (let j = 0; j < 3; j++) {
          const h = 0.86 + j * 0.285;
          bay.rail(0xac9069, 0, h + 0.078, 0.158, 0.57, 0.16, 0.033, 0, 0.24);
          for (const s of [-1, 1])
            bay.rail(0x604e39, s * 0.269, h + 0.079, 0.105, 0.026, 0.158, 0.12);
          bay.rail(0xffefc9, 0, h + 0.076, 0.181, 0.167, 0.051, 0.009, 0, 0.24);
          bay.rail(
            j % 2 ? 0xbb803a : 0xffedba,
            0,
            h + 0.135,
            0.109,
            0.43,
            0.237,
            0.023,
            phase * 0.09,
            0.13,
          );
        }
        for (let j = 0; j < 5; j++)
          bay.geometry(
            new THREE.BoxGeometry(0.25, 0.008, 0.32),
            j % 2 ? 0xe8d9ab : 0xe1ad62,
            Math.cos(seed + j) * 0.37,
            0.012 + j * 0.009,
            0.32 + 0.23 * Math.sin(j),
            0,
            0,
            phase + j * 0.41,
          );
      } else {
        const plant = mood === "verdant" || mood === "fungal";
        const mineral = mood === "frost" || mood === "obsidian";
        if (plant || mineral) {
          const tone =
            mood === "frost"
              ? 0xbfefff
              : mood === "obsidian"
                ? 0xcf8fff
                : mood === "fungal"
                  ? 0xe89846
                  : 0xa6eb60;
          bay.carved(plant ? "roots" : "rocks", tone, 0, 0, 0.158, 0.93, 0.34, 0.41);
          for (let j = -3; j <= 3; j++) {
            const h = 0.37 + 0.54 * (1 - Math.abs(j) / 4) + 0.19 * Math.cos(j * 81 + seed);
            const x = j * 0.108,
              tilt = -j * 0.17 + phase * 0.13;
            const stem = new THREE.CylinderGeometry(plant ? 0.026 : 0.086, 0.083, h, 6);
            metal(stem, plant ? 0x99ae65 : tone, x, h * 0.46, 0.16, tilt);
            const tip = x - (Math.sin(tilt) * h) / 2;
            metal(
              mood === "fungal"
                ? new THREE.SphereGeometry(0.137, 9, 4, 0, 2 * Math.PI, 0, 1.72)
                : new THREE.OctahedronGeometry(0.113).scale(1, 2.3, 0.73),
              tone,
              tip,
              h * (0.46 + Math.cos(tilt) / 2),
              0.16,
              tilt,
            );
          }
        } else if (mood === "iron" || mood === "molten" || mood === "sunken") {
          // Wheel, axle and ratchet teeth on a seized winch.
          const h = 1.18 + 0.17 * phase;
          for (const x of [-0.2, 0.2]) bay.rail(iron, x, h, 0.035, 0.105, 1.08, 0.08);
          wheel(0, 0.392, h, bright);
          wheel(0, 0.294, h, iron);
          const spokes = mood === "sunken" ? 8 : 12;
          for (let j = 0; j < spokes; j++) {
            const t = phase + (j * Math.PI * 2) / spokes;
            if (j % 2 === 0)
              bay.rail(
                iron,
                -0.17 * Math.sin(t),
                h + 0.17 * Math.cos(t),
                0.134,
                0.058,
                0.35,
                0.055,
                t,
              );
            bay.rail(
              bright,
              -0.415 * Math.sin(t),
              h + 0.415 * Math.cos(t),
              0.141,
              0.069,
              mood === "sunken" ? 0.2 : 0.088,
              0.062,
              t,
            );
          }
          metal(
            new THREE.CylinderGeometry(0.092, 0.122, 0.205, 8),
            bright,
            0,
            h,
            0.109,
            0,
            Math.PI / 2,
          );
          bay.carved("planks", 0xd6ac85, 0, 0, 0.21, 0.86, 0.18, 0.34);
        } else {
          // A round shield hung on crossed spears. The rivets and central
          // boss project in front of the rebated rim.
          const h = 1.86 + phase * 0.1;
          for (const s of [-1, 1]) {
            bay.rail(iron, 0, h, 0.055, 0.045, 1.94, 0.042, s * 0.46);
            metal(
              new THREE.OctahedronGeometry(0.076).scale(1, 2.9, 0.5),
              bright,
              -s * 0.46,
              h + 0.928,
              0.055,
              s * 0.46,
            );
          }
          metal(
            new THREE.CylinderGeometry(0.394, 0.4, 0.091, 16),
            mood === "ash" ? 0x44342e : 0xab4330,
            0,
            h,
            0.101,
            0,
            Math.PI / 2,
          );
          wheel(0, 0.382, h, bright);
          wheel(0, 0.174, h, iron);
          metal(new THREE.SphereGeometry(0.147, 12, 6).scale(1, 1, 0.67), bright, 0, h, 0.151);
          for (let j = 0; j < 12; j++) {
            const a = (Math.PI * j) / 6;
            metal(
              new THREE.IcosahedronGeometry(0.024),
              bright,
              0.32 * Math.sin(a),
              h + 0.32 * Math.cos(a),
              0.154,
            );
          }
          bay.carved(mood === "ash" ? "rocks" : "bones", 0xffe5bd, 0, 0, 0.192, 0.79, 0.205, 0.36);
        }
        bay.carved(
          count % 2 ? "chip" : "shards",
          0xddc4a6,
          0.24,
          0,
          0.42,
          0.57,
          0.069,
          0.24,
          phase,
        );
      }
      mark(a - dx * 0.26, b - dz * 0.26, 1.32, 0.93, yaw, mood === "inferno" ? 0x1b0206 : 0x0c0704);
      bay.finish(floor.site);
      used.add(group);
      if (++count === 5) return;
      yield;
      break;
    }
  }
}

// A static glass burner shares the furniture batch. Pigment is baked
// into its vertices, so the flame pool needs no additional light slots.
function pendant(bay: HallBay, floor: Floor, side: number) {
  const { mood, height } = floor;
  const h = height - 1.48 + side * 0.11;
  const crystal = mood === "frost" || mood === "obsidian";
  const color =
    mood === "frost"
      ? 0x8deaff
      : mood === "obsidian"
        ? 0xca8fff
        : mood === "verdant" || mood === "fungal"
          ? 0xc9ed67
          : mood === "sunken"
            ? 0x76fff6
            : 0xff9933;
  function piece(
    g: THREE.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    gain = 10,
    roll = 0,
    pitch = 0,
  ) {
    g.userData.bounce = gain;
    bay.geometry(oakGrain(g), c, x, y, z, roll, pitch);
  }
  if (mood === "inferno") {
    // Organic suspended arterial-sac lantern cradled by curved bone ribs and
    // braided sinew cords anchored into the living ceiling.
    const top = h + 0.44;
    const span = height + 0.08 - top;
    for (let j = 0; j < 3; j++) {
      const a = (j * Math.PI * 2) / 3 + side * 0.4;
      const r = 0.075;
      piece(
        new THREE.CylinderGeometry(0.022, 0.036, span, 5),
        j === 0 ? 0xc27a6c : 0x902e34,
        Math.sin(a) * r,
        top + span * 0.5,
        Math.cos(a) * r,
        8,
        Math.cos(a) * 0.06,
        Math.sin(a) * 0.06,
      );
    }
    // Dark vascular calyx above and beneath the glowing sac.
    piece(
      new THREE.SphereGeometry(0.24, 8, 5).scale(1.06, 0.62, 1.06),
      0x762228,
      0,
      h + 0.32,
      0,
      8,
    );
    piece(new THREE.SphereGeometry(0.18, 8, 5).scale(1, 0.68, 1), 0x6b1e24, 0, h - 0.33, 0, 8);
    // Warm glowing organic sac core.
    piece(new THREE.SphereGeometry(0.19, 9, 7).scale(1, 1.52, 1), 0xff8442, 0, h, 0, 260);
    // Five curved aged-bone ribs cradling the glowing core.
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 + side * 0.25;
      const x = Math.sin(a),
        z = Math.cos(a);
      piece(
        new THREE.CylinderGeometry(0.024, 0.032, 0.68, 5),
        0xbfa998,
        x * 0.245,
        h,
        z * 0.245,
        12,
        -z * 0.14,
        x * 0.14,
      );
    }
    return;
  }
  if (mood === "backrooms") {
    // A bank of service tubes on a pair of threaded ceiling rods.
    for (const x of [-0.46, 0.46])
      bay.rail(0x766455, x, (height + h) / 2, 0, 0.033, height - h, 0.033);
    bay.rail(0xb8a786, 0, h, 0, 1.22, 0.14, 0.39);
    for (const z of [-0.09, 0.09])
      piece(
        new THREE.CylinderGeometry(0.04, 0.04, 1.12, 8),
        0xffd896,
        0,
        h - 0.094,
        z,
        54,
        Math.PI / 2,
      );
    for (const s of [-1, 1]) bay.rail(0x4e4739, s * 0.565, h - 0.071, 0, 0.066, 0.144, 0.33);
    return;
  }
  const top = h + 0.55;
  for (let j = 0; j < 8; j++) {
    const t = j / 7;
    const link = new THREE.TorusGeometry(0.049, 0.014, 4, 8).scale(1, (height - top) / 0.58, 1);
    if (j % 2) link.rotateY(1.15);
    piece(link, 0xcdaf8a, 0, top + t * (height - top), 0);
  }
  const dark = 0x907a63,
    rim = 0xf9c883;
  for (const dh of [-0.31, 0.31]) {
    piece(new THREE.CylinderGeometry(0.326, 0.324, 0.083, 10), dark, 0, h + dh, 0);
    piece(
      new THREE.TorusGeometry(0.316, 0.02, 5, 12),
      rim,
      0,
      h + dh + 0.03,
      0,
      16,
      0,
      Math.PI / 2,
    );
  }
  piece(new THREE.CylinderGeometry(0.081, 0.323, 0.214, 10), dark, 0, top - 0.1, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      x = Math.sin(a),
      z = Math.cos(a);
    piece(new THREE.CylinderGeometry(0.023, 0.032, 0.65, 5), rim, x * 0.267, h, z * 0.267);
    if (crystal) {
      const length = 0.22 + 0.19 * (1 + Math.cos(12.5 * a));
      piece(
        new THREE.ConeGeometry(0.071, length, 5),
        color,
        x * 0.221,
        h - 0.324 - length / 2,
        z * 0.221,
        38,
        Math.PI + 0.08 * x,
      );
    }
  }
  piece(
    crystal
      ? new THREE.OctahedronGeometry(0.255).scale(1, 1.51, 1)
      : new THREE.CylinderGeometry(0.176, 0.209, 0.6, 8),
    color,
    0,
    h,
    0,
    310,
  );
  if (!crystal)
    for (const dh of [-0.14, 0.14])
      piece(new THREE.TorusGeometry(0.268, 0.02, 4, 12), dark, 0, h + dh, 0, 12, 0, Math.PI / 2);
}
