import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { FloorOccupancyBit as Bit, type CellOccupancyQuery } from "./FloorOccupancyGrid";
import { gateApproach } from "./GatePassage";
import type { ColdVault } from "./ColdVault";

// A broken ridge across a bed joint. Roll it down to form the toe of a
// drift, or invert it under the cornice. Both ends sink into the stone.
export function ridge(phase: number, steps: number) {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wave = Math.sin(i * 2.79 + phase + 0.75 * Math.sin(i * 1.34));
    const amount =
      Math.sin(t * Math.PI) ** 0.5 * (0.66 + 0.29 * Math.sin(t * 8 + phase) + 0.31 * wave);
    const x = t - 0.5;
    xyz.push(
      x,
      -0.14 - 0.88 * Math.max(0, -wave) ** 7,
      -0.014,
      x,
      0.13 * wave,
      amount,
      x,
      0.09 + amount * (0.22 + 0.81 * Math.max(0, wave) ** 4),
      -0.03,
    );
    uv.push(t, -1.1, t, -1.2, t, -1.43);
    if (i)
      for (let j = i * 3 - 3; j < i * 3 - 1; j++)
        indices.push(j, j + 3, j + 1, j + 1, j + 3, j + 4);
  }
  return shape(xyz, uv, indices);
}

function shape(xyz: number[], uv: number[], indices: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// Cut arrises around the stone and recess the bed joints. Opposite
// sides of a corner share one block, including the cap and footing.
function ashlar() {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const outline = [
    [-0.41, 0.5],
    [0.41, 0.5],
    [0.5, 0.41],
    [0.5, -0.41],
    [0.41, -0.5],
    [-0.41, -0.5],
    [-0.5, -0.41],
    [-0.5, 0.41],
  ] as const;
  for (const [h, r] of [
    [0, 0.93],
    [0.052, 1],
    [0.948, 1],
    [1, 0.93],
  ] as const) {
    const start = xyz.length / 3;
    for (const [x, z] of outline) {
      const i = xyz.length / 3,
        j = start + ((i + 1) % 8);
      xyz.push(x * r, h, z * r);
      uv.push(x + z, -1.12 - h * 0.73);
      if (start) indices.push(i - 8, j - 8, i, i, j - 8, j);
    }
  }
  for (let i = 1; i < 7; i++) indices.push(24, 24 + i, 25 + i, 0, i + 1, i);
  return shape(xyz, uv, indices);
}

// Negative V uses the repeating ice map on the masonry. Preserve the
// stone tints here instead of the clear crystal transmission gradient.
export function* frozenMasonry(v: ColdVault, occupied?: CellOccupancyQuery) {
  const { dungeon: d, tile, height } = v;
  const stone = ashlar();
  // Centres of the six exposed mortar lines in the Frost wall texture.
  const courses = [0.69, 1.34, 1.96, 2.59, 3.22, 3.88];
  // Most strips are only a few pixels tall. Save the denser edge for
  // snow that projects across the floor or hangs from the ceiling.
  const crust = [0, 2, 4].map((phase) => ridge(phase, 7));
  const drift = [0, 2, 4].map((phase) => ridge(phase, 13));
  function pier(x: number) {
    // Set the shaft into the wall. Even the projecting plinth stays
    // inside the collision margin along narrow passages.
    const block = (bottom: number, top: number, width: number, depth: number, color: number) => {
      v.piece(stone, color, x, bottom, -0.24, width, top - bottom, (depth + 0.24) * 2);
    };
    block(0, height, 0.62, 0.115, 0x23333d);
    block(0, 0.49, 0.9, 0.224, 0x587387);
    block(0.485, 0.56, 0.96, 0.24, 0xa2bfce);
    block(0.56, 0.82, 0.8, 0.19, 0x405569);
    block(0.82, 0.91, 0.85, 0.216, 0x9bb5ca);
    const span = (height - 1.27) / 5;
    for (let j = 0; j < 5; j++) {
      const y = 0.91 + j * span;
      block(y, y + span - 0.016, 0.74, 0.166, j % 2 ? 0x4b5960 : 0x566368);
    }
    // Project the corbels above head height only. Each terminates
    // in a crust that catches light even when the shaft is in shadow.
    block(height - 0.64, height - 0.36, 0.87, 0.48, 0x637f95);
    block(height - 0.36, height - 0.22, 1.12, 0.68, 0x94baca);
    block(height - 0.22, height, 1.28, 0.81, 0x516c82);
    v.piece(drift[2]!, 0xb5e2f4, x, height - 0.31, 0.63, 1.16, 0.24, 0.15, Math.PI);
    v.piece(crust[2]!, 0x88b3c3, x, 0.91 + span * 2, 0.148, 0.72, 0.065, 0.067);
    v.piece(crust[1]!, 0x96b9c9, x, height - 0.36, 0.18, 0.83, 0.096, 0.06, Math.PI);
    v.piece(crust[0]!, 0xeafaff, x, 0.56, 0.21, 0.95, 0.11, 0.072);
    v.piece(crust[2]!, 0xd9f6ff, x, 0.91, 0.168, 0.84, 0.086, 0.058);
    v.piece(drift[1]!, 0xd1ecff, x, 0.008, 0.195, 1.19, 0.22, 0.69);
  }
  // The gate stands free of the grid. Catch ice on the three
  // projecting bands of each jamb, outside the seal and clear opening.
  const gate = gridToWorld(d, d.exit, tile);
  v.at(gate.x, gate.z, gateApproach(d).yaw);
  for (const side of [-1, 1]) {
    const x = 1.53 * side;
    v.piece(drift[0]!, 0xbbdced, x, 0.007, 0.623, 1.02, 0.26, 0.53);
    for (const [i, y] of [0.54, 2.03, 3.65].entries())
      v.piece(crust[i]!, 0xa5cada, x, y, 0.61, 0.9, 0.093, 0.124);
  }
  v.finish();
  const faces = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  for (let y = 0; y < d.height; y++)
    for (let x = 0; x < d.width; x++) {
      if (!d.grid[y]?.[x]) continue;
      yield;
      for (const [dx, dz] of faces) {
        const bx = x - dx,
          by = y - dz;
        if (d.grid[by]?.[bx]) continue;
        const p = gridToWorld(d, { x, y }, tile);
        v.at(p.x - dx * tile * 0.5, p.z - dz * tile * 0.5, Math.atan2(dx, dz));
        const phase = x * 7 + y * 13;
        const right = d.grid[by - dx]?.[bx + dz],
          left = d.grid[by + dx]?.[bx - dz];
        // Only the clockwise face owns a shared corner. Keep opposite
        // ranks aligned on shorter runs between the openings as well.
        if (right && d.grid[y - dx]?.[x + dz]) {
          const foot = tile * 0.5 - 0.24;
          pier(foot);
          if (dx !== 0) {
            if (!v.life.corners.some(({ position: q }) => Math.hypot(p.x - q.x, p.z - q.z) < 2.1))
              v.light(foot - 0.27, 1.74, 1.52, 12);
            // A broken ledge driven up the jamb. The slumped end turns
            // into a low tongue of ice outside the run through the doorway.
            v.piece(stone, 0x7daaca, foot - 0.36, 0.13, 0.119, 1.31, 0.37, 0.41, 0.39);
            v.piece(stone, 0x6a87a6, foot - 0.39, 0.58, 0.104, 0.87, 0.46, 0.5, -0.33);
            v.piece(drift[0]!, 0xbbe2ff, foot - 0.28, 0.92, 0.145, 1.13, 0.41, 0.52, -0.27);
            for (let i = 0; i < 6; i++) {
              const t = i / 5;
              v.piece(
                drift[i % 3]!,
                0xa2cce4,
                foot - 0.9 * t,
                0.014,
                0.27,
                1.01,
                0.22 + (1 - t) * (2.29 + 0.31 * Math.sin(phase)),
                1.06 - 0.55 * t,
                -0.67 * t,
                0.24 * t,
              );
            }
          }
        }
        const wallDecor = !!occupied?.isOccupied(x, y, Bit.WallDecoration);
        if (
          !wallDecor &&
          !left &&
          !right &&
          d.grid[y - dx]?.[x + dz] &&
          d.grid[y + dx]?.[x - dz] &&
          ((dx ? y : x) % 2 === 0 || !d.grid[y - 2 * dx]?.[x + 2 * dz])
        )
          pier(0);
        // Short split trailing out of the drift. Keep it flush enough
        // to disappear under the foot of a chest or pedestal.
        if (phase % 3 === 0) {
          const angle = 1.23 + 0.43 * Math.cos(phase);
          v.piece(
            crust[1]!,
            0x7ba5b8,
            -0.83 * Math.cos(angle),
            -0.002,
            0.83 * Math.sin(angle),
            2.08,
            0.11,
            0.012,
            0,
            angle,
            -Math.PI / 2,
          );
        }
        v.piece(drift[phase % 3]!, 0xcdecff, 0, 0.005, 0, tile, 0.15, 0.64);
        v.piece(drift[(phase + 1) % 3]!, 0xb8dfff, 0, height - 0.02, 0, tile, 0.27, 0.18, Math.PI);

        for (let i = 0; i < courses.length; i++) {
          const a = phase + i * 2.39;
          if (Math.sin(a) < -0.42) continue;
          const courseY = courses[i]!;
          if (wallDecor && courseY >= 1.0 && courseY <= 3.0) continue;
          v.piece(
            crust[(phase + i) % 3]!,
            0xdaf8ff,
            0.2 * Math.cos(a),
            courseY,
            0,
            1.98,
            0.135,
            0.104,
          );
        }
        v.finish();
      }
    }
  for (const g of [...crust, ...drift, stone]) g.dispose();
}
