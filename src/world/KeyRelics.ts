import * as T from "three";
import { Forge, type Outline, type Point } from "./KeyForge";
import type { KeyId } from "../ui/copy";

function skull(f: Forge) {
  f.oval("bone", 0, 32, -2.7, 17, 17, 12.5, 16);
  f.oval("bone", 0, 15, 1, 7, 9, 6, 12);
  f.oval("bone", 0, 40, 6, 12, 7, 6, 12);
  f.rod("wire", [3, 42, 12], [7, 36, 14], 0.29, 0.15);
  f.rod("wire", [5, 39, 13], [8, 39, 14], 0.23, 0.1);
  f.band("wire", 10, 5, 2);
  f.oval("black", 0, 26, 5, 15, 12, 6.4, 14);
  const socket: Outline = [
    [2.4, 28],
    [6, 33],
    [11.5, 32],
    [14, 27],
    [12, 22],
    [7, 21],
    [3, 23],
  ];
  f.plate(
    "bone",
    [
      [-16, 30],
      [-14, 39],
      [-8, 44],
      [0, 46],
      [9, 44],
      [15, 38],
      [16, 30],
      [15, 25],
      [17, 20],
      [13, 18],
      [9, 19],
      [6, 16],
      [6, 13],
      [-6, 13],
      [-6, 16],
      [-9, 19],
      [-13, 18],
      [-17, 20],
      [-15, 25],
    ],
    5,
    10,
    0.78,
    [
      socket,
      socket.map(([x, y]) => [-x, y]),
      [
        [-3.4, 16],
        [0, 24],
        [3.4, 16],
        [1, 15],
        [0, 16.5],
        [-1, 15],
      ],
    ],
  );
  for (const s of [-1, 1]) {
    f.oval("bone", s * 8, 37, 10, 8, 5, 4, 10);
    f.rod("bone", [s * 1.5, 30, 13], [s * 12, 34, 13], 1.7, 1.1);
    f.oval("fire", s * 8, 26, 11.6, 1.04, 0.54, 0.64, 8);
    f.rod("bone", [s * 14, 19, 10], [s * 15, 21, -3], 2.2, 1.3);
    for (let i = 0; i < 3; i++) {
      const x = s * (1.16 + i * 2.28);
      f.rod(
        "bone",
        [x, 15, 12 - i * 0.6],
        [x, 10 + (i === 1 ? 1.2 : 0), 12 - i * 0.6],
        1.41,
        i === 2 ? 0.33 : 1,
        6,
      );
    }
    for (let j = 0; j < 3; j++) {
      const y = 6 - j * 9;
      f.rod("bone", [0, y, 0], [s * (9 - j), y + 1.5, 0], 3.8, 1.7);
      f.rod("wire", [s * 3.8, y + 1, 4], [-s * 3.8, y - 6, 4.3], 0.59);
    }
  }
  f.curve(
    "black",
    [
      [-7, 46, 9],
      [-5, 42, 13],
      [-8, 38, 14],
      [-7, 33, 14],
    ],
    0.43,
  );
  for (let i = 0; i < 3; i++) {
    const y = 43 - i * 4;
    f.curve(
      "wire",
      [
        [-10, y, 10],
        [-9, y, 14],
        [-6, y - 0.9, 15],
        [-4, y - 0.9, 12],
      ],
      0.52,
      7,
    );
  }
  f.curve(
    "wire",
    [
      [10, 22, 12],
      [8, 19, 13.6],
      [9, 17, 12],
    ],
    0.45,
    4,
  );
  f.band("bone", -19, 4, 59, 3.6);
  for (const y of [6, -3, -12, -21]) {
    f.band("bone", y, 4, 4, 5.7, 8);
    f.band("wire", y - 2, 4.5, 1.35);
  }
  f.band("bone", -47, 5, 4, 4);
  f.plate(
    "bone",
    [
      [3, -30],
      [19, -29],
      [23, -33],
      [22, -40],
      [18, -35],
      [8, -36],
      [7, -40],
      [10, -43],
      [16, -42],
      [15, -48],
      [3, -48],
    ],
    5,
  );
  f.curve(
    "wire",
    [
      [6, -32, 3.55],
      [10, -34, 3.55],
      [14, -31, 3.55],
    ],
    0.22,
    5,
    4,
  );
  f.rod("edge", [20, -33, 0], [23, -42, 0.4], 3.7, 0);
  f.rod("bone", [12, -45, 0], [14, -39, 0], 2.5, 0);
}

function jailer(f: Forge) {
  f.plate(
    "iron",
    [
      [0, 49],
      [22, 27],
      [0, 5],
      [-22, 27],
    ],
    6,
    0,
    1.1,
    [
      [
        [0, 41],
        [14, 27],
        [0, 13],
        [-14, 27],
      ],
    ],
  );
  for (const s of [-1, 1]) {
    f.bar("iron", 18 * s, 27, 10, 10, 10, 0, Math.PI / 4);
    f.bar("wire", 18 * s, 27, 7, 7, 10.3, 0, Math.PI / 4);
    for (const z of [-1, 1]) f.rod("iron", [18 * s, 27, z * 5], [18 * s, 27, z * 7], 2.83, 1.9);
    f.rod("iron", [0, 49, 3], [s * 22, 27, 3], 0.88, 0.6);
  }
  // Alternating chain planes; the last link is sheared through.
  for (let i = 0; i < 3; i++) {
    const x = -20.5 - 3 * i,
      y = 29 - 8 * i;
    const link: Point[] = [];
    for (let j = 0; j <= (i === 2 ? 10 : 12); j++) {
      const a = ((j + 1) * Math.PI) / 6;
      const u = Math.sin(a) * 3.35,
        v = -Math.cos(a) * 5.7;
      link.push([
        x + v * 0.31 + u * (i === 1 ? 0.25 : 1),
        y + v - u * 0.3,
        4 + u * (i === 1 ? 1 : 0.22),
      ]);
    }
    f.curve("iron", link, 1.28, 22, 8);
  }
  f.bar("iron", 0, 44, 7, 7, 9, 0, 0.785);
  f.rod("black", [0, 44, 4.5], [0, 44, 4.94], 2.32, 2.11);
  f.rod("iron", [0, 44, 4.9], [0, 44, 5.7], 1.9, 1.16);
  for (const side of [-1, 1]) {
    for (const [x, y] of [
      [9, 36],
      [12, 21],
      [7, 16],
    ]) {
      f.rod("black", [side * x, y, 4], [side * x, y, 4.3], 1.7, 1.6);
      f.rod("wire", [side * x, y, 3], [side * x, y, 4.8], 1.28, 1);
      f.rod("iron", [side * x, y, 4.7], [side * x, y, 5.4], 0.89, 0.54);
    }
  }
  f.bar("iron", 0, -19, 8, 57, 8);
  for (const y of [5, -18, -44]) {
    f.bar("wire", 0, y, 11, 8, 10);
    f.bar("iron", 0, y, 12, 6, 11);
    for (const z of [-1, 1]) {
      if (y === 5)
        for (const [x, h] of [
          [0, 1.5],
          [0, -1.5],
          [-1.6, 0],
          [1.6, 0],
        ])
          f.bar("fire", x, y + h, 1.78, 1.78, 1, z * 5.6, 0.785);
      else f.rod("iron", [0, y, z * 5.5], [0, y, z * 7], 2.28, 1.6, 7);
    }
  }
  for (const y of [-30, -38]) f.bar("iron", 13, y, 19, y === -30 ? 5 : 2.2, 6);
  for (const x of [10, 20]) {
    f.bar("iron", x, -38, 4, 16, 4);
    f.rod("iron", [x, -45, 0], [x, -50, 0], 2.9, 0, 4);
    for (const y of [-30, -38])
      for (const z of [-1, 1]) f.oval("wire", x, y, z * 3, 1.3, 1.3, 1, 7);
  }
  for (let i = 0; i < 10; i++)
    f.bar("wire", Math.sin(i * 7) * 2, -4 - i * 2.3, 1.4, 0.38, 0.26, 4, i);
}

function watcher(f: Forge) {
  for (const s of [-1, 1]) {
    const lid: Outline = [
      [-31, 0],
      [-20, 5],
      [-9, 11],
      [0, 12.5],
      [10, 11],
      [21, 5],
      [31, 0],
      [21, 0],
      [9, 6],
      [0, 7.7],
      [-9, 6],
      [-21, 0],
    ];
    f.plate(
      "bronze",
      lid.map(([x, y]) => [x, 21 + s * y]),
      9,
      0,
      0.65,
    );
    const arch: Point[] = [
      [-29, 21, 5],
      [-17, 21 + s * 5, 5],
      [0, 21 + s * 10.5, 5],
      [17, 21 + s * 5, 5],
      [29, 21, 5],
    ];
    f.curve("gold", arch, 0.9, 18);
    for (let j = -3; j <= 3; j++) {
      const x = j * 7.2,
        y = 21 + s * (12 - 0.014 * x * x);
      f.rod("gold", [x, y, 0], [x * 1.29, y + s * (s > 0 ? (j === 0 ? 13 : 8) : 5), 0], 2.54, 0, 5);
    }
    f.rod("bronze", [s * 26, 21, 0], [s * 37, 21, 0], 4, 0);
    f.oval("gold", s * 27, 21, 5, 2.1, 2.1, 1.5);
    f.oval("fire", s * 27, 21, 6.18, 1.1, 1.1, 1, 8);
    f.curve(
      "bronze",
      [
        [s * 20, 18, 0],
        [s * 19, 10, 0],
        [s * 10, 8, 0],
        [0, -3, 0],
      ],
      1.42,
      13,
    );
  }
  f.oval("black", 0, 21, 0, 22, 8.51, 3.5, 14);
  f.band("black", -21, 4.8, 1.8);
  f.band("bronze", -22, 3.6, 52);
  for (let i = 0; i < 3; i++) {
    const path: Point[] = [];
    for (let j = 0; j <= 9; j++) {
      const a = (i * Math.PI * 2) / 3 + j * 0.67;
      path.push([Math.sin(a) * 3.3, -j * 3, Math.cos(a) * 3.3]);
    }
    f.curve("gold", path, 0.77, 16);
  }
  for (const y of [0, -3, -23, -47]) f.band("gold", y, 5, 2.5);
  f.plate(
    "bronze",
    [
      [2, -48],
      [20, -48],
      [23, -45],
      [23, -31],
      [20, -28],
      [9, -28],
      [7, -31],
      [7, -39],
      [15, -39],
      [15, -36],
      [11, -36],
      [11, -32],
      [19, -32],
      [19, -44],
      [2, -44],
    ],
    5,
  );
}

export function iris(f: Forge) {
  for (const s of [-1, 1]) {
    f.oval("fire", 0, 0, s * 2, 10.6, 9.2, 6, 18);
    f.oval("black", 0, 0, s * 7.7, 1.85, 8, 1.5, 10);
    for (let i = 0; i < 22; i++) {
      const a = (i * 2 * Math.PI) / 22,
        x = Math.cos(a),
        y = Math.sin(a);
      f.rod(
        "wire",
        [x * 9, y * 7, s * 4.9],
        [x * (6 + Math.sin(7 * i)), y * 5, s * 6.8],
        0.48,
        0,
        4,
      );
    }
    f.oval("edge", -4.2, 3, s * 7.6, 1.47, 1.24, 1.03, 7);
    f.oval("edge", -6, 1, s * 7, 0.66, 0.66, 0.44, 6);
  }
}

function diadem(f: Forge) {
  f.band("black", 4, 19, 8, 20, 14);
  for (const y of [0, 8]) f.band("gold", y, 20 + y / 8, 2, 20.5 + y / 8, 14);
  for (let j = 0; j < 14; j++) {
    const a = (j * Math.PI) / 7,
      x = Math.sin(a),
      z = Math.cos(a);
    f.rod("wire", [18 * x, 7, 18 * z], [20 * x, 7, 20 * z], 1.3, 0.9);
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 8,
      z = 16 - i * i * 3;
    const y = [50, 42, 33][Math.abs(i)],
      u = x * 1.8;
    f.rod("bronze", [x, 7, z], [u, y - 6, z], 3.55, 2.1, 6);
    f.rod("gold", [x, 8, z + 2.8], [u, y - 5, z + 2], 1.1, 0.74, 4);
    const spear: Outline = [
      [u - 4, y - 10],
      [u - 2, y - 6],
      [u + i * 2.4, y],
      [u + 4, y - 9],
      [u + 2, y - 8],
      [u, y - 13],
      [u - 2, y - 8],
    ];
    if (i === -2) spear.splice(0, 4, [u - 7, y - 7], [u - 4, y - 2], [u + 4, y - 6]);
    f.plate("gold", spear, 3, z, 0.39);
  }
  for (const x of [-10, 0, 10]) {
    const z = x ? 14 : 19,
      y = 16;
    f.bar("gold", x, y, 10.6, 10.6, 5, z, 0.785);
    f.bar("black", x, y, 8.6, 8.6, 5, z + 1, 0.785);
    if (!x) {
      f.add(new T.OctahedronGeometry(1).scale(6, 7, 4).translate(0, y, z + 3.5), "fire");
      f.rod("edge", [-4, 17, z + 5], [-1, 21, z + 5], 0.7, 0);
    }
  }
  // Smaller dented leaves along the back of the circlet.
  for (let i = -2; i <= 2; i++) {
    const x = 8 * i,
      z = -16 + 2.6 * i * i,
      y = 20 - Math.abs(i) * 3;
    f.rod("bronze", [x, 7, z], [1.38 * x, y, z - 4], 3.8, 1.95, 6);
    f.rod("gold", [1.38 * x, y - 2, z - 4], [1.43 * x, y + 5, z - 5], 3.55, 0, 5);
    f.rod("gold", [x, 8, z - 3], [1.38 * x, y, z - 6], 0.75, 0.43, 5);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7,
      x = Math.sin(a),
      z = Math.cos(a);
    f.rod("bronze", [19 * x, 4, 19 * z], [21 * x, 4, 21 * z], 3, 2.6, 8);
    f.rod("gold", [20 * x, 4, 20 * z], [23.8 * x, 4, 23.8 * z], 2.4, 0, 4);
  }
  f.band("bronze", -24, 4.3, 48);
  for (const y of [-2, -6, -27, -46]) f.band("gold", y, 5.7, 2.6);
  for (let i = 0; i < 8; i++) {
    const x = 4.3 * Math.sin(i * 0.7854),
      z = 4.3 * Math.cos(i * 0.7854);
    f.rod("bronze", [x, -26, z], [x, -24, z], 1.1, 0.8);
    f.rod("gold", [x, -25, z], [x, -7, z], 0.36, 0.83, 5);
    f.rod("gold", [x, -18, z], [x + 0.38 * z, -12, z - 0.38 * x], 0.68, 0, 5);
  }
  for (const y of [-33, -45]) {
    f.bar("gold", 11, y, 16, 6.5, 7);
    f.bar("bronze", 8, y, 4, 7, 8);
  }
  for (const y of [-33, -45])
    for (const x of [12, 16]) f.add(new T.OctahedronGeometry(1.24).translate(x, y, 3.6), "bronze");
  f.bar("gold", 6, -39, 6, 8, 6);
  for (const y of [-45, -33]) f.rod("gold", [8, y, 4], [8, y, 4.9], 1.85, 0.65, 6);
}
export function relic(id: KeyId, m: T.MeshStandardMaterial) {
  const f = new Forge();
  ({ bone: skull, iron: jailer, eye: watcher, crown: diadem })[id](f);
  const body = f.mesh(m);
  body.scale.setScalar(0.0124);
  if (id === "eye") {
    const eye = new Forge();
    iris(eye);
    const lens = eye.mesh(m);
    lens.position.y = 21;
    lens.name = "Iris";
    body.add(lens);
  }
  return body;
}
