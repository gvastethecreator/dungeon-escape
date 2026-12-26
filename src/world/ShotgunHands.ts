import * as THREE from "three";
import type { ShotgunWorkshop } from "./ShotgunFactory";

const hide = 0x705043,
  worn = 0x986d53,
  welt = 0x352829,
  glove = 0x594448,
  hem = 0x92674c;
const cloth = 0x514f59,
  crease = 0x292931,
  skin = 0xbb805e,
  nail = 0xd49a78;

// Cross sections in millimetres, sampled at joints and creases. A separate
// width and depth let the same sweep flatten at the palm and round at the tips.
type Section = [x: number, y: number, z: number, width: number, depth?: number];
function sweep(sections: Section[], axis: "x" | "y" | "z") {
  const positions: number[] = [],
    indices: number[] = [];
  const points = sections.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const guide = new THREE.Vector3();
  guide[axis] = 1;
  const sides = 10;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const tangent = points[Math.min(points.length - 1, i + 1)]
      .clone()
      .sub(points[Math.max(0, i - 1)])
      .normalize();
    const side = new THREE.Vector3().crossVectors(guide, tangent).normalize();
    const across = new THREE.Vector3().crossVectors(tangent, side);
    const [, , , w, h = w] = sections[i];
    for (let j = 0; j < sides; j++) {
      const angle = (2 * Math.PI * j) / sides;
      const v = p
        .clone()
        .addScaledVector(side, Math.cos(angle) * w)
        .addScaledVector(across, Math.sin(angle) * h);
      positions.push(v.x * 0.001, v.y * 0.001, v.z * 0.001);
      if (!i) continue;
      const a = (i - 1) * sides + j,
        b = (i - 1) * sides + ((j + 1) % sides);
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  const end = (points.length - 1) * sides;
  for (let i = 1; i < sides - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// A shaped sleeve around the local Z axis. Bias each seam independently
// so the cloth bunches inside the elbow and stretches along the outside.
function sleeve(rows: [z: number, r: number, bias: number, tilt: number][]) {
  const positions: number[] = [],
    indices: number[] = [];
  const sides = 14;
  for (const [i, [z, r, bias, tilt]] of rows.entries()) {
    for (let j = 0; j < sides; j++) {
      const angle = (2 * Math.PI * j) / sides,
        x = Math.cos(angle),
        y = Math.sin(angle);
      const radius = r * (1 + 0.03 * Math.sin(3 * angle + z * 0.01));
      positions.push(0.001 * radius * x, 0.00084 * radius * y, 0.001 * (z + bias * x + tilt * y));
      const a = (i - 1) * sides + j,
        b = (i - 1) * sides + ((j + 1) % sides);
      if (i) indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function makeShotgunHands(
  { part, box }: ShotgunWorkshop,
  pump: THREE.Group,
  stock: THREE.Group,
) {
  const hand = new THREE.Group(),
    grip = new THREE.Group(),
    forearm = new THREE.Group();
  hand.name = "Support hand";
  grip.name = "Trigger hand";
  forearm.name = "Support forearm";
  pump.add(hand);
  stock.add(grip);
  hand.add(forearm);
  hand.position.set(0, -0.048, -0.347);
  grip.position.set(0, -0.055, 0.131);
  const form = (parent: THREE.Group, tint: number, axis: "x" | "y" | "z", rows: Section[]) =>
    part(parent, sweep(rows, axis), tint, 0, 0, 0);

  // The palm cups the wood from below. Leave daylight between the thumb
  // and the front knuckle, with four staggered fingers on the far cheek.
  form(hand, glove, "y", [
    [-40, -26, -60, 8, 10],
    [-39, -32, -45, 31, 24],
    [-37, -37, -18, 42, 30],
    [-43, -43, 18, 46, 34],
    [-61, -54, 45, 38, 32],
    [-78, -67, 67, 31, 29],
    [-86, -78, 80, 24, 22],
  ]);
  for (let i = 0; i < 4; i++) {
    const z = -42 + i * 25,
      h = [13, 19, 15, 6][i],
      r = [13, 13.5, 12, 10.6][i];
    form(hand, i % 2 ? glove : hide, "z", [
      [-51, -40, z + 5, 17, r],
      [-25, -51, z, 20, r],
      [6, -54, z, 17, r],
      [36, -46, z, 16, r],
      [51, -29, z, 16, r],
      [54, -12, z, 15, r * 0.94],
    ]);
    form(hand, skin, "z", [
      [54, -18, z, 12, r * 0.86],
      [55, -3, z, 12, r * 0.9],
      [51, h - 5, z - 2, 11, r * 0.83],
      [47, h, z - 3, 9, r * 0.75],
      [43, h + 2, z - 4, 4, 6],
    ]);
    // Raised tendons running from each knuckle back towards the cuff.
    form(hand, hem, "y", [
      [-70, -26, z, 3],
      [-79, -25, z + 6, 9, 7],
      [-86, -35, 18 + i * 7, 6, 6],
      [-95, -49, 44 + i * 3, 2],
    ]);
  }
  form(hand, hide, "y", [
    [-78, -43, 39, 24, 16],
    [-69, -20, 15, 24, 21],
    [-61, -3, -3, 21, 22],
    [-58, 6, -20, 19, 20],
  ]);
  form(hand, skin, "y", [
    [-60, 1, -10, 17, 17],
    [-64, 15, -25, 18, 16],
    [-63, 23, -42, 15, 14],
    [-58, 29, -55, 15, 14],
    [-48, 32, -70, 12, 11],
    [-41, 31, -76, 5, 6],
  ]);
  form(hand, nail, "y", [
    [-69, 36, -49, 6, 3],
    [-67, 39, -56, 8, 3],
    [-57, 41, -66, 7, 3],
    [-53, 40, -70, 5, 2],
  ]);
  // Fold of the glove and the short diagonal welt under the thumb.
  form(hand, worn, "z", [
    [-77, 0, -18, 1],
    [-83, -11, -1, 3],
    [-90, -29, 18, 3],
    [-93, -45, 38, 1],
  ]);
  // Seamed ridge that follows the base of the thumb into the wrist.
  form(hand, welt, "x", [
    [-81, -8, -15, 3],
    [-88, -12, 8, 5],
    [-93, -26, 30, 5],
    [-102, -49, 52, 3],
  ]);
  form(hand, hem, "x", [
    [-85, -8, -15, 2],
    [-92, -12, 8, 2],
    [-97, -26, 30, 2],
    [-105, -48, 52, 2],
  ]);
  for (let i = 0; i < 4; i++) {
    const z = 5 + 11 * i;
    form(hand, worn, "y", [
      [-91 - 4 * i, -22 - 7 * i, z, 1],
      [-94 - 4 * i, -23 - 7 * i, z + 2, 1.8],
      [-94 - 4 * i, -26 - 7 * i, z + 5, 1],
    ]);
  }
  forearm.position.set(-0.076, -0.065, 0.052);
  forearm.rotation.set(0.77, -0.69, 0.17, "YXZ");
  const wrap = (parent: THREE.Group, tint: number, rows: Parameters<typeof sleeve>[0]) =>
    part(parent, sleeve(rows), tint, 0, 0, 0);
  wrap(forearm, welt, [
    [-22, 26, 0, 0],
    [0, 36, 0, 0],
    [24, 35, 0, 0],
    [60, 38, 0, 0],
    [138, 48, 0, 0],
    [213, 59, 0, 0],
    [290, 62, 0, 0],
  ]);
  wrap(forearm, hem, [
    [7, 34, 5, 1],
    [11, 39, 5, 1],
    [24, 40, -4, -5],
    [29, 37, -4, -5],
  ]);
  wrap(forearm, hide, [
    [31, 37, -6, -4],
    [38, 43, -6, -6],
    [67, 44, -4, -5],
    [123, 51, 3, 7],
    [174, 56, 6, 16],
    [182, 54, 6, 16],
  ]);
  // Overlapping leather panel, saddle stitches and a single iron buckle.
  form(forearm, 0x775141, "y", [
    [0, 31, 32, 5, 3],
    [0, 34, 54, 23, 6],
    [0, 36, 85, 31, 7],
    [0, 42, 148, 37, 7],
    [0, 43, 179, 26, 6],
    [0, 44, 196, 6, 3],
  ]);
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const z = 62 + 14 * i;
      box(
        forearm,
        0xb78d64,
        s * (0.017 + i * 0.0014),
        0.039 + i * 0.0014,
        z * 0.001,
        0.0026,
        0.003,
        0.006,
        0,
        -0.1,
        s * 0.09,
      );
    }
  wrap(forearm, welt, [
    [76, 43, 14, -5],
    [78, 51, 14, -5],
    [104, 54, 14, -5],
    [106, 46, 14, -5],
  ]);
  box(forearm, 0xa59579, -0.002, 0.045, 0.086, 0.044, 0.009, 0.034, 0.003, -0.09, 0.28);
  box(forearm, hide, -0.002, 0.05, 0.086, 0.033, 0.004, 0.023, 0.001, -0.09, 0.28);
  box(forearm, 0x857563, -0.009, 0.053, 0.088, 0.022, 0.003, 0.004, 0, 0, 0.28);
  wrap(forearm, cloth, [
    [163, 49, 8, 17],
    [184, 60, 7, 16],
    [196, 65, -4, 17],
    [210, 56, -9, 9],
    [223, 65, -15, -8],
    [252, 70, 9, -22],
    [266, 64, 13, -19],
    [297, 73, 26, -23],
    [334, 79, 4, 5],
    [360, 72, 0, 6],
    [410, 76, -26, 10],
    [471, 83, -18, 23],
    [570, 76, 0, 0],
  ]);
  wrap(forearm, crease, [
    [191, 62, -3, 16],
    [204, 62, -9, 13],
    [213, 57, -13, 3],
  ]);
  // Right palm and thenar pad. The thumb hooks over the neck of the
  // stock. The forefinger runs beside the guard rather than across it.
  form(grip, glove, "y", [
    [39, -21, -9, 9, 17],
    [49, -16, 3, 23, 35],
    [56, -15, 32, 32, 49],
    [68, -22, 61, 35, 44],
    [82, -36, 87, 35, 36],
    [93, -46, 108, 30, 30],
  ]);
  form(grip, hide, "z", [
    [60, -29, 58, 19, 17],
    [59, 1, 54, 30, 24],
    [51, 27, 48, 29, 23],
    [34, 42, 40, 24, 24],
    [15, 49, 40, 20, 21],
    [-4, 53, 38, 21, 20],
    [-12, 54, 37, 19, 18],
  ]);
  const thumb = form(grip, skin, "z", [
    [-4, 52, 36, 15, 15],
    [-18, 56, 36, 14, 14],
    [-25, 54, 35, 14, 14],
    [-30, 51, 34, 16, 15],
    [-33, 49, 33, 15, 15],
    [-36, 45, 31, 12, 12],
    [-40, 40, 29, 13, 13],
    [-43, 35, 27, 13, 13],
    [-47, 22, 21, 12, 12],
    [-47, 14, 18, 10, 10],
    [-46, 11, 16, 5, 6],
  ]);
  // Project the same skin grain across the joint in one plane. Fall into
  // shadow on the pad against the walnut and under the glove's rolled edge.
  const { position, normal, color, uv } = thumb.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    uv.setXY(i, (x + 0.65 * z) * 4.8, 0.875 + (y - 0.04 - 0.42 * z) * 1.22);
    const light = THREE.MathUtils.smoothstep(normal.getY(i) - 0.48 * normal.getX(i), -0.22, 0.93);
    const contact = THREE.MathUtils.smoothstep(-x, 0.014, 0.031);
    const shade = (0.32 + 0.76 * light) * (0.49 + 0.51 * contact);
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * (shade + 0.09));
  }

  // The darker cuticle follows the pad, with a narrow, chipped nail edge.
  form(grip, 0x854b39, "z", [
    [-49, 38, 38, 5, 3],
    [-51, 34, 38, 9, 3],
    [-56, 24, 32, 9, 3],
    [-55, 19, 29, 6, 3],
  ]);
  form(grip, nail, "z", [
    [-50, 36, 40, 5, 2],
    [-52, 32, 40, 8, 3],
    [-56, 24, 34, 8, 3],
    [-56, 20, 31, 6, 2],
  ]);
  form(grip, 0xe9bb92, "z", [
    [-61, 24, 32, 1],
    [-56, 23, 35, 1.6],
    [-50, 21, 35, 1],
  ]);
  form(grip, 0x734131, "z", [
    [-49, 48, 35, 1],
    [-45, 47, 42, 1.4],
    [-39, 44, 46, 1.3],
    [-33, 40, 44, 0.5],
  ]);
  form(grip, 0x945b41, "z", [
    [-44, 52, 40, 0.7],
    [-40, 50, 46, 1.1],
    [-35, 47, 48, 0.6],
  ]);
  form(grip, welt, "z", [
    [-5, 53, 38, 21, 21],
    [-12, 54, 38, 22, 21],
    [-15, 54, 38, 18, 19],
  ]);
  form(grip, 0x41353a, "z", [
    [-7, 51, 49, 14, 14],
    [8, 52, 56, 21, 17],
    [28, 45, 65, 24, 19],
    [53, 29, 80, 27, 18],
    [72, 8, 89, 26, 15],
    [82, -15, 100, 21, 13],
  ]);
  form(grip, hem, "z", [
    [-3, 61, 59, 2],
    [12, 63, 68, 3],
    [33, 55, 80, 3],
    [58, 34, 97, 3],
    [76, 11, 103, 2],
  ]);
  form(grip, hem, "z", [
    [5, 68, 38, 3],
    [26, 63, 42, 5],
    [49, 51, 48, 5],
    [70, 24, 56, 4],
    [79, 2, 62, 2],
  ]);
  for (let i = 0; i < 5; i++) {
    const x = 6 + 11 * i;
    form(grip, worn, "y", [
      [x, 58 - i * i * 1.6, 72 + i * 6, 1],
      [x + 3, 57 - i * i * 1.6, 74 + i * 6, 1.4],
      [x + 5, 56 - i * i * 1.6, 74 + i * 6, 1],
    ]);
  }
  form(grip, hide, "y", [
    [59, 4, 27, 17, 21],
    [56, -7, 0, 17, 17],
    [52, -15, -28, 15, 16],
    [49, -18, -48, 14, 15],
  ]);
  form(grip, skin, "y", [
    [49, -19, -44, 12],
    [47, -21, -66, 12],
    [34, -26, -83, 12],
    [14, -32, -84, 11],
    [6, -34, -80, 7],
  ]);
  for (let i = 0; i < 3; i++) {
    const y = -29 - i * 21,
      z = -17 + i * 10;
    form(grip, glove, "y", [
      [54, y + 8, 32, 20, 15],
      [44, y, z, 15, 12],
      [10, y, z - 13, 15, 12],
      [-22, y, z - 8, 14, 11],
      [-35, y, z + 1, 13, 11],
    ]);
    form(grip, skin, "y", [
      [-29, y, z - 4, 11],
      [-39, y + 2, z + 5, 10],
      [-40, y + 5, z + 15 - i * 2, 10 - i],
      [-35, y + 7, z + 26 - i * 3, 6],
    ]);
  }
  const cuff = new THREE.Group();
  grip.add(cuff);
  cuff.position.set(0.086, -0.04, 0.088);
  cuff.rotation.set(0.67, 0.65, -0.23, "YXZ");
  wrap(cuff, cloth, [
    [0, 29, 0, 0],
    [43, 42, 8, -3],
    [89, 48, -6, 12],
    [140, 56, -16, 9],
    [350, 65, 0, 0],
  ]);
  wrap(cuff, hide, [
    [4, 34, -3, -9],
    [8, 41, -4, -9],
    [29, 45, 1, -5],
    [62, 48, 9, 1],
    [68, 41, 9, 1],
  ]);
  wrap(cuff, welt, [
    [19, 40, -6, 6],
    [21, 46, -6, 6],
    [38, 47, -8, 7],
    [41, 44, -8, 7],
  ]);
  return forearm;
}
