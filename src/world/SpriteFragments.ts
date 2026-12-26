import * as THREE from "three";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import { MIRROR_CURSE_DURATION_SECONDS } from "../game/MirrorCurse";
import type { CreatureReaction } from "./PowerReactions";

// Clip the live animation cell, so a severed pose and its reflection
// keep the exact silhouette (including holes) of the actor they came from.
export class SpriteFragments {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly vertices = new THREE.BufferAttribute(new Float32Array(96 * 3), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(96 * 2), 2);
  private readonly color = new THREE.BufferAttribute(new Float32Array(96 * 3), 3);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private count = 0;
  private glassCount = 0;
  private readonly glass = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  private readonly panes = new THREE.BufferAttribute(new Float32Array(54 * 3), 3);
  private readonly shimmer = new THREE.BufferAttribute(new Float32Array(54 * 3), 3);
  constructor(map: THREE.Texture) {
    this.geometry.setAttribute("position", this.vertices);
    this.geometry.setAttribute("uv", this.uv);
    this.geometry.setAttribute("color", this.color);
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        map,
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaTest: 0.24,
      }),
    );
    this.mesh.name = "Fractured creature silhouettes";
    this.mesh.frustumCulled = false;
    this.glass.geometry.setAttribute("position", this.panes);
    this.glass.geometry.setAttribute("color", this.shimmer);
    this.glass.frustumCulled = false;
    this.mesh.add(this.glass);
    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.mesh.visible = this.glass.visible = visible;
    if (visible) {
      this.geometry.setDrawRange(0, 3);
      this.glass.geometry.setDrawRange(0, 3);
    }
  }
  begin() {
    this.glassCount = 0;
    this.count = 0;
  }
  private vertex(
    actor: Actor,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    r: number,
    g: number,
    b: number,
  ) {
    const rect = actor.batch.geometry.getAttribute("aEnemyAtlasFrame"),
      i = actor.instanceIndex;
    this.uv.setXY(this.count, rect.getX(i) + u * rect.getZ(i), rect.getY(i) + v * rect.getW(i));
    this.color.setXYZ(this.count, r, g, b);
    this.vertices.setXYZ(this.count++, x, y, z);
  }
  cut(s: CreatureReaction, reduced: boolean) {
    if (this.count + 24 > this.vertices.count) return;
    const a = s.actor,
      t = s.age;
    const gap = THREE.MathUtils.smoothstep(t, 0.104, 0.62) * (reduced ? 0.18 : 1);
    const dim = 1 - THREE.MathUtils.smoothstep(t, 0.42, 0.72);
    const c = Math.cos(a.yaw),
      sn = Math.sin(a.yaw);
    const w = a.baseScale.x,
      h = a.baseScale.y;
    for (const side of [-1, 1]) {
      const shift = -side * gap * w * 0.24;
      for (let lip = 0; lip <= 1; lip++)
        for (const j of [0, 1, 2, 2, 1, 3]) {
          const u = j % 2,
            cut = j < 2;
          const seam = 0.5 + s.sign * (u - 0.5) * 0.56;
          const v = cut
            ? seam + side * 0.032 * lip
            : lip === 0
              ? seam + side * 0.032
              : side > 0
                ? 1
                : 0;
          const local = (u - 0.5) * w + shift * s.sign;
          const y = s.contact.y + (v - 0.5) * h + gap * (side * 0.085 - 0.79 * gap) * h;
          const edge = cut && lip === 0 ? 1 - THREE.MathUtils.smoothstep(t, 0.15, 0.59) : 0;
          this.vertex(
            a,
            s.contact.x + c * local + s.dx * (0.26 + gap * 0.49),
            y,
            s.contact.z - sn * local + s.dz * (0.26 + gap * 0.49),
            u,
            v,
            (0.31 + edge * 15) * dim,
            (0.22 + edge * 5.2) * dim,
            0.16 * dim,
          );
        }
    }
  }
  mirror(a: Actor, player: Pick<THREE.Vector3Like, "x" | "z">, life: number, slot: number) {
    if (this.count + 18 > this.vertices.count) return;
    const x = a.position.x - player.x,
      z = a.position.z - player.z;
    const d = Math.max(0.1, Math.hypot(x, z));
    const c = -z / d,
      sn = x / d;
    const near =
      1.1 +
      slot * 0.46 +
      0.26 * Math.sin(a.phase) +
      0.31 * (1 - THREE.MathUtils.smoothstep(d, 1, 6));
    const width = Math.min(1.28, a.baseScale.x * 0.82);
    const fade =
      THREE.MathUtils.smoothstep(life, 0, 0.61) *
      THREE.MathUtils.smoothstep(MIRROR_CURSE_DURATION_SECONDS - life, 0, 0.28);
    // A moving actor slides backwards in the glass as it comes closer.
    const pan = 0.13 * (THREE.MathUtils.smoothstep(d, 1, 6) - 0.5);
    // Disjoint facets lie flat; the image recedes as its owner approaches.
    for (let k = 0; k < 3; k++) {
      for (const j of [0, 1, 2, 2, 1, 3]) {
        const v = j > 1 ? 1 : 0;
        const edge = k + (j % 2);
        const u = edge / 3 + (v - 0.5) * (edge % 2 ? 0.12 : -0.11);
        const lateral = (u - 0.5) * width + 0.05 * (k - 1);
        const r = near + 1.64 * (1 - v) + 0.16 * Math.sin(k * 5.1 + (j % 2));

        const spec = (j === k ? 0.086 : j === 3 ? 0.036 : 0.006) * fade;
        this.panes.setXYZ(
          this.glassCount,
          player.x + sn * r + c * lateral,
          0.009,
          player.z - c * r + sn * lateral,
        );
        this.shimmer.setXYZ(this.glassCount++, spec * 0.76, spec * 0.61, spec * 1.65);
        this.vertex(
          a,
          player.x + sn * r + c * lateral,
          0.021,
          player.z - c * r + sn * lateral,
          THREE.MathUtils.clamp(1 - u + pan, 0, 1),
          THREE.MathUtils.clamp(v - pan, 0, 1),
          0.28 * fade,
          0.34 * fade,
          0.71 * fade,
        );
      }
    }
  }
  end() {
    this.glass.visible = this.glassCount > 0;
    this.glass.geometry.setDrawRange(0, this.glassCount);
    if (this.glassCount) this.panes.needsUpdate = this.shimmer.needsUpdate = true;
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count);
    if (this.count) this.vertices.needsUpdate = this.uv.needsUpdate = this.color.needsUpdate = true;
  }
  dispose() {
    this.glass.geometry.dispose();
    this.glass.material.dispose();
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
