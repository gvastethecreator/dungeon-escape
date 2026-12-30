import * as THREE from "three";
import type { DungeonData, GridCell } from "../dungeon/types";
import { biomeCampaignRank, biomeDifficultyRank } from "../systems/BiomeCampaign";
import type { BiomeId } from "../systems/BiomeIdentity";
import { bookshelfWood } from "./DungeonPropKit";
import type { DungeonMaterials } from "./MaterialLibrary";
import { getRoomPropScale } from "./RoomPropFactory";
import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld } from "../dungeon/gridCollision";
import type { CellOccupancyQuery } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell } from "./PropPlacement";
import {
  CARDINAL_NEIGHBORS,
  dungeonCeilingUvOffset,
  dungeonWallUvOffset,
  floorProjection,
  surfaceThemeForCell,
} from "./ResidentShell";
import type { RoomSurfaceSet, SurfaceTheme } from "./RoomSurfaceMaterials";
import { hasGridLineOfSight } from "./LightOcclusion";
import { livingEyes, part, type Socket } from "./LivingEye";

const breaks = [
  { face: "wall", name: "Rift", span: 1.66, depth: 0.14, eye: 0.42 },
  { face: "ceiling", name: "Burst", span: 1.14, depth: 0.22, eye: 0.42 },
  { face: "floor", name: "Slab", span: 1.08, depth: 0.036, eye: 0.38 },
] as const;
const population = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
// Local metres after the template's own scale. The front of a prop is +Z.
// These mounts are recessed into still furniture, never into a moving part.
const mounts: Record<string, readonly [number, number, number, number][]> = {
  bookshelf: [
    [-0.28, 1.52, -0.118, 0.36],
    [0.36, 1.52, -0.118, 0.35],
  ],
  "ossuary-cabinet": [
    [-0.201, 1.31, 0.287, 0.18],
    [0.201, 1.31, 0.287, 0.18],
  ],
};
interface Seat extends GridCell {
  dx: number;
  dy: number;
}

export function placeWatchers(
  d: DungeonData,
  biome: BiomeId,
  shrine: GridCell,
  gateYaw: number,
  dungeonMaterials: DungeonMaterials,
  floors: GridCell[],
  occupied: CellOccupancyQuery,
  materials: Record<SurfaceTheme, RoomSurfaceSet>,
  tile: number,
  height: number,
  legacyOrder = false,
) {
  const group = new THREE.Group();
  group.name = "Watching stone";
  const sockets: Socket[] = [];
  const seats: Seat[] = [];
  const woodRifts: THREE.Matrix4[] = [];
  const recessMatrices: THREE.Matrix4[] = [];
  const rank = legacyOrder ? biomeDifficultyRank(biome) : biomeCampaignRank(biome);
  const count = population[rank]!;
  const blocked = [d.exit];
  const viewpoints = rank < 3 ? floors.map((cell) => gridToWorld(d, cell, tile)) : [];
  // Exclude only viewpoints in front of a recessed eye. The back of a
  // cabinet or the masonry of the gate hides its occupant completely.
  function sightlines(cell: GridCell, yaw?: number) {
    const p = gridToWorld(d, cell, tile);
    const dx = Math.sin(yaw ?? 0),
      dz = Math.cos(yaw ?? 0);
    return viewpoints.filter(
      (from) =>
        (yaw === undefined || (from.x - p.x) * dx + (from.z - p.z) * dz > 0) &&
        hasGridLineOfSight(d, from, p, tile),
    );
  }
  const seen = new Set(sightlines(d.exit, gateYaw));
  function reserve(cell: GridCell, facing?: number) {
    if (blocked.some((c) => Math.hypot(c.x - cell.x, c.y - cell.y) < (rank < 3 ? 5 : 2)))
      return false;
    const visible = sightlines(cell, facing);
    if (visible.some((from) => seen.has(from))) return false;
    blocked.push(cell);
    for (const from of visible) seen.add(from);
    return true;
  }
  for (const cell of floors) {
    const { x, y } = cell;
    if (
      occupied.isOccupied(x, y) ||
      isProtectedTraversalCell(d, cell) ||
      Math.hypot(x - d.spawn.x, y - d.spawn.y) < 3
    )
      continue;
    for (const [dx, dy] of CARDINAL_NEIGHBORS) {
      if (d.grid[y + dy]?.[x + dx] !== WALL || occupied.isOccupied(x + dx, y + dy)) continue;
      seats.push({ x, y, dx, dy });
    }
  }
  let seed = d.seedHash;
  function roll(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  function shuffle<T>(items: T[]) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = roll(i + 1);
      [items[i], items[j]] = [items[j]!, items[i]!];
    }
  }
  const furniture = (d.decoration ?? []).filter(
    (c) => mounts[c.kind] && !isProtectedTraversalCell(d, c),
  );
  shuffle(furniture);
  const quota = rank < 2 ? 0 : Math.round(count / (rank < 6 ? 4 : 3));
  function nextSeed() {
    return d.seedHash + Math.imul(sockets.length + 1, 0x9e3779b1);
  }
  for (const prop of furniture) {
    if (sockets.length >= quota) break;
    if (!reserve(prop, prop.rot)) continue;
    const options = mounts[prop.kind]!;
    const [x, y, z, width] = options[roll(options.length)]!;
    const p = gridToWorld(d, prop, tile);
    const orientation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      prop.rot,
    );
    const scale = getRoomPropScale(prop);
    const position = new THREE.Vector3(x, y, z)
      .multiplyScalar(scale)
      .applyQuaternion(orientation)
      .add(new THREE.Vector3(p.x, 0, p.z));
    sockets.push({ position, orientation, width: width * scale, relief: 0.65, seed: nextSeed() });
    if (prop.kind === "bookshelf") {
      // The back planks end 38 mm behind the lids. Let the torn oak
      // overlap them, with a narrow strip of flesh visible in the split.
      const back = new THREE.Vector3(0, 0, -0.038 * scale)
        .applyQuaternion(orientation)
        .add(position);
      woodRifts.push(
        new THREE.Matrix4().compose(
          back,
          orientation,
          new THREE.Vector3(0.82, 0.93, 0.155).multiplyScalar(scale),
        ),
      );
      recessMatrices.push(
        new THREE.Matrix4().compose(
          back,
          orientation,
          new THREE.Vector3(0.8, 0.28, 0.062).multiplyScalar(scale),
        ),
      );
    }
  }
  shuffle(seats);
  if (rank === 0) {
    // A shrine is mandatory even when players take a different branch of the
    // circuit. Prefer its flank on the way out, clear of the arrival sightline.
    const from = gridToWorld(d, shrine, tile);
    const start = gridToWorld(d, d.spawn, tile);
    const score = (seat: Seat) => {
      const p = gridToWorld(d, seat, tile);
      return (
        Math.hypot(seat.x - shrine.x, seat.y - shrine.y) +
        (hasGridLineOfSight(d, from, p, tile) ? 0 : 30) +
        (hasGridLineOfSight(d, start, p, tile) ? 60 : 0)
      );
    };
    const scores = new Map(seats.map((seat) => [seat, score(seat)]));
    seats.sort((a, b) => scores.get(a)! - scores.get(b)!);
  }
  const paired = rank >= 7 && d.seedHash % 3 === 1;
  let stoneCount = 0;
  for (const seat of seats) {
    if (!reserve(seat)) continue;
    const i = stoneCount++;
    const { face, name, span, depth, eye } = breaks[i % 3]!;
    const { dx, dy } = seat;
    const wall = face === "wall";
    const above = face === "ceiling";
    const p = gridToWorld(d, seat, tile);
    const offset = wall ? tile / 2 : above ? 0 : (tile - span) / 2 - 0.07;
    const center = new THREE.Vector3(
      p.x + offset * dx,
      wall ? (i === 0 ? 1.62 : 0.63) : above ? height - 0.01 : 0,
      p.z + offset * dy,
    );
    const orientation = wall
      ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dx, -dy))
      : new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          above ? Math.PI / 2 : -Math.PI / 2,
        );
    const { geometry } = part(name);
    geometry.scale(span, span, depth);
    const uv = geometry.getAttribute("uv"),
      pos = geometry.getAttribute("position");
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j) + (wall ? 0 : dx * offset);
      const y = pos.getY(j) + (wall ? center.y : dy * offset * (above ? 1 : -1));
      uv.setXY(j, 0.5 + x / tile, (wall ? 0 : 0.5) + y / tile);
    }
    // Match the underlying tile, including its shear where the floor bends.
    const projection = wall
      ? dungeonWallUvOffset(seat, -dx, -dy)
      : above
        ? dungeonCeilingUvOffset(seat)
        : floorProjection(seat, biome);
    const [u, v] = projection;
    if (projection.length === 4) {
      geometry.setAttribute(
        "aFloorShear",
        new THREE.InstancedBufferAttribute(new Float32Array([projection[2], projection[3]]), 2),
      );
    }
    geometry.setAttribute(
      "aTileUvOffset",
      new THREE.InstancedBufferAttribute(new Float32Array([u, v]), 2),
    );
    const stone = new THREE.InstancedMesh(
      geometry,
      materials[surfaceThemeForCell(d, seat)][face],
      1,
    );
    stone.name = name;
    stone.setMatrixAt(
      0,
      new THREE.Matrix4().makeRotationFromQuaternion(orientation).setPosition(center),
    );
    stone.userData.floorSightInstances = true;
    group.add(stone);
    const twist = face === "floor" ? -0.67 : 0;
    const socketRotation = orientation
      .clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), twist));
    recessMatrices.push(
      new THREE.Matrix4().compose(
        center,
        socketRotation,
        new THREE.Vector3(
          span * (wall ? 1 : above ? 0.68 : 1.02),
          span * (wall ? 0.28 : above ? 0.65 : 0.52),
          depth * 0.45,
        ),
      ),
    );
    const position = center
      .clone()
      .add(
        new THREE.Vector3(0, 0, depth * (wall ? 0.45 : above ? 0.52 : 0.78)).applyQuaternion(
          orientation,
        ),
      );
    const pair = paired && i === 0;
    for (const side of pair ? [-1, 1] : [0]) {
      const offset = new THREE.Vector3(side * 0.177, 0, 0).applyQuaternion(socketRotation);
      sockets.push({
        position: offset.add(position),
        ...(pair ? { focus: position } : {}),
        orientation: socketRotation,
        width: pair ? 0.285 : eye,
        relief: wall ? 0.85 : above ? 0.95 : 0.16,
        seed: nextSeed(),
      });
    }
    if (sockets.length === count) break;
  }
  if (!sockets.length) return;
  if (woodRifts.length) {
    // Project the bookshelf grain across the Meshy fracture. All the
    // bookshelves on this floor share the same draw and backing batch.
    const { geometry } = part("Rift");
    const uv = geometry.getAttribute("uv"),
      pos = geometry.getAttribute("position");
    for (let j = 0; j < pos.count; j++)
      uv.setXY(j, 0.5 + pos.getX(j) * 3.8, 0.66 + pos.getY(j) * 0.44);
    const wood = new THREE.InstancedMesh(
      geometry,
      bookshelfWood(dungeonMaterials).recessedWoodMaterial,
      woodRifts.length,
    );
    wood.name = "Splintered oak";
    wood.userData.floorSightInstances = true;
    woodRifts.forEach((matrix, i) => wood.setMatrixAt(i, matrix));
    group.add(wood);
  }
  const eyes = livingEyes(sockets);
  for (const mesh of eyes.root.children) mesh.userData.floorSightInstances = true;
  // The masonry behind the opening would otherwise run straight across
  // the wound. A dark, flattened instance of the same globe fills its back.
  const { geometry: hollow } = part("Globe");
  // Sample the folds above the opening as the shadowed skin inside the fracture.
  const inner = hollow.getAttribute("uv");
  for (let j = 0; j < inner.count; j++) inner.setY(j, 0.12 + 0.27 * inner.getY(j));
  hollow.morphAttributes = {};
  const recesses = new THREE.InstancedMesh(
    hollow,
    new THREE.MeshLambertMaterial({ map: eyes.skin, color: 0x523134 }),
    recessMatrices.length,
  );
  recesses.name = "Recess shadows";
  recesses.userData.floorSightInstances = true;
  recessMatrices.forEach((matrix, i) => recesses.setMatrixAt(i, matrix));
  group.add(eyes.root, recesses);
  return { group, update: eyes.update, positions: sockets.map((s) => s.position) };
}
