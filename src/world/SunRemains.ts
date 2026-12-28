import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";

const n = 44,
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
  private readonly melt = new Float32Array(count);
  private readonly grain = new Float32Array(count);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private captured = false;

  constructor(atlas?: THREE.Texture) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.vertices);
    g.setAttribute("uv", this.uv);
    g.setAttribute("color", this.tint);
    const faces: number[] = [];
    for (let i = 0; i < count; i++) {
      const x = i % stride,
        y = Math.floor(i / stride);
      this.melt[i] =
        0.5 +
        0.23 * Math.sin(x * 0.49 + 0.5 * Math.cos(y * 0.33)) +
        0.16 * Math.sin(x * 0.78 + y * 0.15) +
        0.08 * Math.cos(y * 0.42);
      this.grain[i] =
        0.5 +
        0.24 * Math.sin(x * 1.7 + Math.sin(y * 0.9)) +
        0.16 * Math.sin(x * 0.64 + y * 0.82) +
        0.1 * Math.sin(i * 59);
      if (x === n || y === n) continue;
      for (const j of [i + count, i])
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

  update(t: number, opacity: number, lamp: THREE.Vector3, origin: THREE.Vector3) {
    this.mesh.visible = this.captured && t >= 0 && t < 1.48;
    if (!this.mesh.visible) return;
    const m = this.pose.elements,
      power = 1 - ease(t, 0.01, 0.16);
    const fall = ease(t, 0.19, 0.96),
      cool = ease(t, 0.56, 1.36);
    for (let i = 0; i < count; i++) {
      const x = (i % stride) / n - 0.5,
        v = Math.floor(i / stride) / n,
        g = this.grain[i]!,
        channel = this.melt[i]!;
      // Hot channels buckle first. Material flows downhill, then fans out on impact.
      const front = t * 1.65 + v * 0.45 + g * 0.33 - 0.55;
      const burn = ease(front, -0.11, 0.11);
      const heat =
        (1 - Math.min(1, Math.abs(front) * 6)) ** 2 + ease(g, 0.56, 0.87) * burn * (1 - cool);
      const flow = ease(t, 0.12 + channel * 0.14, 0.87 + channel * 0.14);
      const width = (1 + fall * (1.2 - v)) * (x + 0.075 * flow * (channel - 0.5));
      const y0 = Math.max(0.015, m[13] + (v - 0.5) * m[5] + x * m[1]);
      const y = Math.max(0.02, y0 * (1 - flow) + flow * (0.032 + channel * 0.044) * (1 - cool));
      const depth = flow * ((channel - 0.5) * 0.22 + 0.74 * (v - 0.4));
      const px = m[0] * width + m[8] * depth,
        pz = m[2] * width + m[10] * depth;
      this.vertices.setXYZ(i, px, y, pz);
      const lump = opacity * (1 - ease(t, 0.87 + g * 0.32, 1.48));
      const coal = 0.045 + (1 - burn) * 1.32;
      this.tint.setXYZW(
        i,
        coal + power * 8 + heat * 48,
        coal + power * 3.9 + heat * 6,
        coal + power * 0.85 + heat * 0.27,
        lump,
      );
      const projection = Math.min(1.75, y / Math.max(0.25, lamp.y - origin.y - y));
      this.vertices.setXYZ(
        count + i,
        px + (px + origin.x - lamp.x) * projection,
        0.031,
        pz + (pz + origin.z - lamp.z) * projection,
      );
      this.tint.setXYZW(count + i, 0, 0, 0, lump * (0.65 - 0.34 * fall));
    }
    this.vertices.needsUpdate = this.tint.needsUpdate = true;
  }
}
