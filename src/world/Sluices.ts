import * as THREE from "three";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import type { ColdVault } from "./ColdVault";

const oak = 0xf3bb7c,
  wet = 0x826c51,
  band = 0x494744,
  bolt = 0xf2d394;

export function sluices(
  v: ColdVault,
  fires: readonly { root: THREE.Object3D }[],
  pickups: readonly { available: boolean; object: THREE.Object3D }[],
) {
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
    v.piece(
      g,
      tint,
      x + Math.sin(angle) * h * 0.5,
      y - Math.cos(angle) * h * 0.5,
      z,
      1,
      1,
      1,
      angle,
    );
  }
  const stud = new THREE.CylinderGeometry(0.79, 1, 1, 8).rotateX(Math.PI / 2).translate(0, 1, 0);
  stud.computeBoundingBox();
  function pin(x: number, y: number, z: number, r = 0.058, d = 0.052, tint = bolt) {
    v.piece(stud, tint, x, y - r, z, r, r, d);
  }
  v.mouths((entry, phase) => {
    const side = Math.cos(phase) > 0 ? 1 : -1;
    const top = entry ? 3.16 : 3.49;
    // A raised stop gate. The boards are captured behind two rails, with
    // the lift-side shoe left slightly lower where the rack has slipped.
    timber(0, top, 0.11, 3.42, 0.31, 0.39, oak);
    timber(0, 4.18, 0.075, 3.3, 0.26, 0.34, wet);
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
      timber(s * 1.38, 3.57, 0.081, 0.29, 1.81, 0.36, wet);
      timber(s * 1.36, top, 0.18, 0.33, 0.43, 0.32, band);
      timber(s * 1.06, top - 0.37, 0.21, 0.162, 1.01, 0.17, oak, -s * 0.84);
      pin(s * 1.36, top, 0.35, 0.093);
      pin(s * 0.78, top, 0.321);
      if (entry) {
        timber(s * 0.78, 3.69, 0.14, 0.112, 1.42, 0.14, band);
        pin(s * 0.78, 3.83, 0.23);
      }
    }
    v.light(0.49 * side, top - 0.24, 0.28, entry ? 14 : 9);
  });
  // The old wheel sits in a shallow race cut into the landing wall. Prefer
  // the forward bay, but leave a clear face around a mounted lantern.
  const g = v.dungeon;
  let best = -Infinity,
    seat;
  for (const { roomId, cell, outDx: dx, outDy: dz } of g.topology?.doorways ?? []) {
    if (roomId !== g.entranceRoomId) continue;
    const p = gridToWorld(g, cell, v.tile);
    const forward = Math.sign(dx * (g.exit.x - g.spawn.x) + dz * (g.exit.y - g.spawn.y));
    for (const side of [-1, 1]) {
      const a = side * dz,
        b = -side * dx;
      if (
        ![1, 2].every(
          (i) =>
            g.grid[cell.y + b * i]?.[cell.x + a * i] &&
            !g.grid[cell.y + b * i + dz]?.[cell.x + a * i + dx],
        )
      )
        continue;
      const x = p.x + dx * v.tile * 0.5 + a * 3.62,
        z = p.z + dz * v.tile * 0.5 + b * 3.62;
      const crowded = fires.some(
        ({ root }) => Math.hypot(root.position.x - x, root.position.z - z) < 2.12,
      );
      const score = forward * 2 - (crowded ? 8 : 0);
      if (score > best) {
        best = score;
        seat = { x, z, yaw: Math.atan2(-dx, -dz) };
      }
    }
  }
  if (seat) {
    v.at(seat.x, seat.z, seat.yaw);
    const y = 2.03;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 + 0.12,
        c = Math.cos(a),
        s = Math.sin(a),
        t = a + Math.PI / 2;
      if (i % 2 === 0) {
        timber(c * 0.78, y + s * 0.78, 0.062, 1.58, 0.139, 0.105, wet, a);
        pin(c * 1.33, y + s * 1.33, 0.181, 0.073);
      }
      // Broken buckets expose the second hoop and the drowned axle.
      timber(c * 1.32, y + s * 1.32, 0.118, 0.55, 0.169, 0.101, oak, t);
      timber(c * 1.44, y + s * 1.44, 0.136, 0.587, 0.055, 0.08, band, t);
      if (i === 9 || i === 10 || i === 15) continue;
      timber(c * 1.59, y + s * 1.59, 0.07, 0.186, 0.414, 0.164, i % 3 ? oak : wet, a + 0.31);
      pin(c * 1.54, y + s * 1.54, 0.164, 0.045);
    }
    pin(0, y, 0.082, 0.41, 0.157, wet);
    pin(0, y, 0.17, 0.32, 0.096, band);
    pin(0, y, 0.215, 0.225, 0.11, oak);
    pin(0, y, 0.272, 0.119, 0.062);
    for (let i = 0; i < 8; i++)
      pin(0.28 * Math.sin((i * Math.PI) / 4), y + 0.28 * Math.cos((i * Math.PI) / 4), 0.219, 0.035);
    v.light(-0.73, 2.8, 1.01, 16);
    v.finish();
  }
  // Set the lifting gear on the short span. Keep the key's shaft free
  // between the beams. The wrecked gallery has lost half of its decking.
  let bay = 0;
  for (const item of pickups) {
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
        timber(end * (half - 0.82), top - 0.37, z, 0.221, 1.68, 0.24, wet, -end * 1.06);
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
        timber(x, 3.4, 0, 0.24, 0.43, 4.25, wet);
        for (let i = -4; i <= 4; i++) {
          if (form === 3 && i % 3) continue;
          timber(x, 3.1, i * 0.414, 1.12, 0.196, 0.138, oak, 0.21 * Math.sin(i));
        }
      }
    }
    v.light(form % 2 ? 1.87 : -1.68, 2.97, form === 0 ? 2.87 : 1.74, 10);
    v.finish();
  }
  // Flood-borne roots catch at the old water line behind the salvage.
  // The piles and cleats sit in the masonry, outside the walking envelope.
  v.walls((entry, phase) => {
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
  stud.dispose();
}
