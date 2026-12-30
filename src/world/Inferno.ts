import * as THREE from "three";
import { WALL } from "../dungeon/generateDungeon";
import { gridToWorld, groupBySpatialChunk, worldToGrid } from "../dungeon/gridCollision";
import { inHiddenRoom } from "../dungeon/HiddenRoom";
import type { DungeonData, GridCell } from "../dungeon/types";
import { lightRoomProp } from "./BiomeDecorMaterial";
import { softenCloseLight } from "./CloseLight";
import { fleshBeat, fleshClock, fleshMotion } from "./FleshPulse";
import { FloorOccupancyBit as Bit, type CellOccupancyQuery } from "./FloorOccupancyGrid";
import {
  coronet,
  gateWrap,
  grasp,
  orbit,
  pillarWrap,
  ribCradle,
  ribCuffs,
  ribs,
} from "./InfernoRelief";
import type { KeyPlacement } from "./KeyPlacement";
import { livingEyes, type Socket } from "./LivingEye";
import type { LocalLightGrid } from "./LocalLightGrid";
import { CARDINAL_NEIGHBORS } from "./ResidentShell";

/** World-space anchor declaring where living tissue must rise to grip a prop. */
export interface FleshMount {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  radius: number;
  lift?: number;
}

const up = new THREE.Vector3(0, 1, 0),
  down = new THREE.Vector3(0, -1, 0),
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
  const mounts: FleshMount[] = [];
  const wounds: THREE.Matrix4[] = [],
    cradles: THREE.Matrix4[] = [],
    vaults: THREE.Matrix4[] = [],
    stumps: THREE.Matrix4[] = [],
    pillars: THREE.Matrix4[] = [],
    brokenPillars: THREE.Matrix4[] = [];

  const dir = new THREE.Vector3(),
    sideDir = new THREE.Vector3(),
    ribPoint = new THREE.Vector3();
  function pin(p: THREE.Vector3Like, n: THREE.Vector3Like, radius: number, lift = 0) {
    mounts.push({ x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z, radius, lift });
  }

  function socket(
    base: THREE.Vector3,
    q: THREE.Quaternion,
    width: number,
    above = false,
    onRib = false,
  ) {
    const relief = above ? 0.83 : 0.59;
    // Seat eyelids snugger against the raised tissue lip (0.048 vs old 0.087)
    // so sockets merge into the sculpted wall instead of jutting out.
    const inset = onRib ? 0.065 : 0.048;
    const position = new THREE.Vector3(0, 0, inset).applyQuaternion(q).add(base);
    sockets.push({
      position,
      orientation: q,
      width,
      relief,
      seed: seed + Math.imul(sockets.length, 0x9e3779b1),
    });
    const pose = mount(position, q, new THREE.Vector3(width, width, relief * width));
    wounds.push(pose);
    if (onRib) {
      cradles.push(pose);
    } else {
      dir.set(0, 0, 1).applyQuaternion(q).normalize();
      // Central mount plus lateral canthus mounts so the living tissue rises
      // smoothly across the entire almond eyelid span without leaving gaps.
      pin(base, dir, width * 0.44, above ? 0.035 : 0.05);
      sideDir.set(1, 0, 0).applyQuaternion(q).normalize();
      const wing = width * 0.36;
      const wingRadius = Math.max(0.14, width * 0.22);
      for (const s of [-1, 1]) {
        pin(
          {
            x: base.x + sideDir.x * wing * s,
            y: base.y + sideDir.y * wing * s,
            z: base.z + sideDir.z * wing * s,
          },
          dir,
          wingRadius,
          0.03,
        );
      }
    }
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
      }
      if (ribBay) {
        p.y = height;
        const short = room && !arrival && chamber % 3 !== 0;
        const arch = mount(p, q, new THREE.Vector3(1, 0.79 + roll() * 0.19, 0.78 + roll() * 0.22));
        (short ? stumps : vaults).push(arch);
        // Anchor the living tissue tightly around each individual rib along its
        // wall emergence and ceiling insertion (radius 0.16..0.20 per point).
        const wallN = { x: -dx, y: 0, z: -dy };
        for (let i = 0; i < 3; i++) {
          const rx = (i - 1) * 0.65;
          const length = short ? 0.74 + i * 0.21 : 2.15 - 0.25 * i;
          for (const [ox, oy, rad] of [
            [rx + 0.14, -2.32, 0.17],
            [rx - 0.08, -1.72, 0.18],
            [rx - 0.12, -1.12, 0.19],
          ] as const) {
            ribPoint.set(ox, oy, 0).applyMatrix4(arch);
            pin(ribPoint, wallN, rad, 0.04);
          }
          ribPoint.set(rx, 0, short ? length * 0.78 : length * 0.94).applyMatrix4(arch);
          pin(ribPoint, down, 0.2, 0.035);
        }
        // Wide passages have no door headers. Seat a downward-looking eye
        // on the bend of the middle rib, cradled by living sinew clear of jump height.
        if (!short && (arrival || bay % 7 === 0)) {
          const bend = new THREE.Vector3(-0.15, -0.87, 0.42).applyMatrix4(arch);
          q.multiply(new THREE.Quaternion().setFromAxisAngle(right, 0.55));
          socket(bend, q, 0.63, false, true);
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

  // Wrap stone columns / broken piers from the map decoration plan into wet floor tissue.
  for (const item of dungeon.decoration ?? []) {
    if (item.kind !== "pillar" && item.kind !== "broken-pillar") continue;
    if (!occupied.isOccupied(item.x, item.y, Bit.Solid)) continue;
    const p = gridToWorld(dungeon, item, tile);
    const pose = mount(new THREE.Vector3(p.x, 0, p.z), yaw(item.rot + roll() * 0.4));
    if (item.kind === "broken-pillar") brokenPillars.push(pose);
    else {
      pillars.push(pose);
      pin({ x: p.x, y: height, z: p.z }, down, 0.9, 0.05);
    }
    pin({ x: p.x, y: 0, z: p.z }, up, 0.86, 0.055);
  }

  const eyes = livingEyes(sockets, false, true);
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
      material.emissive.setHex(0xffb485);
      material.emissiveIntensity = mesh.name === "Eyeball" ? 0.3 : 0.055;
      // The lids are pale. Held against one, the torch burned out every wrinkle.
      if (mesh.name === "Eyelids") softenCloseLight(material, new THREE.Uniform(0.16));
      mesh.material = material;
    }
  }
  group.add(eyes.root);

  // Bind approved aged-bone PBR to skeletal ribs and wet muscular mucosa finish
  // to living cuffs, sockets and wraps. Keep linear albedos physically bounded
  // so unlit chambers read through grazing specular and deep cavity shadow.
  function finish(bone: boolean) {
    const agedBone = bone && boneMaterial?.map ? boneMaterial : undefined;
    const source = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: agedBone ? agedBone.map : bone ? wall.roughnessMap : wall.map,
      color: bone ? new THREE.Color(0x91877b) : new THREE.Color(0.96, 0.72, 0.68),
      normalMap: agedBone ? agedBone.normalMap : wall.normalMap,
      roughnessMap: agedBone ? agedBone.roughnessMap : wall.roughnessMap,
      aoMap: agedBone?.aoMap ?? null,
      aoMapIntensity: agedBone?.aoMap ? 0.94 : 0,
      roughness: bone ? 0.8 : 0.46,
      metalness: bone ? 0.02 : 0.02,
      normalScale: new THREE.Vector2(bone ? 2.15 : 1.65, bone ? 2.15 : 1.65),
      envMapIntensity: bone ? 0.22 : 0.3,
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
    if (!matrices.length) return [];
    const chunks = groupBySpatialChunk(matrices, (m) =>
      worldToGrid(dungeon, position.setFromMatrixPosition(m), tile),
    );
    return Array.from(chunks.values(), (rest) => ({
      rest,
      mesh: batch(name, geometry, rest, bone),
    }));
  }

  batch("Orbital folds", orbit(), wounds);
  if (cradles.length) regions("Rib eye cradles", ribCradle(), cradles);
  regions("Costal vaults", ribs(false), vaults, true);
  regions("Costal cuffs", ribCuffs(false), vaults, false);
  regions("Severed ribs", ribs(true), stumps, true);
  regions("Severed cuffs", ribCuffs(true), stumps, false);
  regions("Pillar collars", pillarWrap(false, height), pillars, false);
  regions("Broken pillar collars", pillarWrap(true, height), brokenPillars, false);

  const reliquaryAnchors = keys.map((k) => {
    const p = gridToWorld(dungeon, k.cell, tile);
    const wx = p.x + k.offsetX,
      wz = p.z + k.offsetZ;
    pin({ x: wx, y: 0, z: wz }, up, 0.88, 0.065);
    return mount(new THREE.Vector3(wx, 0, wz), yaw(roll() * Math.PI));
  });
  const reliquaries = batch("Bound reliquaries", grasp(), reliquaryAnchors);

  // Thoracic bone arch and wet muscular anchorage on the Descent Gate.
  // No flat orange emissive — let local gate warmth and torchlight sculpt relief.
  const crown = new THREE.Mesh(coronet(), finish(true));
  crown.name = "Crown of dawn";
  crown.material.emissive.setHex(0x3a0b07);
  crown.material.emissiveIntensity = 0.035;
  crown.receiveShadow = true;
  gate.add(crown);

  const gateFlesh = new THREE.Mesh(gateWrap(), finish(false));
  // Avoid matching ResidentLighting's /gate/ signal tint regex.
  gateFlesh.name = "Threshold tissue wrap";
  gateFlesh.receiveShadow = true;
  gate.add(gateFlesh);

  const workMatrix = new THREE.Matrix4();
  const pulseScale = new THREE.Vector3(1, 1, 1);
  let still = true;
  function update(dt: number, head: THREE.Vector3Like, torch: boolean, calm: boolean) {
    eyes.update(dt, head, torch, calm);
    const quiet = calm || fleshMotion.value === 0;
    if (quiet && still) return;
    still = quiet;
    // Subtle systolic clench on the key plinth root collars, in phase with
    // the shared FleshPulse clock. Neutral pose restored on reduced motion.
    let changed = false;
    for (let i = 0; i < reliquaryAnchors.length; i++) {
      const rest = reliquaryAnchors[i]!,
        e = rest.elements;
      if (!quiet) {
        const dx = e[12] - head.x,
          dz = e[14] - head.z;
        if (dx * dx + dz * dz > 18 * 18) continue;
        const beat = fleshBeat(fleshClock.value, e[12], e[14]);
        pulseScale.set(1 - 0.024 * beat, 1 + 0.032 * beat, 1 - 0.024 * beat);
      } else {
        pulseScale.set(1, 1, 1);
      }
      reliquaries.setMatrixAt(i, workMatrix.copy(rest).scale(pulseScale));
      changed = true;
    }
    if (changed) reliquaries.instanceMatrix.needsUpdate = true;
  }
  return { group, update, positions: sockets.map((s) => s.position), mounts };
}
