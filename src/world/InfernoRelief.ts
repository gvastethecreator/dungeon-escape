import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Control points include the radius at each knot. Use a single surface with
// vertex pigment so tendon, cut bone and vessels share a normal/roughness pair.
type Knot = [number, number, number, number];
const sinew = 0xd18a7c,
  marrow = 0xc8beb0,
  rootBone = 0x6b2c2e,
  clot = 0x7e252c,
  deepClot = 0x5c1820,
  meat = 0xb84346,
  muscle = 0x9b3338;
const pair = [-1, 1];

function strand(color: number, points: Knot[], sides = 6, endColor = color, capDark = 0.44) {
  const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const steps = (points.length - 1) * 2;
  const tube = new THREE.TubeGeometry(path, steps, 1, sides);
  const p = tube.getAttribute("position"),
    n = tube.getAttribute("normal"),
    uv = tube.getAttribute("uv");
  const startTint = new THREE.Color(color),
    endTint = new THREE.Color(endColor),
    tint = new THREE.Color(),
    colors = new Float32Array(p.count * 3);
  const center = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = path.getUtoTmapping(u, 0) * (points.length - 1);
    const index = Math.min(points.length - 2, Math.floor(t));
    const radius = THREE.MathUtils.lerp(points[index]![3], points[index + 1]![3], t - index);
    path.getPointAt(u, center);
    tint.copy(startTint).lerp(endTint, u);
    const endShade = i === 0 || i === steps ? capDark : 1;
    for (let j = 0; j <= sides; j++) {
      const v = i * (sides + 1) + j;
      p.setXYZ(
        v,
        center.x + n.getX(v) * radius,
        center.y + n.getY(v) * radius,
        center.z + n.getZ(v) * radius,
      );
      const groove = 0.86 + 0.14 * Math.cos(j * 2.1 + i * 0.7);
      const shade = (0.76 + 0.2 * n.getZ(v) + 0.08 * n.getY(v)) * groove * endShade;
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

// Deep muscular socket inset around the watcher lids. Upper and lower folds
// converge into a forward-flush, solid commissure at both corners (y = 0,
// |x| >= 0.355 outside the 0.3385 clear aperture) before plunging deep (-0.78)
// behind the wall plane, sealing any side-view wedge gap completely.
export function orbit() {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of pair) {
    const skew = side > 0 ? 0.03 : -0.025;
    // Deep recessed liver-dark socket rim fused at both corners (y = 0).
    parts.push(
      strand(
        deepClot,
        [
          [-0.76, 0, -0.78, 0.018],
          [-0.54, side * 0.11, -0.21, 0.124],
          [skew, side * 0.29, -0.2, 0.134],
          [0.54, side * 0.11, -0.21, 0.124],
          [0.76, 0, -0.78, 0.018],
        ],
        5,
        deepClot,
        0.42,
      ),
      // Swollen muscular orbital fold curving tightly into the sealed corner.
      strand(
        clot,
        [
          [-0.82, 0, -0.78, 0.016],
          [-0.56, side * 0.135, -0.08, 0.136],
          [0.04 + skew, side * 0.365, -0.11, 0.144],
          [0.56, side * 0.135, -0.08, 0.136],
          [0.82, 0, -0.78, 0.016],
        ],
        5,
        meat,
        0.45,
      ),
      // Secondary outer muscular brow ridge tapering seamlessly into the mount lip.
      strand(
        meat,
        [
          [-0.78, side * 0.03, -0.76, 0.015],
          [-0.48, side * 0.22, -0.19, 0.115],
          [0.03, side * 0.4, -0.2, 0.122],
          [0.48, side * 0.23, -0.19, 0.115],
          [0.78, side * 0.03, -0.76, 0.015],
        ],
        4,
        muscle,
        0.45,
      ),
      // Taut sinew fasciae pulling across the socket rim into deep wall.
      strand(
        sinew,
        [
          [-0.72, 0, -0.7, 0.012],
          [-0.48, side * 0.09, -0.035, 0.026],
          [-0.06, side * 0.32, -0.005, 0.028],
          [0.44, side * 0.12, -0.035, 0.024],
          [0.72, 0, -0.7, 0.012],
        ],
        4,
        meat,
        0.48,
      ),
    );
  }
  // Forward-flush lateral commissure cushions spanning y = -0.20..+0.20 across
  // y = 0 right outside the eyelid corner (|x| >= 0.342) and sweeping back to
  // z = -0.80 so grazing side views see one closed fleshy corner, never a wedge.
  for (const sx of pair) {
    parts.push(
      strand(
        clot,
        [
          [sx * 0.46, -0.2, -0.085, 0.1],
          [sx * 0.485, 0, -0.045, 0.136],
          [sx * 0.46, 0.2, -0.085, 0.1],
        ],
        6,
        meat,
        0.5,
      ),
      strand(
        meat,
        [
          [sx * 0.5, 0, -0.05, 0.132],
          [sx * 0.64, 0, -0.26, 0.11],
          [sx * 0.76, 0, -0.54, 0.068],
          [sx * 0.86, 0, -0.8, 0.015],
        ],
        5,
        deepClot,
        0.44,
      ),
    );
  }
  // Asymmetric radiating capillaries plunging deep into the surrounding tissue.
  for (const [x, dir, len] of [
    [-0.42, -1, 1.05],
    [0.37, -1, 0.9],
    [-0.54, 1, 0.72],
    [0.5, 1, 0.78],
  ] as const) {
    parts.push(
      strand(
        0x6e1f26,
        [
          [x, dir * 0.16, -0.08, 0.026],
          [x + x * 0.12, dir * 0.36, -0.19, 0.023],
          [x + x * 0.2, dir * (0.62 * len), -0.38, 0.016],
          [x + x * 0.26, dir * (0.95 * len), -0.68, 0.006],
        ],
        4,
        deepClot,
        0.4,
      ),
    );
  }
  return fuse(parts);
}

// Muscular stalk and braided tendon web suspending downward-looking arch eyes
// from the rib curve back into the vault tissue so they never float in air.
export function ribCradle() {
  const parts: THREE.BufferGeometry[] = [
    strand(
      deepClot,
      [
        [0, 0.02, -0.14, 0.17],
        [0.08, 0.34, -0.26, 0.135],
        [0.14, 0.72, -0.36, 0.115],
        [0.18, 1.05, -0.52, 0.06],
      ],
      6,
      meat,
      0.24,
    ),
    strand(
      meat,
      [
        [-0.36, 0.12, -0.16, 0.085],
        [-0.24, 0.42, -0.22, 0.072],
        [-0.08, 0.76, -0.28, 0.065],
        [0.05, 1.04, -0.42, 0.04],
      ],
      5,
      clot,
      0.22,
    ),
    strand(
      sinew,
      [
        [0.34, 0.08, -0.12, 0.052],
        [0.29, 0.36, -0.18, 0.038],
        [0.22, 0.68, -0.22, 0.032],
        [0.24, 0.98, -0.35, 0.02],
      ],
      5,
      meat,
      0.25,
    ),
  ];
  return fuse(parts);
}

// Mounted at the ceiling line. Deep roots (-0.58) stay buried in the sculpted
// tissue wall even in deep valleys between lobes; intact vaults curve back up
// into the living ceiling (+0.28) so neither end floats in mid-air.
export function ribs(short: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.65;
    const length = short ? 0.74 + i * 0.21 : 2.15 - 0.25 * i;
    const points: Knot[] = short
      ? [
          [x + 0.24, -2.68, -0.58, 0.165],
          [x - 0.04, -1.94, 0.048, 0.105],
          [x - 0.18, -1.32, 0.052, 0.138],
          [x - 0.15, -0.76, 0.4, 0.15],
          [x + 0.08, -0.4, length * 0.66, 0.094],
          [x + 0.02, -0.42, length, 0.048],
        ]
      : [
          [x + 0.24, -2.68, -0.58, 0.165],
          [x - 0.04, -1.94, 0.048, 0.105],
          [x - 0.18, -1.32, 0.052, 0.138],
          [x - 0.14, -0.74, 0.44, 0.148],
          [x + 0.07, -0.32, length * 0.64, 0.108],
          [x + 0.02, 0.3, length * 0.96, 0.086],
        ];
    parts.push(strand(rootBone, points, 8, marrow, short ? 0.42 : 0.28));
  }
  return fuse(parts);
}

// Wet muscular emergence cuffs and strained sinew collars wrapping every rib
// where the bone breaks through the wall and re-enters the ceiling tissue.
export function ribCuffs(short: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.65;
    const length = short ? 0.74 + i * 0.21 : 2.15 - 0.25 * i;
    // Deep wet muscle sleeve hugging the lower bone root well into the wall.
    parts.push(
      strand(
        deepClot,
        [
          [x + 0.27, -2.62, -0.56, 0.18],
          [x + 0.11, -1.9, 0.01, 0.128],
          [x - 0.08, -1.27, 0.06, 0.104],
          [x + 0.01, -0.62, 0.22, 0.102],
          [x + 0.21, 0.32, 0.64, 0.175],
        ],
        5,
        meat,
        0.22,
      ),
      // Torn fleshy cuff ringing the lower emergence point and plunging behind z=0.
      strand(
        meat,
        [
          [x - 0.18, -2.28, -0.52, 0.085],
          [x - 0.08, -1.86, 0.085, 0.102],
          [x + 0.18, -1.78, 0.055, 0.095],
          [x + 0.38, -2.16, -0.52, 0.08],
        ],
        4,
        clot,
        0.22,
      ),
      // Ceiling-insertion cuff / sinew strap where intact ribs re-enter the roof.
      strand(
        short ? sinew : clot,
        short
          ? [
              [x - 0.04, 0.3, length * 0.74, 0.105],
              [x - 0.06, -0.26, length * 0.7, 0.036],
              [x + 0.06, -0.42, length * 0.82, 0.042],
            ]
          : [
              [x - 0.05, 0.32, length * 0.96, 0.145],
              [x + 0.02, -0.02, length * 0.88, 0.115],
              [x + 0.07, -0.3, length * 0.72, 0.065],
            ],
        4,
        meat,
        0.22,
      ),
    );
  }
  return fuse(parts);
}

// Thoracic bone arch crowning the Descent Gate masonry. Strictly keeps
// |x| >= 1.26 below y = 3.14 so the portcullis, bolts, locks and eye stay clear.
export function coronet() {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of pair) {
    // Primary spinal / clavicular bone framing the outer jamb and arch curve.
    parts.push(
      strand(
        rootBone,
        [
          [s * 1.54, -0.06, 0.42, 0.145],
          [s * 1.44, 1.15, 0.49, 0.092],
          [s * 1.46, 2.04, 0.54, 0.128],
          [s * 1.45, 3.24, 0.58, 0.096],
          [s * 0.86, 3.58, 0.62, 0.068],
          [s * 0.04, 3.54, 0.68, 0.078],
        ],
        9,
        marrow,
        0.35,
      ),
    );
    // Swept lateral costal spurs gripping the outer piers.
    for (let i = 0; i < 5; i++) {
      const y = 0.42 + i * 0.48;
      parts.push(
        strand(
          rootBone,
          [
            [s * 1.44, y, 0.47, 0.088],
            [s * 1.66, y + 0.14, 0.61, 0.105],
            [s * 1.9, y + 0.46, 0.52, 0.066],
            [s * 1.96, y + 0.84, 0.34, 0.012],
          ],
          7,
          marrow,
          0.32,
        ),
      );
    }
    // Crown bone horns arching over the keystone without glowing flat yellow.
    for (let i = 0; i < 4; i++) {
      const x = 0.09 + i * 0.24;
      parts.push(
        strand(
          rootBone,
          [
            [s * x, 3.54 - i * 0.04, 0.52, 0.086],
            [s * (x + 0.14), 3.79 - i * 0.07, 0.74, 0.104],
            [s * (x + 0.41), 4.28 - i * 0.08, 0.48, 0.012],
          ],
          8,
          marrow,
          0.32,
        ),
      );
    }
  }
  return fuse(parts);
}

// Heavy wet muscular anchorage binding the Descent Gate stone piers, threshold
// feet and upper arch into the living floor and walls. Strictly clears |x| < 1.26
// below y = 3.18 so the moving bars, locks, keys and central gate eye stay free.
export function gateWrap() {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of pair) {
    // Deep floor-to-jamb muscular root cuffs swallowing the lower stone plinths.
    parts.push(
      strand(
        deepClot,
        [
          [s * 1.32, -0.07, 0.86, 0.06],
          [s * 1.46, 0.08, 0.66, 0.165],
          [s * 1.72, 0.28, 0.58, 0.185],
          [s * 2.02, 0.12, 0.34, 0.155],
          [s * 2.26, -0.08, 0.04, 0.06],
        ],
        7,
        meat,
        0.2,
      ),
      strand(
        meat,
        [
          [s * 1.34, -0.05, 0.54, 0.11],
          [s * 1.56, 0.68, 0.54, 0.135],
          [s * 1.64, 1.56, 0.55, 0.12],
          [s * 1.62, 2.58, 0.55, 0.13],
          [s * 1.5, 3.44, 0.52, 0.145],
          [s * 0.82, 3.82, 0.54, 0.13],
          [s * 0.04, 3.92, 0.56, 0.125],
        ],
        7,
        clot,
        0.22,
      ),
      // Strained sinew bands lashing the bone coronet and stone piers together.
      strand(
        sinew,
        [
          [s * 1.4, 0.14, 0.62, 0.052],
          [s * 1.74, 0.84, 0.62, 0.044],
          [s * 1.56, 1.68, 0.61, 0.042],
          [s * 1.78, 2.48, 0.6, 0.046],
          [s * 1.44, 3.38, 0.64, 0.05],
          [s * 0.62, 3.74, 0.65, 0.044],
        ],
        5,
        meat,
        0.25,
      ),
      // Outer pier anchorage sprawling back into the side cavern tissue.
      strand(
        clot,
        [
          [s * 1.68, 0.96, 0.44, 0.105],
          [s * 1.98, 1.38, 0.34, 0.118],
          [s * 2.18, 2.18, 0.18, 0.105],
          [s * 2.14, 3.16, 0.06, 0.12],
          [s * 1.88, 4.18, -0.18, 0.09],
        ],
        6,
        deepClot,
        0.2,
      ),
    );
  }
  return fuse(parts);
}

// Wet muscular root-collar and taut sinew tendrils gripping each key reliquary
// pedestal into the flesh floor. Stops below y = 0.88, well clear of the key.
export function grasp() {
  const parts: THREE.BufferGeometry[] = [];
  // Dark clotted basal ring hugging the stone skirt for immediate contact occlusion.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const cuff = strand(
      deepClot,
      [
        [-0.44, -0.05, 0.46, 0.07],
        [-0.22, 0.08, 0.41, 0.135],
        [0.04, 0.12, 0.39, 0.145],
        [0.26, 0.07, 0.41, 0.125],
        [0.46, -0.05, 0.48, 0.065],
      ],
      6,
      clot,
      0.2,
    );
    parts.push(cuff.rotateY(a));
  }
  // Six asymmetric muscular root tendrils clutching the pedestal faces and corners.
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + (i % 2 ? 0.14 : -0.11);
    const reach = i % 2 === 0 ? 0.84 : 0.68;
    const root = strand(
      i % 2 === 0 ? clot : meat,
      [
        [0.04, -0.06, 0.82, 0.045],
        [-0.03, 0.05, 0.56, 0.105],
        [0.05, 0.18, 0.39, 0.088],
        [-0.04, 0.46, 0.33, 0.052],
        [0.02, reach, 0.255, 0.015],
      ],
      6,
      meat,
      0.22,
    );
    parts.push(root.rotateY(a));
  }
  // Four taut pale sinew ligaments strapping the corners into the floor tissue.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const band = strand(
      sinew,
      [
        [0, -0.05, 0.86, 0.024],
        [0.05, 0.08, 0.54, 0.044],
        [-0.03, 0.32, 0.37, 0.032],
        [0.02, 0.64, 0.31, 0.018],
        [0, 0.8, 0.26, 0.008],
      ],
      5,
      meat,
      0.25,
    );
    parts.push(band.rotateY(a));
  }
  return fuse(parts);
}

// Wet muscular sphincter collar and tendon ties anchoring stone doorway frames
// into the living walls. Strictly keeps |x| >= 1.18 below y = 2.48 so the
// walkable opening and swinging door leaves remain 100% unobstructed.
export function doorWrap() {
  const parts: THREE.BufferGeometry[] = [];
  for (const face of pair) {
    const fz = face * 0.27;
    const outerZ = face * 0.36;
    for (const s of pair) {
      // Lower jamb-to-floor muscular cuff.
      parts.push(
        strand(
          deepClot,
          [
            [s * 1.18, -0.06, outerZ + face * 0.16, 0.055],
            [s * 1.28, 0.1, outerZ, 0.13],
            [s * 1.46, 0.24, fz, 0.14],
            [s * 1.66, 0.06, face * 0.14, 0.11],
            [s * 1.82, -0.06, face * 0.06, 0.045],
          ],
          6,
          meat,
          0.2,
        ),
        // Vertical muscular lip biting around the stone surround jamb into the arch.
        strand(
          meat,
          [
            [s * 1.28, 0.06, fz, 0.105],
            [s * 1.38, 0.92, outerZ, 0.115],
            [s * 1.34, 1.86, outerZ, 0.11],
            [s * 1.18, 2.66, outerZ, 0.118],
            [s * 0.58, 3.04, outerZ, 0.112],
            [0, 3.12, outerZ, 0.105],
          ],
          6,
          clot,
          0.22,
        ),
        // Strained sinew cord lashing the upper stone arch to the living ceiling.
        strand(
          sinew,
          [
            [s * 1.48, 1.42, fz, 0.032],
            [s * 1.36, 2.34, outerZ + face * 0.04, 0.038],
            [s * 0.88, 2.94, outerZ + face * 0.04, 0.036],
            [s * 0.42, 3.68, fz, 0.044],
            [s * 0.16, 4.46, face * 0.08, 0.055],
          ],
          5,
          meat,
          0.24,
        ),
      );
    }
  }
  return fuse(parts);
}

// Wet muscular root cuffs and climbing tendons gripping stone columns into the
// living floor, plus descending ceiling cords clamping the 2.73 m column capital.
export function pillarWrap(broken: boolean, height: number) {
  const parts: THREE.BufferGeometry[] = [];
  const capTop = 2.73;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + (i % 2 ? 0.12 : -0.09);
    const climb = broken ? 0.72 + (i % 3) * 0.16 : 1.12 + (i % 3) * 0.26;
    const base = strand(
      i % 2 === 0 ? deepClot : clot,
      [
        [0, -0.06, 0.96, 0.055],
        [0.06, 0.09, 0.68, 0.135],
        [-0.04, 0.34, 0.56, 0.11],
        [0.04, climb * 0.66, 0.42, 0.072],
        [-0.02, climb, 0.37, 0.022],
      ],
      6,
      meat,
      0.2,
    );
    parts.push(base.rotateY(a));
    if (i % 2 === 0) {
      const tie = strand(
        sinew,
        [
          [0.08, -0.05, 0.92, 0.028],
          [-0.04, 0.24, 0.58, 0.038],
          [0.05, climb * 0.84, 0.4, 0.024],
          [0, climb + 0.2, 0.36, 0.008],
        ],
        4,
        meat,
        0.24,
      );
      parts.push(tie.rotateY(a + 0.34));
    }
    if (!broken && i % 2 === 0) {
      // Descending muscular cords anchoring the flat column capital to the living ceiling.
      const cap = strand(
        clot,
        [
          [0, height + 0.14, 0.84, 0.065],
          [-0.06, (height + capTop) * 0.52, 0.56, 0.095],
          [0.04, capTop + 0.04, 0.53, 0.105],
          [0.03, capTop - 0.32, 0.51, 0.076],
          [-0.02, capTop - 0.68, 0.39, 0.022],
        ],
        5,
        meat,
        0.22,
      );
      parts.push(cap.rotateY(a + 0.28));
    }
  }
  return fuse(parts);
}

// Wet muscular base roots and taut sinew ties anchoring settled altars, tables
// and shrines in The Flesh. Returned as two parts for clean vertex-tinted batching.
export function altarWrapParts(againstWall: boolean) {
  const muscleParts: THREE.BufferGeometry[] = [];
  const sinewParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + (i % 2 ? 0.18 : -0.14);
    const r = 0.62 + (i % 2) * 0.18;
    const h = 0.24 + (i % 3) * 0.14;
    const root = strand(
      clot,
      [
        [0, -0.05, r + 0.42, 0.045],
        [0.05, 0.06, r + 0.12, 0.115],
        [-0.04, h * 0.65, r - 0.12, 0.082],
        [0.02, h, r - 0.22, 0.026],
      ],
      5,
      meat,
      0.22,
    );
    muscleParts.push(root.rotateY(a));
    if (i % 2 === 0) {
      const tie = strand(
        sinew,
        [
          [0.07, -0.04, r + 0.36, 0.024],
          [-0.03, 0.1, r + 0.04, 0.034],
          [0.04, h + 0.16, r - 0.2, 0.014],
        ],
        4,
        sinew,
        0.25,
      );
      sinewParts.push(tie.rotateY(a + 0.3));
    }
  }
  if (againstWall) {
    // Strained cords strapping the back of wall-seated altars into the living wall.
    for (const s of pair) {
      muscleParts.push(
        strand(
          meat,
          [
            [s * 0.56, 0.05, -0.58, 0.095],
            [s * 0.62, 0.68, -0.78, 0.105],
            [s * 0.44, 1.38, -0.98, 0.088],
            [s * 0.22, 2.02, -1.16, 0.055],
          ],
          5,
          clot,
          0.22,
        ),
      );
      sinewParts.push(
        strand(
          sinew,
          [
            [s * 0.48, 0.22, -0.52, 0.032],
            [s * 0.58, 0.94, -0.74, 0.036],
            [s * 0.34, 1.72, -1.04, 0.026],
          ],
          4,
          sinew,
          0.25,
        ),
      );
    }
  }
  const muscle = fuse(muscleParts);
  const tendons = fuse(sinewParts);
  muscle.computeBoundingBox();
  tendons.computeBoundingBox();
  return { muscle, tendons };
}
