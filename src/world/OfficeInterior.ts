import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { crossing, HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";
import type { ScenePlace } from "./ScenePlaces";
import { isProtectedTraversalCell } from "./PropPlacement";
import { FloorOccupancyBit as Bit } from "./FloorOccupancyGrid";
import { looseForms } from "./OfficeWear";
import { damagedReturn, serviceLight, tornSeam } from "./OfficeFinish";
import type { BlindLight } from "./OfficeLight";
import { SceneGeometry } from "./SceneGeometry";

const enamel = 0xe2d2a7,
  trim = 0x736048;

// An idle extractor on the inside of the partition. The backlight
// catches the bent blades through a wire guard, even without a torch.
function extractor(bay: HallBay, side: number) {
  const x = side * 0.462,
    y = 1.85;
  const dark = 0x503c2c;
  for (const r of [0.197, 0.346, 0.415])
    bay.geometry(
      new THREE.TorusGeometry(r, r > 0.4 ? 0.033 : 0.008, 5, 24),
      r > 0.4 ? enamel : trim,
      x,
      y,
      0.262,
    );
  bay.geometry(
    new THREE.CylinderGeometry(0.091, 0.086, 0.118, 12),
    trim,
    x,
    y,
    0.226,
    0,
    Math.PI / 2,
  );
  for (let j = 0; j < 8; j++) {
    const angle = (j * Math.PI) / 4;
    bay.geometry(
      new THREE.BoxGeometry(0.014, 0.347, 0.016),
      dark,
      x - Math.sin(angle) * 0.245,
      y + Math.cos(angle) * 0.245,
      0.274,
      angle,
    );
    if (j % 2) {
      bay.rail(
        trim,
        x - Math.sin(angle) * 0.51,
        y + Math.cos(angle) * 0.51,
        0.198,
        0.05,
        0.242,
        0.066,
        angle,
      );
      const blade = new THREE.SphereGeometry(1, 10, 5).scale(0.093, 0.173, 0.017);
      blade.rotateY(0.28);
      bay.geometry(
        blade,
        enamel,
        x - Math.sin(angle) * 0.207,
        y + Math.cos(angle) * 0.207,
        0.198,
        angle - 0.41,
      );
    }
  }
}

// Shallow borrowed-light windows. The opaque backing stays just forward of
// the wallpaper. Missing and bent blinds expose the light from the next office.
function blind(
  bay: HallBay,
  glass: SceneGeometry,
  spill: BlindLight,
  floor: Floor,
  index: number,
  corner = 0,
) {
  spill.project(bay, floor, corner);
  const split = index % 3;
  if (split !== 2) extractor(bay, split ? 1 : -1);
  for (const side of [-1, 1]) {
    bay.rail(trim, side * 0.994, 1.83, 0.025, 0.092, 1.71, 0.074);
    bay.rail(enamel, 0, 1.83 + side * 0.814, 0.031, 1.98, 0.106, 0.099);
    bay.rail(0x958670, side * 0.73, 1.84, 0.071, 0.013, 1.53, 0.012);
  }
  bay.rail(trim, 0, 1.83, 0.049, 0.045, 1.58, 0.024);
  bay.rail(trim, 0, 1.024, 0.06, 2.14, 0.044, 0.154);
  tornSeam(bay, 1.03, 0.25, floor.height - 0.03, index * 5);
  for (const side of [-1, 1]) bay.rail(0x9f8767, side * 0.969, 0.627, 0.022, 0.067, 0.726, 0.06);
  bay.rail(0xbba681, 0, 2.545, 0.07, 1.95, 0.116, 0.077);
  for (let i = 0; i < 16; i++) {
    if (i === 4 + split * 3) continue;
    const jam = i === 5 + split * 3 || i === 6 + split * 3;
    const roll = jam ? 0.036 * (split === 1 ? -1 : 1) : 0;
    bay.rail(
      i % 3 ? 0xbcb093 : enamel,
      0,
      2.452 - i * 0.088,
      0.093,
      1.92,
      0.016,
      0.099,
      roll,
      jam ? 0.19 : 0.71,
    );
  }
  for (const side of [-1, 1]) {
    bay.rail(0x614025, side * 0.85, 1.52, 0.137, 0.014, 2.04, 0.014);
    bay.geometry(new THREE.CylinderGeometry(0.019, 0.032, 0.1, 6), trim, side * 0.85, 0.5, 0.137);
  }
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 0.478 : -0.478;
    bay.geometry(
      new THREE.PlaneGeometry(0.95, 0.76),
      i === split ? 0xc48948 : i > 1 ? 0xeeb04f : 0xffdb87,
      x,
      i > 1 ? 1.45 : 2.21,
      0.031,
      0,
      0,
      0,
      glass,
    );
  }
  glass.endCell(bay.x, bay.z);
}

function noticeboard(bay: HallBay, floor: Floor, variant: number) {
  const y = 2.25;
  bay.rail(0xb67d4e, 0, y, 0, 1.93, 1.19, 0.076);
  for (const side of [-1, 1]) {
    bay.rail(0x684629, side * 0.95, y, 0.038, 0.046, 1.22, 0.045);
    bay.rail(0x805638, 0, y + 0.59 * side, 0.038, 1.95, 0.044, 0.043);
  }
  for (let i = 0; i < 7; i++) {
    const roll = 0.16 * Math.sin(4 * i + variant);
    const x = -0.714 + (i % 4) * 0.47 + (i > 3 ? 0.09 : 0),
      h = y + (i > 3 ? -0.23 : 0.26) + 0.063 * Math.sin(i * 7.2);
    bay.rail(0x4c321e, x + 0.014, h - 0.021, 0.042, 0.313, 0.37, 0.006, roll);
    const note = new THREE.PlaneGeometry(0.313, 0.37, 9, 4);
    const edge = note.getAttribute("position");
    for (let j = 40; j < edge.count; j++) {
      edge.setY(j, edge.getY(j) + 0.017 * Math.sin(j * 7.4 + variant + i));
      edge.setZ(j, 0.016 + 0.012 * Math.cos(j + i));
    }
    note.computeVertexNormals();
    bay.geometry(note, i % 3 === 0 ? 0xe8ad69 : 0xfff2d8, x, h, 0.05, roll);
    for (let j = 0; j < 4; j++) {
      const offset = 0.101 - j * 0.041;
      bay.geometry(
        new THREE.BoxGeometry(j === 3 ? 0.139 : 0.231, j ? 0.009 : 0.027, 0.002),
        j ? 0x947961 : 0x602614,
        x - offset * Math.sin(roll),
        h + offset * Math.cos(roll),
        0.054,
        roll,
      );
    }
    bay.geometry(
      new THREE.SphereGeometry(0.018, 6, 4),
      i % 2 ? 0x983728 : 0xf3d681,
      x - 0.15 * Math.sin(roll),
      h + 0.15 * Math.cos(roll),
      0.05,
    );
  }
  bay.finish(floor.site);
  floor.rim(bay.x + 0.98 * Math.sin(bay.yaw), bay.z + 0.98 * Math.cos(bay.yaw), bay.yaw);
}

// A wall clock remains visible through the service posts even from the
// back of the desk. Static hands stop short of the next hour.
function timeClock(bay: HallBay, glass: SceneGeometry, y = 2.06) {
  bay.geometry(
    new THREE.CylinderGeometry(0.409, 0.398, 0.078, 32),
    trim,
    0,
    y,
    0.032,
    0,
    Math.PI / 2,
  );
  bay.geometry(new THREE.TorusGeometry(0.382, 0.035, 6, 32), enamel, 0, y, 0.074);
  bay.geometry(new THREE.CircleGeometry(0.365, 32), 0xd6a752, 0, y, 0.076, 0, 0, 0, glass);
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6;
    bay.rail(
      0x34231e,
      0.3 * Math.sin(a),
      y + 0.3 * Math.cos(a),
      0.081,
      j % 3 ? 0.013 : 0.031,
      j % 3 ? 0.048 : 0.083,
      0.009,
      -a,
    );
  }
  bay.rail(0x33241d, 0.091, y - 0.048, 0.093, 0.23, 0.028, 0.014, -0.49);
  bay.rail(0x292521, -0.064, y + 0.116, 0.102, 0.016, 0.296, 0.013, 0.51);
  bay.geometry(
    new THREE.CylinderGeometry(0.028, 0.028, 0.056, 12),
    0x993b2e,
    0,
    y,
    0.097,
    0,
    Math.PI / 2,
  );
  glass.endCell(bay.x, bay.z);
}

export function officeWall(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  glass: SceneGeometry,
  spill: BlindLight,
  place: ScenePlace,
  id: number,
) {
  const { x, z, yaw, kind } = place;
  const offset = kind === "arrival" ? 1.54 : 0.98;
  const bay = new HallBay(
    groups,
    props,
    x - offset * Math.sin(yaw),
    z - offset * Math.cos(yaw),
    yaw,
  );
  if (kind === "arrival") {
    spill.wash(bay, 2.3, floor.height, 2.18, 0.22);
    tornSeam(bay, 0.61, 0.62, 1.72, 3.4);
    tornSeam(bay, 0.67, 2.78, floor.height, 4.6);
  }
  if (kind === "arrival" || kind === "archive" || kind === "vigil") noticeboard(bay, floor, id);
  else if (kind === "barricade" || kind === "store" || kind === "workshop") {
    if (kind === "barricade" || id % 2 === 0) blind(bay, glass, spill, floor, id);
    else timeClock(bay, glass);
    bay.finish(floor.site);
    floor.rim(x, z, yaw);
  }
}

export function officeWindows(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  glass: SceneGeometry,
  spill: BlindLight,
) {
  const { dungeon: d, tile } = floor;
  const dx = Math.sign(d.exit.x - d.spawn.x),
    dz = Math.sign(d.exit.y - d.spawn.y);
  let count = 0;
  const hall = crossing(floor, groups, props, 5);
  if (hall) {
    const { bay, span } = hall;
    const h = floor.height;
    bay.rail(trim, 0, h - 0.22, 0, span + 0.08, 0.45, 0.58);
    bay.rail(enamel, 0, h - 0.44, 0, span, 0.062, 0.65);
    bay.rail(trim, 0, h - 0.915, -0.03, 0.154, 0.955, 0.093);
    timeClock(bay, glass, h - 1.24);
    for (const s of [-1, 1]) {
      bay.rail(enamel, s * (span * 0.5 - 0.046), h - 0.64, 0, 0.107, 0.39, 0.51);
      bay.rail(trim, s * (span * 0.5 - 0.047), h - 0.81, 0, 0.14, 0.07, 0.561);
    }
    bay.finish(floor.site);
  }
  // Borrow daylight from one side only, even in a narrow corridor.
  for (const side of [-1, 1]) {
    for (const step of [4, 3, 5]) {
      const sx = side * dz,
        sz = -side * dx;
      let x = d.spawn.x + dx * step,
        y = d.spawn.y + dz * step;
      if (!d.grid[y]?.[x]) continue;
      while (d.grid[y + sz]?.[x + sx]) {
        x += sx;
        y += sz;
      }
      if (Math.abs((x - d.spawn.x) * sx + (y - d.spawn.y) * sz) > 1) continue;
      const p = gridToWorld(d, { x, y }, tile);
      const yaw = Math.atan2(-sx, -sz);
      const bay = new HallBay(groups, props, p.x + sx * tile * 0.5, p.z + sz * tile * 0.5, yaw);
      // Turn the spill around the end of the partition. Require a solid
      // window cell and a free return before adding its torn outer face.
      if (d.grid[y + sz - dz]?.[x + sx - dx]) {
        const edge = new HallBay(
          groups,
          props,
          bay.x + (sx - dx) * tile * 0.5,
          bay.z + (sz - dz) * tile * 0.5,
          Math.atan2(-dx, -dz),
        );
        spill.wash(edge, tile, floor.height, 2.12, 0.12);
        damagedReturn(edge, floor, glass, side, step);
        edge.finish(floor.site);
      }
      blind(bay, glass, spill, floor, count++);
      bay.finish(floor.site);
      if (step === 4) floor.rim(p.x, p.z, yaw);
      if (count === 2) break;
    }
    if (count) break;
  }
}

// Borrow light at the blind end of a partition. Light the return wall
// and catch the envelopes on the carpet in the path of the slats.
export function* officeReturns(
  floor: Floor,
  groups: SceneGeometry,
  props: SceneGeometry,
  glass: SceneGeometry,
  spill: BlindLight,
) {
  const { dungeon, occupancy, tile } = floor;
  // Pick out the threshold of a dark office. The light is carried by
  // the suspended casing, above the head, never by the loot or floor.
  for (const room of dungeon.rooms) {
    if (room.role !== "room") continue;
    yield;
    const mouths = dungeon.topology?.doorways.filter(
      (m) => m.roomId === room.id && !occupancy.hasAny(m.cell.x, m.cell.y, Bit.CeilingDecoration),
    );
    // A blank wall at the end of a long office gets a single borrowed
    // window instead of a pendant facing a different corridor.
    if (room.height > room.width && mouths?.every((m) => m.outDy === 0)) {
      const y = room.center.y - Math.floor(room.height / 2);
      const x = [room.center.x - 1, room.center.x + 1].find(
        (i) =>
          dungeon.grid[y]?.[i] &&
          !dungeon.grid[y - 1]?.[i] &&
          !occupancy.hasAny(i, y, Bit.Solid | Bit.WallDecoration | Bit.Object | Bit.Objective),
      );
      if (x !== undefined) {
        const p = gridToWorld(dungeon, { x, y }, tile);
        const bay = new HallBay(groups, props, p.x, p.z - tile / 2, 0);
        blind(bay, glass, spill, floor, room.id);
        bay.finish(floor.site);
        continue;
      }
    }
    const exit = mouths?.find((m) => m.outDy < 0) ?? mouths?.[0];
    if (!exit) continue;
    const p = gridToWorld(dungeon, exit.cell, tile);
    const yaw = Math.atan2(-exit.outDx, -exit.outDy);
    if (
      floor.fires.some(({ root }) => Math.hypot(p.x - root.position.x, p.z - root.position.z) < 3.4)
    )
      continue;
    const shift = Math.sin(room.id * 3.62) * 0.58;
    const beam = new HallBay(
      groups,
      props,
      p.x + shift * Math.cos(yaw),
      p.z - shift * Math.sin(yaw),
      yaw + 0.28 * Math.sin(room.id * 4.78),
    );
    for (const s of [-1, 1])
      beam.rail(trim, s * 0.61, (floor.height + 2.69) / 2, 0, 0.032, floor.height - 2.69, 0.045);
    beam.rail(trim, 0, 2.64, -0.009, 1.71, 0.212, 0.137);
    serviceLight(beam, floor, glass, room.id);
    beam.finish(floor.site);
  }
  const blocked = Bit.Solid | Bit.Objective | Bit.Hazard | Bit.WallDecoration | Bit.Object;
  const candidates = [];
  const directions = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  let i = 0;
  for (const cell of floor.cells) {
    if (++i % 32 === 0) yield;
    if (occupancy.hasAny(cell.x, cell.y, blocked) || isProtectedTraversalCell(dungeon, cell))
      continue;
    const index = cell.y * dungeon.width + cell.x;
    if (dungeon.topology?.roomIds[index] === dungeon.exitRoomId) continue;
    for (const [dx, dz] of directions) {
      if (dungeon.grid[cell.y - dz]?.[cell.x - dx]) continue;
      const { x, z } = gridToWorld(dungeon, cell, tile);
      const bx = x - (dx * tile) / 2,
        bz = z - (dz * tile) / 2;
      let reach = 0;
      for (let j = 1; j <= 4 && dungeon.grid[cell.y + j * dz]?.[cell.x + j * dx]; j++) reach++;
      if (!reach) continue;
      for (const side of [-1, 1]) {
        const sx = dz * side,
          sz = -dx * side;
        // Include both the inside corner and the end of a projecting
        // partition. A return face needs a floor cell on its exposed side.
        const inside = !dungeon.grid[cell.y + sz]?.[cell.x + sx];
        if (
          !inside &&
          (!dungeon.grid[cell.y + sz - dz]?.[cell.x + sx - dx] ||
            occupancy.hasAny(cell.x + sx - dx, cell.y + sz - dz, blocked))
        )
          continue;
        const score = reach + Math.sin(x * 9 + z + side) - 0.17 * dungeon.distances[index]!;
        candidates.push({ x, z, dx, dz, sx, sz, bx, bz, side, inside, score, index });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  let count = 0;
  for (const { x, z, dx, dz, sx, sz, bx, bz, side, inside, index } of candidates) {
    if (spill.windows.some((w) => (w.x - bx) ** 2 + (w.z - bz) ** 2 < 5.2 ** 2)) continue;
    yield;
    const window = new HallBay(groups, props, bx, bz, Math.atan2(dx, dz));
    const sign = inside ? -1 : 1;
    const edge = new HallBay(
      groups,
      props,
      x + (sx * 0.5 - (inside ? 0 : dx)) * tile,
      z + (sz * 0.5 - (inside ? 0 : dz)) * tile,
      Math.atan2(sign * sx, sign * sz),
    );
    blind(window, glass, spill, floor, index, inside ? side : 0);
    window.finish(floor.site);
    yield;
    spill.wash(edge, tile, floor.height, 1.67, 0.48);
    tornSeam(edge, 0.58, 0.19, floor.height - 0.02, 0.38 * side);
    if (index % 3 === 1) timeClock(edge, glass, 2.39);
    edge.finish(floor.site);
    looseForms(groups, bx, bz, window.yaw, index, "archive");
    if (++count === 12) break;
  }
}
