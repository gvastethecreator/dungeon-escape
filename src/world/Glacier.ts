import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { ColdVault } from "./ColdVault";

// Rough facets share a buried root, then split along the line of the ice.
// Keep the long edges hard so each face reflects a different part of the room.
function splinter(seed: number) {
  const xyz: number[] = [],
    uv: number[] = [];
  const sides = 5,
    rings: THREE.Vector3[][] = [];
  for (const [level, radius] of [
    [0, 1],
    [0.19, 0.92],
    [0.69, 0.43],
    [0.95, 0.11],
    [1, 0.017],
  ] as const) {
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides + seed + 0.13 * level;
      const r = radius * (0.91 + 0.18 * Math.sin(18 * a + level * 4));
      ring.push(
        new THREE.Vector3(
          Math.sin(a) * r + level * level * 0.39 * Math.sin(seed),
          level + radius * level * 0.17 * Math.cos(3 * a),
          Math.cos(a) * r + level * 0.18 * Math.cos(seed),
        ),
      );
    }
    rings.push(ring);
  }
  for (let k = 1; k < rings.length; k++)
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const a = rings[k - 1]![i]!,
        b = rings[k - 1]![j]!,
        c = rings[k]![i]!,
        d = rings[k]![j]!;
      for (const v of [a, b, c, b, d, c]) {
        xyz.push(v.x, v.y, v.z);
        uv.push((i + (v === b || v === d ? 1 : 0)) * 0.21 + seed, v.y * 1.3);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

export function glacier(v: ColdVault) {
  const ice = Array.from({ length: 5 }, (_, i) => splinter(i * 1.26));
  const tooth = (i: number, x: number, z: number, r: number, h: number, lean: number) => {
    v.piece(
      ice[i % 5]!,
      i % 3 === 0 ? 0x9aeaff : 0xc4efff,
      x,
      v.height + 0.065,
      z,
      r,
      h,
      r * 0.87,
      Math.PI + lean,
      i * 0.42,
    );
  };
  v.mouths((entry, phase) => {
    const side = Math.sin(phase) > 0 ? 1 : -1;
    const count = entry ? 21 : 12;
    for (let i = 0; i < count; i++) {
      const u = (2 * i) / (count - 1) - 1,
        a = phase + i * 2.4;
      const big = i % 3 === 0;
      const length =
        0.33 + 0.47 * u * u + (0.5 + 0.5 * Math.sin(a)) * (big ? 0.82 : 0.38) + 0.22 * side * u;
      const w = (big ? 0.2 : 0.092) + 0.07 * Math.cos(a) ** 2;
      tooth(i, u * 1.54, 0.07 + 0.13 * Math.sin(a * 3), w, length, -0.17 * u);
    }
    // Offset the pool to one spring point, away from the travel line.
    v.light(-side * 0.82, 2.78, 0.52, entry ? 13 : 7.5);
  });
  // The first four-way crossing sits under a single shattered dome.
  // The tall outer breaks are visible from spawn, the inner teeth on return.
  const centre = gridToWorld(v.dungeon, v.dungeon.spawn, v.tile);
  const hall = v.dungeon.rooms.find((room) => room.id === v.dungeon.entranceRoomId)!;
  const reach = Math.min(5.25, Math.min(hall.width, hall.height) * v.tile * 0.39);
  for (let i = 0; i < 13; i++) {
    const angle = (i * Math.PI * 2) / 13;
    v.at(centre.x, centre.z, angle);
    const extent = reach * (0.91 + 0.087 * Math.cos(i * 4.12));
    for (let j = 0; j < 8; j++) {
      const u = j / 7;
      const h = 0.26 + 0.19 * Math.sin(i * 3 + j) + u * u * (1.18 + 0.48 * Math.cos(i * 2.41));
      const x = 0.22 * Math.sin(i + j * 0.72);
      tooth(
        i + j,
        x,
        extent * (0.49 + 0.51 * u),
        0.28 + 0.23 * u,
        h,
        (0.18 - u * 0.32) * Math.sin(j + i),
      );
      if (j > 4) tooth(2 * i + j, x + 0.6, extent * u, 0.14, h * 0.76, 0.16);
    }
  }
  v.finish();
  for (const g of ice) g.dispose();
}
