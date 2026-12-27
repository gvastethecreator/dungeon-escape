import * as THREE from "three";
import source from "./AncientProps.generated.json";

export type AncientProp = keyof typeof source;
type Mount = "floor" | "wall" | "ceiling";
interface Placement {
  matrix: THREE.Matrix4;
  level: "near" | "far" | "hidden";
  phase: number;
  swing: number;
}
interface Batch {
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

export const ancientRoomLimit = 12;
export const ancientRooms = [
  { wall: "tools", floor: "crate", ceiling: "pulley" },
  { wall: "cuffs", floor: "barrel", ceiling: "cage" },
  { wall: "skull", floor: "column", ceiling: "weights" },
] as const;

export class AncientProps {
  private readonly batches = new Map<AncientProp, Batch>();
  private readonly previous = new THREE.Vector3();
  private readonly temp = new THREE.Matrix4();
  private initialized = false;
  private moving = false;
  private readonly stamp = new THREE.Object3D();
  constructor(
    private readonly material: THREE.MeshStandardMaterial,
    private readonly attach: (mesh: THREE.InstancedMesh) => void,
  ) {}

  place(
    id: AncientProp,
    mount: Mount,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
  ) {
    let batch = this.batches.get(id);
    if (!batch) {
      const make = (level: number) => {
        const mesh = new THREE.InstancedMesh(
          decode(id, mount, level),
          this.material,
          ancientRoomLimit,
        );
        mesh.name = "Ancient " + id + (level ? " distant" : " near");
        mesh.userData.ancientProp = { id, mount, level };
        mesh.count = 0;
        mesh.receiveShadow = true;

        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.attach(mesh);
        return mesh;
      };
      batch = { mount, near: make(0), far: make(1), placements: [] };
      this.batches.set(id, batch);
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
      ancientRoomLimit * 5,
    );
    grime.name = "Ancient shadows and rust trails";
    grime.count = 0;
    const local = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const [id, batch] of this.batches) {
      if (batch.mount !== "wall") continue;
      const [width, height] = source[id].size;
      for (const { matrix } of batch.placements) {
        const dab = (x: number, y: number, w: number, h: number, tint: number) => {
          local.makeScale(w, h, 1).setPosition(x, y, 0.044).premultiply(matrix);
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
