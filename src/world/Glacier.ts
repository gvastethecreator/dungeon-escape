import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { frozenMasonry, ridge } from "./FrozenMasonry";
import type { ColdVault } from "./ColdVault";

// Rough facets share a buried root, then split along the line of the ice.
// Keep the long edges hard so each face reflects a different part of the room.
function splinter(seed: number, broken = false) {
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
      const r =
        (broken ? Math.max(radius, 0.48 + 0.19 * Math.cos(seed + a * 3)) : radius) *
        (0.91 + 0.18 * Math.sin(18 * a + level * 4));
      ring.push(
        new THREE.Vector3(
          Math.sin(a) * r + level * level * 0.39 * Math.sin(seed),
          level * (broken ? 0.83 + 0.17 * Math.sin(a + seed) : 1) +
            radius * level * 0.17 * Math.cos(3 * a),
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
  if (broken) {
    const ring = rings.at(-1)!;
    for (let i = 0; i < sides; i++) {
      for (const v of [ring[i]!, ring[(i + 1) % sides]!, new THREE.Vector3(0, 0.85, 0)]) {
        xyz.push(v.x, v.y, v.z);
        uv.push(0.5 + 0.71 * v.x, 0.93 + 0.48 * v.z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

type Pickup = { available: boolean; object: THREE.Object3D };

export function* glacier(
  v: ColdVault,
  pickups: readonly Pickup[],
  threshold?: { x: number; z: number; yaw: number },
) {
  // Keep a dark core behind a silver edge. Shade the facets in world
  // space once so a turn of the wrist still reveals the normal map.
  v.finishSurface = (g, start, end) => {
    const color = g.getAttribute("color"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    for (let i = start; i < end; i++) {
      if (uv.getY(i) < 0) {
        const gain = 1.68 + Math.max(0, n.getY(i)) * 2.4;
        uv.setY(i, uv.getY(i) + 2);
        color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain);
        continue;
      }
      const edge = Math.max(0, n.getX(i) * 0.81 + n.getZ(i) * 0.56);
      const depth = uv.getY(i) / 1.3;
      const rim = (0.37 + 19 * edge ** 4 + 10 * depth ** 3) * (i % 3 === 0 ? 0.82 : 1);
      const shear = 0.22 + Math.abs(n.getZ(i) - 0.42 * n.getX(i));
      color.setXYZ(i, rim * 0.98, rim * 1.93 + shear, rim * 2.27 + shear * 1.28);
    }
  };
  yield* frozenMasonry(v);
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
  // Place the distant bounce just beyond each jamb, ahead of the local
  // spill. It shares the existing light pool and fades on approach.
  for (const door of v.dungeon.topology?.doorways ?? []) {
    const { outside, outDx, outDy } = door;
    const p = gridToWorld(v.dungeon, outside, v.tile);
    v.life.rim(p.x, p.z, Math.atan2(outDx, outDy));
  }
  yield* v.mouths((entry, phase, half) => {
    const side = Math.sin(phase) > 0 ? 1 : -1;
    const count = (entry ? 12 : 6) + Math.ceil(half * 4);
    for (let i = 0; i < count; i++) {
      const u = (2 * i) / (count - 1) - 1,
        a = phase + i * 2.4;
      const big = i % 3 === 0;
      const length =
        0.1 + 0.52 * u * u + (0.5 + 0.5 * Math.sin(a)) * (big ? 0.82 : 0.38) + 0.22 * side * u;
      const w = (big ? 0.2 : 0.092) + 0.07 * Math.cos(a) ** 2;
      const x = u * (half + 0.14);
      tooth(i, x, 0.07 + 0.18 * Math.sin(a * 3), w, length, -0.17 * u);
      if (big) tooth(i + 2, x + 0.17, 0.13, w * 0.36, length * 0.81, 0.07);
    }
    for (const sign of [-1, 1]) {
      if (!v.hasWall(sign * (half + 0.62))) continue;
      for (let i = 0; i < 6; i++) {
        const h = 0.39 + Math.sin(i * 2.19 + phase) ** 2 * 1.95;
        const x = sign * (half + 0.31 + i * 0.19);
        v.piece(ice[i % 5]!, 0xcdedff, x, -0.017, 0.024, 0.19, h, 0.126, 0.14 * sign);
        v.piece(
          ice[(i + 2) % 5]!,
          0xcdedff,
          x,
          v.height + 0.03,
          0.014,
          0.27,
          3.06 - h * 0.37,
          0.147,
          Math.PI + 0.12 * sign,
        );
      }
    }
    // Offset the pool to one spring point, away from the travel line.
    v.light(-side * (half - 0.29), 2.66, entry ? 2.77 : 0.52, entry ? 5 : 14);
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
        0.15 + 0.13 * u,
        h,
        (0.18 - u * 0.32) * Math.sin(j + i),
      );
      if (j > 4) {
        tooth(j, x + 0.19, extent * (0.49 + 0.51 * u), 0.055, h * 0.89, -0.04);
        tooth(2 * i + j, x + 0.32, extent * u, 0.104, h * 0.76, 0.16);
        tooth(i + j, x - 0.27, extent * u + 0.14, 0.075, h * 0.83, -0.06);
      }
    }
  }
  v.finish();
  // A fractured fan grows through the rockfall at the threshold.
  if (threshold) {
    v.at(threshold.x, threshold.z, threshold.yaw);
    const crust = ridge(4, 17);
    const slabs = [splinter(0.8, true), splinter(3.7, true), splinter(5.3, true)];
    for (const [i, x, z, w, h, lean] of [
      [0, -0.38, -0.06, 0.52, 1.19, 0.41],
      [1, 0.22, -0.22, 0.42, 1.03, -0.44],
      [2, 0.54, 0.21, 0.31, 0.62, 0.09],
      [0, -0.1, 0.41, 0.34, 0.55, 0.52],
    ] as const)
      v.piece(slabs[i]!, 0xa6dbed, x, -0.08, z, w, h, w * 0.68, lean, i * 0.74);
    for (let i = 0; i < 18; i++) {
      const a = i * 2.39,
        c = Math.cos(a),
        s = Math.sin(a),
        r = 0.78 + 0.26 * Math.cos(i * 4);
      v.piece(crust, 0x87b7d4, c * 0.63, 0.013, s * 0.56, 0.87, 0.35 + 0.46 * c * c, 0.62, 0.05, a);
      v.piece(
        slabs[i % 3]!,
        0x83bced,
        r * c,
        -0.026,
        r * s,
        0.18,
        0.13 + 0.24 * s * s,
        0.14,
        0.64 * c,
        a,
      );
      if (i % 3 === 0)
        v.piece(crust, 0x6596b0, 0.96 * c, -0.018, 0.96 * s, 1.22, 0.067, 0.047, 0, -a);
    }
    v.light(0.37, 1.35, 0.92, 3.8);
    crust.dispose();
    for (const part of slabs) part.dispose();
    v.finish();
  }
  // The four keys hang under different breaks. Keep a clear central shaft
  // all the way down to the pedestal, including from side approaches.
  let bay = 0;
  for (const item of pickups) {
    yield;
    if (!item.available || !("kind" in item) || item.kind !== "key") continue;
    const { x, z } = item.object.position;
    const form = bay++ % 4;
    v.at(x, z, form * 0.73);
    for (let i = 0; i < 40; i++) {
      const t = i * 2.4,
        f = i / 39;
      let u: number, w: number;
      switch (form) {
        case 0: // A split ridge, deeper on one side.
          u = (i % 2 ? 1 : -1) * (1.27 + 0.41 * Math.sin(t));
          w = (f - 0.5) * 6.4;
          break;
        case 1: // A loose spiral, the tail breaking towards a column.
          u = (1.1 + f * 2.25) * Math.sin(f * 7);
          w = (1.1 + f * 2.25) * Math.cos(f * 7);
          break;
        case 2: // A crown around a round skylight.
          u = 2.66 * Math.sin(f * Math.PI * 2);
          w = 2.66 * Math.cos(f * Math.PI * 2);
          break;
        default: // Three separate fans.
          u = 2.28 * Math.cos((i * 2 * Math.PI) / 3) + 0.76 * Math.sin(t);
          w = 2.28 * Math.sin((i * 2 * Math.PI) / 3) + 0.68 * Math.cos(t);
      }
      const h = 0.45 + (i % 4 === 0 ? 1.19 : 0.56) + 0.25 * Math.sin(t);
      tooth(i, u, w, 0.21 + 0.22 * Math.cos(t) ** 2, h, -0.1 * u);
      tooth(i + 2, u + 0.27, w + 0.13, 0.095, h * 0.73, 0.13);
    }
    // Short shards broken off below each overhang, in a single drift.
    for (let i = 0; i < 10; i++) {
      const a = i * 2.39 + form,
        r = 0.062 + 0.084 * Math.cos(a) ** 2;
      v.piece(
        ice[i % 5]!,
        0x92c6dc,
        (form % 2 ? 1 : -1) * (1.32 + 0.3 * Math.cos(a)),
        -0.06,
        0.69 * Math.sin(a),
        r,
        0.15 + 0.22 * Math.sin(a * 2) ** 2,
        r,
        0.78 * Math.cos(a),
        a,
      );
    }
    v.light(form === 0 ? -1.32 : 2, 2.62, form === 1 ? 1.15 : 0, 10);
    v.finish();
  }
  // Bridge the isolated props to the masonry. Relief stays inside the
  // player's wall clearance. Leave slivers of dark stone between tongues.
  yield* v.walls((entry, phase) => {
    for (let i = 0; i < 13; i++) {
      const t = i / 12,
        x = t * 1.96 - 0.98,
        a = phase + i * 2.41;
      const depth = 0.129 + 0.088 * Math.cos(a);
      const h = 0.55 + 2.72 * (1 - t) ** 2 + 0.44 * Math.cos(3 * a);
      v.piece(ice[i % 5]!, 0x91daff, x, -0.035, 0, 0.18, h, depth, 0.056);
      v.piece(
        ice[(i + 3) % 5]!,
        0xc8f7ff,
        x,
        v.height + 0.035,
        0.016,
        0.156 + 0.046 * Math.sin(2 * a),
        1.12 + t * t * 2.4 + 0.46 * Math.sin(a),
        depth,
        Math.PI + 0.05,
      );
    }
    if (entry) v.light(0.55, 0.71, 2.21, 10);
  });
  for (const g of ice) g.dispose();
}
