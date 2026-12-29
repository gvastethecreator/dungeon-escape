import type { KeyRoute } from "./KeyRoute";
import * as T from "three";
import type { BiomeId } from "../systems/BiomeIdentity";

const smooth = T.MathUtils.smoothstep;
const tau = 2 * Math.PI;
const count = 72;
const steps = 22;

// Both the cut flakes and the fine, twisted trails use the lantern's glass.
// Fixed buffers keep the first extraction on the same path as the last.
function stream(vertices: number, material: T.MeshBasicMaterial) {
  const geometry = new T.BufferGeometry();
  const pos = new T.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(T.DynamicDrawUsage);
  const tint = new T.BufferAttribute(new Float32Array(vertices * 4), 4).setUsage(
    T.DynamicDrawUsage,
  );
  geometry.setAttribute("position", pos);
  geometry.setAttribute("color", tint);
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.userData.vfxOnly = true;
  let cursor = 0;
  function vertex(x: number, y: number, z: number, light: number, alpha: number) {
    pos.setXYZ(cursor, x, y, z);
    tint.setXYZW(cursor++, light, light, light, alpha);
  }
  function flush() {
    geometry.setDrawRange(0, cursor);
    mesh.visible = cursor > 0;
    pos.needsUpdate = tint.needsUpdate = true;
    cursor = 0;
  }
  return { mesh, vertex, flush };
}

export function keyBurst(biome: BiomeId, material: T.MeshBasicMaterial) {
  const root = new T.Group();
  const flakes = stream(count * 24, material),
    silk = stream(3 * steps * 18, material);
  root.add(flakes.mesh, silk.mesh);
  const ice = biome === "frost" || biome === "obsidian";
  const coal = biome === "molten" || biome === "ash" || biome === "iron";
  const spores = biome === "fungal" || biome === "verdant" || biome === "sunken";
  const dust = !ice && !coal && !spores;
  const seed = Float32Array.from(
    { length: count },
    (_, i) => 0.5 + 0.5 * Math.sin(i * 71.31 + Math.cos(i * 5.88) * 4),
  );
  const tip = new T.Vector3();
  const end = new T.Vector3();
  const start = new T.Vector3();
  const axis = new T.Vector3(),
    normal = new T.Vector3(),
    binormal = new T.Vector3();
  const previousAxis = new T.Vector3();
  const transport = new T.Quaternion();
  const corners = Array.from({ length: 6 }, () => new T.Vector3());
  function grain(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    tilt: number,
    glint: number,
    alpha: number,
  ) {
    const dx = Math.cos(tilt),
      dy = Math.sin(tilt);
    let u = r * dx,
      v = r * dy;
    for (let j = 1; j <= 4; j++) {
      const a = (j * Math.PI) / 2;
      const w = r * Math.cos(a),
        depth = r * Math.sin(a);
      const k = j === 1 ? glint * 2.4 : j === 2 ? glint * 0.42 : glint;
      for (let side = -1; side <= 1; side += 2) {
        flakes.vertex(x + u, y + v, z + r * Math.sin(a - Math.PI / 2), k, alpha);
        flakes.vertex(x + w * dx, y + w * dy, z + depth, k, alpha);
        flakes.vertex(x - side * h * dy, y + side * h * dx, z, side > 0 ? k * 2 : k * 0.16, alpha);
      }
      u = w * dx;
      v = w * dy;
    }
  }
  function join(j: number, alpha: number) {
    if (j)
      for (let l = 0; l < 3; l++) {
        const n = (l + 1) % 3;
        const c = l === 0 ? 6 : 2;
        const p = corners[l],
          u = corners[n],
          v = corners[l + 3],
          w = corners[n + 3];
        silk.vertex(p.x, p.y, p.z, c, alpha);
        silk.vertex(u.x, u.y, u.z, c, alpha);
        silk.vertex(v.x, v.y, v.z, c, alpha);
        silk.vertex(v.x, v.y, v.z, c, alpha);
        silk.vertex(u.x, u.y, u.z, c, alpha);
        silk.vertex(w.x, w.y, w.z, c, alpha);
      }
    for (let l = 0; l < 3; l++) corners[l].copy(corners[l + 3]);
  }
  function thread(t: number, power: number, alpha: number) {
    axis.subVectors(end, start);
    const length = axis.length();
    if (length < 0.035) return;
    axis.normalize();
    // Parallel transport keeps each strand on its own side when the
    // moving hand crosses vertical or swings behind the socket.
    if (!previousAxis.lengthSq()) normal.set(1, 0, 0);
    else normal.applyQuaternion(transport.setFromUnitVectors(previousAxis, axis));
    normal.addScaledVector(axis, -normal.dot(axis)).normalize();
    previousAxis.copy(axis);
    binormal.crossVectors(axis, normal);
    for (let k = 0; k < (power === 4 ? 3 : power >= 2 ? 2 : 1); k++) {
      for (let j = 0; j <= steps; j++) {
        const q = j / steps,
          envelope = Math.sin(Math.PI * q);
        const a = 2.45 * q + k * 2.4 + t * 4.1;
        const sag = envelope * Math.min(0.145, length * 0.12);
        tip
          .lerpVectors(start, end, q)
          .addScaledVector(normal, Math.cos(a) * sag)
          .addScaledVector(binormal, Math.sin(a) * sag);
        tip.y += sag * 0.24;
        const radius = (k ? 0.0024 : 0.0034) * envelope * (1 + power * 0.18);
        for (let l = 0; l < 3; l++) {
          const angle = (tau * l) / 3;
          corners[l + 3]
            .copy(tip)
            .addScaledVector(normal, Math.sin(angle) * radius)
            .addScaledVector(binormal, Math.cos(angle) * radius);
        }
        join(j, alpha);
      }
    }
  }
  // Compress the stone tether and the travelling wake the same way
  // near the eye. A soft limit keeps the tail moving as it catches up.
  function reach(span: number, gap: number) {
    const limit = Math.max(0, gap - 0.42);
    return span <= limit ? span : limit + 0.14 * Math.tanh((span - limit) / 0.14);
  }
  function play(
    t: number,
    power: number,
    position: T.Vector3,
    reduced: boolean,
    connected: number,
    eye: T.Vector3,
  ) {
    root.visible = !reduced && t < 1;
    if (!root.visible) {
      previousAxis.setScalar(0);
      return;
    }
    const release = smooth(t, 0.11, 0.35);
    const launch = smooth(t, 0.61, 0.96);
    start.set(0, 0.98, 0).lerp(position, launch);
    end.copy(position);
    // A dash can leave the stand several metres behind. Break the tether
    // from that end so it cannot stretch across the player's whole view.
    const span = start.distanceTo(end);
    const length = span > 1.35 ? 1.35 + 0.3 * Math.tanh((span - 1.35) / 0.3) : span;
    if (span) start.lerp(end, 1 - reach(length, eye.distanceTo(end)) / span);
    thread(
      t,
      power,
      smooth(t, 0.06, 0.21) *
        (1 - smooth(t, 0.82, 1)) *
        0.63 *
        connected *
        smooth(span, 0.035, 0.18),
    );
    const total = 16 + power * 9 + (power === 4 ? 20 : 0);
    for (let i = 0; i < total; i++) {
      const b = seed[i],
        c = seed[(i + 13) % count];
      // On the fourth extraction a second current breaks from the bow.
      const wake = i >= 52;
      const age = wake ? (t - 0.37 - 0.2 * b) / 0.41 : (t - 0.055 - 0.21 * b) / (0.47 + c * 0.18);
      if (age <= 0 || age >= 1) continue;
      // Pull fragments into the teeth, then release them with the turn.
      const snap = smooth(age, 0.09, 0.17);
      const drift = snap * (1 - Math.pow(1 - age, 3));
      const wind = i % 3 === 0;
      const a = i * 2.4 + drift * (spores ? 1.7 : 0.56);
      const radius =
        0.11 + (1 - snap) * (0.14 + b * 0.17) + drift * (0.3 + 0.34 * c + 0.065 * power);
      const y = 0.95 + age * (1.4 + 0.48 * c - age * (ice ? 1.78 : spores ? 0.64 : 1.18));
      tip.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
      if (wake)
        tip
          .copy(position)
          .lerp(start, drift * 0.76)
          .addScaledVector(normal, Math.sin(a) * age * 0.35)
          .addScaledVector(binormal, Math.cos(a) * age * 0.32);
      else if (wind) tip.lerp(position, drift * 0.8 * release * connected);
      const glint = 1 + 0.88 * Math.exp(-Math.abs(age - 0.21 - 0.12 * b) * 17);
      const scale = (0.006 + c * 0.009) * (1 + power * 0.085) * Math.sin(Math.PI * age) * glint;
      grain(
        tip.x,
        tip.y,
        tip.z,
        scale * (coal ? 0.54 : 1),
        scale * (ice ? 3.7 : coal ? 2.7 : spores ? 1.18 : 1.5),
        ice ? a + age * 5 : coal ? 0.34 * Math.sin(a) : a,
        (coal ? 5 : dust ? 2.7 : 2.8) * glint,
        1 - age * age,
      );
    }
    flakes.flush();
    silk.flush();
  }
  // Sample the actual bends by distance so the wake stays fine at low frame rates.
  function trail(route: KeyRoute, distance: number, origin: T.Vector3, alpha: number) {
    root.visible = alpha > 0;
    if (!root.visible) return;
    flakes.mesh.visible = false;
    const length = Math.min(distance, 1.48);
    const span = route.viewer
      ? reach(length, route.at(distance, tip).distanceTo(route.viewer))
      : length;
    for (let i = 0; i <= steps; i++) {
      const u = 1 - i / steps;
      route.at(distance - span * (1 - u), tip).sub(origin);
      const r = 0.011 * u;
      for (let l = 0; l < 3; l++) {
        const a = (l * tau) / 3;
        corners[l + 3]!.set(
          tip.x + r * Math.cos(a),
          tip.y + r * Math.sin(a),
          tip.z + r * Math.cos(a + 0.78),
        );
      }
      join(i, alpha * u * u);
    }
    silk.flush();
  }
  root.visible = false;
  return { root, play, trail };
}
