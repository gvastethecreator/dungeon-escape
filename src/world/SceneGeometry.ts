import * as THREE from "three";
import { createSeededRandom } from "../core/random";

// Reuse the same small, chipped shapes. Stamp them into one indexed draw per
// room with colour baked at the bottom edge, where dust collects.
const box = new THREE.BoxGeometry();
const chip = new THREE.IcosahedronGeometry(0.5);
const round = new THREE.SphereGeometry(0.5, 8, 5);
const post = new THREE.CylinderGeometry(0.46, 0.5, 1, 8);
const cap = new THREE.CylinderGeometry(0.19, 0.5, 1, 9);
const hoop = new THREE.TorusGeometry(0.43, 0.07, 4, 10).rotateX(Math.PI / 2);
const bowl = new THREE.CylinderGeometry(0.5, 0.31, 1, 10, 1, true);
export const shape = { box, chip, round, post, cap, hoop, bowl };

export function wornGrain() {
  const random = createSeededRandom("weathered grain");
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const grain = Array.from({ length: size }, () => random.integer(0, 57));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const band =
        grain[
          (y + Math.round(3 * Math.sin(x * 0.073 + y * 0.11) + 1.2 * Math.cos(x * 0.21)) + size) %
            size
        ]!;
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const pits = random.integer(0, 73) + (random.chance(0.084) ? 74 : 0);
      const n = Math.max(31, 217 - band - pits + (edge < 3 ? 30 : 0));
      data.set([n, n, n, 255], (y * size + x) * 4);
    }
  }
  // Interrupted dark fibres with a sun-bleached lip. Leave the pattern
  // coarse enough to survive the nearest mip level under the hand light.
  for (let i = 0; i < 94; i++) {
    let x = random.integer(1, 124),
      y = random.integer(2, 122);
    const end = x + random.integer(3, 33);
    for (; x < Math.min(size, end); x++) {
      if (random.chance(0.28)) y += random.pick([-1, 1]);
      if (y < 1 || y >= size - 1) break;
      const offset = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        data[offset + c] = data[offset + c]! * 0.46;
        data[offset + size * 4 + c] = Math.min(240, data[offset + size * 4 + c]! + 30);
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipMapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class SceneGeometry {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  private readonly point = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly normal = new THREE.Matrix3();
  private readonly tone = new THREE.Color();
  private readonly rotation = new THREE.Euler();

  // Ground any orientation on y, including a bucket on its side.
  piece(
    g: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    yaw = 0,
    roll = 0,
    pitch = 0,
  ) {
    const matrix = this.matrix
      .makeRotationFromEuler(this.rotation.set(pitch, yaw, roll, "YXZ"))
      .scale(this.point.set(w, h, d));
    this.normal.getNormalMatrix(matrix);
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    const offset = this.positions.length / 3;
    let bottom = Infinity,
      top = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const v = this.point.fromBufferAttribute(p, i).applyMatrix4(matrix);
      bottom = Math.min(bottom, v.y);
      top = Math.max(top, v.y);
      this.positions.push(x + v.x, v.y, z + v.z);
      v.fromBufferAttribute(n, i).applyNormalMatrix(this.normal);
      this.normals.push(v.x, v.y, v.z);
      this.uvs.push(uv.getX(i), uv.getY(i));
    }
    const tint = this.tone.setHex(color);
    for (let i = offset; i < offset + p.count; i++) {
      const dy = this.positions[i * 3 + 1]! - bottom;
      this.positions[i * 3 + 1] = y + dy;
      const light = 0.38 + (0.62 * dy) / Math.max(top - bottom, 0.001);
      this.colors.push(tint.r * light, tint.g * light, tint.b * light);
    }
    if (g.index)
      for (let i = 0; i < g.index.count; i++) this.indices.push(offset + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.indices.push(offset + i);
    return top - bottom + y;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    return g;
  }
}
