import * as THREE from "three";
import { fleshBeat, fleshClock, fleshMotion } from "./FleshPulse";
import { loadModel } from "./LoadModel";

const model = await loadModel("/assets/models/watcher.glb");
function watcherMesh(name: string) {
  const original = model.scene.getObjectByName(name);
  if (
    !(original instanceof THREE.Mesh) ||
    !(original.material instanceof THREE.MeshStandardMaterial)
  ) {
    throw new Error("Missing watcher part " + name);
  }
  const material: THREE.MeshStandardMaterial = original.material;
  material.userData.sharedDungeonMaterial = true;
  return { geometry: original.geometry as THREE.BufferGeometry, material };
}

export const forgedPlate = watcherMesh("Bolt").material;

export function part(name: string) {
  const source = watcherMesh(name);
  return { geometry: source.geometry.clone(), material: source.material };
}

export interface Socket {
  position: THREE.Vector3;
  orientation: THREE.Quaternion;
  /** Outer lid width, in metres. */
  width: number;
  relief?: number;
  openingHeight?: number;
  seed: number;
  /** Two eyes sharing a fissure turn about its centre. */
  focus?: THREE.Vector3;
}
const smooth = THREE.MathUtils.smoothstep;
const limit = THREE.MathUtils.degToRad(35);

function rhythm(socket: Socket) {
  let seed = socket.seed | 0;
  const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return {
    socket,
    clock: 0,
    lidWeight: -1,
    pupilWeight: -1,
    inverse: socket.orientation.clone().invert(),
    roll,
    phase: roll() * 6.28,
    blink: 7 + roll() * 13,
    depth: 1,
    dart: 2 + roll() * 5,
    lastDart: 0,
    shift: 0,
    yaw: 0,
    pitch: 0,
    pupil: 0.7,
  };
}

// A single socket rides the gate. Stone sockets share two instanced draws.
// Each keeps its own phase even when another eye has just blinked.
export function livingEyes(sockets: Socket[], gate = false, pulse = false) {
  const root = new THREE.Group();
  root.name = "Living eye";
  const globe = part("Globe"),
    lids = part("Lids");
  const eyes = sockets.map(rhythm);
  const ball = new THREE.InstancedMesh(globe.geometry, globe.material, eyes.length);
  const folds = new THREE.InstancedMesh(lids.geometry, lids.material, eyes.length);
  if (gate) {
    ball.material = globe.material.clone();
    delete ball.material.userData.sharedDungeonMaterial;
    ball.material.emissive.setHex(0xffbf48);
    ball.material.emissiveIntensity = 0;
  }
  ball.name = "Eyeball";
  folds.name = "Eyelids";
  root.add(ball, folds);
  const toward = new THREE.Vector3(),
    angle = new THREE.Euler(0, 0, 0, "YXZ"),
    rot = new THREE.Quaternion();
  const matrix = new THREE.Matrix4(),
    mount = new THREE.Matrix4(),
    scale = new THREE.Vector3();
  const origin = new THREE.Vector3();
  // Pivot the globe behind the opening, then compress the full assembly for
  // shallow stone and wood recesses. Rotation stays spherical inside the lid.
  const pivot = new THREE.Vector3(0, 0, -0.245);
  const morph = new THREE.Mesh(globe.geometry, globe.material);
  morph.morphTargetInfluences = [0];
  function pose(mesh: THREE.InstancedMesh, i: number, yaw: number, pitch: number, weight: number) {
    const { position, orientation, width, relief = 1, openingHeight } = eyes[i].socket;
    angle.set(-pitch, yaw, 0, "YXZ");
    rot.setFromEuler(angle);
    // Vertical extent of the unobstructed opening in the baked lid.
    const height = mesh === folds && openingHeight ? openingHeight / 0.25 : width;
    mount.compose(position, orientation, scale.set(width, height, width * relief));
    matrix.compose(mesh === ball ? pivot : origin, rot, scale.setScalar(1));
    mesh.setMatrixAt(i, matrix.premultiply(mount));
    // A texture upload can stall the whole batch. Keep tracking at full
    // precision and accumulate subpixel changes until the shape is visible.
    const eye = eyes[i];
    const key = mesh === ball ? "pupilWeight" : "lidWeight";
    if (eyes.length > 1 && Math.abs(eye[key] - weight) < 1 / 512) return;
    eye[key] = weight;
    morph.morphTargetInfluences![0] = weight;
    mesh.setMorphAt(i, morph);
    mesh.morphTexture!.needsUpdate = true;
    // WebGPU uses the object's uniform for a lone instance.
    if (eyes.length === 1) (mesh.morphTargetInfluences ??= [0])[0] = weight;
  }
  let shut = false;
  function update(
    dt: number,
    head: THREE.Vector3Like,
    torch: boolean,
    calm: boolean,
    travel = 0,
    whisper = 0,
  ) {
    let changed = false;
    for (let i = 0; i < eyes.length; i++) {
      const e = eyes[i];
      toward.copy(head).sub(e.socket.focus ?? e.socket.position);
      // Keep each sleeping eye at its last pose, including mid-blink.
      if (dt > 0 && !gate && toward.lengthSq() > 18 * 18) continue;
      changed = true;
      const clock = (e.clock += dt);
      toward.applyQuaternion(e.inverse);
      const distance = toward.length();
      if (gate && travel > 0 && travel < 1.18) {
        const key = Math.min(3, Math.floor(travel / 0.31));
        toward.set(key % 2 ? 0.54 : -0.54, key < 2 ? 0.46 : -0.46, 0.35);
      }
      const lateral = Math.hypot(toward.x, toward.y);
      const a = Math.min(limit, Math.atan2(lateral, toward.z)) / Math.max(0.001, lateral);
      if (clock >= e.dart) {
        e.lastDart = clock;
        e.dart = clock + 2 + e.roll() * 6;
        e.shift = (e.roll() - 0.5) * 0.036;
      }
      if (clock > e.blink + 0.64) {
        e.blink += 7 + 13 * e.roll();
        e.depth = e.roll() < 0.25 ? 0.48 : 1;
      }
      const blink = clock - e.blink;
      const close = e.depth * smooth(blink, 0, 0.23) * (1 - smooth(blink, 0.27, 0.64));
      const breath = calm ? 0 : 0.018 * Math.sin(clock * 1.49 + e.phase);
      const jitter = calm
        ? 0
        : e.shift * Math.exp(-8 * (clock - e.lastDart)) + 0.0018 * Math.sin(31 * clock + e.phase);
      const follow = 1 - Math.exp(-dt * (calm ? 2.1 : gate && travel > 0 ? 10 : 4.6));
      e.yaw += (toward.x * a - e.yaw) * follow;
      // The aperture is narrower vertically. Keep the iris in sight when
      // looking across a floor or ceiling socket at a grazing angle.
      e.pitch += (toward.y * a * 0.64 - e.pitch) * follow;
      const dark = torch ? smooth(distance, 0.75, 5) : 1;
      e.pupil += (dark - e.pupil) * (1 - Math.exp(-dt * (dark > e.pupil ? 1.35 : 3.8)));
      if (gate) {
        ball.material.emissiveIntensity =
          0.065 * whisper +
          smooth(travel, 0.16, 1.46) * (1 - smooth(travel, 1.51, 1.7)) * (calm ? 0.16 : 0.51);
        ball.material.color
          .copy(globe.material.color)
          .multiplyScalar(1 + ball.material.emissiveIntensity * 18);
      }
      const closing = gate ? smooth(travel, 1.47, 1.66) : 0;
      const beat =
        pulse && !calm && fleshMotion.value > 0
          ? Math.max(0, fleshBeat(fleshClock.value, e.socket.position.x, e.socket.position.z))
          : 0;
      pose(
        ball,
        i,
        e.yaw + jitter,
        e.pitch + 0.36 * jitter,
        e.pupil * (1 - (calm ? 0 : 0.32 * whisper)) * (1 - 0.075 * beat),
      );
      pose(
        folds,
        i,
        0.078 * e.yaw,
        0.095 * e.pitch,
        shut
          ? 1
          : Math.max(close, closing, 0.022 + breath + 0.042 * beat + (calm ? 0 : 0.17 * whisper)),
      );
    }
    if (!changed) return;
    ball.instanceMatrix.needsUpdate = folds.instanceMatrix.needsUpdate = true;
  }
  update(0, toward, false, true);
  function setShut(value: boolean) {
    shut = value;
    for (let i = 0; i < eyes.length; i++) {
      const e = eyes[i];
      if (!value) e.blink = e.clock + 7 + 13 * e.roll();
      pose(folds, i, 0.078 * e.yaw, 0.095 * e.pitch, value ? 1 : 0);
    }
    folds.instanceMatrix.needsUpdate = true;
  }
  return {
    root,
    update,
    skin: lids.material.map,
    shut: () => setShut(true),
    snapOpen: () => setShut(false),
  };
}

/** Attach root to the chest lid. Pass the player's world position to look. */
export function chestEye(width = 0.15, seed = 0) {
  const eye = livingEyes([
    { width, seed, position: new THREE.Vector3(), orientation: new THREE.Quaternion() },
  ]);
  const local = new THREE.Vector3();
  return {
    root: eye.root,
    shut: eye.shut,
    snapOpen: eye.snapOpen,
    look(dt: number, head: THREE.Vector3Like, torch: boolean, calm: boolean) {
      if (dt > 0) eye.update(dt, eye.root.worldToLocal(local.copy(head)), torch, calm);
    },
  };
}
