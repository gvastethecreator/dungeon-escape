import { viewHeight, viewWidth } from "./AncientTurns";
import * as THREE from "three";
import type { EnemyPresentationActor as Actor } from "./EnemyPresentation";
import type { CreatureReaction } from "./PowerReactions";

// Clip the live animation cell, so a severed pose keeps the exact silhouette (including holes) of the actor they came from.
export class SpriteFragments {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly vertices = new THREE.BufferAttribute(new Float32Array(24 * 3), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(24 * 2), 2);
  private readonly color = new THREE.BufferAttribute(new Float32Array(24 * 3), 3);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private count = 0;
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

    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.mesh.visible = visible;
    if (visible) {
      this.geometry.setDrawRange(0, 3);
    }
  }
  begin() {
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
    const w = a.baseScale.x * viewWidth(a.turnFrame),
      h = a.baseScale.y * viewHeight(a.turnFrame);
    for (const side of [-1, 1]) {
      const shift = -side * gap * w * 0.32;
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
          const y =
            s.contact.y +
            (a.frameLift ?? 0) * a.baseScale.y +
            (v - 0.5) * h +
            gap * (side * 0.085 + 0.063 - 0.91 * gap + (u - 0.5) * side * 0.37) * h;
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
  end() {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count);
    if (this.count) this.vertices.needsUpdate = this.uv.needsUpdate = this.color.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
