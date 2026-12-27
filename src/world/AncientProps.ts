import * as THREE from "three";
import source from "./AncientProps.generated.json";

export type AncientProp = keyof typeof source;
type Mount = "floor" | "wall" | "ceiling" | "debris";
interface Placement {
  matrix: THREE.Matrix4;
  level: "near" | "far" | "hidden";
  phase: number;
  swing: number;
}
interface Batch {
  id: AncientProp;
  mount: Mount;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  placements: Placement[];
}

// Each vertex stores normalized XYZ, signed normal and normalized UV (13 bytes).
// The indices following the vertices are little-endian uint16s.
function decode(id: AncientProp, mount: Mount, level: number) {
  const { size, levels } = source[id];
  const { count, data } = levels[level]!;
  const raw = atob(data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const positions = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  const yOrigin = mount === "wall" ? 0.5 : mount === "ceiling" ? 1 : 0;
  for (let i = 0; i < count; i++) {
    const offset = i * 13;
    positions[3 * i] = (view.getUint16(offset, true) / 65535 - 0.5) * size[0]!;
    positions[3 * i + 1] = (view.getUint16(offset + 2, true) / 65535 - yOrigin) * size[1]!;
    positions[3 * i + 2] =
      (view.getUint16(offset + 4, true) / 65535 - (mount === "wall" ? 0 : 0.5)) * size[2]!;
    for (let j = 0; j < 3; j++) normals[3 * i + j] = view.getInt8(offset + 6 + j) / 127;
    // UVs include the atlas offset and four pixels of edge padding.
    uv[2 * i] = view.getUint16(offset + 9, true) / 65535;
    uv[2 * i + 1] = view.getUint16(offset + 11, true) / 65535;
  }
  const index = new Uint16Array((bytes.length - count * 13) / 2);
  for (let i = 0; i < index.length; i++) index[i] = view.getUint16(count * 13 + i * 2, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export const ancientRoomLimit = 3;

// Wall-local metres. A ceiling piece measures Y from the vault. Floor pieces
// reserve their own collision box, while debris remains walkable.
type Piece = {
  id: AncientProp;
  mount: Mount;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  scale?: number;
};
type BonePile = { x: number; z: number; yaw: number; scale: number };
type AncientRoom = {
  id: string;
  pieces: Piece[];
  bones?: BonePile;
};

export const ancientRooms: AncientRoom[] = [
  {
    id: "store",
    pieces: [
      { id: "crate", mount: "floor", x: -0.39, y: 0.002, z: 0.49, yaw: 0.18 },
      { id: "barrel", mount: "floor", x: 0.52, y: 0.002, z: 0.47, yaw: -0.27 },
      { id: "barrel", mount: "floor", x: 0.755, y: 0.002, z: 1.25, yaw: 0.18 },
      { id: "store", mount: "debris", x: 0, y: 0.002, z: 0.9 },
    ],
  },
  {
    id: "prison",
    pieces: [
      { id: "cuffs", mount: "wall", x: -0.7, y: 1.63, z: -0.018 },
      { id: "tools", mount: "wall", x: 0.39, y: 1.57, z: -0.012 },
      { id: "cage", mount: "ceiling", x: -0.76, y: 0.02, z: 0.73, yaw: -0.17 },
      { id: "prison", mount: "debris", x: 0, y: 0.002, z: 0.9 },
    ],
  },
  {
    id: "lift",
    pieces: [
      { id: "pulley", mount: "ceiling", x: -0.65, y: 0.02, z: 0.52, yaw: 0.16 },
      { id: "weights", mount: "ceiling", x: 0.42, y: 0.02, z: 0.62, yaw: -0.09 },
      { id: "lift", mount: "debris", x: 0, y: 0.002, z: 0.9 },
    ],
  },
  {
    id: "grave",
    bones: { scale: 0.55, yaw: -0.33, x: 0.17, z: 0.6 },
    pieces: [
      { id: "skull", mount: "wall", x: 0.24, y: 1.56, z: -0.08 },
      { id: "column", mount: "floor", x: -0.65, y: 0.002, z: 0.42, yaw: 0.12, scale: 0.95 },
      { id: "grave", mount: "debris", x: 0, y: 0.002, z: 0.9 },
    ],
  },
];
type Anchor = { room: string; matrix: THREE.Matrix4 };

// A mesh can occur more than once in one bay, or in several bays.
const capacity = new Map<AncientProp, number>();
for (const { pieces } of ancientRooms)
  for (const { id } of pieces) capacity.set(id, (capacity.get(id) ?? 0) + 1);

export class AncientProps {
  private readonly batches = new Map<string, Batch>();
  private readonly anchors: Anchor[] = [];
  private readonly previous = new THREE.Vector3();
  private readonly temp = new THREE.Matrix4();
  private initialized = false;
  private moving = false;
  private readonly stamp = new THREE.Object3D();
  constructor(
    private readonly material: THREE.MeshStandardMaterial,
    private readonly attach: (mesh: THREE.InstancedMesh) => void,
  ) {}

  furnish(
    room: AncientRoom,
    x: number,
    z: number,
    yaw: number,
    height: number,
    solid: (bounds: THREE.Box3) => void,
  ) {
    const anchor = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    this.anchors.push({ room: room.id, matrix: anchor });
    for (const piece of room.pieces) {
      const { id, mount } = piece;
      const y = piece.y + (mount === "ceiling" ? height : 0);
      const p = new THREE.Vector3(piece.x, y, piece.z).applyMatrix4(anchor);
      const bounds = this.place(id, mount, p.x, p.y, p.z, yaw + (piece.yaw ?? 0), piece.scale ?? 1);
      if (mount === "floor") solid(bounds);
    }
    return room.pieces.length;
  }
  private place(
    id: AncientProp,
    mount: Mount,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
  ) {
    // A reused model needs a different pivot when its mount changes.
    const key = id + "/" + mount;
    let batch = this.batches.get(key);
    if (!batch) {
      const make = (level: number) => {
        const mesh = new THREE.InstancedMesh(
          decode(id, mount, level),
          this.material,
          capacity.get(id)!,
        );
        mesh.name = "Ancient " + id + (level ? " distant" : " near");
        // All rooms share this material, even when their batches start hidden.
        mesh.userData.warmupVariant = "ancient-props";
        if (mount === "debris") mesh.userData.ancientDebris = id;
        else mesh.userData.ancientProp = { id, mount, level };
        mesh.count = 0;
        mesh.receiveShadow = true;

        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.attach(mesh);
        return mesh;
      };
      batch = { id, mount, near: make(0), far: make(1), placements: [] };
      this.batches.set(key, batch);
    }
    const stamp = this.stamp;
    stamp.position.set(x, y, z);
    stamp.rotation.set(0, yaw, 0);
    stamp.scale.setScalar(scale);
    stamp.updateMatrix();
    const matrix = stamp.matrix.clone();
    batch.placements.push({ matrix, level: "near", phase: x * 0.71 + z, swing: 0 });
    batch.near.setMatrixAt(batch.near.count++, matrix);
    const geometry = batch.near.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    return geometry.boundingBox!.clone().applyMatrix4(matrix);
  }

  addCeilingHaze(beams: readonly THREE.Mesh[], height: number) {
    // A soft layer under the vault sits behind the opaque bars in depth.
    // Both the chain and the cage can occlude it without emitting light.
    const centers = new Array<THREE.Vector3>();
    for (const batch of this.batches.values()) {
      if (batch.mount !== "ceiling") continue;
      for (const p of batch.placements)
        centers.push(new THREE.Vector3().setFromMatrixPosition(p.matrix));
    }
    for (const beam of beams) {
      const hook = beam.getObjectByName("Shaft chain");
      if (hook)
        centers.push(hook.position.clone().applyQuaternion(beam.quaternion).add(beam.position));
    }
    if (!centers.length) return;
    const layer = new THREE.CircleGeometry(2.75, 20);
    layer.rotateX(Math.PI / 2);
    const rgba = new Float32Array(layer.getAttribute("position").count * 4).fill(1);
    for (let i = 7; i < rgba.length; i += 4) rgba[i] = 0;
    layer.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
    const mist = new THREE.InstancedMesh(
      layer,
      new THREE.MeshBasicMaterial({
        color: 0x8294a1,
        transparent: true,
        vertexColors: true,
        depthWrite: false,
        opacity: 0.086,
        blending: THREE.AdditiveBlending,
      }),
      centers.length,
    );
    mist.name = "Dust under the vault";
    centers.forEach((v, i) =>
      mist.setMatrixAt(i, this.temp.makeTranslation(v.x, height - 0.08, v.z)),
    );
    this.attach(mist);
  }

  addWebs(geometry: THREE.BufferGeometry, material: THREE.Material, height: number) {
    const webs = new THREE.InstancedMesh(geometry, material, this.anchors.length);
    webs.name = "Ancient snagged webs";
    webs.renderOrder = 3;
    const transform = new THREE.Matrix4();
    this.anchors.forEach(({ room, matrix }, i) => {
      const high = room === "prison" || room === "lift";
      const size = high ? 0.48 : 0.28;
      transform
        .makeRotationY(-0.73)
        .scale(new THREE.Vector3(size, size, size))
        .setPosition(high ? -0.98 : -0.74, high ? height - 0.018 : 0.86, 0.01)
        .premultiply(matrix);
      webs.setMatrixAt(i, transform);
    });
    this.attach(webs);
  }

  addContact(texture: THREE.Texture) {
    // Floor solids already receive a contact shadow from the collider.
    const grime = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0.74,
      }),
      // Up to five streaks per wall piece, plus the bay marks.
      this.anchors.length * 14 +
        Array.from(this.batches.values()).reduce(
          (n, b) => n + (b.mount === "wall" ? 5 * b.placements.length : 0),
          0,
        ),
    );
    grime.name = "Ancient shadows and rust trails";
    grime.count = 0;
    const local = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const batch of this.batches.values()) {
      const { id } = batch;
      if (batch.mount !== "wall") continue;
      const [width, height] = source[id].size;
      for (const { matrix } of batch.placements) {
        const dab = (x: number, y: number, w: number, h: number, tint: number) => {
          local
            .makeScale(w, h, 1)
            .setPosition(x, y, id === "skull" ? 0.105 : 0.044)
            .premultiply(matrix);
          grime.setMatrixAt(grime.count, local);
          grime.setColorAt(grime.count++, color.setHex(tint));
        };
        dab(0, -0.04, width! * 1.62, height! * 1.52, 0x251e19);
        if (id !== "skull") {
          for (const side of [-1, 1]) {
            const offset = side * width! * 0.33;
            dab(offset, -0.12, 0.18, 1.14, 0x983814);
            dab(offset + 0.025, -0.36, 0.048, side < 0 ? 1.4 : 1.03, 0xbf5026);
          }
        }
      }
    }
    // Pool the small marks into the same contact pass. Their positions use
    // the local axes of the wall bay, including when the bay faces west.
    for (const { room, matrix } of this.anchors) {
      const mark = (
        x: number,
        y: number,
        w: number,
        h: number,
        tint: number,
        angle = 0,
        floor = false,
      ) => {
        local.makeRotationZ(angle).scale(new THREE.Vector3(w, h, 1));
        if (floor) local.premultiply(this.temp.makeRotationX(-Math.PI / 2));
        local.setPosition(x, floor ? 0.009 : y, floor ? y : 0.02).premultiply(matrix);
        grime.setMatrixAt(grime.count, local);
        grime.setColorAt(grime.count++, color.setHex(tint));
      };
      mark(-0.06, 0.47, 2.95, 2.1, 0x392b20, 0, true);
      mark(0.22, 0.49, 2.75, 1.68, 0x211716);
      mark(0.42, 0.78, 1.45, 0.71, 0x97886e, -0.34, true);
      if (room === "grave") {
        for (const x of [0.09, 0.38]) {
          mark(x, 1.26, 0.098, 1.18, 0x150e0d, 0.05);
          mark(x + 0.025, 0.91, 0.042, 0.87, 0x240f09, -0.028);
        }
      } else if (room === "prison") {
        mark(-0.6, 0.69, 1.01, 0.61, 0x4d120e, -0.3, true);
        mark(-0.27, 0.86, 0.41, 0.33, 0x591811, 0.33, true);
        mark(-0.77, 0.83, 0.35, 1.23, 0x561612, 0.05);
        mark(0.62, 1.53, 0.082, 0.69, 0xe5cfa3);
        mark(0.62, 1.75, 0.22, 0.14, 0xf8dda5);
      } else if (room === "lift") {
        mark(0.75, 0.72, 0.94, 0.69, 0x100e0c, 0, true);
        for (let i = 0; i < 5; i++) {
          const a = i * 2.39;
          const x = 0.75 - 0.34 * Math.sin(a),
            z = 0.72 - 0.34 * Math.cos(a);
          mark(x, z, 0.038, 0.84, 0x080707, a, true);
          mark(
            x - 0.28 * Math.sin(a),
            z - 0.28 * Math.cos(a),
            0.023,
            0.51,
            0x130f0a,
            a + 0.43,
            true,
          );
        }
      }
    }

    if (grime.count) this.attach(grime);
  }

  update(viewer: THREE.Vector3Like, dt: number, elapsed: number, shot: number, reduced: boolean) {
    const stationary =
      this.initialized && viewer.x === this.previous.x && viewer.z === this.previous.z;
    if (stationary && !this.moving && !shot) return;
    this.moving = false;
    const speed =
      this.initialized && dt > 0
        ? Math.hypot(viewer.x - this.previous.x, viewer.z - this.previous.z) / dt
        : 0;
    this.previous.copy(viewer);
    this.initialized = true;
    const impulse = Math.max(Math.min(1, shot * 3), THREE.MathUtils.smoothstep(speed, 3.8, 7));
    for (const { near, far, placements, mount } of this.batches.values()) {
      // Keep static buffers resident until a placement crosses a distance band.
      let dirty = false;
      let changedLevel = false;
      for (const p of placements) {
        const e = p.matrix.elements;
        const d2 = (viewer.x - e[12]!) ** 2 + (viewer.z - e[14]!) ** 2;
        const level =
          d2 > 28 * 28 ? "hidden" : d2 > (p.level === "far" ? 7 * 7 : 8 * 8) ? "far" : "near";
        if (p.level !== level) changedLevel = true;
        p.level = level;
        if (mount === "ceiling") {
          const swing =
            reduced || level === "hidden"
              ? 0
              : Math.max(p.swing * Math.exp(-dt * 2.4), impulse * Math.max(0, 1 - d2 / 100));
          if (p.swing || swing > 0.002) dirty = true;
          p.swing = swing > 0.002 ? swing : 0;
          if (p.swing) this.moving = true;
        }
      }
      if (!changedLevel && !dirty) continue;
      near.count = far.count = 0;
      for (const p of placements) {
        if (p.level === "hidden") continue;
        const mesh = p.level === "far" ? far : near;
        const matrix = p.swing
          ? this.temp
              .makeRotationZ(Math.sin(elapsed * 4.5 + p.phase) * p.swing * 0.092)
              .premultiply(p.matrix)
          : p.matrix;
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      for (const mesh of [near, far]) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        // The swing stays within 0.12 m of vertical. Allow both extremes
        // so animation never has to rebuild a batch bound on its own.
        if (changedLevel || !mesh.boundingSphere) {
          mesh.computeBoundingSphere();
          if (mount === "ceiling") mesh.boundingSphere!.radius += 0.26;
        }
      }
    }
  }
}
