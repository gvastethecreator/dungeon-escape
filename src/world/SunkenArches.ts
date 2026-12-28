import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { ColdVault } from "./ColdVault";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

// Cut the blocks along the radii of a segmental arch. The neck stays
// above the tallest walking sprite even in the single-cell channels.
function voussoir(radius: number, count: number) {
  const block = bevelBoxGeometry([1, 0.36, 0.5], 0.026);
  const p = block.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const a = ((p.getX(i) * Math.PI) / count) * 0.982;
    const r = radius + p.getY(i);
    p.setXYZ(i, Math.sin(a) * r, Math.cos(a) * r - radius + 0.26, p.getZ(i));
  }
  block.computeVertexNormals();
  block.computeBoundingBox();
  return block;
}

export function sunkenArches(v: ColdVault) {
  const { dungeon: g, tile } = v;
  const pieces = new Map<number, THREE.BufferGeometry>();
  const stone = bevelBoxGeometry([1, 1, 1], 0.066).translate(0, 0.5, 0);
  stone.computeBoundingBox();
  const placed = new Set<number>();
  for (const { cell, roomId, outDx: dx, outDy: dz } of g.topology?.doorways ?? []) {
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
    let block = pieces.get(count);
    if (!block) {
      block = voussoir(radius, count);
      pieces.set(count, block);
    }
    placed.add(y * g.width + x);
    // Scale the upper curve about the spring line on broad openings.
    v.at(p.x + shift * dz, p.z - shift * dx, Math.atan2(-dx, -dz));
    for (const s of [-1, 1]) {
      const side = radius * s;
      v.piece(stone, 0x749e78, side, 0, 0, 0.54, 0.58, 0.76);
      for (let i = 0; i < 3; i++) {
        const h = (spring - 0.72) / 3;
        v.piece(stone, i === 1 ? 0x87b5bc : 0x96c4c8, side, 0.58 + i * h, 0, 0.38, h, 0.51);
      }
      v.piece(stone, 0xacd7d4, side, spring - 0.14, 0, 0.52, 0.22, 0.69);
    }
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * ((i + 0.5) / count - 0.5);
      const x = radius * Math.sin(angle),
        y = rise * Math.cos(angle);
      const roll = -Math.atan2(rise * Math.sin(angle), radius * Math.cos(angle));
      v.piece(
        block,
        i % 3 === 0 ? 0x91b9bc : 0xafdada,
        x + 0.26 * Math.sin(roll),
        spring + y - 0.26 * Math.cos(roll),
        0,
        Math.hypot(Math.cos(angle), (rise / radius) * Math.sin(angle)),
        1,
        i === (count - 1) / 2 ? 1.18 : 1,
        roll,
      );
    }
    v.finish();
  }
  for (const block of pieces.values()) block.dispose();
  stone.dispose();
}
