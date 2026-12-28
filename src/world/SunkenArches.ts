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
      for (let i = 0; i < 3; i++) {
        const h = (spring - 0.72) / 3;
        v.piece(stone, i === 1 ? 0x739fac : 0x8bc1d1, side, 0.58 + i * h, 0, 0.38, h, 0.51);
      }
      v.piece(stone, 0xacd7d4, side, spring - 0.14, 0, 0.52, 0.22, 0.69);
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
