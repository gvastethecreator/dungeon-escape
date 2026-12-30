import * as THREE from "three";
import type { EnemyPresentationActor } from "./EnemyPresentation";
import { fracture } from "./SpriteFragments";

const pieces = fracture(24, 24);
const count = pieces.length;
const fade = THREE.MathUtils.smoothstep;

// Cut the last visible atlas frame into pieces before defeat frees its seat.
// Empty parts of the sprite stay empty, including the space between limbs.
export class SunFragments {
  private readonly pose = new THREE.Matrix4();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly colors = new THREE.BufferAttribute(new Float32Array(count * 16), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly uv = new THREE.BufferAttribute(new Float32Array(count * 8), 2);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private captured = false;
  private motionFrame = 43;

  constructor(atlas?: THREE.Texture) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", this.colors);
    geometry.setAttribute("uv", this.uv);
    const indices: number[] = [];
    for (let i = 0; i < count * 4; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        map: atlas ?? null,
        transparent: true,
        vertexColors: true,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.material.forceSinglePass = true;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
  }

  capture(actor: EnemyPresentationActor) {
    this.motionFrame = 43;
    this.captured = !!actor.batch;
    if (!this.captured) return;
    const j = actor.instanceIndex;
    actor.batch.getMatrixAt(j, this.pose);
    const rect = actor.batch.geometry.getAttribute("aEnemyAtlasFrame");
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) {
        const { u: x, v: y } = pieces[i]!.rim[k]!;
        this.uv.setXY(4 * i + k, rect.getX(j) + x * rect.getZ(j), rect.getY(j) + y * rect.getW(j));
      }
    }
    this.uv.needsUpdate = true;
  }

  update(frame: number, width: number, opacity: number, reduced: boolean) {
    this.mesh.visible = this.captured && frame >= 43 && frame < 96;
    if (!this.mesh.visible) return;
    // Freeze the pieces in place if motion is reduced mid-flight. The
    // colour and opacity still follow the normal end of the strike.
    if (!reduced) this.motionFrame = frame;
    const m = this.pose.elements;
    for (let i = 0; i < count; i++) {
      const { u, v, rim, seed: grain } = pieces[i]!;
      const x = u - 0.5;
      const y = v - 0.5;
      const scatter = Math.sin(i * 17.29 + grain);
      const start = 47 + (0.5 - y) * 7 + 3 * scatter;
      const t = Math.max(0, this.motionFrame - start);
      const dust = fade(frame - start, 0, 9);
      const drift = fade(t, 0, 23);
      const h = m[13] + x * m[1] + y * m[5];
      const lift = width * t * (0.055 * grain - 0.0023 * t);
      const rise = Math.max(0.025, h + lift);
      const across = width * drift * (x * 0.46 + scatter * 0.26);
      const depth = width * drift * 0.38 * Math.cos(i * 37.2);
      const size = 1 - fade(t, 0, 9) * (0.04 + 0.27 * grain);
      const alpha = opacity * (1 - fade(frame, 65 + grain * 20, 83 + grain * 13));
      for (let k = 0; k < 4; k++) {
        const du = (rim[k]!.u - u) * size;
        const dv = (rim[k]!.v - v) * size;
        const j = 4 * i + k;
        this.positions.setXYZ(
          j,
          (x + du) * m[0] + (y + dv) * m[4] + across,
          Math.max(0.016, rise + du * m[1] + dv * m[5]),
          (x + du) * m[2] + (y + dv) * m[6] + depth,
        );
        this.colors.setXYZW(j, 1 + dust * 0.27, 1 - dust * 0.57, 1 - dust * 0.81, alpha);
      }
    }
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }
}
