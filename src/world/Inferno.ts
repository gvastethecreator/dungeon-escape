import * as THREE from "three";
import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld, groupBySpatialChunk, worldToGrid } from "../dungeon/gridCollision";
import { inHiddenRoom } from "../dungeon/HiddenRoom";
import type { DungeonData, GridCell } from "../dungeon/types";
import { lightRoomProp } from "./BiomeDecorMaterial";
import { FloorOccupancyBit as Bit, type CellOccupancyQuery } from "./FloorOccupancyGrid";
import { coronet, grasp, orbit, ribs, suture } from "./InfernoRelief";
import type { KeyPlacement } from "./KeyPlacement";
import { livingEyes, type Socket } from "./LivingEye";
import type { LocalLightGrid } from "./LocalLightGrid";
import { CARDINAL_NEIGHBORS } from "./ResidentShell";

const up = new THREE.Vector3(0, 1, 0),
  normal = new THREE.Vector3(0, 0, 1);
const yaw = (a: number) => new THREE.Quaternion().setFromAxisAngle(up, a);
const unit = new THREE.Vector3(1, 1, 1);
function mount(p: THREE.Vector3, q: THREE.Quaternion, scale = unit) {
  return new THREE.Matrix4().compose(p, q, scale);
}

export function inferno(
  dungeon: DungeonData,
  cells: readonly GridCell[],
  occupied: CellOccupancyQuery,
  keys: readonly KeyPlacement[],
  gate: THREE.Group,
  wall: THREE.MeshStandardMaterial,
  grid: LocalLightGrid | undefined,
  tile: number,
  height: number,
  boneMaterial?: THREE.MeshStandardMaterial,
) {
  const group = new THREE.Group();
  group.name = "Flesh Inferno";
  let seed = dungeon.seedHash;
  const roll = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const sockets: Socket[] = [];
  const wounds: THREE.Matrix4[] = [],
    seams: THREE.Matrix4[] = [],
    vaults: THREE.Matrix4[] = [],
    stumps: THREE.Matrix4[] = [];
  function socket(base: THREE.Vector3, q: THREE.Quaternion, width: number, above = false) {
    const relief = above ? 0.83 : 0.59;
    const position = new THREE.Vector3(0, 0, 0.087).applyQuaternion(q).add(base);
    sockets.push({
      position,
      orientation: q,
      width,
      relief,
      seed: seed + Math.imul(sockets.length, 0x9e3779b1),
    });
    wounds.push(mount(position, q, new THREE.Vector3(width, width, relief * width)));
  }

  const right = new THREE.Vector3(1, 0, 0);
  const overhead = Bit.CeilingDecoration | Bit.Objective;
  const fittings = Bit.WallDecoration | Bit.Solid | Bit.Object;
  for (const cell of cells) {
    const { x, y } = cell;
    if (
      Math.hypot(x - dungeon.exit.x, y - dungeon.exit.y) < 2.6 ||
      (dungeon.hiddenRoom && inHiddenRoom(dungeon.hiddenRoom, x, y, true))
    )
      continue;
    const room = dungeon.rooms.find(
      (r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height,
    );
    const chamber = room?.id ?? -1;
    const arrival = room?.role === "entrance";
    const { x: wx, z } = gridToWorld(dungeon, cell, tile);
    const reserved = occupied.isOccupied(x, y, fittings);
    for (const [dx, dy] of CARDINAL_NEIGHBORS) {
      if (dungeon.grid[y + dy]?.[x + dx] !== WALL) continue;
      const q = yaw(Math.atan2(-dx, -dy));
      const p = new THREE.Vector3(wx + dx * tile * 0.5, height * 0.5, z + dy * tile * 0.5);
      // Stagger the bays on opposite walls. Distinct rib lengths and
      // concentrations of eyes mark the entrances, side rooms and passages.
      const bay = (dx ? y : x) + chamber + dx + dy;
      const watch = bay % (arrival ? 2 : room ? 4 : 5) === 0;
      const ribBay =
        !watch &&
        (arrival || !room || chamber % 3 === 0 || bay % 3 === 0) &&
        !occupied.isOccupied(x, y, overhead) &&
        !reserved;
      if (watch && !reserved) {
        const width = arrival ? 1.24 : 0.69 + roll() * 0.49;
        p.y = arrival ? 1.81 : 1.24 + roll() * 1.11;
        q.multiply(new THREE.Quaternion().setFromAxisAngle(normal, (roll() - 0.5) * 0.59));
        socket(p, q, width);
      } else if (!ribBay && !reserved && roll() < 0.67) {
        seams.push(mount(p, q, new THREE.Vector3(0.72 + roll() * 0.42, 1, 0.65 + roll() * 0.14)));
      }
      if (ribBay) {
        p.y = height;
        const short = room && !arrival && chamber % 3 !== 0;
        const arch = mount(p, q, new THREE.Vector3(1, 0.79 + roll() * 0.19, 0.78 + roll() * 0.22));
        (short ? stumps : vaults).push(arch);
        // Wide passages have no door headers. Seat a downward-looking eye
        // on the bend of the middle rib, clear of the player's jump path.
        if (!short && (arrival || bay % 7 === 0)) {
          const bend = new THREE.Vector3(-0.15, -0.87, 0.42).applyMatrix4(arch);
          q.multiply(new THREE.Quaternion().setFromAxisAngle(right, 0.55));
          socket(bend, q, 0.63);
        }
      }
    }
    if (occupied.isOccupied(x, y, overhead) || (x === dungeon.spawn.x && y === dungeon.spawn.y))
      continue;
    const crossing = !room && x % 5 === 0 && y % 4 === 0;
    const center = room && room.center.x === x && room.center.y === y;
    if (crossing || center || (arrival && x % 3 === 0 && y % 3 === 0)) {
      const q = yaw(roll() * Math.PI);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(right, Math.PI / 2));
      socket(new THREE.Vector3(wx, height - 0.02, z), q, center ? 1.71 : 1.08, true);
    }
  }
  const eyes = livingEyes(sockets);
  for (const mesh of eyes.root.children) {
    mesh.userData.floorSightInstances = true;
    if (
      mesh instanceof THREE.InstancedMesh &&
      mesh.material instanceof THREE.MeshStandardMaterial
    ) {
      // Reuse the watcher's pigment for faint reflected light. Only this
      // floor owns the copy. Leave gate, chest and other floor eyes alone.
      const material = grid ? lightRoomProp(mesh.material, grid, true) : mesh.material.clone();
      delete material.userData.sharedDungeonMaterial;
      material.emissiveMap = material.map;
      material.emissive.setHex(0xffc397);
      material.emissiveIntensity = mesh.name === "Eyeball" ? 0.36 : 0.085;
      mesh.material = material;
    }
  }
  group.add(eyes.root);

  // Bind approved aged-bone PBR to skeletal ribs and wall flesh microstructure
  // to exposed arteries. Keep linear albedos physically bounded so unlit rooms
  // do not glow flat cream or salmon.
  function finish(bone: boolean) {
    const agedBone = bone && boneMaterial?.map ? boneMaterial : undefined;
    const source = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: agedBone ? agedBone.map : bone ? wall.roughnessMap : wall.map,
      color: bone ? new THREE.Color(0x9b9286) : new THREE.Color(0.84, 0.68, 0.66),
      normalMap: agedBone ? agedBone.normalMap : wall.normalMap,
      roughnessMap: agedBone ? agedBone.roughnessMap : wall.roughnessMap,
      aoMap: agedBone?.aoMap ?? null,
      aoMapIntensity: agedBone?.aoMap ? 0.92 : 0,
      roughness: bone ? 0.84 : 0.54,
      normalScale: new THREE.Vector2(bone ? 2.1 : 1.55, bone ? 2.1 : 1.55),
      envMapIntensity: bone ? 0.19 : 0.34,
    });
    return grid ? lightRoomProp(source, grid, true) : source;
  }
  const tissue = finish(false),
    ivory = finish(true);
  function batch(name: string, g: THREE.BufferGeometry, matrices: THREE.Matrix4[], bone = false) {
    const mesh = new THREE.InstancedMesh(g, bone ? ivory : tissue, matrices.length);
    mesh.name = name;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.userData.floorSightInstances = true;
    group.add(mesh);
    return mesh;
  }
  // FloorSight hides entire draws. Keep the heavy relief local to a slab,
  // sharing its template. Globe and lid indices stay stable across the map.
  const position = new THREE.Vector3();
  function regions(
    name: string,
    geometry: THREE.BufferGeometry,
    matrices: THREE.Matrix4[],
    bone = false,
  ) {
    const chunks = groupBySpatialChunk(matrices, (m) =>
      worldToGrid(dungeon, position.setFromMatrixPosition(m), tile),
    );
    return Array.from(chunks.values(), (rest) => ({
      rest,
      mesh: batch(name, geometry, rest, bone),
    }));
  }
  const muscles = regions("Sutured arteries", suture(), seams);
  batch("Orbital folds", orbit(), wounds);
  regions("Costal vaults", ribs(false), vaults, true);
  regions("Severed ribs", ribs(true), stumps, true);
  batch(
    "Bound reliquaries",
    grasp(),
    keys.map((k) => {
      const p = gridToWorld(dungeon, k.cell, tile);
      return mount(new THREE.Vector3(p.x + k.offsetX, 0, p.z + k.offsetZ), yaw(roll() * Math.PI));
    }),
  );
  const crown = new THREE.Mesh(coronet(), finish(true));
  crown.name = "Crown of dawn";
  crown.material.emissive.setHex(0xff982f);
  crown.material.emissiveIntensity = 0.34;
  crown.receiveShadow = true;
  gate.add(crown);

  const m = new THREE.Matrix4();
  const scale = new THREE.Vector3(1, 1, 1);
  let clock = 0,
    still = true;
  function update(dt: number, head: THREE.Vector3Like, torch: boolean, calm: boolean) {
    eyes.update(dt, head, torch, calm);
    if (calm && still) return;
    clock += dt;
    still = calm;
    // Only the exposed depth changes. Anchors at the floor and the ceiling
    // stay put, as do the sockets. Restore the neutral pose on reduced motion.
    for (const { rest: anchors, mesh } of muscles) {
      let changed = false;
      for (let i = 0; i < anchors.length; i++) {
        const rest = anchors[i]!,
          e = rest.elements;
        const dx = e[12] - head.x,
          dz = e[14] - head.z;
        if (!calm && dx * dx + dz * dz > 18 * 18) continue;
        const phase = clock + e[12] * 0.21 + e[14] * 0.37;
        const inhale = Math.sin(phase * 1.63 + 0.52 * Math.sin(phase * 0.87));
        const pulse = Math.max(0, Math.sin(phase * 5.2 + 0.43 * inhale)) ** 6;
        scale.z = calm ? 1 : 1 + 0.13 * inhale + 0.1 * pulse;
        mesh.setMatrixAt(i, m.copy(rest).scale(scale));
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { group, update, positions: sockets.map((s) => s.position) };
}
