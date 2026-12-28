import { softenCloseLight } from "./CloseLight";
import * as T from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";

export type Point = [number, number, number];
export type Outline = [number, number][];
const tiles = [
  "black",
  "wire",
  "bone",
  "iron",
  "bronze",
  "gold",
  "leaf",
  "iris",
  "edge",
  "fire",
] as const;
export type Finish = (typeof tiles)[number];
const span = 84,
  rows = 112;
const width = span * 2,
  height = (rows * tiles.length) / 2;

// Hammer blows, oxide trapped against rivets, and long splinters of ivory.
// Coordinates are in the same units as the models, so the marks register
// across separate pieces and the lips of the bevels.
const blows = [
  [3, 39, 2],
  [6, 34, 1.1],
  [14, 29, 1.6],
  [7, 19, 2],
  [4, 16, 1],
  [1, 1, 2.3],
  [1, -7, 1.7],
  [2, -9, 1],
  [1, -14, 1.5],
  [2, -24, 1],
  [15, -30, 1.1],
  [20, -42, 1],
];
const rust = [
  [0, 44],
  [9, 36],
  [12, 21],
  [7, 16],
  [18, 27],
  [0, 5],
  [0, -18],
  [0, -44],
  [10, -30],
  [20, -30],
  [10, -38],
  [20, -38],
];
function* paint(accent: number) {
  const buffers = Array.from({ length: 4 }, () => new Uint8Array(width * height * 4).fill(255));
  const [color, normal, alloy, glow] = buffers;
  const tone = new T.Color(accent).getHSL({ h: 0, s: 0, l: 0 });
  const jewel = new T.Color().setHSL(tone.h, 0.94, 0.51).getHex();
  const metal = [0.1, 0.58, 0, 0.99, 0.6, 0.69, 0.68, 0.18, 0.2, 0.24];
  const base = [
    0x130e11,
    0x723419,
    0xc7b497,
    0x596072,
    0x754b34,
    0xbb853e,
    0x58312a,
    jewel,
    0xffedc8,
    jewel,
  ];
  const relief = new Float32Array(width * height);
  let slice = performance.now();
  for (let y = 0; y < height; y++) {
    if (performance.now() - slice >= 5) {
      yield;
      slice = performance.now();
    }
    // Iron has the most detail. Discard hammer blows outside the scanline
    // once per row instead of testing every rivet at every pixel.
    const v = (y % rows) - 56 + 0.5;
    const marks = blows.filter((mark) => (v - mark[1]) ** 2 <= 1.3 * mark[2] ** 2);
    const spots = rust.filter((spot) => Math.abs(v - spot[1]) < 4);
    for (let x = 0; x < width; x++) {
      const idx = x + y * width,
        i = idx * 4,
        tile = Math.floor(x / span) + 2 * Math.floor(y / rows);
      const u = ((x % span) - 42 + 0.5) / 0.9,
        a = Math.abs(u);
      const vein = Math.sin(u * 1.11 + v * 0.14) + 0.54 * Math.cos(u * 0.5 - v * 0.19);
      const patch = Math.cos(v * 0.39 + vein) + 0.64 * Math.sin(u * 0.59 - v * 0.31) + 0.27 * vein;
      let shade = 1,
        rgb = base[tile],
        rough = 166;
      switch (tiles[tile]) {
        case "bone": {
          const grain = vein + 0.21 * Math.sin(v * 0.56);
          shade = grain < -1.34 ? 0.52 : grain < -0.82 ? 0.73 : grain > 1.16 ? 1.12 : 0.96;
          // Dirt gathers in the neck, teeth and temples. Leave one polished edge.
          shade *= 0.93 - 0.28 * Math.tanh(u / 7) - 0.21 * Math.cos(v * 0.17);
          if (v > 0) shade *= 1 - Math.min(0.38, (a * a) / 980);
          if (v > 15 && v < 34 && a > 1.9 && a < 14) shade *= 0.72;
          if (v < -22 && v > -46 && a < 4) shade *= u < -2 ? 1.11 : u > 1 ? 0.78 : 1;
          relief[idx] = (shade - 1) * 0.65;
          if (v < 9 && v > -24 && Math.abs(v - 6 - Math.round((v - 6) / 9) * 9) > 2) shade *= 0.73;
          break;
        }
        case "iron":
          rough = 203;
          if (v < 6 && a < 4) shade = u < -2 ? 1.46 : u > 1 ? 0.74 : 1;
          for (const [cx, cy, r] of marks) {
            const d = ((a - cx) ** 2 + (v - cy) ** 2) / r ** 2;
            if (d < 1.3) {
              relief[idx] = Math.min(0, d - 1) * 0.48;
              shade = d < 1 ? 0.63 : 1.75;
            }
          }
          if (spots.some(([cx, cy]) => (a - cx) ** 2 + (v - cy) ** 2 < 3.4 + patch * 3.7)) {
            rgb = patch > 0.66 ? 0x652f18 : 0x321a12;
            rough = 234;
            relief[idx] -= 0.15;
          }
          break;
        case "bronze": {
          const seam =
            v > 6
              ? Math.abs(Math.abs(v - 21) - (9 - a * 0.34))
              : Math.min(Math.abs(v + 4), Math.abs(v + 22), Math.abs(a - 3));
          if (patch > 1.48 || patch > 0.22 + seam * 0.48) {
            rgb = patch > 1.15 ? 0x427463 : 0x294b41;
            rough = 230;
            relief[idx] = -0.16;
          } else shade = vein > 1.1 ? 1.29 : 0.88 + 0.15 * patch;
          break;
        }
        case "leaf":
        case "gold": {
          const peel =
            patch + 0.47 * Math.sin(v * 0.88 - u * 0.41) + (tiles[tile] === "gold" ? 3.65 : -0.21);
          if (peel > 1.18) {
            rgb = peel < 1.43 ? 0xffd574 : 0xeca33c;
            relief[idx] = 0.18;
            rough = 110;
          } else rgb = peel > 0.92 ? 0x75421a : 0x36282a;
          break;
        }
        case "iris": {
          const r = Math.hypot(u / 10.6, v / 8.9);
          const ray = Math.cos(29 * Math.atan2(v, u) + r * 4) + 0.55 * patch;
          shade =
            (r > 0.88 ? 0.23 : r > 0.74 ? 0.58 : r < 0.34 ? 1.22 : 0.86) *
            (ray < -0.84 ? 0.56 : ray > 1.08 ? 1.14 : 1);
          rough = 96;
          break;
        }
        case "fire": {
          // Dark girdle, hot centre and a reflected facet below the table.
          const facet = a / 6 + Math.abs(v - 16) / 7;
          if (facet < 1.15) {
            shade = facet > 0.87 ? 0.44 : facet > 0.64 ? 0.8 : 1.25;
            if (facet < 0.48 && v < 17) rgb = accent;
          }
          rough = 156;
          break;
        }
      }
      for (let c = 0; c < 3; c++) {
        const value = Math.min(255, ((rgb >> (16 - 8 * c)) & 255) * shade);
        color[i + c] = value;
        glow[i + c] =
          value * (tile === 7 || tile === 9 ? 0.98 : tile === 8 ? 0.54 : tile === 3 ? 0.35 : 0.16);
      }
      alloy[i + 1] = rough;
      alloy[i + 2] = 255 * metal[tile];
    }
  }
  for (let i = 0; i < relief.length; i++) {
    if (i % 512 === 0 && performance.now() - slice >= 5) {
      yield;
      slice = performance.now();
    }
    normal[4 * i] = 128 + 112 * (relief[i] - (relief[i + 1] ?? 0));
    normal[4 * i + 1] = 128 + 112 * (relief[i] - (relief[i + width] ?? 0));
  }
  return buffers;
}

// Keys on the same floor share immutable pixels. Each still owns its GPU
// texture handles so disposing one floor never invalidates another.
let atlas: { accent: number; pixels: Uint8Array[] } | undefined;

export function* prepareKeyAtlas(accent: number) {
  if (atlas?.accent !== accent) atlas = { accent, pixels: yield* paint(accent) };
  return atlas.pixels;
}

export function forgeMaterial(accent: number) {
  const steps = prepareKeyAtlas(accent);
  let result = steps.next();
  while (!result.done) result = steps.next();
  const [map, normalMap, roughnessMap, emissiveMap] = result.value.map((data, index) => {
    const t = new T.DataTexture(data, width, height);
    if (index === 0 || index === 3) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  });
  const m = new T.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    metalnessMap: roughnessMap,
    emissiveMap,
    metalness: 1,
    emissive: 0xffffff,
    vertexColors: true,
  });
  softenCloseLight(m, new T.Uniform(0.76));
  m.normalScale.setScalar(0.75);
  tagOwnedMaterialTextures(m, [map, normalMap, roughnessMap, emissiveMap]);
  return m;
}

// Model space is a hundred divisions from the bow to the tip. Box-project
// each facet into its own metal or ivory tile, including bevels and end caps.
export class Forge {
  private positions: number[] = [];
  private uv: number[] = [];
  private tint: number[] = [];
  add(g: T.BufferGeometry, finish: Finish) {
    const p = g.getAttribute("position"),
      ix = g.index;
    const v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    const n = new T.Vector3(),
      e = new T.Vector3();
    const tile = tiles.indexOf(finish);
    for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j);
      const [a, b, c] = v;
      n.subVectors(b, a).cross(e.subVectors(c, a));
      if (n.lengthSq() < 1e-9) continue;
      n.normalize();
      const axis = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z));
      const u = axis === Math.abs(n.x) ? "z" : "x",
        w = u === "x" && axis === Math.abs(n.y) ? "z" : "y";

      // Burnish the bevels of the forged edges.
      const rim = Math.abs(n.z) > 0.25 && Math.abs(n.z) < 0.93;
      const wear = rim
        ? finish === "iron"
          ? 2.65
          : finish === "bronze" || finish === "leaf"
            ? 2.35
            : 1
        : 1;
      // Lay a warm rake along one side of the facets. The darker
      // return plane leaves room for the moving point light to catch up.
      const shade = wear * (0.81 + 0.31 * n.y - 0.39 * n.x + 0.22 * n.z);
      const rake = n.y * 0.7 - n.x * 0.63 + n.z * 0.25;
      const metal = finish === "iron" || finish === "gold" || finish === "bronze";
      const face =
        metal && rim && rake > 0.95
          ? tiles.indexOf(finish === "bronze" ? "gold" : "edge")
          : metal && rake < -0.54
            ? tiles.indexOf("leaf")
            : tile;
      for (const q of v) {
        this.positions.push(q.x, q.y, q.z);
        const s =
          shade * (finish === "iris" || finish === "fire" ? 0.68 : finish === "bone" ? 0.55 : 0.63);
        const left = Math.max(0, -n.x);
        if (finish === "iron") this.tint.push(s, s, s);
        else this.tint.push(s * (1 + 0.52 * left), s * (1 + 0.16 * left), s * (1 - 0.13 * left));
        this.uv.push(
          ((face % 2) * span + 42 + 0.9 * q[u]) / width,
          (Math.floor(face / 2) * rows + 56 + q[w]) / height,
        );
      }
    }
    g.dispose();
  }
  // Wound counter-clockwise as seen from the outside.
  surface(f: Finish, triangles: Point[]) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(triangles.flat(), 3));
    this.add(g, f);
  }
  // Planar cut-outs with a small rolled lip on both faces.
  plate(f: Finish, path: Outline, depth: number, z = 0, bevel = 0.52, holes: Outline[] = []) {
    const points = (outline: Outline) => outline.map(([x, y]) => new T.Vector2(x, y));
    const shape = new T.Shape(points(path));
    shape.holes = holes.map((h) => new T.Path(points(h)));
    this.add(
      new T.ExtrudeGeometry(shape, {
        depth,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 1,
      }).translate(0, 0, z - depth / 2),
      f,
    );
  }
  bar(f: Finish, x: number, y: number, w: number, h: number, d: number, z = 0, angle = 0) {
    const b = Math.min(0.55, w * 0.15, h * 0.15, d * 0.15);
    const a = w / 2 - b,
      c = h / 2 - b;
    const corners: Outline = [
      [-a, -c],
      [a, -c],
      [a, c],
      [-a, c],
    ];
    this.plate(
      f,
      corners.map(([u, v]) => [
        x + u * Math.cos(angle) - v * Math.sin(angle),
        y + u * Math.sin(angle) + v * Math.cos(angle),
      ]),
      d - 2 * b,
      z,
      b,
    );
  }
  rod(f: Finish, start: Point, end: Point, r: number, tip = r, count = 8) {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end);
    const g = new T.CylinderGeometry(tip, r, a.distanceTo(b), count);
    const mid = a.clone().lerp(b, 0.5);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize()),
    );
    this.add(g.translate(mid.x, mid.y, mid.z), f);
  }
  band(f: Finish, y: number, r: number, h: number, end = r, sides = 10) {
    this.rod(f, [0, y - h / 2, 0], [0, y + h / 2, 0], r, end, sides);
  }
  curve(f: Finish, points: Point[], r: number, segments = 10, sides = 6) {
    this.add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((a) => new T.Vector3(...a))),
        segments,
        r,
        sides,
        false,
      ),
      f,
    );
  }
  oval(f: Finish, x: number, y: number, z: number, a: number, b: number, c: number, sides = 10) {
    this.add(
      new T.SphereGeometry(1, sides, Math.ceil(sides * 0.6)).scale(a, b, c).translate(x, y, z),
      f,
    );
  }
  mesh(m: T.MeshStandardMaterial) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(this.tint, 3));
    g.computeVertexNormals();
    return new T.Mesh(g, m);
  }
}
