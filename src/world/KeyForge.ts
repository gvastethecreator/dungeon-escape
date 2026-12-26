import * as T from "three";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";

export type Point = [number, number, number];
export type Outline = [number, number][];
export type Finish = "black" | "wire" | "bone" | "iron" | "bronze" | "gold" | "edge" | "fire";
const tiles: Finish[] = ["black", "wire", "bone", "iron", "bronze", "gold", "edge", "fire"];
const span = 84;
const width = span * 2,
  height = 112 * 4;

// Bake once per assembly. Small nearest-filtered islands keep chips at the scale
// of the chest hardware. Pack roughness and metalness in the same texture.
export function forgeMaterial(accent: number) {
  const buffers = Array.from({ length: 4 }, () => new Uint8Array(width * height * 4).fill(255));
  const [color, normal, alloy, glow] = buffers;
  let seed = 211;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pits = Float32Array.from({ length: width * height }, rand);
  const sample = (x: number, y: number) =>
    pits[((x + width) % width) + width * ((y + height) % height)];
  const metal = [0.05, 0.5, 0, 0.71, 0.54, 0.64, 0.37, 0.2];
  const base = [0x241c21, 0x874022, 0xf6cc90, 0x88898d, 0xc67838, 0xffb339, 0xffe2a5, accent];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (x + y * width),
        tile = Math.floor(x / span) + 2 * Math.floor(y / 112);
      const grain = sample(x, y),
        mottling = sample(x >> 2, y >> 2) * 0.45 + sample(x >> 1, y >> 1) * 0.35 + grain * 0.2;
      const pit = mottling < 0.26;
      const rgb =
        pit && tile >= 3 && tile <= 5 ? [0x7f371b, 0x336058, 0x473339][tile - 3] : base[tile];
      const shade = 0.66 + Math.floor(mottling * 5) * 0.095 + (grain > 0.966 ? 0.12 : 0);
      for (let c = 0; c < 3; c++) {
        const value = Math.min(255, ((rgb >> (16 - 8 * c)) & 255) * shade);
        color[i + c] = value;
        glow[i + c] = Math.min(
          255,
          value * (tile === 7 ? 0.83 : tile === 6 ? 0.95 : tile === 3 ? 0.54 : 0.38),
        );
      }
      normal[i] = 128 + 54 * (sample(x + 1, y) - grain);
      normal[i + 1] = 128 + 54 * (sample(x, y + 1) - grain);
      alloy[i + 1] = tile === 7 ? 43 : pit ? 238 : 144 + 52 * grain;
      alloy[i + 2] = 255 * metal[tile];
    }
  const [map, normalMap, roughnessMap, emissiveMap] = buffers.map((data) => {
    const t = new T.DataTexture(data, width, height);
    if (data === color || data === glow) t.colorSpace = T.SRGBColorSpace;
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
  m.normalScale.setScalar(0.49);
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
      const rim = finish === "iron" && Math.abs(n.z) > 0.25 && Math.abs(n.z) < 0.93;
      const shade = (rim ? 1.83 : 1) * (0.86 + 0.26 * n.y - 0.13 * n.x + 0.25 * n.z);
      for (const q of v) {
        this.positions.push(q.x, q.y, q.z);
        const s = shade * (0.95 + 0.05 * Math.sin(q.x * 3 + q.y));
        this.tint.push(s, s, s);
        this.uv.push(
          ((tile % 2) * span + 42 + 0.7 * q[u]) / width,
          (Math.floor(tile / 2) * 112 + 56 + 0.85 * q[w]) / height,
        );
      }
    }
    g.dispose();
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
