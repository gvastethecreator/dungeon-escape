import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { ColdVault } from "./ColdVault";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

// Cut the blocks along the radii of a segmental arch. The neck stays
// above the tallest walking sprite even in the single-cell channels.
function voussoir(radius: number, rise: number, count: number, index: number) {
  const block = bevelBoxGeometry([1, 0.36, 0.5], 0.026);
  const p = block.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const a = Math.PI * ((index + 0.5 + p.getX(i) * 0.982) / count - 0.5);
    const h = p.getY(i);
    p.setXYZ(i, Math.sin(a) * (radius + h), Math.cos(a) * (rise + h), p.getZ(i));
  }
  block.computeVertexNormals();
  block.computeBoundingBox();
  return block;
}

export function* sunkenArches(v: ColdVault) {
  // Stone and timber used to share the same warm oak finish. Catch the
  // water on worn edges, fading to algae along the lowest course.
  v.finishSurface = (g, start, end) => {
    const color = g.getAttribute("color"),
      pos = g.getAttribute("position"),
      normal = g.getAttribute("normal");
    for (let i = start; i < end; i++) {
      const high = THREE.MathUtils.smoothstep(pos.getY(i), 0, 0.9);
      const ny = normal.getY(i);
      const bevel = 4 * ny * ny * (1 - ny * ny);
      const gain = 1.85 + 0.95 * high + 2.6 * bevel;
      color.setXYZ(
        i,
        color.getX(i) * gain * (0.36 + 0.47 * high),
        color.getY(i) * gain,
        color.getZ(i) * gain * (0.48 + 0.57 * high),
      );
    }
  };
  const { dungeon: g, tile } = v;
  const pieces = new Map<number, THREE.BufferGeometry>();
  const stone = bevelBoxGeometry([1, 1, 1], 0.066).translate(0, 0.5, 0);
  stone.computeBoundingBox();
  const placed = new Set<number>();
  for (const { cell, roomId, outDx: dx, outDy: dz } of g.topology?.doorways ?? []) {
    yield;
    // Follow the masonry from either end. Stop at a bend or open junction.
    const end = roomId === g.exitRoomId;
    const step = end ? 0 : 2;
    const x = cell.x + dx * step,
      y = cell.y + dz * step;
    if (!g.grid[y]?.[x] || !g.grid[y + dz]?.[x + dx] || !g.grid[y - dz]?.[x - dx]) continue;
    const run = (s: number) => {
      let n = 0;
      while (n < 3 && g.grid[y + s * (n + 1) * dx]?.[x - s * (n + 1) * dz]) n++;
      return n;
    };
    const a = run(-1),
      b = run(1);
    if (a >= 3 || b >= 3 || a + b > 2 || placed.has(y * g.width + x)) continue;
    const p = gridToWorld(g, { x, y }, tile);
    const shift = ((a - b) * tile) / 2;
    const span = ((1 + a + b) * tile) / 2;
    const radius = span - 0.04;
    const rise = Math.min(1.86, radius);
    const spring = 3.98 - rise;
    const count = 7 + 4 * (a + b);
    placed.add(y * g.width + x);
    // Keep the feet inside their own wall tile, near the lit face.
    const inset = (end ? 1 : -1) * (tile / 2 - 0.42);
    v.at(p.x + shift * dz + inset * dx, p.z - shift * dx + inset * dz, Math.atan2(-dx, -dz));
    for (const s of [-1, 1]) {
      const side = radius * s;
      v.piece(stone, 0x718864, side, 0, 0, 0.54, 0.58, 0.76);
      // A pair of high-water lines and a tilted deposit of rubble
      // on the upstream shoulder. Keep the centre of the channel clear.
      const wave = Math.sin(x * 1.93 + y + s);
      v.piece(stone, 0x526d53, side, 0.31 + wave * 0.05, 0, 0.557, 0.074, 0.778, 0.04 * wave);
      v.piece(stone, 0x91a273, side, 0.561, 0, 0.572, 0.046, 0.79);
      if ((x + y) % 2 === 0 ? s > 0 : s < 0) {
        v.piece("rocks", 0x7d977b, side, 0.001, 0.406, 0.78, 0.62, 0.94, 0, wave);
        for (let k = 0; k < 5; k++)
          v.piece(
            "chip",
            0x899c80,
            side - s * (0.16 + 0.15 * Math.cos(k * 3)),
            0.001,
            0.6 + 0.09 * k,
            1.37,
            1.21,
            1.69,
            0,
            k,
          );
        if (roomId === g.entranceRoomId || wave > 0.57)
          v.piece(
            "roots",
            0x93ba6a,
            side,
            spring - 0.23,
            0.26,
            0.65,
            0.44,
            1.12,
            0.12 * s,
            0,
            Math.PI / 2,
          );
      }
      for (let i = 0; i < 3; i++) {
        const h = (spring - 0.72) / 3;
        v.piece(stone, i === 1 ? 0x6c958f : 0x82aba7, side, 0.58 + i * h, 0, 0.38, h - 0.009, 0.51);
      }
      v.piece(stone, 0x97b9ac, side, spring - 0.14, 0, 0.52, 0.22, 0.69);
    }
    for (let i = 0; i < count; i++) {
      const key = count * 16 + i;
      let block = pieces.get(key);
      if (!block) {
        block = voussoir(radius, rise, count, i);
        pieces.set(key, block);
      }
      v.piece(
        block,
        i % 3 === 0 ? 0x7596a8 : 0x84b7cb,
        0,
        spring,
        0,
        1,
        1,
        i === (count - 1) / 2 ? 1.18 : 1,
      );
    }
    if (end) {
      // The open side of the gate throws light back through the throat.
      // Rim sources stay visible beyond the range of the near drips.
      v.life.rim(p.x + dx * (tile + inset), p.z + dz * (tile + inset), Math.atan2(dx, dz));
    } else if (roomId === g.entranceRoomId) {
      // Throw the reflected light across the approach, low enough for
      // spiders and other short creatures to read against the dark channel.
      v.light(-Math.min(1.17, radius * 0.63), 1.16, 2.85 + inset, 18);
    }
    v.finish();
  }
  for (const block of pieces.values()) block.dispose();
  stone.dispose();
}
