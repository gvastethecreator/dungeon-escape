import * as THREE from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { LocalLightGrid } from "./LocalLightGrid";

const { sin, cos, abs, hypot } = Math;
const smooth = THREE.MathUtils.smoothstep;
const tile = {
  drop: 0,
  ripple: 1,
  leaf: 2,
  paper: 3,
  ash: 4,
  ice: 5,
  ember: 6,
  contact: 7,
  vent: 8,
  lichen: 9,
  seam: 10,
  skylight: 11,
};
type Kind = keyof typeof tile;
const size = 96;
const capacity = 256;

// Linear masks with a clear gutter. The two lobes of the ripple only pick up
// the reflected light, leaving the floor visible through the centre.
function maskPixels() {
  const pixels = new Uint8ClampedArray(size * size * 12 * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) * 2) / size - 1,
        y = ((j + 0.5) * 2) / size - 1;
      const r = hypot(x, y),
        edge = 1 - smooth(Math.max(abs(x), abs(y)), 0.86, 0.985);
      const noise = THREE.MathUtils.euclideanModulo(sin(i * 27.17 + j * 73.57) * 391.75, 1);
      function paint(cell: number, alpha: number, tone = 1) {
        const offset = 4 * ((j + size * (cell >> 2)) * size * 4 + (cell % 4) * size + i);
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255 * tone;
        pixels[offset + 3] = 255 * alpha * edge;
      }
      const width = 0.83 - 0.42 * y;
      paint(
        tile.drop,
        (1 - smooth(abs(x) / width, 0.12, 0.95)) *
          smooth(y, -0.98, -0.52) *
          (1 - smooth(y, -0.23, 1)),
        0.81 + 0.19 * cos(x * 5),
      );
      paint(
        tile.ripple,
        (1 - smooth(abs(r - 0.83), 0, 0.078)) *
          (0.09 + 0.91 * (abs(y) / 0.83) ** 3) *
          (0.81 + 0.19 * sin(27 * x + 4 * y)),
      );
      const vein = abs(y - 0.08 * sin(4 * x));
      const profile = 0.73 * (1 - x * x) + 0.055 * (noise - 0.5);
      paint(
        tile.leaf,
        1 - smooth(vein - profile, -0.12, 0.06),
        0.44 +
          0.22 * noise +
          0.23 * (y > 0 ? 1 : 0) +
          0.18 * cos(17 * (x + vein)) ** 8 +
          0.27 * (1 - smooth(vein, 0.01, 0.09)),
      );
      const tear = 0.78 - 0.1 * sin(12 * x) - 0.09 * noise;
      paint(
        tile.paper,
        1 - smooth(Math.max(abs(y) - tear, abs(x) - 0.8 + 0.06 * noise), -0.12, 0.05),
        0.74 +
          0.25 * noise -
          0.34 * (abs(x) < 0.43 && abs(y) < 0.57 && sin(y * 23) > 0.42 ? 1 : 0) -
          0.22 * abs(x),
      );
      paint(
        tile.ash,
        1 - smooth(r + 0.17 * sin(x * 6 + y * 3) + noise * 0.23, 0.28, 0.96),
        0.34 + 0.62 * noise,
      );
      paint(tile.ice, (1 - smooth(r, 0, 0.94)) * (0.56 + 0.44 * cos(Math.atan2(y, x) * 3) ** 4));
      paint(tile.ember, (1 - smooth(r, 0.11, 0.97)) ** 1.6);
      paint(tile.contact, (1 - smooth(r, 0.05, 0.99)) ** 2);

      // Light leaking through a recessed grille. Keep the bars dark and
      // the core behind them mottled so the vent reads as part of the floor.
      const lip = Math.max(abs(x), abs(y));
      const bars = (1 - smooth(abs(cos(12 * x)), 0.37, 0.77)) * smooth(abs(y), 0.027, 0.11);
      const hole = bars * (1 - smooth(lip, 0.69, 0.78));
      const rust = 0.021 + 0.013 * noise + 0.043 * (1 - smooth(abs(lip - 0.81), 0.01, 0.043));
      paint(
        tile.vent,
        1 - smooth(lip, 0.83, 0.96),
        rust + hole * (0.29 + 0.48 * noise) * (1 - 0.67 * r * r),
      );
      paint(tile.skylight, 1 - smooth(lip, 0.81, 0.91), 0.012 + 0.6 * hole);
      const bed = 1 - smooth(r + 0.15 * sin(17 * x + 4 * y) + 0.13 * sin(12 * y), 0.27, 0.9);
      const flecks = 0.5 + 0.5 * cos(x * 61 + sin(y * 18) * 3) * sin(y * 35 + sin(x * 18) * 2);
      paint(tile.lichen, bed * (0.21 + 0.77 * flecks), 0.09 + noise * 0.14 + 0.76 * flecks ** 4);
      const line = abs(y - 0.21 * sin(x * 6) - 0.09 * sin(x * 19) - 0.09 * noise);
      paint(
        tile.seam,
        (1 - smooth(line, 0.025, 0.31)) * (1 - smooth(abs(x), 0.48, 0.92)),
        0.07 + (0.54 + 0.41 * noise) * (1 - smooth(line, 0, 0.17)),
      );
    }
  return new Uint8Array(pixels.buffer);
}
let atlas: Uint8Array | undefined;
function masks() {
  const map = new THREE.DataTexture((atlas ??= maskPixels()), size * 4, size * 3);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// A single soft, two-sided batch on both renderers. Six vertices per mote
// allow the two halves to fold independently around a moving crease.
export class RoomMotes {
  private readonly position = new THREE.BufferAttribute(
    new Float32Array(capacity * 18),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(capacity * 12), 2).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly color = new THREE.BufferAttribute(new Float32Array(capacity * 24), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  private readonly light = new THREE.Color();
  private readonly tint = new THREE.Color();
  private count = 0;
  private grid?: LocalLightGrid;
  readonly mesh: THREE.Mesh;
  constructor(
    private readonly eye: THREE.Vector3,
    private readonly gaze: THREE.Vector3,
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.position);
    geometry.setAttribute("color", this.color);
    geometry.setAttribute("uv", this.uv);
    const indices = [];
    for (let n = 0; n < capacity * 6; n += 6)
      indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3, n + 2, n + 3, n + 4, n + 4, n + 3, n + 5);
    geometry.setIndex(indices);
    geometry.setDrawRange(0, 0);
    const map = masks();
    const material = new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    material.forceSinglePass = true;
    tagOwnedMaterialTextures(material, [map]);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = "Room motes";
    this.mesh.userData.warmupVariant = "room-motes";
    this.mesh.raycast = () => {};
  }
  begin(grid?: LocalLightGrid) {
    this.count = 0;
    this.grid = grid;
  }
  end() {
    this.mesh.geometry.setDrawRange(0, this.count * 12);
    if (!this.count) return;
    for (const attribute of [this.position, this.color, this.uv]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * 6 * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
  visibility(x: number, y: number, z: number) {
    const dx = x - this.eye.x,
      dy = y - this.eye.y,
      dz = z - this.eye.z;
    const along = dx * this.gaze.x + dy * this.gaze.y + dz * this.gaze.z,
      r2 = dx * dx + dy * dy + dz * dz;
    return smooth(r2, 0.19, 0.76) * smooth(r2 - along * along, 0.0016 * r2, 0.009 * r2);
  }
  illuminate(x: number, z: number, color: THREE.Color) {
    this.grid?.sampleAir(x, z, this.light);
    const { r, g, b } = this.light;
    const bounce = 0.16 * Math.max(r, g, b);
    color.r *= 0.025 + bounce + 0.79 * r;
    color.g *= 0.029 + bounce + 0.79 * g;
    color.b *= 0.034 + bounce + 0.79 * b;
    return color;
  }
  add(
    kind: Kind,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    yaw: number,
    pitch: number,
    tint: number,
    alpha: number,
    fold = 0,
  ) {
    if (this.count === capacity) return;
    if (tile[kind] < tile.contact) alpha *= this.visibility(x, y, z);
    if (alpha <= 0.001) return;
    const id = tile[kind],
      u = id % 4,
      v = id >> 2;
    const color = this.tint.setHex(tint);
    if (id < tile.ember) this.illuminate(x, z, color);
    if (kind === "drop" || kind === "ripple") {
      // Sky and torch highlights retain the hue of the incident light.
      const peak = Math.max(this.light.r, this.light.g, this.light.b);
      if (kind === "ripple") alpha *= smooth(peak, 0, 0.16);
      color.lerp(this.light, 0.45);
    }
    const ca = cos(yaw),
      sa = sin(yaw),
      cp = cos(pitch),
      sp = sin(pitch);
    const start = this.count++ * 6;
    for (let k = 0; k < 6; k++) {
      const a = (k >> 1) - 1,
        b = (k % 2) * 2 - 1;
      const ridge = (1 - abs(a)) * fold;
      const h = b * d * sp + ridge * cp,
        run = b * d * cp - ridge * sp;
      const shade =
        fold === 0 ? 1 : (0.65 + 0.25 * cp + 0.1 * a * sin(pitch + 0.8)) * (a === 0 ? 1 : 0.74);
      this.position.setXYZ(start + k, x + ca * w * a + sa * run, y + h, z - sa * w * a + ca * run);
      this.uv.setXY(start + k, (u + 0.5 + 0.49 * a) / 4, (v + 0.5 + 0.49 * b) / 3);
      this.color.setXYZW(start + k, color.r * shade, color.g * shade, color.b * shade, alpha);
    }
  }
}
