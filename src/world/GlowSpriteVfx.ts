import * as THREE from "three";
import type { SceneTextureSink } from "../systems/SceneTextureRegistry";

export type GlowShape = "soft" | "ring" | "lane";

const TEXTURE_SIZE = 48;

function glowAlpha(shape: GlowShape, u: number, v: number): number {
  if (shape === "lane") {
    // Bright edges and a dim middle, brighter toward the far end.
    const edge = Math.abs(u) > 0.72 ? 1 : 0.32;
    return Math.abs(u) > 0.96 ? 0 : edge * (0.55 + v * 0.45);
  }
  const distance = Math.hypot(u, v);
  if (distance >= 1) return 0;
  if (shape === "soft") return (1 - distance) ** 1.7;
  const rim = Math.max(0, 1 - Math.abs(distance - 0.84) / 0.14);
  return Math.max(rim, 0.22 * distance);
}

function createGlowTexture(shape: GlowShape): THREE.DataTexture {
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  const half = (TEXTURE_SIZE - 1) / 2;
  for (let y = 0; y < TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const index = (y * TEXTURE_SIZE + x) * 4;
      data.fill(255, index, index + 3);
      data[index + 3] = Math.round(glowAlpha(shape, (x - half) / half, (y - half) / half) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Additive quads in one draw call. Brightness lives in the instance color, so each
 * quad fades alone. The instance count never changes: WebGPU sizes its buffers once.
 */
export class GlowSpriteBatch {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly texture: THREE.Texture;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly color = new THREE.Color();
  private used = 0;
  private usedBefore = 0;

  constructor(
    name: string,
    shape: GlowShape,
    private readonly capacity: number,
    private readonly textureSink?: SceneTextureSink,
  ) {
    this.texture = createGlowTexture(shape);
    this.textureSink?.register(this.texture);
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
      capacity,
    );
    this.mesh.name = name;
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.matrix.makeScale(0, 0, 0);
    for (let index = 0; index < capacity; index += 1) {
      this.mesh.setMatrixAt(index, this.matrix);
      this.mesh.setColorAt(index, this.color.setScalar(0));
    }
  }

  begin(): void {
    this.used = 0;
  }

  /** Quad that faces the viewer. */
  billboard(
    at: THREE.Vector3Like,
    size: number,
    color: THREE.ColorRepresentation,
    brightness: number,
    viewer: THREE.Vector3Like,
  ): void {
    const dx = viewer.x - at.x;
    const dz = viewer.z - at.z;
    this.euler.set(-Math.atan2(viewer.y - at.y, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    this.write(at.x, at.y, at.z, size, size, color, brightness);
  }

  /** Parallel to an upright creature card, so the glow stays behind its silhouette. */
  upright(
    at: THREE.Vector3Like,
    size: number,
    color: THREE.ColorRepresentation,
    brightness: number,
    yaw: number,
  ): void {
    this.euler.set(0, yaw, 0);
    this.write(at.x, at.y, at.z, size, size, color, brightness);
  }

  /** Quad on the floor. `yaw` turns its length axis. */
  ground(
    at: THREE.Vector3Like,
    width: number,
    length: number,
    yaw: number,
    color: THREE.ColorRepresentation,
    brightness: number,
  ): void {
    this.euler.set(-Math.PI / 2, yaw, 0);
    this.write(at.x, at.y, at.z, width, length, color, brightness);
  }

  end(): void {
    this.mesh.visible = this.used > 0;
    if (this.used === 0 && this.usedBefore === 0) return;
    this.matrix.makeScale(0, 0, 0);
    for (let index = this.used; index < this.usedBefore; index += 1) {
      this.mesh.setMatrixAt(index, this.matrix);
    }
    this.usedBefore = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.textureSink?.unregister(this.texture);
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }

  private write(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    color: THREE.ColorRepresentation,
    brightness: number,
  ): void {
    if (this.used >= this.capacity || brightness <= 0) return;
    this.quaternion.setFromEuler(this.euler);
    this.matrix.compose(
      this.position.set(x, y, z),
      this.quaternion,
      this.scale.set(width, height, 1),
    );
    this.mesh.setMatrixAt(this.used, this.matrix);
    this.mesh.setColorAt(this.used, this.color.set(color).multiplyScalar(brightness));
    this.used += 1;
  }
}
