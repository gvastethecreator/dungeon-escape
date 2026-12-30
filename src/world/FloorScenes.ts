import { passageObjects } from "./PassageObjects";
import * as THREE from "three";
import { createSeededRandom } from "../core/random";
import { gridToWorld, worldToGrid, type WorldCollider } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { abandonedPlace, salvagePart } from "./AbandonedPlaces";
import type { FixedSceneEffectsFrame } from "./FixedSceneEffects";
import { FloorOccupancyBit as Bit, type FloorOccupancyGrid } from "./FloorOccupancyGrid";
import { isProtectedTraversalCell, keepsNeighboursJoined } from "./PropPlacement";
import { FloorLitter } from "./FloorLitter";
import { LivingGrowth } from "./LivingGrowth";
import { getReadableRootMaterial } from "./LocalModelMaterials";
import { SceneGeometry } from "./SceneGeometry";
import { scenePlaces, type ScenePlace } from "./ScenePlaces";
import { deposit } from "./SurfaceWear";
import { ashBank, ashGate } from "./AshBanks";
import { brokenBeam, gateCollapse, smokeStain } from "./AshDamage";

import type { DungeonMaterials } from "./MaterialLibrary";
import { RoomGroups } from "./RoomGroups";
import { ancientHall, campWall, campWicks, AncientFittings } from "./AncientHall";
import { burialShelf, grimChapel, ossuary } from "./GrimChapel";
import { HallBay } from "./HallBay";
import { officeBounce, officeEdges, officeCeiling } from "./OfficeFinish";
import { BlindLight } from "./OfficeLight";
import { officeReturns, officeWall, officeWindows } from "./OfficeInterior";
import { carpetWear, dampSkirting, looseForms } from "./OfficeWear";
import { dressBays } from "./WallBays";
import { CrystalFaces } from "./ObsidianVeins";
import { chippedFeet, ObsidianRelics } from "./ObsidianShards";
import { frostRime } from "./FrostDetail";
import { galleryRims } from "./ColdOpenings";
import { ColdVault } from "./ColdVault";
import { glacier } from "./Glacier";
import { sunkenArches } from "./SunkenArches";
import { sluices } from "./Sluices";
import type { RoomLife } from "./RoomLife";
import { stainTimber, washedEdge } from "./SunkenDetail";
import { strandDebris } from "./SunkenBanks";
import { torchlitRooms } from "./TorchlitRooms";
import { BurntHalls } from "./BurntHalls";
import { altarWrapParts } from "./InfernoRelief";
import { oakGrain } from "./OakFurniture";

export interface Floor {
  office?: RoomLife;
  officeTorches?: Generator<void>;
  bays?: { life: RoomLife; material: THREE.MeshStandardMaterial };
  materials: DungeonMaterials;
  height: number;
  furnishing: THREE.Material;
  carpentry: THREE.Material;
  hangings: import("./HangingMotion").HangingMotion;
  joinery?: THREE.Material;
  vault?: {
    material: THREE.Material;
    sluice?: { stone: THREE.Material; iron: THREE.Material };
    life: RoomLife;
  };
  cloth?: THREE.Material;
  dungeon: DungeonData;
  mood: DungeonMoodId;
  tile: number;
  cells: readonly GridCell[];
  occupancy: FloorOccupancyGrid;
  pickups: readonly { available: boolean; object: THREE.Object3D }[];
  life?: RoomLife;
  colliders: readonly WorldCollider[];
  chests: readonly { root: THREE.Object3D }[];
  fires: readonly { root: THREE.Object3D }[];
  salvage: THREE.Material;
  litter: THREE.Material;
  rim: (x: number, z: number, yaw: number) => void;
  site: (site: ScenePlace, object: THREE.Object3D) => void;
  contact: THREE.Texture;
  add: (mesh: THREE.Mesh) => void;
  solid: (bounds: THREE.Box3, cell: GridCell) => void;
}

type Stone = { x: number; z: number; index: number; dx: number; dz: number; age: number };

export class FloorScenes {
  growth?: LivingGrowth;
  heat?: BurntHalls["heat"];
  private readonly batches: { around: (x: number, z: number) => void }[] = [];
  private lastX = Infinity;
  private lastZ = Infinity;
  *batch(source: SceneGeometry, material: THREE.Material, name: string, floor: Floor) {
    if (source instanceof CrystalFaces) yield* source.wallFractures(floor);
    yield;
    const batch = yield* source.build(material, name);
    if (!batch) return;
    // Avoid a synchronous bounding-sphere scan on the first render. Use the
    // same float positions, box centre and maximum radius as BufferGeometry.
    const g = batch.mesh.geometry;
    const positions = g.getAttribute("position");
    const point = new THREE.Vector3();
    const center = source.extent.getCenter(new THREE.Vector3());
    let radiusSq = 0;
    // A crystal cut spans twelve consecutive vertices.
    const step = 12 * 1024;
    for (let start = 0; start < positions.count; start += step) {
      yield;
      const end = Math.min(start + step, positions.count);
      source.finishSurface?.(g, start, end);
      if (floor.mood === "backrooms" && material === floor.furnishing) officeBounce(g, start, end);
      if (
        material === floor.furnishing ||
        material === floor.salvage ||
        material === floor.carpentry
      ) {
        if (floor.mood === "frost") frostRime(g, start, end);
        if (floor.mood === "sunken") stainTimber(g, start, end);
      }
      for (let i = start; i < end; i++)
        radiusSq = Math.max(
          radiusSq,
          point.fromBufferAttribute(positions, i).distanceToSquared(center),
        );
    }
    g.boundingSphere = new THREE.Sphere(center, Math.sqrt(radiusSq));
    floor.add(batch.mesh);
    this.batches.push(batch);
  }
  private around(x: number, z: number) {
    if ((x - this.lastX) ** 2 + (z - this.lastZ) ** 2 < 9) return;
    this.lastX = x;
    this.lastZ = z;
    this.growth?.around(x, z);
    for (const batch of this.batches) batch.around(x, z);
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
    this.mesh = new THREE.InstancedMesh(salvagePart("chip").clone(), material, count);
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

export function* dressFloor(floor: Floor) {
  const { dungeon, mood, tile, occupancy, cells } = floor;
  const rng = createSeededRandom(dungeon.seed + ":settled");
  const places = scenePlaces(dungeon, tile);
  const effects = new FloorScenes(dungeon, tile, floor.salvage, cells.length);
  const debris = new FloorLitter(mood, rng);
  if (mood === "fungal" || mood === "verdant") effects.growth = new LivingGrowth(mood);
  const Groups = mood === "ancient" ? AncientFittings : RoomGroups;
  const groups = new Groups(floor.materials, mood, floor.height);
  const props = mood === "obsidian" ? new ObsidianRelics(groups) : new SceneGeometry();
  const staged = dungeon.options.circuit === "campaign";
  const infernoWraps =
    mood === "inferno"
      ? {
          wall: altarWrapParts(true),
          open: altarWrapParts(false),
        }
      : undefined;
  if (infernoWraps) {
    for (const pair of [infernoWraps.wall, infernoWraps.open]) {
      oakGrain(pair.muscle);
      oakGrain(pair.tendons);
    }
  }
  const halls = floor.joinery ? new BurntHalls(props, floor.height) : undefined;
  const glass = staged && mood === "backrooms" ? new SceneGeometry() : undefined;
  const spill = glass ? new BlindLight() : undefined;
  const cloth = staged && floor.cloth ? new SceneGeometry() : undefined;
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
    5 +
      cells.length * 5 +
      places.length * 16 +
      (dungeon.topology?.doorways.length ?? 0) * 2 +
      floor.fires.length * (mood === "ash" ? 8 : 1),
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
    if (mood === "ash") {
      const yaw = fire.root.rotation.y;
      const wall = fire.root.userData.wallTorchTakeable;
      if (wall) smokeStain(marks, x, fire.root.position.y + 1.02, z, yaw, 1);
      const reach = wall ? 0.46 : 0.16;
      const u = x + reach * Math.sin(yaw);
      const v = z + reach * Math.cos(yaw);
      mark(u, v, wall ? 1.68 : 2.9, wall ? 1.32 : 2.4, yaw, 0x100907);
      mark(u + 0.19 * Math.cos(yaw), v - 0.19 * Math.sin(yaw), 1.34, 0.69, yaw + x, 0x080607);
    }
  }
  const directions = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  // Check the shared build budget in small batches, including long empty halls.
  let processed = 0;
  for (const cell of cells) {
    if (++processed % 16 === 0) yield;
    const { x, y } = cell;
    const p = gridToWorld(dungeon, cell, tile);
    const mask = occupancy.getMask(x, y);
    const prop = mask & (Bit.Solid | Bit.Object | Bit.WallDecoration);
    const hazard = mask & Bit.Hazard;
    if (hazard) debris.rim(p.x, p.z, tile);
    const walls = directions.filter(([dx, dz]) => !dungeon.grid[y + dz]?.[x + dx]);
    const corner =
      walls.length > 1 && walls.some(([dx]) => dx === 0) && walls.some(([, dz]) => dz === 0);
    if (glass) for (const [dx, dz] of walls) officeEdges(floor, groups, cell, p.x, p.z, dx, dz);
    if (mood === "backrooms" && !hazard && !prop && walls.length === 1 && !(mask & Bit.Objective)) {
      const [dx, dz] = walls[0]!;
      carpetWear(mark, p, dx, dz);
      dampSkirting(marks, p, dx, dz, tile);
    }
    const pile = corner || mask & Bit.Solid;
    const mouth = isProtectedTraversalCell(dungeon, cell);
    if (mood === "verdant" && !hazard && !(mask & Bit.Objective))
      for (const [dx, dz] of walls)
        effects.growth?.fern(
          p.x + (dx * tile) / 2,
          p.z + (dz * tile) / 2,
          Math.atan2(-dx, -dz),
          x * 53 + y * 97 + dx * 7 + dz * 3,
          !!dungeon.topology?.corridors[y * dungeon.width + x],
        );
    if (mood === "fungal" && !hazard && !(mask & Bit.Objective))
      for (const [dx, dz] of walls)
        effects.growth?.colony(
          p.x + (dx * tile) / 2,
          p.z + (dz * tile) / 2,
          Math.atan2(-dx, -dz),
          x * 31 + y * 47 + dx + dz,
          !(mask & (Bit.WallDecoration | Bit.Solid | Bit.Object)),
          !mouth && !(mask & Bit.CeilingDecoration) && walls[0]![0] === dx && walls[0]![1] === dz
            ? floor.height
            : 0,
          corner &&
            dungeon.topology?.roomIds[y * dungeon.width + x] === dungeon.entranceRoomId &&
            walls[0]![0] === dx &&
            walls[0]![1] === dz,
        );
    if (effects.growth && walls.length && !mouth && !mask)
      effects.growth.wall(dungeon, tile, cell, walls, floor.rim);
    if (!hazard && (walls.length || pile)) {
      const sides = walls.length ? walls : directions;
      for (const [dx, dz] of sides) {
        const a = Math.atan2(dx, dz);
        const edge = walls.length ? 0.417 * tile : 0.42;
        const u = p.x + dx * edge,
          v = p.z + dz * edge;
        const depth = 0.65 + rng.next() * 0.45;
        if (mood === "ash" && halls && walls.length && !prop && !(mask & Bit.Objective))
          ashBank(floor, props, halls, cell, dx, dz, corner);
        if (mood === "sunken" && walls.length) {
          const wash = washedEdge(u, v, a);
          mark(wash.x, wash.z, wash.width, wash.depth, wash.yaw, deposit.sunken);
        } else mark(u, v, walls.length ? 2.75 : 1.18, depth, a, deposit[mood]);
        if (mouth || (!pile && !rng.chance(0.64))) continue;
        const count = corner ? 3 : pile ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const side = (rng.next() - 0.5) * (walls.length ? 1.82 : 0.84);
          const depth = rng.next() * (corner ? 0.51 : 0.21);
          debris.patch(
            u + side * dz - depth * dx,
            v - side * dx - depth * dz,
            a,
            (corner ? 1.28 : 0.89) + rng.next() * 0.57,
          );
        }
      }
      if (
        !mouth &&
        !prop &&
        !(mask & Bit.Objective) &&
        walls.length &&
        rng.chance(corner ? 0.94 : 0.3)
      ) {
        const [dx, dz] = walls[0]!;
        const side = (rng.next() - 0.5) * 1.12;
        effects.add(cell, p.x + 0.72 * dx + side * dz, p.z + 0.72 * dz - side * dx, rng.next() * 6);
      }
    }
    debris.endCell(p.x, p.z);
    if (mask & Bit.CeilingDecoration) mark(p.x, p.z, 1.23, 0.77, rng.next() * 5, 0x1b1814);
  }
  if (mood === "ash" && staged) {
    const fall = gateCollapse(dungeon, tile, props);
    if (halls) ashGate(floor, halls, fall);
    mark(fall.x, fall.z, 1.91, 2.32, fall.yaw, 0x090706);
  }
  const reserved = new Set<number>();
  if (mood === "molten") {
    for (const prop of dungeon.decoration ?? []) {
      if (prop.kind !== "weapon-rack") continue;
      const { x, z } = gridToWorld(dungeon, prop, tile);
      reserved.add(prop.y * dungeon.width + prop.x);
      yield;
      groups.remnants(props, x, z, prop.rot, prop.x + 2 * prop.y);
      mark(x, z, 2.12, 1.61, prop.rot, 0x130c09);
    }
  }
  for (const { x, y, kind } of dungeon.decoration ?? []) {
    if (kind === "pool" || kind === "lake") reserved.add(y * dungeon.width + x);
  }
  for (const pickup of floor.pickups) {
    if (!pickup.available) continue;
    if (effects.growth && "kind" in pickup && pickup.kind === "key")
      effects.growth.plinth(pickup.object.position, floor.height);
    const { x, y } = worldToGrid(dungeon, pickup.object.position, tile);
    reserved.add(y * dungeon.width + x);
  }
  const variants = new Map<string, number>();
  const layout = createSeededRandom(dungeon.seed + ":furnishings");
  for (const planned of places) {
    yield;
    const entry = planned.kind === "camp";
    const kind =
      entry && mood !== "ancient" && mood !== "ash" && mood !== "molten" ? "arrival" : planned.kind;
    const from = worldToGrid(dungeon, planned, tile);
    const room = dungeon.rooms.find(
      (r) => from.x >= r.x && from.y >= r.y && from.x < r.x + r.width && from.y < r.y + r.height,
    );
    if (!room) continue;
    const trade = ["nest", "archive", "workbench", "vigil", "store"].includes(kind);
    const doors = dungeon.topology?.doorways.filter((d) => d.roomId === room.id) ?? [];
    // Leave the axes between doors alone. Alternate open galleries with
    // collapses in one of their quadrants.
    const collapse =
      trade && room.width * room.height >= 35 && ((room.id + dungeon.seedHash) & 1) === 0;
    const clear = (c: GridCell) =>
      !!dungeon.grid[c.y]?.[c.x] && !occupancy.hasAny(c.x, c.y, Bit.Solid | Bit.Hazard);
    let best = Infinity;
    let seat: { cell: GridCell; place: ScenePlace } | undefined;
    const spawn = gridToWorld(dungeon, dungeon.spawn, tile);
    const facing = Math.atan2(dungeon.exit.x - dungeon.spawn.x, dungeon.exit.y - dungeon.spawn.y);
    for (let y = room.y; y < room.y + room.height; y++)
      for (let x = room.x; x < room.x + room.width; x++) {
        const cell = { x, y };
        if (
          !clear(cell) ||
          reserved.has(y * dungeon.width + x) ||
          occupancy.hasAny(x, y, Bit.Objective) ||
          isProtectedTraversalCell(dungeon, cell)
        )
          continue;
        const center = gridToWorld(dungeon, cell, tile);
        for (const [dx, dz] of directions) {
          const wall = !dungeon.grid[y + dz]?.[x + dx];
          const column = occupancy.hasAny(x + dx, y + dz, Bit.Solid);
          if (
            !wall &&
            ((!column && !collapse) ||
              kind === "cell" ||
              kind === "camp" ||
              kind === "arrival" ||
              (kind === "workshop" && !collapse))
          )
            continue;
          const offset = entry ? -0.34 : 0.22;
          // Slide a corner composition along its wall towards the initial view.
          const tangent = dz * Math.sin(facing) - dx * Math.cos(facing);
          const side = (center.x - spawn.x) * dz - (center.z - spawn.z) * dx;
          const slide = entry
            ? Math.abs(tangent) > 0.7
              ? 0.28 * Math.sign(tangent)
              : -0.35 * Math.sign(side)
            : 0;
          const px = center.x + dx * offset + dz * slide,
            pz = center.z + dz * offset - dx * slide;
          const yaw = Math.atan2(-dx, -dz);
          let score = (px - planned.x) ** 2 + (pz - planned.z) ** 2;
          if (entry) {
            const u = px - spawn.x,
              v = pz - spawn.z;
            const forward = u * Math.sin(facing) + v * Math.cos(facing);
            const across = Math.abs(u * Math.cos(facing) - v * Math.sin(facing));
            score =
              score * 0.15 + (forward - 4.7) ** 2 + 3 * Math.max(0, across - forward * 0.48) ** 2;
          }
          if (collapse)
            score =
              (wall ? 35 : column ? 0 : 6) +
              Math.abs(x - room.center.x) +
              Math.abs(y - room.center.y) +
              score * 0.02;
          else if (!wall) score += 3;
          if (staged && !entry && doors.length) {
            const door = doors[0]!;
            const ahead = (door.cell.x - x) * door.outDx + (door.cell.y - y) * door.outDy;
            const side = Math.abs((door.cell.x - x) * door.outDy - (door.cell.y - y) * door.outDx);
            score = score * 0.12 + (ahead - 2.6) ** 2 + (side - 1.25) ** 2;
          }
          if (occupancy.hasAny(x, y, Bit.Object | Bit.WallDecoration)) score += staged ? 12 : 1.5;
          if (score >= best || !keepsNeighboursJoined(room, cell, clear)) continue;
          best = score;
          seat = { cell, place: { kind, x: px, z: pz, yaw } };
        }
      }
    if (!seat) continue;
    const { cell, place } = seat;
    const { x, z, yaw } = place;
    const anchor = new THREE.Object3D();
    anchor.name = "Abandoned " + kind;
    anchor.position.set(x, 0.004, z);
    anchor.rotation.y = yaw;
    anchor.updateMatrix();
    const variant = variants.get(kind) ?? layout.integer(0, 2);
    variants.set(kind, variant + 1);
    const againstWall =
      !dungeon.grid[cell.y - Math.round(Math.cos(yaw))]?.[cell.x - Math.round(Math.sin(yaw))];
    if (entry && againstWall) effects.growth?.arrival(anchor.matrix);
    effects.growth?.backdrop(anchor.matrix, kind, againstWall, floor.height, variant);
    if (cloth && againstWall && kind !== "barricade") {
      const depth = entry ? 1.54 : 0.98;
      campWall(
        new HallBay(groups, props, x - depth * Math.sin(yaw), z - depth * Math.cos(yaw), yaw),
        floor,
        cloth,
        kind,
        room.id,
      );
    }
    if (glass && spill && againstWall)
      officeWall(floor, groups, props, glass, spill, place, room.id);
    if (staged && mood === "grim" && entry && againstWall)
      ossuary(
        new HallBay(groups, props, x - 1.12 * Math.sin(yaw), z - 1.12 * Math.cos(yaw), yaw),
        floor,
      );
    if (staged && mood === "grim" && againstWall && room.role === "room" && kind !== "altar")
      burialShelf(
        new HallBay(groups, props, x - 0.65 * Math.sin(yaw), z - 0.65 * Math.cos(yaw), yaw),
        floor,
        room.id,
      );
    const scene =
      mood === "backrooms"
        ? {
            bounds: groups.officeSite(place, variant),
            contacts: [],
            wicks: [],
          }
        : abandonedPlace(props, place, mood, variant, anchor.matrix, layout, againstWall);
    if (mood === "fungal" && !entry)
      effects.growth?.furnishings(
        anchor.matrix,
        variant,
        kind === "altar" ? scene.bounds[0] : undefined,
      );
    if (infernoWraps && kind !== "barricade") {
      const wrap = againstWall ? infernoWraps.wall : infernoWraps.open;
      groups.append(wrap.muscle, anchor.matrix, 0x9e3438);
      groups.append(wrap.tendons, anchor.matrix, 0xc98274);
      groups.endCell(x, z);
    }
    const contactHex = mood === "inferno" ? 0x1b0206 : 0x0b0806;
    const contactScale = mood === "inferno" ? 1.18 : 1;
    for (const shadow of scene.contacts)
      mark(
        shadow.x,
        shadow.z,
        shadow.w * contactScale,
        shadow.d * contactScale,
        shadow.yaw,
        contactHex,
      );
    if (mood === "molten" && againstWall) halls?.furnace(place, variant);
    if (mood === "ash" && againstWall && kind !== "barricade") {
      halls?.burntBay(place, variant);
      const back = entry ? 1.52 : 0.96;
      smokeStain(marks, x - back * Math.sin(yaw), 1.55, z - back * Math.cos(yaw), yaw, 1.52);
    }
    if (mood === "ash" && againstWall && scene.wicks.length) {
      const tip = scene.wicks[0]!;
      const u = x - 0.96 * Math.sin(yaw) + tip.x * Math.cos(yaw);
      const v = z - 0.96 * Math.cos(yaw) - tip.x * Math.sin(yaw);
      smokeStain(marks, u, tip.y + 0.42, v, yaw, kind === "altar" ? 0.82 : 0.51);
    }
    if (cloth && entry) campWicks(scene.wicks);
    anchor.userData.wicks = scene.wicks;
    floor.site(place, anchor);
    for (const bounds of scene.bounds) floor.solid(bounds, cell);
    if (kind === "cell") debris.wall(x - 0.954 * Math.sin(yaw), z - 0.954 * Math.cos(yaw), yaw);
    mark(x, z, 2.56, 2.13, yaw, mood === "inferno" ? 0x1b0206 : 0x100c0b);
    debris.trail(x, z, yaw, kind);
    if (mood === "backrooms") {
      looseForms(groups, x, z, yaw, variant, kind);
      if (kind === "barricade") {
        const dx = Math.round(Math.cos(yaw)),
          dy = -Math.round(Math.sin(yaw));
        for (const side of [-1, 1]) {
          const bay = { x: cell.x + side * dx, y: cell.y + side * dy };
          if (
            !clear(bay) ||
            occupancy.hasAny(bay.x, bay.y, Bit.Objective | Bit.Object | Bit.WallDecoration)
          )
            continue;
          const p = gridToWorld(dungeon, bay, tile);
          floor.rim(p.x, p.z, yaw);
          break;
        }
      }
    }
    props.endCell(x, z);
    debris.endCell(x, z);
    if (staged && room.role === "room") {
      const free = (c: GridCell, low = false) =>
        c.x >= room.x &&
        c.y >= room.y &&
        c.x < room.x + room.width &&
        c.y < room.y + room.height &&
        clear(c) &&
        !reserved.has(c.y * dungeon.width + c.x) &&
        // Keys reserve a 3x3 square for movement. Ankle-high scatter can
        // sit on its diagonals, clear of the pickups and both through lanes.
        (low
          ? c.x !== room.center.x && c.y !== room.center.y
          : !occupancy.hasAny(c.x, c.y, Bit.Objective | Bit.Object | Bit.WallDecoration)) &&
        !isProtectedTraversalCell(dungeon, c);
      reserved.add(cell.y * dungeon.width + cell.x);
      const forwardX = Math.round(Math.sin(yaw)),
        forwardY = Math.round(Math.cos(yaw));
      // A key is already a strong silhouette. In other rooms bring the
      // furniture forward from the dark back wall, just off the sightline.
      const bays = [];
      if (trade || kind === "workshop") {
        for (const { cell: mouth, outDx: dx, outDy: dy } of doors) {
          for (const step of [2, 1])
            for (const side of [-1, 1]) {
              const next = {
                x: mouth.x - step * dx + side * dy,
                y: mouth.y - step * dy - side * dx,
              };
              bays.push({ next, facing: Math.atan2(dx, dy) - side * 0.31, backing: 0 });
            }
        }
      }
      for (const side of [1, -1]) {
        const next = { x: cell.x + side * forwardY, y: cell.y - side * forwardX };
        bays.push({ next, facing: yaw + side * 0.11, backing: againstWall ? 0.28 : 0 });
      }
      for (const { next, facing, backing } of bays) {
        if (!free(next) || !keepsNeighboursJoined(room, next, clear)) continue;
        const p = gridToWorld(dungeon, next, tile);
        const wall = directions.find(([dx, dz]) => !dungeon.grid[next.y + dz]?.[next.x + dx]);
        if (mood === "verdant" && wall)
          effects.growth?.timber(kind, p, Math.atan2(-wall[0], -wall[1]));
        yield;
        const box = groups.fixture(
          {
            kind,
            x: p.x - forwardX * backing,
            z: p.z - forwardY * backing,
            yaw: facing,
          },
          variant,
          props,
          wall ? Math.atan2(-wall[0], -wall[1]) : undefined,
          p,
        );
        mark(
          (box.min.x + box.max.x) / 2,
          (box.min.z + box.max.z) / 2,
          2.24,
          1.66,
          facing,
          0x110c09,
        );
        floor.rim(p.x - 0.62 * Math.sin(facing), p.z - 0.62 * Math.cos(facing), facing);
        floor.solid(box, next);
        debris.trail(p.x, p.z, facing, kind);
        debris.endCell(p.x, p.z);
        break;
      }
      if (room.width * room.height >= 30 || mood === "backrooms") {
        if (mood === "ash") brokenBeam(props, x, z, yaw, floor.height, room.id);
        else if (mood !== "molten") groups.hang(x, z, yaw, room.id);
      }
      let fallenChair =
        mood === "backrooms" && kind !== "store" && kind !== "cell" && kind !== "remains";
      for (const door of doors) {
        // Stagger the two low groups on opposite shoulders of the route.
        for (const side of [-1, 1]) {
          const { cell: mouth, outDx: dx, outDy: dy } = door;
          for (const step of side === 1 ? [1, 2, 3, 0] : [2, 1, 3, 0]) {
            const next = { x: mouth.x - step * dx + side * dy, y: mouth.y - step * dy - side * dx };
            if (!free(next, true)) continue;
            reserved.add(next.y * dungeon.width + next.x);
            const p = gridToWorld(dungeon, next, tile);
            const angle = Math.atan2(dx, dy) + side * 0.51;
            const stagger = side === 1 ? 0.14 : 0.74;
            const u = p.x - side * dy * 0.48 - dx * stagger,
              v = p.z + side * dx * 0.48 - dy * stagger;
            yield;
            if (fallenChair && step > 0) {
              groups.overturnedChair(u, v, angle, variant);
              fallenChair = false;
            } else groups.remnants(props, u, v, angle, room.id + step + (side + 1));
            if (mood === "verdant") effects.growth?.shoulder(u, v, angle, side);
            mark(u, v, 1.96, 1.48, angle, 0x140f0d);
            debris.trail(u, v, angle, "store");
            debris.endCell(u, v);
            break;
          }
        }
      }
    }
    // Contact shadows are already attached to the actual feet. Loose
    // fragments trace movement without the old straight twin brush marks.
    mark(x, z, 1.56, 1.44, yaw, 0x100b06);
  }
  // Opposing pools mark the extent of the room from either doorway. Offset
  // them from the centreline so a doorway never becomes a bright rectangle.
  for (const room of dungeon.rooms) {
    if (room.role !== "room") continue;

    const side = room.id % 2 ? 1 : -1;
    for (const horizontal of [true, false])
      for (const sign of [-1, 1]) {
        const dx = horizontal ? sign : 0,
          dz = horizontal ? 0 : sign;
        // The corners of cruciform and octagonal rooms are solid. Walk
        // inward along the shoulder until the source sits over open floor.
        for (let step = Math.floor((horizontal ? room.width : room.height) / 2); step > 0; step--) {
          const cell = {
            x: room.center.x + dx * step + dz * side,
            y: room.center.y + dz * step - dx * side,
          };
          if (!dungeon.grid[cell.y]?.[cell.x]) continue;
          const p = gridToWorld(dungeon, cell, tile);
          const inset = Math.min(
            mood === "frost" || mood === "obsidian" ? 4.6 : 2.6,
            Math.max(0, step - 2) * 1.9,
          );
          floor.rim(p.x - dx * inset, p.z - dz * inset, Math.atan2(-dx, -dz));
          if (mood === "frost" || mood === "obsidian") {
            // Stagger the two ice openings. Keep one at the room end so its
            // light reaches the wall beyond the pool on the approach.
            const outer = mood === "frost" ? Math.min(0.45, inset) : inset;
            const cross = side * 2;
            if (dungeon.grid[cell.y + dx * cross]?.[cell.x - dz * cross])
              floor.rim(
                p.x - dz * cross * tile - dx * outer,
                p.z + dx * cross * tile - dz * outer,
                Math.atan2(-dx, -dz),
              );
          }
          break;
        }
      }
  }
  if (mood === "grim" && staged)
    yield* effects.batch(
      yield* grimChapel(floor, groups, props, debris),
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      "Grim candlelight",
      floor,
    );
  const threshold = staged
    ? yield* torchlitRooms(floor, groups, props, effects, halls, reserved, mark)
    : undefined;
  if (staged) yield* passageObjects(floor, groups, props, mark);
  if (cloth) ancientHall(floor, groups, props, cloth);
  if (cloth && floor.cloth) yield* effects.batch(cloth, floor.cloth, "Ancient hangings", floor);
  // A wall bracket should never move a cabinet into an enemy seat. Place it
  // after the solid furniture, while blinds and wallpaper can still yield.
  if (floor.officeTorches) yield* floor.officeTorches;
  if (glass && spill) {
    officeCeiling(floor, groups, spill);
    officeWindows(floor, groups, props, glass, spill);
    yield* officeReturns(floor, groups, props, glass, spill);
    yield* effects.batch(
      glass,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      "Office glazing",
      floor,
    );
    yield* effects.batch(
      spill,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.145,
        fog: false,
      }),
      "Light through office blinds",
      floor,
    );
  }
  if (floor.bays) yield* dressBays(floor, effects, floor.bays);
  if (mood === "obsidian") yield* chippedFeet(props, dungeon, tile);
  if (effects.growth) {
    effects.growth.entrance(dungeon, tile, floor.height);
    effects.growth.crossings(dungeon, tile, floor.height);
    if (mood === "verdant")
      yield* effects.batch(
        effects.growth.roots,
        effects.growth.bark(getReadableRootMaterial(floor.materials)),
        "Vault roots",
        floor,
      );
    effects.growth.gate(dungeon, tile, props, floor.site);
    effects.growth.build(floor.add);
  }
  if (floor.joinery && halls) {
    yield;
    if (staged) halls.entrance(dungeon, tile, mood === "molten");
    yield;
    if (mood === "molten") yield* halls.keyRooms(dungeon, tile, occupancy);
    else halls.gallery(dungeon, tile);
    yield* halls.passages(dungeon, tile, occupancy, mood === "molten");
    yield;
    yield* effects.batch(halls.fittings, floor.joinery, "Burnt hall fittings", floor);
    yield;
    if (halls.fittings.hot)
      yield* effects.batch(
        halls.fittings.hot,
        new THREE.MeshBasicMaterial({ vertexColors: true }),
        "Exposed furnace lining",
        floor,
      );
    effects.heat = halls.heat;
  }
  if (floor.vault && staged) {
    const vault = new ColdVault(dungeon, tile, floor.height, floor.vault.life, props);
    if (mood === "frost") yield* glacier(vault, floor.pickups, threshold, floor.occupancy);
    else if (floor.vault.sluice) {
      const arches = new ColdVault(dungeon, tile, floor.height, floor.vault.life, props);
      yield* sunkenArches(arches);
      yield* effects.batch(arches, floor.vault.sluice.stone, "Tide marks", floor);
      yield* sluices(vault, floor.pickups, floor.occupancy);
      yield* effects.batch(vault.hardware, floor.vault.sluice.iron, "Sluice iron", floor);
    }
    yield* effects.batch(
      vault,
      floor.vault.material,
      mood === "frost" ? "Frozen vault" : "Sluices",
      floor,
    );
    yield;
  }
  if (mood === "sunken") yield* strandDebris(dungeon, tile, occupancy, props, debris);
  if (mood === "frost" || mood === "sunken") galleryRims(dungeon, tile, floor.rim);
  yield;
  const sheets = groups.paper();
  if (sheets) {
    floor.hangings.register(sheets, 0, 11, true);
    floor.add(sheets);
  }
  yield* effects.batch(groups.joinery, floor.carpentry, "Strapped oak", floor);
  yield* effects.batch(groups, floor.furnishing, "Room fittings", floor);
  yield;
  yield* effects.batch(props, floor.salvage, "Abandoned furnishings", floor);
  yield;
  debris.finish(dungeon.width, dungeon.height, tile);
  yield;
  yield* effects.batch(debris, floor.litter, "Floor drifts", floor);
  yield;
  if (infernoWraps) {
    infernoWraps.wall.muscle.dispose();
    infernoWraps.wall.tendons.dispose();
    infernoWraps.open.muscle.dispose();
    infernoWraps.open.tendons.dispose();
  }
  if (marks.count) floor.add(marks);
  effects.attach(floor);
  return effects;
}
