import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";

const n = 32,
  stride = n + 1,
  count = stride * stride;
const ease = THREE.MathUtils.smoothstep;

// Capture the last drawn pose before defeat frees the actor. The same moving
// vertices cast a dwindling shadow, with holes preserved by the atlas alpha.
export class SunRemains {
  private readonly pose = new THREE.Matrix4();
  private readonly vertices = new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly tint = new THREE.BufferAttribute(new Float32Array(count * 8), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly uv = new THREE.BufferAttribute(new Float32Array(count * 4), 2);
  private readonly melt = new Float32Array(stride);
  private readonly grain = new Float32Array(count);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private captured = false;

  constructor(atlas?: THREE.Texture) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.vertices);
    g.setAttribute("uv", this.uv);
    g.setAttribute("color", this.tint);
    const faces: number[] = [];
    // Adjacent columns give way at different times, but rows in each
    // column stay ordered until the last visible fragment is consumed.
    for (let x = 0; x <= n; x++)
      this.melt[x] = 0.5 + 0.31 * Math.sin(x * 0.29) + 0.15 * Math.sin(x * 0.46);
    for (let i = 0; i < count; i++) {
      const x = i % stride,
        y = Math.floor(i / stride);
      this.grain[i] =
        0.5 +
        0.24 * Math.sin(x * 1.7 + Math.sin(y * 0.9)) +
        0.16 * Math.sin(x * 0.64 + y * 0.82) +
        0.1 * Math.sin(i * 59);
    }
    // Draw the entire shadow before the body in this transparent pass.
    for (const start of [count, 0])
      for (let j = start; j < start + count - stride; j++) {
        if (j % stride === n) continue;
        faces.push(j, j + 1, j + stride, j + 1, j + stride + 1, j + stride);
      }
    g.setIndex(faces);
    const mat = new THREE.MeshBasicMaterial({
      map: atlas ?? null,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  capture(a: EnemyPresentationActor) {
    this.captured = !!a.batch;
    if (!this.captured) return;
    a.batch.getMatrixAt(a.instanceIndex, this.pose);
    const rect = a.batch.geometry.getAttribute("aEnemyAtlasFrame"),
      j = a.instanceIndex;
    for (let i = 0; i < count; i++) {
      const u = rect.getX(j) + ((i % stride) / n) * rect.getZ(j),
        v = rect.getY(j) + (Math.floor(i / stride) / n) * rect.getW(j);
      this.uv.setXY(i, u, v);
      this.uv.setXY(i + count, u, v);
    }
    this.uv.needsUpdate = true;
  }

  update(t: number, opacity: number, lamp: THREE.Vector3, origin: THREE.Vector3, reduced = false) {
    this.mesh.visible = this.captured && t >= 0 && t < 1.02;
    if (!this.mesh.visible) return;
    const m = this.pose.elements,
      power = 1 - ease(t, 0.01, 0.16);
    const fall = ease(t, 0.18, 0.93);
    // Keep the feet planted as the shoulders buckle, then settle into ash.
    const buckle = reduced ? 0 : ease(t, 0, 0.074) * (1 - ease(t, 0.074, 0.235));
    const shrink = 1 + 0.16 * buckle - 0.17 * fall;
    for (let i = 0; i < count; i++) {
      const x = (i % stride) / n - 0.5,
        v = Math.floor(i / stride) / n,
        g = this.grain[i]!,
        channel = this.melt[i % stride]!;
      const front = t * 1.65 + v * 0.45 + g * 0.33 - 0.55;
      const burn = ease(front, -0.11, 0.11);
      const flow = ease(t, 0.19 + channel * 0.09, 0.78 + channel * 0.16);
      const heat =
        (1 - Math.min(1, Math.abs(front) * 6)) ** 2 +
        ease(g, 0.52 + flow * 0.26, 0.88) * burn * (1 - flow * 0.86);
      const y0 = m[13] + (v - 0.5) * m[5] + x * m[1];
      const y = 0.018 + Math.max(0, y0 - 0.018) * (1 - flow) * (1 - buckle * 0.36);
      const px = m[0] * x * shrink,
        pz = m[2] * x * shrink;
      this.vertices.setXYZ(i, px, y, pz);
      // Erode the crust in patches before it can flatten into a stripe.
      const lump = opacity * (1 - ease(flow, 0.18 + g * 0.56, 0.45 + g * 0.52));
      const coal = 0.035 + (1 - burn) * 1.05;
      const sear = heat * (1 - flow * 0.65);
      this.tint.setXYZW(
        i,
        coal + power * 3.1 + sear * 11.5,
        coal + power * 1.65 + sear * 2.4,
        coal + power * 0.36 + sear * 0.18,
        lump,
      );
      // Keep a directional cast even as the light sinks towards the coals.
      const projection = y / Math.max(1.24, lamp.y - origin.y - 0.66 * y);
      this.vertices.setXYZ(
        count + i,
        px + (origin.x - lamp.x + 0.33 * px) * projection,
        0.031,
        pz + (origin.z - lamp.z + 0.33 * pz) * projection,
      );
      this.tint.setXYZW(count + i, 0, 0, 0, lump * (0.83 - 0.35 * fall));
    }
    this.vertices.needsUpdate = this.tint.needsUpdate = true;
  }
}
