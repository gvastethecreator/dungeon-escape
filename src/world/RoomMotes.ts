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
  skylight: 10,
  plume: 11,
  seam: 12,
  clinker: 20,
  wisp: 21,
  puff: 22,
  lick: 23,
};
type Kind = keyof typeof tile;
const size = 96;
const rows = 6;
const capacity = 256;

// A floor fracture needs finer detail than airborne motes. Reserve
// two rows of the shared atlas once. Points are (x, z, aperture) in texels.
function paintFracture(pixels: Uint8ClampedArray) {
  const width = size * 4,
    height = size * 2;
  const paths = [
    [
      [10, 128, 0],
      [39, 117, 0.38],
      [52, 102, 0.92],
      [76, 105, 1],
      [98, 86, 1.8],
      [126, 91, 1.1],
      [151, 83, 4.5],
      [174, 95, 3],
      [186, 94, 1.8],
      [209, 113, 5.6],
      [224, 109, 4.3],
      [249, 112, 1.4],
      [267, 95, 3.2],
      [296, 91, 0.85],
      [312, 78, 1.2],
      [337, 80, 0.8],
      [376, 57, 0],
    ],
    [
      [151, 83, 3.2],
      [168, 68, 2.2],
      [167, 44, 1.2],
      [192, 26, 0.8],
      [198, 10, 0],
    ],
    [
      [168, 68, 1.2],
      [199, 64, 0.6],
      [210, 53, 0],
    ],
    [
      [174, 95, 2],
      [158, 109, 1.3],
      [129, 112, 0.7],
      [116, 128, 0],
    ],
    [
      [209, 113, 3.3],
      [197, 127, 1.65],
      [201, 142, 2],
      [174, 150, 0.7],
      [161, 176, 0],
    ],
    [
      [201, 142, 1.6],
      [217, 146, 0.7],
      [237, 163, 0],
    ],
    [
      [267, 95, 2.1],
      [256, 72, 1],
      [259, 58, 1.4],
      [240, 37, 0],
    ],
    [
      [296, 91, 0.8],
      [312, 98, 0.6],
      [332, 97, 0],
    ],
  ] satisfies [number, number, number][][];
  const field = new Float32Array(width * height).fill(32);
  const opening = new Float32Array(field.length);
  for (const path of paths)
    for (let i = 1; i < path.length; i++) {
      const [x, z, a] = path[i - 1]!,
        [u, v, b] = path[i]!;
      const dx = u - x,
        dz = v - z;
      const left = Math.max(0, Math.min(x, u) - 32),
        right = Math.min(width, Math.max(x, u) + 32);
      const top = Math.max(0, Math.min(z, v) - 32),
        bottom = Math.min(height, Math.max(z, v) + 32);
      for (let j = top; j < bottom; j++)
        for (let k = left; k < right; k++) {
          const t = THREE.MathUtils.clamp(
            ((k - x) * dx + (j - z) * dz) / (dx * dx + dz * dz),
            0,
            1,
          );
          const radius = a + (b - a) * t;
          const distance = hypot(k - x - t * dx, j - z - t * dz) - radius;
          const index = j * width + k;
          if (distance < field[index]!) {
            field[index] = distance;
            opening[index] = radius;
          }
        }
    }
  // Chip the lips at two scales. The deepest cuts expose the hot core,
  // with a thin dark bevel separating it from light scattered on the rock.
  for (let i = 0; i < field.length; i++) {
    const x = i % width,
      z = Math.floor(i / width);
    const grain = THREE.MathUtils.euclideanModulo(sin(x * 27.17 + z * 73.57) * 391.75, 1);
    const chip = sin(x * 0.37 + z * 0.21) * cos(z * 0.48 - x * 0.13);
    const distance = field[i]! + chip * 1.6 + 1.5 * (grain - 0.5);
    const heat = smooth(opening[i]!, 0, 4.8);
    const core = (1 - smooth(distance, -1.3, 0.7)) * (0.1 + 0.9 * heat);
    const rim = distance - 2.7 - 2.9 * chip - 2.7 * grain;
    const lip = 1 - smooth(rim, -2.5, 3);
    const bounce = (1 - smooth(distance, 0, 31)) ** 2 * (0.1 + 0.9 * heat);
    const tone = core + bounce * ((0.42 + 0.47 * grain) * (1 - lip) + 0.07 * grain);
    const offset = (width * size * 3 + i) * 4;
    pixels[offset] = 255 * tone;
    pixels[offset + 1] = 255 * tone * (0.1 + 0.9 * core);
    pixels[offset + 2] = 255 * tone;
    pixels[offset + 3] =
      255 * smooth(opening[i]!, 0, 1.8) * Math.max(core, 0.8 * lip, 0.74 * bounce);
  }
}

// Linear masks with a clear gutter. The two lobes of the ripple only pick up
// the reflected light, leaving the floor visible through the centre.
function maskPixels() {
  const pixels = new Uint8ClampedArray(size * size * 4 * rows * 4);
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
      // A bright leading bead trails a thin reflection as the drop stretches.
      const width = 0.62 - 0.33 * y;
      const bead = hypot(x, (y + 0.39) * 1.65);
      paint(
        tile.drop,
        Math.max(
          1 - smooth(bead, 0.12, 0.81),
          0.58 *
            (1 - smooth(abs(x) / width, 0, 1)) *
            smooth(y, -0.92, -0.45) *
            (1 - smooth(y, -0.24, 0.98)),
        ),
        0.81 + 0.19 * cos(x * 5),
      );
      const crest = r + 0.018 * sin(13 * x + 6 * y) + 0.009 * sin(24 * y - 7 * x);
      paint(
        tile.ripple,
        (1 - smooth(abs(crest - 0.83), 0.011, 0.104)) *
          (0.05 + 0.95 * (abs(y) / 0.83) ** 2) *
          (0.48 + 0.51 * sin(15 * x + 7 * y + sin(11 * y))),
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
      // A stepped incandescent chip with a short, soft fringe.
      const chip = Math.max(abs(x + 0.15 * y), abs(y * 0.89 - x * 0.33), 0.66 * abs(x - y));
      paint(tile.ember, Math.max(1 - smooth(chip, 0.27, 0.49), 0.48 * (1 - smooth(r, 0.26, 0.98))));

      // Folded smoke on the unused square above the fracture. Two broken
      // ridges pick up the light, leaving holes in the rolling edge.
      const curl = x + 0.27 * sin(y * 5.1 + x * 2) + 0.11 * cos(11 * y - 4 * x);
      const billow = hypot(curl * (1 - 0.42 * y), y) + 0.082 * sin(13 * x + 7 * y) + 0.065 * noise;
      const fold = 0.5 + 0.5 * cos(10 * curl + sin(9 * y) + noise);
      paint(
        tile.plume,
        (1 - smooth(billow, 0.24, 0.96)) * (0.29 + 0.62 * fold),
        0.69 + 0.31 * noise,
      );
      // Let the upper folds thin into wisps.
      const eddy =
        x + 0.16 * sin(7 * y + 2 * x) + 0.09 * sin(17 * y - 4 * x) + 0.06 * (noise - 0.5);
      const split = 0.6 + 0.4 * cos(12 * x + 1.8 * sin(8 * y) + 0.72 * sin(14 * y + 5 * x));
      paint(
        tile.wisp,
        (1 - smooth(hypot(eddy * 1.46, y), 0.19, 0.86)) * (0.14 + 0.66 * split),
        0.53 + 0.47 * noise,
      );
      paint(
        tile.puff,
        (1 - smooth(billow + 0.13 * sin(9 * x - 11 * y), 0.12, 0.91)) * (0.3 + 0.43 * split),
        0.64 + 0.34 * noise,
      );
      // Two 48×96 silhouettes in one tile. The right half splits into
      // unequal tips. Keep a transparent gutter along the shared edge.
      const u = x * 2 + (x < 0 ? 1 : -1);
      const rise = (y + 1) * 0.5;
      const axis = u + (x < 0 ? 0.73 : 0.39) * (eddy - x);
      const tongue =
        x < 0
          ? abs(axis + 0.08 * sin(7 * x + 10 * y)) + 0.47 * rise
          : Math.min(
              abs(axis + 0.09 + 0.56 * rise) + 0.56 * rise,
              abs(axis - 0.1 - 0.22 * rise) + 0.46 * rise,
            );
      paint(
        tile.lick,
        (1 - smooth(tongue, 0.17, 0.59)) *
          (1 - smooth(abs(u), 0.8, 0.95)) *
          smooth(rise, 0.03, 0.17) *
          (0.32 + 0.68 * split),
        0.74 + 0.26 * noise,
      );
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
      // Crackled carbon over a hot bed. The iron bars depth-test against
      // the bed, so light shows only through the gaps in the real grille.
      const lump =
        sin(16 * x + 2 * sin(y * 12)) * cos(14 * y + sin(x * 21)) + 0.32 * sin(29 * x + 18 * y);
      const crack = 1 - smooth(abs(lump) + 0.14 * noise, 0.09, 0.27);
      paint(tile.clinker, 1, 0.019 + 0.086 * noise + 0.56 * crack + 0.26 * flecks);
      paint(tile.lichen, bed * (0.21 + 0.77 * flecks), 0.09 + noise * 0.14 + 0.76 * flecks ** 4);
    }
  paintFracture(pixels);
  return new Uint8Array(pixels.buffer);
}
let atlas: Uint8Array | undefined;
function masks() {
  const map = new THREE.DataTexture((atlas ??= maskPixels()), size * 4, size * rows);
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
  private readonly uploads = [this.position, this.color, this.uv].map((attribute) => ({
    attribute,
    range: { start: 0, count: 0 },
  }));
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
    // Water uses the transparent pass at order 2. Its reflections must not
    // cover a drop or its crest, even if the batch origin is off camera.
    this.mesh.renderOrder = 3;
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
    for (const { attribute, range } of this.uploads) {
      range.count = this.count * 6 * attribute.itemSize;
      attribute.clearUpdateRanges();
      attribute.updateRanges.push(range);
      attribute.needsUpdate = true;
    }
  }
  inReach(x: number, z: number) {
    // Include the full drift outside the visible radius, even at the player's feet.
    return (this.eye.x - x) ** 2 + (this.eye.z - z) ** 2 < 144;
  }
  facing(x: number, z: number) {
    return Math.atan2(this.eye.x - x, this.eye.z - z);
  }
  visibility(x: number, y: number, z: number) {
    const dx = x - this.eye.x,
      dy = y - this.eye.y,
      dz = z - this.eye.z;
    const along = dx * this.gaze.x + dy * this.gaze.y + dz * this.gaze.z,
      r2 = dx * dx + dy * dy + dz * dz;
    return (
      smooth(r2, 1.1, 4) *
      (1 - smooth(r2, 64, 121)) *
      (0.72 + 0.28 * smooth(r2 - along * along, 0.0025 * r2, 0.012 * r2))
    );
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
  // Stack the same six vertices vertically so the foot stays on the vent
  // while the waist and tip move independently.
  flame(
    x: number,
    y: number,
    z: number,
    yaw: number,
    fork: boolean,
    width: number,
    height: number,
    bend: number,
    lean: number,
    gain: number,
  ) {
    if (this.count === capacity) return;
    const alpha = gain * this.visibility(x, y + height * 0.5, z);
    if (alpha <= 0.001) return;
    const start = this.count++ * 6;
    const ca = cos(yaw),
      sa = sin(yaw);
    const u = (tile.lick % 4) + (fork ? 0.75 : 0.25);
    for (let k = 0; k < 6; k++) {
      const row = k >> 1;
      const side = (k % 2) * 2 - 1;
      const offset = side * width + (row === 0 ? 0 : row === 1 ? bend : lean);
      this.position.setXYZ(
        start + k,
        x + ca * offset,
        y + height * (0.5 * row - 0.11),
        z - sa * offset,
      );
      this.uv.setXY(
        start + k,
        (u + 0.24 * side) / 4,
        ((tile.lick >> 2) + 0.01 + 0.49 * row) / rows,
      );
      this.color.setXYZW(start + k, 4.1, 1.42 - 0.58 * row, 0.29 - 0.14 * row, alpha);
    }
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
    const vapor = kind === "plume" || tile[kind] >= tile.wisp;
    if (tile[kind] < tile.contact || vapor) alpha *= this.visibility(x, y, z);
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
      // Specular glints follow the source even on a dark, matte floor.
      color.multiplyScalar(1 + 2.7 * smooth(peak, 0, 0.24));
    }
    if (vapor) color.multiplyScalar(5.6);
    if (kind === "ice" || kind === "ash" || kind === "leaf") color.multiplyScalar(3.8);
    if (kind === "ember") color.multiplyScalar(1.85);
    if (kind === "clinker") color.multiplyScalar(2.5);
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
      if (kind === "seam") this.uv.setXY(start + k, 0.5 + 0.49 * a, (4 + 0.98 * b) / rows);
      else this.uv.setXY(start + k, (u + 0.5 + 0.49 * a) / 4, (v + 0.5 + 0.49 * b) / rows);
      this.color.setXYZW(start + k, color.r * shade, color.g * shade, color.b * shade, alpha);
    }
  }
}
