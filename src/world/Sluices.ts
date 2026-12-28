import * as THREE from "three";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import type { ColdVault } from "./ColdVault";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { floodLevel, splitOak } from "./SunkenDetail";

const oak = 0xc6ac88,
  wet = 0x796d51,
  band = 0x718490,
  bolt = 0xc3b79e;

export function* sluices(
  v: ColdVault,
  pickups: readonly { available: boolean; object: THREE.Object3D }[],
  occupancy: Pick<FloorOccupancyGrid, "hasAny">,
) {
  // Only the edges of the blackened hoops catch the wet highlights.
  v.hardware.finishSurface = (g, start, end) => {
    const c = g.getAttribute("color"),
      n = g.getAttribute("normal");
    for (let i = start; i < end; i++) {
      const ny = n.getY(i);
      const gain = 1.72 + 19 * ny * ny * (1 - ny * ny);
      c.setXYZ(i, c.getX(i) * gain * 0.72, c.getY(i) * gain, c.getZ(i) * gain * 1.25);
    }
  };
  v.finishSurface = (g, start, end) => {
    const color = g.getAttribute("color"),
      pos = g.getAttribute("position"),
      normal = g.getAttribute("normal");
    for (let i = start; i < end; i++) {
      const ny = normal.getY(i);
      const edge = 4 * ny * ny * (1 - ny * ny);
      const dry = THREE.MathUtils.smoothstep(pos.getY(i), floodLevel - 0.26, floodLevel + 0.12);
      const bounce = 2.56 - ny * 0.55 + edge * 4.6;
      color.setXYZ(
        i,
        color.getX(i) * bounce * (0.16 + 0.68 * dry),
        color.getY(i) * bounce * (0.78 + 0.52 * dry),
        color.getZ(i) * bounce * (0.68 + 0.83 * dry),
      );
    }
  };
  // Beam sections are built once per floor. Rest each one on its local
  // bottom edge so the batch contact gradient follows the grain.
  const stock = new Map<string, THREE.BufferGeometry>();
  function timber(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    angle = 0,
  ) {
    const key = [w, h, d].join("/");
    let g = stock.get(key);
    if (!g) {
      g = bevelBoxGeometry([w, h, d], Math.min(0.031, w * 0.13, h * 0.13, d * 0.14));
      g.translate(0, h * 0.5, 0);
      g.computeBoundingBox();
      stock.set(key, g);
    }
    const px = x + Math.sin(angle) * h * 0.5,
      py = y - Math.cos(angle) * h * 0.5;
    if ((tint === oak || tint === wet) && Math.max(w, h) > 0.47 && d < 0.6) {
      const id = "grain" + key;
      let lines = stock.get(id);
      if (!lines) {
        lines = splitOak(w, h, d);
        stock.set(id, lines);
      }
      v.piece(lines, 0x443838, px, py, z, 1, 1, 1, angle);
    }
    v.piece(g, tint, px, py, z, 1, 1, 1, angle, 0, 0, tint === band ? v.hardware : v);
  }
  const stud = new THREE.CylinderGeometry(0.79, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 1, 0);
  stud.computeBoundingBox();
  function pin(x: number, y: number, z: number, r = 0.058, d = 0.052, tint = bolt) {
    v.piece(stud, tint, x, y - r, z, r, r, d, 0, 0, 0, v.hardware);
  }
  const frond = new THREE.ConeGeometry(1, 1, 4).rotateZ(Math.PI).translate(0, 0.5, 0);
  frond.computeBoundingBox();
  function weed(x: number, y: number, z: number, width: number, height: number, seed: number) {
    const count = Math.ceil(width * 16);
    for (let i = 0; i < count; i++) {
      const f = i / count;
      const h = height * (0.12 + 0.88 * Math.sin(i * 4.26 + seed) ** 4);
      const r = 0.016 + 0.013 * Math.sin(i * 3.7 + seed);
      v.piece(
        frond,
        i % 3 ? 0xb5b041 : 0x596022,
        x + width * (f - 0.5),
        y - h,
        z + 0.011 * Math.sin(seed + i),
        r,
        h,
        r,
        0.06 * Math.sin(i),
      );
    }
  }
  const link = new THREE.TorusGeometry(0.041, 0.012, 5, 10).translate(0, 0.07, 0);
  link.computeBoundingBox();
  // Tide wrack hangs from the horizontal mortar beds. Run it around
  // the returns of the sluice, stopping at the next open tile.
  const mat = new THREE.OctahedronGeometry(1, 0).translate(0, 1, 0);
  mat.computeBoundingBox();
  function moss(x: number, y: number, z: number, length: number, seed: number) {
    for (let i = 0; i < length * 8; i++) {
      const wave = Math.sin(seed + i * 1.37);
      const h = 0.014 + 0.027 * (wave + 1);
      v.piece(
        mat,
        i % 2 ? 0x7e791c : 0x92952a,
        x - length / 2 + i * 0.125,
        y - h + 0.026 * wave,
        z + 0.037 * wave,
        0.121,
        h,
        0.037,
      );
    }
    weed(x, y, z + 0.024, length, 0.29, seed);
  }
  function axleStand() {
    // Two splayed shores transfer the bearing load to the channel sill.
    timber(0, 0.11, 0.092, 2.15, 0.24, 0.21, wet);
    for (const s of [-1, 1]) {
      timber(s * 0.48, 0.58, 0.06, 0.19, 1.32, 0.13, wet, s * 0.74);
      timber(s * 0.96, 0.74, 0.078, 0.177, 1.55, 0.139, oak);
      timber(s * 0.96, 0.41, 0.09, 0.221, 0.152, 0.176, band);
      pin(s * 0.96, 0.41, 0.184);
    }
    timber(0, 1.01, 0.044, 2.13, 0.265, 0.156, wet);
    pin(0, 1.011, 0.089, 0.181, 0.26, band);
  }
  function waterWheel() {
    const y = 2.03;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 + 0.02,
        c = Math.cos(a),
        s = Math.sin(a),
        t = a + Math.PI / 2;
      if (i % 2 === 0) {
        timber(c * 0.78, y + s * 0.78, 0.062, 1.58, 0.154, 0.135, i % 6 ? oak : wet, a);
        pin(c * 1.33, y + s * 1.33, 0.234, 0.073);
      }
      // Broken buckets expose the second hoop and the drowned axle.
      timber(c * 1.32, y + s * 1.32, 0.118, 0.55, 0.222, 0.115, oak, t);
      timber(c * 1.37, y + s * 1.37, 0.193, 0.554, 0.113, 0.053, band, t);
      if (i === 9 || i === 10 || i === 15) continue;
      timber(c * 1.516, y + s * 1.516, 0.07, 0.306, 0.414, 0.164, i % 3 ? oak : wet, a + 0.23);
      pin(c * 1.54, y + s * 1.54, 0.164, 0.045);
    }
    pin(0, y, 0.028, 0.41, 0.245, band);
    pin(0, y, 0.17, 0.32, 0.096, bolt);
    pin(0, y, 0.235, 0.211, 0.16, band);
    pin(0, y, 0.35, 0.119, 0.11, band);
    for (let i = 0; i < 8; i++)
      pin(
        0.28 * Math.sin((i * Math.PI) / 4),
        y + 0.28 * Math.cos((i * Math.PI) / 4),
        0.226,
        0.038,
        0.048,
        band,
      );
    weed(-0.21, y - 1.28, 0.208, 1.24, 0.51, 1);
  }
  const { dungeon, tile } = v;
  for (const { cell, outDx: dx, outDy: dz, roomId } of dungeon.topology?.doorways ?? []) {
    yield;
    const entry = roomId === dungeon.entranceRoomId;
    if (!entry && roomId !== dungeon.exitRoomId && (cell.x + cell.y) % 3) continue;
    for (const s of [-1, 1]) {
      const ux = s * dz,
        uz = -s * dx;
      let n = 0;
      while (n < 3 && dungeon.grid[cell.y + uz * (n + 1)]?.[cell.x + ux * (n + 1)]) n++;
      if (n === 3) continue;
      const p = gridToWorld(dungeon, { x: cell.x + ux * n, y: cell.y + uz * n }, tile);
      v.at(p.x + (ux * tile) / 2, p.z + (uz * tile) / 2, Math.atan2(-ux, -uz));
      const seed = p.x + p.z;
      const leak = Math.sin(seed * 4.17);
      moss(0.47 * leak, 0.51 + 0.13 * leak, 0.012, 1.13 + leak * 0.38, seed);
      if (entry && s < 0) {
        moss(-0.76 * leak, 2.28 + leak * 0.62, 0.006, 0.62, seed + 1);
        weed(-0.65 * leak, 2.28 + leak * 0.62, 0.033, 0.29, 0.77, seed);
      }
      if (s < 0) {
        timber(0.12, 1.02, 0.077, 0.136, 0.25, 0.13, wet);
        pin(0.12, 1, 0.168, 0.043, 0.128);
        v.piece(link, band, 0.12, 0.715, 0.193, 2.61, 2.61, 2.61, 0, 0, 0, v.hardware);
      }
      // The lower wheel draws from the channel. Reuse the drive with
      // its buckets below the waterline and its axle against solid stone.
      if (entry && s > 0 && v.hasWall(0)) {
        axleStand();
        v.light(-0.59, 1.22, 1.12, 27);
        v.finish();
        yield;
        v.at(
          p.x + ux * (tile / 2 - 0.124),
          p.z + uz * (tile / 2 - 0.124),
          Math.atan2(-ux, -uz),
          -0.166,
          0.58,
        );
        waterWheel();
      }
      v.finish();
    }
  }
  // In the wide settling rooms the water enters through a barred head
  // gate. Follow the long wall through any recesses, clear of the loot.
  for (const room of dungeon.rooms) {
    if (room.role !== "room" || Math.max(room.width, room.height) < 7) continue;
    yield;
    const across = room.width >= room.height;
    const dx = across ? 0 : 1,
      dz = across ? 1 : 0;
    for (const offset of [0, -1, 1, -2, 2]) {
      let x = room.center.x + dz * offset,
        y = room.center.y - dx * offset;
      while (
        dungeon.topology?.roomIds[(y - dz) * dungeon.width + x - dx] === room.id &&
        dungeon.grid[y - dz]?.[x - dx]
      ) {
        x -= dx;
        y -= dz;
      }
      if (
        !dungeon.grid[y]?.[x] ||
        dungeon.grid[y - dz]?.[x - dx] ||
        occupancy.hasAny(x, y, Bit.Solid | Bit.WallDecoration | Bit.Objective | Bit.Hazard) ||
        (occupancy.hasAny(x, y, Bit.Object) && !occupancy.hasAny(x, y, Bit.CeilingDecoration))
      )
        continue;
      const p = gridToWorld(dungeon, { x, y }, tile);
      v.at(p.x - (dx * tile) / 2, p.z - (dz * tile) / 2, Math.atan2(dx, dz));
      for (const s of [-1, 1]) {
        timber(s * 0.89, 1.59, 0.057, 0.26, 3.22, 0.16, wet);
        timber(s * 0.89, 1.73, 0.09, 0.29, 0.22, 0.16, band);
        pin(s * 0.89, 1.73, 0.18, 0.065);
        timber(s * 0.57, 2.37, 0.13, 0.16, 1.14, 0.16, oak, -s * 0.76);
      }
      timber(0, 2.91, 0.06, 2.24, 0.32, 0.31, oak);
      timber(0, 1.9, 0.08, 2.05, 0.21, 0.18, wet);
      for (let i = -3; i <= 3; i++) {
        const lift = i === -2 ? 0.57 : 0.08 * Math.cos(i * 3.4);
        timber(
          i * 0.216,
          0.92 + lift * 0.5,
          0.048,
          0.111,
          1.86 - lift,
          0.112,
          band,
          i === -2 ? -0.094 : 0,
        );
      }
      timber(0, 0.62, 0.111, 1.96, 0.123, 0.13, wet, 0.058);
      pin(0, 2.41, 0.159, 0.16, 0.22, band);
      v.piece(link, bolt, 0, 1.98, 0.182, 4, 4, 4, 0, 0, 0, v.hardware);
      v.piece("roots", 0x98ad75, -0.62, 0.56, 0.21, 1.04, 0.39, 0.88, 0, 0, Math.PI / 2);
      moss(0.47, 2.78, 0.208, 0.91, room.id);
      v.light(0.28, 1.25, 1.03, 40);
      v.finish();
      break;
    }
  }
  yield* v.mouths((entry, phase, half) => {
    const side = Math.cos(phase) > 0 ? 1 : -1;
    const top = entry ? 3.16 : 3.49;
    // A raised stop gate. The boards are captured behind two rails, with
    // the lift-side shoe left slightly lower where the rack has slipped.
    timber(0, top, 0.11, half * 2 + 1.02, 0.31, 0.39, oak);
    timber(0, 4.26, 0.075, half * 2 + 0.9, 0.32, 0.34, wet);
    if (entry || side > 0) {
      for (let i = -4; i <= 4; i++) {
        const h = entry ? 1.64 : 1.19;
        timber(
          i * 0.269,
          4.49 - h * 0.5 + 0.066 * Math.sin(i + phase),
          -0.064,
          0.225,
          h,
          0.15,
          i % 3 ? oak : wet,
        );
      }
    }
    for (const s of [-1, 1]) {
      const x = s * (half - 0.095);
      timber(x, 2.47, 0.036, 0.36, 3.89, 0.38, wet);
      timber(x, 0.34, 0.04, 0.4, 0.68, 0.63, 0x5d6a49);
      timber(x, 0.78, 0.04, 0.39, 0.23, 0.5, 0x74834a);
      moss(x, 0.66, 0.35, 0.4, phase + s);
      moss(x, 0.88, 0.28, 0.39, phase - s);
      // A jammed chain and drowned wood on the reverse face of the
      // stop gate. Both straps are exposed when returning to the hall.
      if (s === side || entry) {
        pin(x, 1.89, -0.226, 0.062, 0.185);
        const n = entry ? 10 : 7;
        for (let i = 0; i < n; i++) {
          v.piece(
            link,
            i % 2 ? 0xf7d08e : 0xa4a470,
            x,
            1.79 - i * 0.109,
            -0.263,
            1.38,
            1.62,
            1.38,
            0,
            i % 2 ? 0.24 : 1.81,
          );
        }
        v.piece(link, 0xe2a258, x, 1.79 - n * 0.109 - 0.121, -0.263, 3.39, 3.16, 2.46);
        v.piece("planks", 0xb2ad85, x, 0.004, -0.42, 0.56, 0.96, 0.89, 0, 0.13 * s);
        moss(x, 1.88, -0.176, 0.42, phase + s);
      }
      moss(x, 0.64, -0.28, 0.42, phase - s);
      weed(x, top - 0.09, -0.1, 0.73, 0.48, phase + s);
      if (entry && s > 0 && half > 2.5) {
        // Split boards caught on the pier. Their submerged ends and
        // stones stay below a step on the open side of the foundation.
        for (let i = 0; i < 6; i++) {
          const t = i * 2.37;
          v.piece(
            mat,
            i % 2 ? 0x728275 : 0x8e8548,
            x - 0.39 + 0.29 * Math.sin(t),
            -0.045,
            0.48 + 0.24 * Math.cos(t),
            0.26,
            0.104,
            0.21,
            0,
            t,
          );
        }
        timber(x - 0.62, 0.17, 0.36, 1.32, 0.09, 0.15, oak, 0.26);
        timber(x - 0.35, 0.34, 0.31, 0.84, 0.117, 0.13, wet, 0.96);
      }
      for (const y of [1.89, top, 4.26]) {
        timber(x, y, 0.09, 0.4, y === 1.89 ? 0.19 : 0.37, 0.54, band);
        for (const offset of [-0.13, 0.052]) {
          pin(x + offset * s, y, 0.375, 0.052);
          pin(x + offset * s, y, -0.19, 0.052);
        }
      }
      if (half > 1.5) {
        timber(x - s * 0.39, top - 0.37, 0.13, 0.18, 1.04, 0.19, oak, s * 0.81);
        timber(s * 1.17, 3.78, 0.14, 0.157, 1.36, 0.22, wet);
        const run = half - 2.02;
        if (run > 0)
          timber(
            s * (1.33 + run / 2),
            (top + 4.26) / 2,
            0.06,
            0.17,
            Math.hypot(4.26 - top, run),
            0.2,
            oak,
            -s * Math.atan2(run, 4.26 - top),
          );
        pin(s * 1.17, top, 0.313);
      }
      pin(s * 0.78, top, 0.321);
      if (entry) {
        timber(s * 0.78, 3.69, 0.14, 0.112, 1.42, 0.14, band);
        pin(s * 0.78, 3.83, 0.23);
      }
    }
    if (entry && half > 2.6) {
      moss(-1.43, top - 0.135, 0.299, 0.93, phase);
      for (const x of [1.27, 2.89]) {
        timber(x, top, 0.312, 0.19, 0.21, 0.086, band);
        pin(x, top, 0.39, 0.053, 0.11);
      }
      // Alternate the planes of consecutive links along the slack chain.
      for (let i = 0; i <= 20; i++) {
        const u = i / 10 - 1,
          t = u * (1.32 - 0.32 * u * u),
          a = Math.atan(1.78 * t),
          pitch = i % 2 ? 1.15 : 0.17;
        v.piece(
          link,
          0xf6b58a,
          2.08 + 0.81 * t + 0.07 * Math.sin(a),
          top - 0.72 * (1 - t * t) - 0.07 * Math.cos(a) * Math.cos(pitch),
          0.441 - 0.07 * Math.cos(a) * Math.sin(pitch),
          1.68,
          1,
          1,
          a,
          0,
          pitch,
        );
      }
    }
    v.light(0.49 * side, top - 0.24, 0.44, entry ? 14 : 9);
  });
  // Recessed raceways may have no landing wall wide enough for a wheel.
  // Carry its axle directly on the forward sluice, clear of the passage.
  const g = v.dungeon;
  const drive = g.topology?.doorways.find(
    (d) =>
      d.roomId === g.entranceRoomId &&
      d.outDx * (g.exit.x - g.spawn.x) + d.outDy * (g.exit.y - g.spawn.y) > 0,
  );
  if (drive) {
    const { outDx: dx, outDy: dz, cell } = drive;
    const p = gridToWorld(g, cell, v.tile);
    const yaw = Math.atan2(-dx, -dz);
    const x = p.x + dx * v.tile * 0.5,
      z = p.z + dz * v.tile * 0.5;
    v.at(x, z, yaw);
    timber(0, 3.78, 0.25, 0.33, 1.31, 0.39, wet);
    pin(0, 3.38, 0.48, 0.18, 0.22, wet);
    v.finish();
    v.at(x - dx * 0.56, z - dz * 0.56, yaw, 2.23, 0.585);
    waterWheel();
    v.light(-0.72, 1.34, 0.34, 19);
    v.finish();
  }
  // Set the lifting gear on the short span. Keep the key's shaft free
  // between the beams. The wrecked gallery has lost half of its decking.
  let bay = 0;
  for (const item of pickups) {
    yield;
    if (!item.available || !("kind" in item) || item.kind !== "key") continue;
    const cell = worldToGrid(g, item.object.position, v.tile);
    const id = g.topology?.roomIds[cell.y * g.width + cell.x];
    const room = g.rooms.find((r) => r.id === id);
    if (!room || room.role !== "room") continue;
    const p = gridToWorld(g, room.center, v.tile);
    const cross = room.width > room.height;
    const half = (cross ? room.height : room.width) * v.tile * 0.5;
    const form = bay++ % 4;
    v.at(p.x, p.z, cross ? Math.PI / 2 : 0);
    for (const sign of [-1, 1]) {
      const z = sign * (form === 0 ? 2.87 : 1.74);
      const top = 3.41 + form * 0.115;
      timber(0, top, z, half * 2 + 0.08, 0.34, 0.31, oak);
      for (const end of [-1, 1]) {
        timber(end * (half - 0.71), top - 0.37, z, 0.221, 1.68, 0.24, wet, end * 1.06);
        for (let i = 0; i < 3; i++) {
          const x = end * (half - 0.39 - i * 1.98);
          if (Math.abs(x) < 0.7) continue;
          timber(x, top, z, 0.174, 0.424, 0.365, band);
          pin(x, top, z + 0.194, 0.062);
          pin(x, top, z - 0.194, 0.062);
          timber(x, top + 0.53, z, 0.14, 1.13, 0.154, wet);
        }
      }
      if (form === 1 || form === 3) continue;
      for (let j = -6; j <= 6; j++) {
        if ((form === 2 && j < 1) || j === -3 || j === 5) continue;
        timber(j * 0.41, top + 0.23, z, 0.334, 0.148, 2.17, j % 3 ? oak : wet);
      }
    }
    if (form === 1 || form === 3) {
      for (const side of [-1, 1]) {
        const x = side * (form === 1 ? 1.87 : 3.7);
        timber(x, 3.44, 0, 0.24, 0.51, 4.25, wet);
        for (let i = -4; i <= 4; i++) {
          if (form === 3 && i % 3) continue;
          const angle = 0.21 * Math.sin(i);
          timber(x, 3.115, i * 0.414, 1.12, 0.196, 0.138, oak, angle);
          timber(
            x + side * 0.354,
            3.115 + side * 0.354 * Math.sin(angle),
            i * 0.414,
            0.112,
            0.229,
            0.186,
            band,
            angle,
          );
        }
      }
    }
    v.light(
      form === 3 ? 3.7 : form === 1 ? 1.87 : -1.68,
      form % 2 ? 3 : 3.23 + form * 0.115,
      form === 0 ? 2.87 : 1.74,
      10,
    );
    v.finish();
  }
  // Flood-borne roots catch at the old water line behind the salvage.
  // The piles and cleats sit in the masonry, outside the walking envelope.
  yield* v.walls((entry, phase) => {
    if (entry) return;
    const side = Math.cos(phase) < 0 ? -1 : 1;
    for (const s of [-1, 1]) {
      const h = s === side ? 4.45 : 1.87;
      timber(s * 0.88, h / 2, 0.05, 0.237, h, 0.18, wet);
      for (const y of [0.38, 1.58]) {
        timber(s * 0.88, y, 0.061, 0.27, 0.137, 0.207, band);
        pin(s * 0.88, y, 0.179, 0.043);
      }
    }
    timber(0, 0.52, 0.098, 2.1, 0.186, 0.146, oak, 0.042 * side);
    v.piece("roots", 0x94ad75, side * 0.45, 0.45, 0.13, 0.95, 0.28, 0.93, 0, 0, Math.PI / 2);
    v.piece("roots", 0x9bb97c, side * 0.83, 3.82, 0.07, 1.25, 0.6, 1.28, 0.23 * side, 0, Math.PI);
    timber(side * 0.81, 3.79, 0.088, 0.54, 0.19, 0.238, wet);
    pin(side * 0.81, 3.79, 0.212, 0.06);
  });
  for (const g of stock.values()) g.dispose();
  frond.dispose();
  mat.dispose();
  stud.dispose();
  link.dispose();
}
