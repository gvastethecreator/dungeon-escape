import * as THREE from "three";
import { loadModel } from "./LoadModel";
import type { ChestKit } from "./RoomPropFactory";

const [room, { chestEye }] = await Promise.all([
  loadModel("/assets/models/ancient-room.glb"),
  import("./LivingEye"),
]);

// Preserve the old horizontal collision envelopes in each socket's local
// space. The walkable top tracks the height of the new model.
const footprints = {
  bookshelf: [1.026662, -0.3162, 0.340845],
  "ossuary-cabinet": [0.610398, -0.387324, 0.456],
  pedestal: [0.6232, -0.6232, 0.6232],
} as const;

export function fitAncientFootprint(bounds: THREE.Box3, kind: keyof typeof footprints) {
  const [halfWidth, back, front] = footprints[kind];
  bounds.min.set(-halfWidth, bounds.min.y, back);
  bounds.max.set(halfWidth, bounds.max.y, front);
}

// Keep the grain visible under the torch and retain the cool bounce of
// unlit rooms. Both renderers use the same standard material channels.
room.scene.traverse((mesh) => {
  if (!(mesh instanceof THREE.Mesh)) return;
  const material: THREE.MeshStandardMaterial = mesh.material;
  material.userData.sharedDungeonMaterial = true;
  material.normalScale.setScalar(0.76);
  material.roughness = 1;
  material.metalness = 0.53;
  if (material.name === "Old oak and iron") {
    material.color.setRGB(0.42, 0.65, 0.81);
    material.emissiveMap = material.map;
    material.emissive.setRGB(0.013, 0.022, 0.032);
  } else {
    material.color.setRGB(0.43, 0.59, 0.73);
  }
});

// Parts are grounded at their footprint centre. Preserve the source aspect
// ratio unless a socket or clearance imposes a specific width and depth.
function part(name: string, height: number, width?: number, depth?: number) {
  const source = room.scene.getObjectByName(name);
  if (!(source instanceof THREE.Mesh) || !(source.material instanceof THREE.MeshStandardMaterial))
    throw new Error("Missing Ancient part " + name);
  const material: THREE.MeshStandardMaterial = source.material;
  const geometry: THREE.BufferGeometry = source.geometry.clone();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const scale = height / size.y;
  geometry.scale(width ? width / size.x : scale, scale, depth ? depth / size.z : scale);
  if (name === "bones" || name === "shelf" || name === "pedestal")
    material.userData.excavated = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Ancient " + name;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function doorSurround(opening: number, height: number) {
  return part("frame", height / 0.85, opening / 0.69, 0.66);
}

export function doorLeaf(side: number, width: number, height: number) {
  const leaf = part("leaf", height + 0.022, width * 1.05, 0.21);
  const g = leaf.geometry;
  if (side > 0) {
    // Reverse the winding once here. Instanced transforms must stay positive.
    g.scale(-1, 1, 1);
    const indices = g.index!.array;
    for (let i = 0; i < indices.length; i += 3) {
      const first = indices[i];
      indices[i] = indices[i + 2];
      indices[i + 2] = first;
    }
  }
  leaf.position.x = -side * width * 0.49;
  return leaf;
}

// The cabinet, shelving and carved boards share one atlas. Keep its UVs
// when merging loose furniture with the floor's static batches.
export const carvedOak = (
  room.scene.getObjectByName("bones") as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >
).material;
carvedOak.userData.excavated = true;

export function ancientFurniture(kind: "bookshelf" | "ossuary-cabinet") {
  const root = new THREE.Group();
  root.add(kind === "bookshelf" ? part("shelf", 2.03) : part("bones", 2.05));
  return root;
}

export function ancientPlinth() {
  return part("pedestal", 0.52, 0.76, 0.76);
}

// The gameplay anchor, reward trajectory and hinge use chest-local units.
const rim = 0.59;
const halfDepth = 0.408;
export function ancientChest(): ChestKit {
  const root = new THREE.Group(),
    lid = new THREE.Group();
  root.userData.ancientChest = true;
  lid.name = "Ancient chest hinge";
  lid.position.set(0, rim, -halfDepth);
  const top = part("lid", 1 - rim, 1.17, 2 * halfDepth);
  top.position.z = halfDepth;
  const lock = part("lock", 0.25, 0.21, 0.06);
  lock.position.set(0, -0.12, halfDepth * 2);
  lid.add(top, lock);
  // Corner posts stand above the lip. Close the lid against the planks.
  root.add(part("box", rim / 0.895, 1.17, halfDepth * 2), lid);
  return { root, lid };
}

export function attachEye(chest: ChestKit, seed = 0) {
  const watcher = chestEye(0.34, seed);
  const eye = watcher.root;
  const rest = chest.lid.position.clone();
  const depth = -rest.z;
  const local = new THREE.Vector3();
  const axis = new THREE.Vector3(1, 0, 0);
  const arm = new THREE.Vector3();
  let yaw = 0;
  let face = 0;
  let reach = depth;

  // The eye rolls over the curved lid as the player circles the case.
  // Only the jaw chooses a discrete edge, and only once the player opens it.
  function lookOverRim(open: number, angle: number) {
    const x = Math.sin(yaw);
    // Clear the raised bands between the lock and the end cap, then dip
    // under the horn in profile.
    const band = 0.054 * Math.sin(Math.PI * x) ** 2;
    const cap = THREE.MathUtils.smoothstep(Math.abs(x), 0.9, 1);
    const lerp = THREE.MathUtils.lerp;
    eye.rotation.set(-0.49 - angle + 0.25 * open, lerp(yaw, face, open), 0, "YXZ");
    eye.position.set(
      lerp(0.7 * x, Math.sin(face) * (reach + 0.138), open),
      lerp(0.275 + 0.19 * x * x + 0.74 * band - 0.26 * cap, -0.045, open),
      depth +
        lerp((depth - 0.044 + 0.72 * band) * Math.cos(yaw), Math.cos(face) * (reach + 0.138), open),
    );
  }
  lookOverRim(0, 0);
  // The hand torch can reach the cornea at arm's length. Keep the gate's
  // materials intact while exposing the iris for that much shorter distance.
  eye.traverse((mesh) => {
    if (!(mesh instanceof THREE.InstancedMesh)) return;
    const surface: THREE.MeshStandardMaterial = mesh.material.clone();
    surface.userData.sharedDungeonMaterial = false;
    surface.color.setRGB(0.31, 0.55, 0.69);
    surface.roughness = 0.8;
    surface.emissiveMap = surface.map;
    surface.emissive.setScalar(mesh.name === "Eyeball" ? 3.8 : 0.25);
    mesh.material = surface;
  });
  const fangs = new THREE.Group();
  const upper = part("jaw", 0.312, 0.98, 0.075);
  upper.rotation.z = Math.PI;
  fangs.position.z = depth;
  upper.position.set(0, 0.036, depth - 0.102);
  const lining = part("lining", 0.53, 0.28, 0.17);
  lining.position.set(-0.08, -0.41, 0.59 - depth);
  fangs.add(upper, lining);
  chest.lid.add(eye, fangs);
  const lower = part("jaw", 0.268, 0.9, 0.068);
  // Keep both rows readable after the chest light dies away.
  const enamel = upper.material.clone();
  enamel.userData.sharedDungeonMaterial = false;
  enamel.emissiveMap = enamel.map;
  enamel.emissive.setRGB(2.55, 2.08, 1.64);
  upper.material = lower.material = enamel;
  lower.position.set(0.012, rim - 0.036, 0.33);
  chest.root.add(lower);
  fangs.visible = lower.visible = false;
  return {
    eye,
    shut: watcher.shut,
    snapOpen: watcher.snapOpen,
    fangs,
    age: -1,
    bitten: false,
    watch(player: THREE.Vector3Like, dt: number, torch: boolean, calm: boolean) {
      if (!this.bitten && this.age < 0) {
        chest.root.worldToLocal(local.copy(player));
        yaw = Math.atan2(local.x, local.z);
        lookOverRim(0, 0);
      }
      watcher.look(dt, player, torch, calm);
    },
    beginBite() {
      this.age = 0;
      const quarter = Math.round(yaw / (Math.PI / 2));
      const side = Math.abs(quarter) === 1;
      face = quarter * (Math.PI / 2);
      reach = side ? 0.61 : depth;
      const x = Math.sin(face),
        z = Math.cos(face);
      axis.set(z, 0, -x);
      arm.set(x * reach, 0, z * reach - depth);
      fangs.rotation.y = lower.rotation.y = face;
      upper.position.z = reach - 0.102;
      lining.position.z = reach - 0.15;
      fangs.scale.x = lower.scale.x = side ? 0.65 : 1;
      lower.position.x = x * (reach - 0.04) + z * 0.012;
      lower.position.z = z * (reach - 0.04) - x * 0.012;
      watcher.snapOpen();
    },
    // Rock the lid about the opposite rim. The planks, collision and
    // reward socket all stay put. A longer side stroke needs less angle.
    swingLid(openness: number, swing: number) {
      const angle =
        reach === depth
          ? swing
          : swing *
            THREE.MathUtils.lerp(depth / reach, 1, THREE.MathUtils.smoothstep(openness, 0.68, 1));
      // Keep a gap between the teeth even on the shallow reduced-motion bite.
      fangs.scale.y = lower.scale.y = Math.min(1, openness / 0.56);
      chest.lid.quaternion.setFromAxisAngle(axis, angle);
      chest.lid.position.copy(arm).applyQuaternion(chest.lid.quaternion).sub(arm).add(rest);
      lookOverRim(openness, angle);
    },
    reveal(show: boolean) {
      fangs.visible = lower.visible = show;
    },
  };
}
