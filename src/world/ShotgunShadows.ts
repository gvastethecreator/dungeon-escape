import * as THREE from "three";
import { shotSurface, type ShotgunRoom } from "./ShotgunSurface";
import type { EnemyPresentationActor } from "./EnemyPresentation";

const corners = [0, 1, 2, 2, 1, 3];
const dir = new THREE.Vector3(),
  point = new THREE.Vector3(),
  n = new THREE.Vector3();
// Subdivide silhouettes so their projections bend over the wall/ceiling join.
export class FlashShadows {
  private readonly pos = new THREE.BufferAttribute(new Float32Array(16 * 24 * 18), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(16 * 24 * 12), 2);
  private count = 0;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  constructor(map?: THREE.Texture) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.pos);
    g.setAttribute("uv", this.uv);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        map: map ?? null,
        transparent: true,
        color: 0x080505,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.material.forceSinglePass = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = map ? "Muzzle silhouette" : "Muzzle column shadows";
  }
  begin() {
    this.count = 0;
  }
  project(
    room: ShotgunRoom,
    light: THREE.Vector3Like,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    actor?: EnemyPresentationActor,
  ) {
    const length = Math.hypot(x - light.x, z - light.z);
    if (length < 0.36 || length > 7 || this.count + 144 > this.pos.count) return;
    const tx = -(z - light.z) / length,
      tz = (x - light.x) / length;
    const attr = actor?.batch.geometry.getAttribute("aEnemyAtlasFrame"),
      id = actor?.instanceIndex ?? 0;
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 4; i++) {
        const start = this.count;
        for (const corner of corners) {
          const u = (i + (corner % 2)) / 4,
            v = (j + (corner >> 1)) / 6;
          dir.set(
            x + (u - 0.5) * width * tx - light.x,
            y + (v - 0.5) * height - light.y,
            z + (u - 0.5) * width * tz - light.z,
          );
          const distance = dir.length();
          dir.normalize();
          const t = shotSurface(room, light, dir, 16, n);
          if (!Number.isFinite(t) || t < distance - 0.06) {
            this.count = start;
            break;
          }
          point.copy(light).addScaledVector(dir, t).addScaledVector(n, 0.023);
          this.pos.setXYZ(this.count, point.x, point.y, point.z);
          if (attr)
            this.uv.setXY(
              this.count,
              attr.getX(id) + u * attr.getZ(id),
              attr.getY(id) + v * attr.getW(id),
            );
          this.count++;
        }
      }
  }
  update(flash: number) {
    this.mesh.visible = flash > 0.035 && !!this.count;
    this.mesh.material.opacity = 0.83 * flash;
  }
  end() {
    this.mesh.geometry.setDrawRange(0, this.count);
    this.pos.needsUpdate = this.uv.needsUpdate = true;
  }
  warmup(on: boolean) {
    this.mesh.visible = on;
    this.mesh.geometry.setDrawRange(0, on ? 3 : 0);
  }
}
