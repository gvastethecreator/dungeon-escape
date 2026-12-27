import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { abandonedPlace } from "./AbandonedPlaces";
import type { FixedSceneEffectsFrame } from "./FixedSceneEffects";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell, keepsNeighboursJoined } from "./PropPlacement";
import { SceneGeometry, shape } from "./SceneGeometry";
import { scenePlaces } from "./ScenePlaces";
import { deposit } from "./SurfaceWear";

interface Floor {
  dungeon: DungeonData;
  mood: DungeonMoodId;
  tile: number;
  cells: readonly GridCell[];
  occupancy: FloorOccupancyGrid;
  pickups: readonly { available: boolean; object: THREE.Object3D }[];
  fires: readonly { root: THREE.Object3D }[];
  grain: THREE.Material;
  atlas?: THREE.Material;
  contact: THREE.Texture;
  add: (mesh: THREE.Mesh) => void;
  solid: (bounds: THREE.Box3, cell: GridCell) => void;
}

type Stone = { x: number; z: number; index: number; dx: number; dz: number; age: number };

export class FloorScenes {
  private readonly nearby: { mesh: THREE.InstancedMesh; all: Float32Array }[] = [];
  private readonly places: THREE.Mesh[] = [];
  private lastX = Infinity;
  private lastZ = Infinity;

  // Compact the expensive heaps only after a few metres of travel. Keep
  // the original bounds, since the active slice always fits inside them.
  track(mesh: THREE.Mesh) {
    if (mesh instanceof THREE.InstancedMesh) {
      mesh.computeBoundingSphere();
      this.nearby.push({
        mesh,
        all: mesh.instanceMatrix.array.slice(0, mesh.count * 16) as Float32Array,
      });
    } else this.places.push(mesh);
  }
  private around(x: number, z: number) {
    if ((x - this.lastX) ** 2 + (z - this.lastZ) ** 2 < 9) return;
    this.lastX = x;
    this.lastZ = z;
    for (const mesh of this.places)
      mesh.visible = (mesh.position.x - x) ** 2 + (mesh.position.z - z) ** 2 < 26 ** 2;
    for (const { mesh, all } of this.nearby) {
      mesh.count = 0;
      for (let i = 0; i < all.length; i += 16) {
        if ((all[i + 12]! - x) ** 2 + (all[i + 14]! - z) ** 2 < 17 ** 2) {
          this.transform.fromArray(all, i);
          mesh.setMatrixAt(mesh.count++, this.transform);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private readonly moving = new Set<Stone>();
  private readonly transform = new THREE.Matrix4();
  private readonly spin = new THREE.Matrix4();
  private readonly rest = new THREE.Matrix4();
  private readonly at = new Map<number, Stone>();
  private readonly mesh: THREE.InstancedMesh;
  private readonly poses: THREE.Matrix4[] = [];
  constructor(
    private readonly dungeon: DungeonData,
    private readonly tile: number,
    material: THREE.Material,
    count: number,
  ) {
    const g = new SceneGeometry();
    g.piece(shape.chip, 0xb9ab91, 0, 0, 0, 0.131, 0.075, 0.096);
    this.mesh = new THREE.InstancedMesh(g.build(), material, count);
    this.mesh.name = "Loose chips";
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  add(cell: GridCell, x: number, z: number, yaw: number) {
    const index = this.mesh.count++;
    this.at.set(cell.x + cell.y * this.dungeon.width, { x, z, index, dx: 0, dz: 0, age: 0 });
    this.poses.push(this.rest.makeRotationY(yaw).setPosition(x, 0.009, z).clone());
    this.mesh.setMatrixAt(index, this.rest);
  }
  attach(floor: Floor) {
    if (this.mesh.count) floor.add(this.mesh);
  }
  // A toe or paw only tests the chip in its own cell.
  private kick(p: THREE.Vector3Like) {
    const { width, height } = this.dungeon;
    const s = this.at.get(
      Math.floor(p.x / this.tile + width / 2) + width * Math.floor(p.z / this.tile + height / 2),
    );
    if (!s || this.moving.has(s)) return;
    const dx = s.x - p.x,
      dz = s.z - p.z;
    if (dx * dx + dz * dz > 0.175) return;
    const scale = 0.263 / Math.max(0.05, Math.hypot(dx, dz));
    s.dx = dx * scale;
    s.dz = dz * scale;
    s.age = 0;
    this.moving.add(s);
  }
  update(frame: FixedSceneEffectsFrame) {
    const eye = frame.viewerPosition!;
    this.around(eye.x, eye.z);
    if (!frame.reducedMotion) {
      if (!frame.airborne) this.kick(eye);
      for (const actor of frame.actors ?? []) {
        if (
          !actor.defeated &&
          actor.phaseVisibility > 0 &&
          actor.position.y < 1.1 &&
          (actor.position.x - eye.x) ** 2 + (actor.position.z - eye.z) ** 2 < 100
        )
          this.kick(actor.position);
      }
    }
    if (!this.moving.size) return;
    for (const s of this.moving) {
      s.age += frame.delta;
      const t = frame.reducedMotion ? 1 : Math.min(1, s.age * 3.4),
        d = t * (2 - t);
      const pose = this.transform
        .copy(this.poses[s.index]!)
        .multiply(this.spin.makeRotationY(2 * d));
      pose.setPosition(s.x + s.dx * d, 0.009 + 0.33 * t * (1 - t), s.z + s.dz * d);
      this.mesh.setMatrixAt(s.index, pose);
      if (t === 1) {
        this.moving.delete(s);
        this.poses[s.index]!.copy(pose);
        s.x += s.dx;
        s.z += s.dz;
        const cell = worldToGrid(this.dungeon, s, this.tile);
        const center = gridToWorld(this.dungeon, cell, this.tile);
        if (Math.max(Math.abs(center.x - s.x), Math.abs(center.z - s.z)) > this.tile * 0.33)
          this.at.delete(cell.x + cell.y * this.dungeon.width);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function litter(mood: DungeonMoodId) {
  const g = new SceneGeometry(),
    rng = createSeededRandom("litter:" + mood);
  const put = g.piece.bind(g);
  const tint = deposit[mood];
  for (let i = 0; i < 13; i++) {
    const x = rng.next() * 0.84 - 0.42,
      z = rng.next() * 0.4 - 0.2,
      s = rng.next() * 0.133 + 0.046,
      yaw = rng.next() * 6.28;
    if (mood === "backrooms")
      put(shape.box, i % 3 ? 0xd3ceae : 0xa59464, x, 0.006 + i * 0.003, z, s, 0.003, s * 1.32, yaw);
    else if (mood === "iron" && i < 4)
      put(shape.post, 0xcca282, x, 0.001, z, 0.026, s, 0.025, yaw, 1.56);
    else if ((mood === "verdant" || mood === "fungal") && i < 7)
      put(shape.chip, i % 2 ? 0xb09a43 : 0x6b8844, x, 0.009, z, s, 0.023, s * 0.46, yaw);
    else if (mood === "grim" && i < 3)
      put(shape.post, 0xe3d7b9, x, 0.009, z, 0.038, s * 1.54, 0.044, yaw, 1.55);
    else if (mood === "ancient" && i < 5)
      put(shape.box, i % 2 ? 0xc69a56 : 0x88623d, x, 0.011, z, s * 1.67, 0.014, 0.023, yaw);
    else
      put(
        shape.chip,
        i % 2 ? tint : mood === "frost" ? 0xf3ffff : 0xbca993,
        x,
        0.004,
        z,
        s,
        s * (mood === "obsidian" ? 0.95 : 0.54),
        s * 0.79,
        yaw,
        0.1,
      );
  }
  if (mood === "ancient") put(shape.post, 0x8a734f, 0.26, 0.005, -0.135, 0.063, 0.012, 0.063);
  if (mood === "sunken") put(shape.bowl, 0xe4d2aa, -0.11, 0.001, 0.13, 0.126, 0.08, 0.119);
  return g.build();
}

// A broken lip in the masonry catches local deposits. The central path
// stays bare. These larger clumps only go at a corner or under a fixture.
function fall(mood: DungeonMoodId) {
  const g = new SceneGeometry(),
    put = g.piece.bind(g);
  const { box, post, chip, cap, hoop } = shape,
    tint = deposit[mood];
  if (mood === "backrooms") {
    put(box, 0xaba998, 0, 0, 0, 0.62, 0.046, 0.52, 0.17, 0.062);
    put(box, 0x937545, -0.13, 0.082, -0.12, 0.25, 0.038, 0.33, 0.32);
    put(box, 0xd4caae, -0.127, 0.12, -0.087, 0.213, 0.012, 0.3, 0.25);
  } else {
    put(chip, tint, -0.18, 0, 0, 0.59, 0.26, 0.41, 0.17, 0.11);
    put(chip, 0x97897c, 0.135, 0, -0.03, 0.32, 0.19, 0.39, 0.72);
    for (let i = 0; i < 5; i++) {
      const x = 0.12 * i - 0.24,
        z = -0.13 + 0.07 * Math.cos(i * 2.1);
      if (mood === "fungal") {
        const h = 0.23 + 0.073 * Math.sin(i * 2.1);
        put(post, 0xefdaaa, x, 0, z, 0.056, h, 0.061);
        put(cap, i % 2 ? 0xcd694f : 0xdeae82, x, h - 0.02, z, 0.156, 0.089, 0.176, i, 0.14);
      } else if (mood === "iron")
        put(hoop, tint, x, 0.013, z - 0.15, 0.157, 0.119, 0.106, 0, i % 2);
      else if (mood === "verdant" || mood === "sunken")
        put(post, tint, x, 0.008, z, 0.07, 0.61, 0.082, 0.43 * i, 1.4);
      else if (mood === "frost" || mood === "obsidian")
        put(
          chip,
          i % 2 ? tint : mood === "frost" ? 0xe8ffff : 0x503b6d,
          x,
          0,
          z,
          0.124,
          0.295,
          0.121,
          0.6,
          i * 0.15,
        );
      else put(chip, mood === "ancient" ? 0xae987a : 0x433631, x, 0.081, z, 0.18, 0.167, 0.13, i);
    }
  }
  return g.build();
}

export function dressFloor(floor: Floor) {
  const { dungeon, mood, tile, occupancy, cells } = floor;
  const rng = createSeededRandom(dungeon.seed + ":settled");
  const complete = mood === "ancient" || mood === "iron" || mood === "fungal";
  const places = scenePlaces(dungeon, tile);
  const effects = new FloorScenes(dungeon, tile, floor.grain, cells.length);
  const falls = new THREE.InstancedMesh(fall(mood), floor.grain, cells.length);
  falls.name = "Collapsed edges";
  falls.count = 0;
  const chips = new THREE.InstancedMesh(litter(mood), floor.grain, cells.length * 4);
  chips.name = "Wall falls and splinters";
  chips.count = 0;
  const marks = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial({
      map: floor.contact,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    cells.length * 5 + places.length * 6 + floor.fires.length,
  );
  marks.name = "Soot, drag marks and deposits";
  marks.renderOrder = -1;
  marks.count = 0;
  const stamp = new THREE.Object3D(),
    tint = new THREE.Color();
  function mark(x: number, z: number, w: number, d: number, yaw: number, color: number) {
    stamp.position.set(x, 0.008, z);
    stamp.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
    stamp.scale.set(w, d, 1);
    stamp.updateMatrix();
    marks.setColorAt(marks.count, tint.setHex(color));
    marks.setMatrixAt(marks.count++, stamp.matrix);
  }
  for (const fire of floor.fires) {
    const { x, z } = fire.root.position;
    mark(x, z, 1.93, 1.6, rng.next(), 0x0e0905);
  }
  const directions = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  for (const cell of cells) {
    const { x, y } = cell;
    const p = gridToWorld(dungeon, cell, tile);
    const mask = occupancy.getMask(x, y);
    if (mask & (Bit.Hazard | Bit.Objective)) continue;
    const prop = mask & (Bit.Solid | Bit.Object);
    let edges = 0,
      fallen = false;
    for (const [dx, dz] of directions) {
      const wall = !dungeon.grid[y + dz]?.[x + dx];
      if (!wall && (!prop || edges)) continue;
      const side = (rng.next() - 0.5) * tile * 0.52;
      const depth = (wall ? 0.406 : 0.273) * tile;
      const u = p.x + dx * depth + dz * side,
        v = p.z + dz * depth - dx * side;
      const a = Math.atan2(dx, dz);
      mark(u, v, 1.78 + rng.next(), 0.65 + rng.next() * 0.56, a, deposit[mood]);
      edges++;
      if (!fallen && (edges > 1 || prop || mask & Bit.WallDecoration) && rng.chance(0.46)) {
        stamp.position.set(u - dx * 0.137, 0.004, v - dz * 0.137);
        stamp.rotation.set(0, a + rng.next() * 0.46 - 0.23, 0);
        stamp.scale.set(0.82 + rng.next() * 0.5, 0.62 + rng.next() * 0.72, 0.95);
        stamp.updateMatrix();
        falls.setMatrixAt(falls.count++, stamp.matrix);
        fallen = true;
      }
      if (!rng.chance(prop || edges > 1 ? 0.86 : 0.46)) continue;
      const size = 0.52 + rng.next() * 0.79;
      stamp.position.set(u, 0.004, v);
      stamp.rotation.set(0, a + rng.next() * 0.48 - 0.24, 0);
      stamp.scale.set(size, 0.65 + rng.next() * 0.91, size);
      stamp.updateMatrix();
      chips.setMatrixAt(chips.count++, stamp.matrix);
    }
    if (mask & Bit.CeilingDecoration) mark(p.x, p.z, 1.23, 0.77, rng.next() * 5, 0x1b1814);
    if (!prop && edges && mood !== "backrooms" && rng.chance(0.56))
      effects.add(
        cell,
        p.x + (rng.next() - 0.5) * 1.3,
        p.z + (rng.next() - 0.5) * 1.3,
        rng.next() * 6,
      );
  }
  const looseLoot = new Set<number>();
  for (const pickup of floor.pickups) {
    if (!pickup.available) continue;
    const { x, y } = worldToGrid(dungeon, pickup.object.position, tile);
    looseLoot.add(y * dungeon.width + x);
  }
  for (const planned of places) {
    let place = planned;
    if (!complete && place.kind !== "camp") continue;
    let cell = worldToGrid(dungeon, place, tile);
    const room = dungeon.rooms.find(
      (r) => cell.x >= r.x && cell.y >= r.y && cell.x < r.x + r.width && cell.y < r.y + r.height,
    );
    const clear = (c: GridCell) =>
      !!dungeon.grid[c.y]?.[c.x] && !occupancy.hasAny(c.x, c.y, Bit.Solid | Bit.Hazard);
    // Chests, hazards and props are committed after the shared plan. Move
    // a displaced scene to the nearest free room edge, never the reward.
    if (!clear(cell) || looseLoot.has(cell.y * dungeon.width + cell.x)) {
      if (!room) continue;
      let best = Infinity;
      let seat: GridCell | undefined;
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) {
          if (
            x === room.center.x ||
            y === room.center.y ||
            !clear({ x, y }) ||
            looseLoot.has(y * dungeon.width + x) ||
            occupancy.hasAny(x, y, Bit.Object | Bit.Objective) ||
            isProtectedTraversalCell(dungeon, { x, y })
          )
            continue;
          const score = (x - cell.x) ** 2 + (y - cell.y) ** 2;
          if (score < best) {
            best = score;
            seat = { x, y };
          }
        }
      }
      if (!seat) continue;
      cell = seat;
      place = {
        kind: planned.kind,
        ...gridToWorld(dungeon, cell, tile),
        yaw: Math.atan2(room.center.x - cell.x, room.center.y - cell.y),
      };
    }
    const standing =
      place === planned &&
      !!room &&
      !occupancy.hasAny(cell.x, cell.y, Bit.Object | Bit.Objective) &&
      !isProtectedTraversalCell(dungeon, cell) &&
      keepsNeighboursJoined(room, cell, clear);
    const scene = abandonedPlace(place.kind, mood, rng, standing);
    // Run the long edge of the bedroll along the passage wall.
    const yaw =
      (place.kind === "camp"
        ? Math.atan2(dungeon.spawn.x - dungeon.exit.x, dungeon.spawn.y - dungeon.exit.y)
        : place.yaw) +
      (rng.next() - 0.5) * 0.32;
    const anchor = new THREE.Matrix4().makeRotationY(yaw).setPosition(place.x, 0.004, place.z);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = "Abandoned " + place.kind;
      if (material === floor.grain) mesh.userData.scenePlace = place;
      if (material === floor.grain && scene.wicks.length) mesh.userData.wicks = scene.wicks;
      if (material === floor.atlas) mesh.userData.warmupVariant = "salvaged-furniture";
      mesh.applyMatrix4(anchor);
      mesh.receiveShadow = true;
      effects.track(mesh);
      floor.add(mesh);
    };
    add(scene.geometry, floor.grain);
    if (scene.salvage.index!.count) add(scene.salvage, floor.atlas!);
    for (const bounds of scene.bounds) floor.solid(bounds.applyMatrix4(anchor), cell);
    mark(place.x, place.z, 2.56, 2.13, yaw, 0x100c0b);
    if (place.kind === "camp" && mood !== "backrooms") {
      // Dull cracks in the coals, no point lights or animated billboards.
      const coals = new SceneGeometry();
      for (let j = 0; j < 14; j++) {
        const a = j * 2.39,
          r = 0.046 + 0.141 * (j / 14);
        const red = j % 3 ? 0x8a210b : 0xe66521;
        coals.piece(
          shape.chip,
          mood === "fungal" ? 0x529678 : red,
          r * Math.sin(a),
          0.094 + rng.next() * 0.037,
          r * Math.cos(a),
          0.06,
          0.024,
          0.041,
          a,
        );
      }
      add(coals.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    }
    const drag = place.kind === "barricade" || place.kind === "store" || place.kind === "remains";
    if (!drag) {
      mark(place.x, place.z, 1.56, 1.44, yaw, 0x100b06);
      continue;
    }
    for (const offset of [-0.2, 0.16]) {
      mark(
        place.x + Math.sin(yaw) * 0.92 + offset * Math.cos(yaw),
        place.z + Math.cos(yaw) * 0.92 - offset * Math.sin(yaw),
        0.14 + rng.next() * 0.052,
        1.48 + rng.next() * 0.9,
        yaw + 0.067,
        0x251d16,
      );
    }
  }
  for (const mesh of [falls, chips]) {
    if (mesh.count) {
      effects.track(mesh);
      floor.add(mesh);
    }
  }
  if (marks.count) floor.add(marks);
  effects.attach(floor);
  return effects;
}
