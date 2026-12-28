import * as T from "three";
import { Forge, type Outline, type Point } from "./KeyForge";
import type { BiomeId } from "../systems/BiomeIdentity";
import type { KeyId } from "../ui/copy";

function skull(f: Forge) {
  // Half sections from the bridge of the nose round to the nape. The
  // socket, temple and cheek share their boundary with the cranial vault.
  const head: Point[][] = [
    Array.from({ length: 12 }, () => [0, 49, -2] as Point),
    [
      [0, 47, 6],
      [1, 47, 6],
      [2, 47, 5.8],
      [4, 47, 5],
      [6, 47, 4],
      [7, 47, 2],
      [8, 47, 0],
      [8, 47, -3],
      [7, 47, -6],
      [5, 47, -9],
      [3, 47, -10],
      [0, 47, -11],
    ],
    [
      [0, 42, 11],
      [1, 42, 11],
      [3, 42, 11],
      [6, 42, 10],
      [10, 42, 9],
      [12, 42, 6],
      [14, 42, 3],
      [14, 42, -4],
      [12, 42, -10],
      [8, 42, -14],
      [4, 42, -15],
      [0, 42, -16],
    ],
    [
      [0, 33, 15],
      [1, 33, 15],
      [2, 32, 15],
      [6, 34, 14],
      [11, 36, 12],
      [15, 34, 9],
      [16, 34, 4],
      [17, 34, -4],
      [14, 34, -13],
      [10, 34, -17],
      [5, 34, -18],
      [0, 34, -19],
    ],
    [
      [0, 29, 16],
      [1, 29, 15.8],
      [2.5, 29, 15],
      [6, 30, 12],
      [10, 31, 10],
      [15, 30, 10],
      [16, 29, 4],
      [16, 29, -4],
      [14, 29, -13],
      [10, 29, -16],
      [5, 29, -18],
      [0, 29, -18],
    ],
    [
      [0, 25, 16],
      [0.7, 24, 16],
      [3, 24, 15],
      [6, 24, 12],
      [11, 24, 10],
      [14, 24, 10],
      [14, 24, 4],
      [15, 24, -4],
      [13, 24, -12],
      [9, 24, -15],
      [4, 24, -16],
      [0, 24, -16],
    ],
    [
      [0, 20, 14],
      [2.5, 20, 15],
      [4, 21, 14],
      [7, 20, 14],
      [11, 20, 13],
      [14, 21, 11],
      [17, 21, 6],
      [15, 21, -4],
      [12, 21, -10],
      [8, 21, -12],
      [4, 21, -14],
      [0, 21, -14],
    ],
    [
      [0, 16, 14],
      [3.2, 16, 14],
      [5, 17, 13],
      [7, 18, 12],
      [11, 17, 11],
      [14, 18, 9],
      [15, 18, 6],
      [12, 18, -3],
      [9, 18, -7],
      [6, 18, -9],
      [3, 18, -9],
      [0, 18, -9],
    ],
    [
      [0, 15, 14],
      [2, 14, 14],
      [4, 14, 13],
      [6, 14, 11],
      [7, 14, 8],
      [7, 14, 6],
      [8, 14, 3],
      [8, 14, -1],
      [7, 14, -4],
      [5, 14, -6],
      [3, 14, -6],
      [0, 14, -6],
    ],
    Array.from({ length: 12 }, () => [0, 12, 2] as Point),
  ];
  for (const s of [-1, 1]) {
    const skin: Point[] = [];
    function quad(a: Point, b: Point, c: Point, d: Point) {
      skin.push(a, b, c, a, c, d);
    }
    function flush(material: "bone" | "black") {
      f.surface(material, s === 1 ? skin : skin.map(([x, y, z]): Point => [-x, y, z]).reverse());
      skin.length = 0;
    }
    for (let j = 0; j < head.length - 1; j++) {
      const row = head[j],
        next = head[j + 1];
      for (let i = 0; i < row.length - 1; i++) {
        if ((j >= 3 && j < 6 && i >= 2 && i < 5) || (i === 0 && j >= 5 && j < 7)) continue;
        quad(row[i], next[i], next[i + 1], row[i + 1]);
      }
    }
    flush("bone");
    function recess(rim: Point[], x: number, y: number, z: number) {
      let last = rim;
      for (const [size, depth] of [
        [0.88, 1.2],
        [0.77, -1.1],
        [0.55, -4],
        [0, -6],
      ]) {
        const ring = rim.map(([u, v, w]): Point => [
          x + (u - x) * size,
          y + (v - y) * size,
          (size ? w : z) + depth,
        ]);
        for (let i = 1; i < ring.length; i++) quad(last[i - 1], last[i], ring[i], ring[i - 1]);
        flush(depth > 0 ? "bone" : "black");
        last = ring;
      }
    }
    recess(
      [
        head[3][2],
        head[4][2],
        head[5][2],
        ...head[6].slice(2, 6),
        head[5][5],
        head[4][5],
        ...head[3].slice(2, 6).reverse(),
      ],
      8,
      27,
      12,
    );
    recess([head[5][0], head[7][0], head[7][1], head[6][1], head[5][1], head[5][0]], 0, 19, 14);
    f.rod("bone", [s * 3, 31.8, 15], [s * 11, 35.6, 12], 1.02, 0.85, 6);
    f.add(new T.OctahedronGeometry(1).scale(3.1, 2.9, 2.5).translate(s * 8, 26, 10.8), "fire");
    // Gilt horns curve up from the cheek guards.
    f.curve(
      "gold",
      [
        [s * 10, 14, 4],
        [s * 18, 20, 2],
        [s * 23, 31, -1],
        [s * 23, 39, -4],
      ],
      2.4,
      9,
    );
    f.rod("gold", [s * 23, 39, -4], [s * 18, 49, -6], 2.6, 0, 6);
    f.rod("leaf", [s * 13, 29, 10], [s * 21, 36, 0], 2.2, 1.6, 5);
    // Mandible hinges under the zygomatic arch.
    f.rod("bone", [s * 10, 19, 1], [s * 7, 10, 5], 3.1, 2.4, 7);
    f.rod("bone", [s * 7, 10, 5], [0, 10, 10], 2.4, 2.65, 7);
    for (let i = 0; i < 4; i++) {
      const x = s * (1.05 + i * 1.96),
        z = 13.5 - i * i * 0.61;
      f.rod(
        "bone",
        [x, 15, z],
        [x, 10 + (i === 1 ? 1.1 : 0), z + 0.35],
        1.48,
        i === 2 ? 0.36 : 1,
        6,
      );
    }
    for (let j = 0; j < 3; j++) {
      const y = 6 - j * 9;
      f.rod("bone", [0, y, 0], [s * (9 - j), y + 1.5, 0], 3.8, 1.7);
      f.rod("wire", [s * 3.8, y + 1, 4], [-s * 3.8, y - 6, 4.3], 0.59);
    }
  }
  f.band("wire", 10, 5, 2);
  for (const s of [-1, 1]) {
    f.curve(
      "black",
      [
        [s * 4, 48, 2],
        [s * 6, 46, 6],
        [s * 5, 42, 10.8],
        [s * 8, 39, 11.7],
        [s * 7, 34, 14],
      ],
      0.32,
    );
    for (const [y, z] of [
      [45, 7.9],
      [40, 11.9],
      [36, 13.6],
    ]) {
      f.curve(
        "wire",
        [
          [s * 4, y, z - 1.3],
          [s * 5, y, z + 1],
          [s * 8, y - 0.8, z - 0.1],
          [s * 9, y - 0.8, z - 3],
        ],
        0.49,
        6,
        5,
      );
    }
    f.curve(
      "wire",
      [
        [s * 9, 22, 11],
        [s * 9, 20, 14],
        [s * 8, 17, 12],
        [s * 8, 17, 9],
      ],
      0.48,
      6,
    );
    f.curve(
      "black",
      [
        [0, 37, -18],
        [s * 5, 34, -18.2],
        [s * 6, 31, -17.8],
        [s * 10, 29, -16],
        [s * 12, 24, -11],
      ],
      0.33,
    );
  }
  f.band("bone", -19, 4, 59, 3.6);
  for (const y of [6, -3, -12, -21]) {
    f.band("bone", y, 4, 4, 5.7, 8);
    f.band("wire", y - 2, 4.5, 1.35);
  }
  f.curve(
    "wire",
    [
      [-2, -26, 3],
      [-1.4, -32, 3.95],
      [-2.2, -34, 3.6],
      [-1.7, -38, 3.2],
    ],
    0.18,
    6,
    4,
  );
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
  f.rod("bone", [20, -33, 0], [22.8, -38, 0.4], 3.7, 2.12);
  f.rod("bone", [22.8, -38, 0.4], [21, -43, 0.6], 2.12, 0);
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
    f.rod("iron", [0, 49, 3.85], [s * 22, 27, 3.85], 0.88, 0.6);
    f.rod("iron", [0, 5, 3.85], [s * 22, 27, 3.85], 0.77, 0.55);
  }
  // A hot pin suspended between the two halves of the shackle.
  f.rod("gold", [0, 10, 0], [0, 40, 0], 1.5, 1.5, 6);
  f.add(new T.OctahedronGeometry(1).scale(7, 11, 5).translate(0, 27, 0), "fire");
  for (const s of [-1, 1]) {
    f.rod("gold", [0, 49, 4], [s * 22, 27, 4], 1.1, 1, 5);
    f.rod("gold", [0, 5, 4], [s * 22, 27, 4], 1.1, 1, 5);
    f.rod("edge", [s * 18, 27, 7], [s * 18, 27, 8], 1.8, 1, 5);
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
  f.rod("iron", [-3.55, 6, 3.63], [-3.55, -47, 3.63], 0.64, 0.41, 6);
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
    f.add(new T.OctahedronGeometry(1).scale(2.7, 6, 2.7).translate(s * 21, 34, 0), "fire");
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
  f.rod("gold", [-2.45, -1, 2.81], [-2.45, -47, 2.81], 0.51, 0.32, 5);
  for (let i = 0; i < 3; i++) {
    const path: Point[] = [];
    for (let j = 0; j <= 9; j++) {
      const a = (i * Math.PI * 2) / 3 + j * 0.67;
      path.push([Math.sin(a) * 3.3, -j * 3, Math.cos(a) * 3.3]);
    }
    f.curve("gold", path, 0.77, 16);
  }
  for (const y of [0, -3, -23, -47]) {
    f.band("wire", y, 5, 3.5);
    f.band("bronze", y, 5.2, 2.5);
    f.band("gold", y + 1.15, 5.5, 0.65);
  }
  for (const [start, end] of [
    [
      [2, -44],
      [19, -44],
    ],
    [
      [19, -44],
      [19, -32],
    ],
    [
      [19, -32],
      [11, -32],
    ],
    [
      [7, -39],
      [15, -39],
    ],
  ]) {
    f.rod("gold", [start[0], start[1], 2.9], [end[0], end[1], 2.9], 0.48, 0.48, 5);
  }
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

function iris(f: Forge) {
  for (const s of [-1, 1]) {
    f.oval("iris", 0, 0, s * 2, 10.6, 8.8, 6, 18);
    f.oval("black", 0, 0, s * 7.7, 1.85, 8, 1.5, 10);
    for (let i = 0; i < 22; i++) {
      const a = (i * 2 * Math.PI) / 22,
        x = Math.cos(a),
        y = Math.sin(a);
      f.rod(
        "wire",
        [x * 9, y * 7.6, s * 5.41],
        [x * (6 + Math.sin(7 * i)), y * 5, s * 7.18],
        0.34,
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
    f.rod("leaf", [x, 7, z], [u, y - 8, z], 3.55, 1.62, 6);
    f.rod("gold", [x, 8, z + 2.8], [u, y - 9, z + 1.72], 1.1, 0.54, 4);
    // Two hammered faces meet along the spine. The broken tip has a
    // sloping cut all the way across, with no overlapping extruded lips.
    const tip: Point = [u + i * 2.4, i === -2 ? y - 4 : y, z];
    const l: Point = [u - 4, y - 10, z],
      r: Point = [u + 4, y - 10, z],
      foot: Point = [u, y - 14, z];
    for (const side of [-1, 1]) {
      const ridge: Point = [u, y - 8, z + 3.75 * side];
      const faces = [l, foot, ridge, foot, r, ridge, r, tip, ridge, tip, l, ridge];
      f.surface("gold", side > 0 ? faces : faces.reverse());
    }
  }
  for (const x of [-10, 0, 10]) {
    const z = x ? 14 : 19,
      y = 16;
    f.bar("gold", x, y, 10.6, 10.6, 5, z, 0.785);
    f.bar("black", x, y, 8.6, 8.6, 5, z + 1, 0.785);
    if (x) f.add(new T.OctahedronGeometry(1).scale(5, 5, 3).translate(x, y, z + 3), "iris");
    if (!x) {
      f.add(new T.OctahedronGeometry(1).scale(6, 7, 4).translate(0, y, z + 3.5), "fire");

      f.rod("edge", [-3.5, 17, z + 5.5], [-1, 21, z + 5.5], 0.59, 0);
    }
  }
  // Smaller dented leaves along the back of the circlet.
  for (let i = -2; i <= 2; i++) {
    const x = 8 * i,
      z = -16 + 2.6 * i * i,
      y = 20 - Math.abs(i) * 3;
    f.rod("leaf", [x, 7, z], [1.38 * x, y, z - 4], 3.8, 1.95, 6);
    f.rod("gold", [1.38 * x, y - 2, z - 4], [1.43 * x, y + 5, z - 5], 3.55, 0, 5);
    f.rod("gold", [x, 8, z - 3], [1.38 * x, y, z - 6], 0.75, 0.43, 5);
    f.rod("leaf", [x, 10, z - 2], [1.15 * x, 12, z - 4], 2.9, 1.88, 6);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7,
      x = Math.sin(a),
      z = Math.cos(a);
    f.rod("leaf", [19 * x, 4, 19 * z], [21 * x, 4, 21 * z], 3, 2.6, 8);
    f.rod("gold", [20 * x, 4, 20 * z], [23.8 * x, 4, 23.8 * z], 2.4, 0, 4);
  }
  f.band("leaf", -24, 4.3, 48);
  for (const y of [-2, -6, -27, -46]) f.band("gold", y, 5.7, 2.6);
  for (let i = 0; i < 8; i++) {
    const x = 4.3 * Math.sin(i * 0.7854),
      z = 4.3 * Math.cos(i * 0.7854);
    f.rod("leaf", [x, -26, z], [x, -24, z], 1.1, 0.8);
    f.rod("gold", [x, -25, z], [x, -7, z], 0.36, 0.83, 5);
    f.rod("gold", [x, -18, z], [x + 0.38 * z, -12, z - 0.38 * x], 0.68, 0, 5);
  }
  // Broken gold scrolls terminate at the middle ferrule.
  for (const s of [-1, 1]) {
    f.curve(
      "gold",
      [
        [0, -24, 4.26],
        [s * 0.74, -16, 4.34],
        [s * 2, -13, 4.04],
        [s * 3.4, -11, 3.25],
        [s * 3.1, -10, 3.5],
      ],
      0.42,
      9,
      5,
    );
  }
  for (const y of [-33, -45]) {
    f.bar("gold", 11, y, 16, 6.5, 7);
    f.bar("leaf", 8, y, 4, 7, 8);
  }
  for (const y of [-33, -45])
    for (const x of [12, 16]) f.add(new T.OctahedronGeometry(1.24).translate(x, y, 3.6), "leaf");
  f.bar("gold", 6, -39, 6, 8, 6);
  for (const y of [-45, -33]) f.rod("gold", [8, y, 4], [8, y, 4.9], 1.85, 0.65, 6);
}
// Each biome has a lapidary cut shared by all four keys.
const cuts: Record<BiomeId, Outline> = {
  ancient: [
    [0, 9],
    [6, 1],
    [0, -9],
    [-6, 1],
  ],
  molten: [
    [2, 11],
    [1, 4],
    [5, 6],
    [7, -2],
    [0, -9],
    [-6, -3],
    [-5, 4],
  ],
  frost: [
    [0, 11],
    [5, 5],
    [4, -4],
    [0, -11],
    [-4, -4],
    [-5, 5],
  ],
  grim: [
    [0, 8],
    [7, 2],
    [5, -6],
    [0, -9],
    [-5, -6],
    [-7, 2],
  ],
  verdant: [
    [6, 9],
    [6, 0],
    [2, -6],
    [-5, -8],
    [-6, 0],
    [-3, 6],
  ],
  ash: [
    [-5, 9],
    [2, 5],
    [6, -3],
    [3, -8],
    [-4, -7],
    [-6, -2],
    [-2, 0],
  ],
  iron: [
    [-5, 7],
    [5, 7],
    [7, 5],
    [7, -5],
    [5, -7],
    [-5, -7],
    [-7, -5],
    [-7, 5],
  ],
  obsidian: [
    [-3, 10],
    [7, 2],
    [3, -10],
    [-7, -2],
  ],
  sunken: [
    [0, 10],
    [6, -1],
    [5, -6],
    [0, -9],
    [-5, -6],
    [-6, -1],
  ],
  fungal: [
    [0, 7],
    [5, 5],
    [8, 0],
    [3, -2],
    [2, -8],
    [-2, -8],
    [-3, -2],
    [-8, 0],
    [-5, 5],
  ],
  backrooms: [
    [-4, 10],
    [5, 10],
    [5, -10],
    [-4, -10],
  ],
};

function setting(f: Forge, biome: BiomeId) {
  const cut = cuts[biome];
  const contour = (s: number): Outline => cut.map(([x, y]) => [s * x, -13 + s * y]);
  f.band("black", -13, 6.5, 11, 6, 8);
  for (const y of [-20, -6]) f.band("gold", y, 7, 2, 6, 8);
  f.plate("gold", contour(1.27), 3, 6, 0.8);
  f.plate("black", contour(1.09), 1, 8, 0.38);
  const points = contour(0.92);
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[(i + 1) % points.length];
    const a: Point = [x, y, 8.5],
      b: Point = [u, v, 8.5],
      top: Point = [-1, -11, 13];
    // Split the polished stone at its offset apex. The edge catches the light first.
    f.surface(i === points.length - 1 ? "edge" : i % 2 ? "fire" : "iris", [a, top, b]);
  }
}

export function relic(id: KeyId, m: T.MeshStandardMaterial, biome: BiomeId) {
  const f = new Forge();
  ({ bone: skull, iron: jailer, eye: watcher, crown: diadem })[id](f);
  setting(f, biome);
  const body = f.mesh(m);
  body.scale.setScalar(0.0084);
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
