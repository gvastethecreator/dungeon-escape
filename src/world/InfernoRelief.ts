import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Control points include the radius at each knot. Use a single surface with
// vertex pigment so tendon, cut bone and vessels share a normal/roughness pair.
type Knot = [number, number, number, number];
const sinew = 0xb86d5a,
  marrow = 0xd4cdc0,
  clot = 0x5f1124,
  meat = 0x992b36;
const pair = [-1, 1];

function strand(color: number, points: Knot[], sides = 6) {
  const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const steps = (points.length - 1) * 2;
  const tube = new THREE.TubeGeometry(path, steps, 1, sides);
  const p = tube.getAttribute("position"),
    n = tube.getAttribute("normal"),
    uv = tube.getAttribute("uv");
  const tint = new THREE.Color(color),
    colors = new Float32Array(p.count * 3);
  const center = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = path.getUtoTmapping(i / steps, 0) * (points.length - 1);
    const index = Math.min(points.length - 2, Math.floor(t));
    const radius = THREE.MathUtils.lerp(points[index]![3], points[index + 1]![3], t - index);
    path.getPointAt(i / steps, center);
    for (let j = 0; j <= sides; j++) {
      const v = i * (sides + 1) + j;
      p.setXYZ(
        v,
        center.x + n.getX(v) * radius,
        center.y + n.getY(v) * radius,
        center.z + n.getZ(v) * radius,
      );
      const groove = 0.85 + 0.15 * Math.cos(j * 2.1 + i * 0.7);
      const shade =
        (0.72 + 0.24 * n.getZ(v) + 0.08 * n.getY(v)) * groove * (i === 0 || i === steps ? 0.34 : 1);
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], v * 3);
      uv.setXY(v, (j / sides) * 1.4, 0.65 * i);
    }
  }
  tube.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return tube;
}
function fuse(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return g;
}

// A pair of torn muscles with a bifurcating artery and transverse stitches.
// Depth is compressed at the wall, leaving the walking surface untouched.
export function suture() {
  const parts = [
    strand(
      meat,
      [
        [-0.52, -2.3, -0.12, 0.14],
        [-0.48, -1, -0.12, 0.34],
        [-0.18, 0.14, -0.1, 0.25],
        [-0.44, 1.33, -0.08, 0.31],
        [-0.23, 2.3, -0.18, 0.2],
      ],
      8,
    ),
    strand(
      0x962234,
      [
        [0.24, -2.25, -0.1, 0.09],
        [0.34, -1.32, -0.19, 0.42],
        [0.22, 0.11, -0.1, 0.29],
        [0.13, 0.88, -0.15, 0.32],
        [0.63, 2.3, -0.21, 0.3],
      ],
      8,
    ),
    strand(0x7e0f29, [
      [-0.81, -2.23, -0.07, 0.03],
      [-0.47, -1.1, 0.17, 0.068],
      [-0.19, -0.3, 0.19, 0.052],
      [-0.32, 0.44, 0.14, 0.058],
      [-0.46, 1.36, 0.23, 0.065],
      [-0.77, 2.22, -0.04, 0.02],
    ]),
    strand(
      0x711027,
      [
        [-0.21, -0.24, 0.19, 0.033],
        [-0.58, 0.25, 0.09, 0.04],
        [-0.72, 0.36, 0.07, 0.023],
        [-1, 0.89, -0.06, 0.005],
      ],
      5,
    ),
    strand(sinew, [
      [0.86, -2.3, -0.04, 0.08],
      [0.63, -1.4, 0.13, 0.083],
      [0.45, -0.66, 0.16, 0.025],
      [0.25, 0.11, 0.19, 0.046],
      [0.29, 1, 0.11, 0.05],
      [0.64, 2.24, 0.04, 0.11],
    ]),
  ];
  for (let i = 0; i < 5; i++) {
    const y = 0.52 - i * 0.29;
    parts.push(
      strand(
        0xffce98,
        [
          [-0.35, y, 0.1, 0.012],
          [-0.21, y + 0.08, 0.22, 0.034],
          [0.13, y - 0.07, 0.23, 0.025],
          [0.32, y - 0.1, 0.07, 0.009],
        ],
        5,
      ),
    );
  }
  return fuse(parts);
}

// Inset around the actual watcher lids. The aperture remains empty.
export function orbit() {
  const parts = [];
  for (const side of pair) {
    parts.push(
      strand(
        clot,
        [
          [-0.79, side * 0.21, -0.27, 0.01],
          [-0.51, side * 0.025, -0.11, 0.116],
          [0, side * 0.24, -0.12, 0.133],
          [0.49, side * 0.032, -0.118, 0.13],
          [0.78, side * 0.17, -0.26, 0.023],
        ],
        6,
      ),
      strand(
        meat,
        [
          [-0.86, side * 0.29, -0.24, 0.06],
          [-0.54, side * 0.093, -0.083, 0.127],
          [0.07, side * 0.31, -0.095, 0.124],
          [0.47, side * 0.154, -0.091, 0.114],
          [0.76, side * 0.38, -0.28, 0.026],
        ],
        6,
      ),
      strand(sinew, [
        [-0.68, side * 0.17, -0.22, 0.013],
        [-0.5, side * 0.15, -0.019, 0.021],
        [-0.1, side * 0.31, 0.018, 0.026],
        [0.43, side * 0.2, -0.02, 0.016],
        [0.71, side * 0.26, -0.28, 0.007],
      ]),
    );
  }
  for (const x of [-0.41, 0.36])
    parts.push(
      strand(
        0x850c1c,
        [
          [x, -0.14, -0.043, 0.022],
          [x - 0.042, -0.33, -0.072, 0.025],
          [x - 0.06, -0.63, -0.09, 0.011],
          [x - 0.09, -1.19 + x, -0.19, 0.002],
        ],
        4,
      ),
    );
  return fuse(parts);
}

// Mounted at the ceiling line. The lower loops stay tight against the wall.
// Alternate broken and intact ribs to distinguish side chambers.
export function ribs(short: boolean) {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.65;
    const length = short ? 0.72 + i * 0.21 : 2.15 - 0.25 * i;
    parts.push(
      strand(
        marrow,
        [
          [x + 0.22, -2.59, -0.14, 0.14],
          [x - 0.04, -1.96, 0.044, 0.091],
          [x - 0.18, -1.33, 0.039, 0.13],
          [x - 0.15, -0.79, 0.39, 0.146],
          [x + 0.09, -0.42, length * 0.62, 0.087],
          [x + 0.02, -0.47, length, 0.012],
        ],
        8,
      ),
      strand(0x992836, [
        [x + 0.26, -2.49, -0.12, 0.056],
        [x + 0.09, -1.9, 0.023, 0.08],
        [x - 0.09, -1.27, 0.08, 0.056],
        [x + 0.01, -0.59, 0.22, 0.083],
        [x + 0.23, 0.1, 0.66, 0.14],
      ]),
      strand(
        sinew,
        [
          [x, -0.045, length * 0.88, 0.085],
          [x - 0.05, -0.3, length * 0.8, 0.027],
          [x + 0.06, -0.47, length * 0.91, 0.037],
        ],
        5,
      ),
    );
  }
  return fuse(parts);
}

// Ivory fan surrounding the existing gate masonry. The moving leaf,
// passage and lock assembly are separate from this fixed surround.
export function coronet() {
  const parts = [];
  for (const s of pair) {
    parts.push(
      strand(
        marrow,
        [
          [s * 1.46, -0.04, 0.53, 0.135],
          [s * 1.34, 1.2, 0.53, 0.079],
          [s * 1.38, 2, 0.57, 0.119],
          [s * 1.42, 3.24, 0.6, 0.085],
          [s * 0.85, 3.55, 0.63, 0.048],
          [s * 0.04, 3.51, 0.7, 0.065],
        ],
        10,
      ),
    );
    for (let i = 0; i < 6; i++) {
      const y = 0.31 + i * 0.39;
      parts.push(
        strand(
          0xffcc89,
          [
            [s * 1.34, y, 0.51, 0.09],
            [s * 1.53, y + 0.12, 0.64, 0.11],
            [s * 1.78, y + 0.41, 0.57, 0.072],
            [s * 1.84, y + 0.81, 0.54, 0.008],
          ],
          8,
        ),
      );
    }
    for (let i = 0; i < 4; i++) {
      const x = 0.075 + i * 0.22;
      parts.push(
        strand(
          marrow,
          [
            [s * x, 3.52 - i * 0.037, 0.54, 0.088],
            [s * (x + 0.13), 3.76 - i * 0.066, 0.77, 0.11],
            [s * (x + 0.39), 4.27 - i * 0.08, 0.57, 0.009],
          ],
          9,
        ),
      );
    }
  }
  return fuse(parts);
}

export function grasp() {
  const parts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const finger = strand(i % 2 === 0 ? sinew : meat, [
      [0, -0.047, 0.55, 0.045],
      [0.05, 0.07, 0.367, 0.085],
      [-0.034, 0.29, 0.32, 0.051],
      [-0.083, 0.65, 0.259, 0.027],
      [0.036, 0.81, 0.19, 0.008],
    ]);
    parts.push(finger.rotateY(a));
  }
  return fuse(parts);
}
