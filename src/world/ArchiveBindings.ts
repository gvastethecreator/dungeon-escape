import * as T from "three";
import type { DungeonMoodId } from "../systems/DungeonMood";

// Centres of the exposed bindings on ancient-room.glb, in cm from the
// shelf foot. The last column tracks the lean of the top of the book.
const bindings = [
  [-51, 17, 30, 26, 9, 0],
  [-39, 17, 30, 28, 9, 0],
  [-15, 17, 27, 28, 10, 0],
  [10, 17, 26, 26, 7, -9],
  [-60, 59, 28, 28, 10, 0],
  [-36, 59, 30, 27, 7, -6],
  [-22, 59, 28, 25, 9, -1],
  [-54, 100, 27, 28, 9, 0],
  [-43, 100, 32, 28, 10, 0],
  [-21, 100, 27, 28, 9, 0],
  [-7, 100, 26, 27, 8, -8],
  [-61, 144, 27, 28, 9, 0],
  [-50, 144, 35, 27, 8, 2],
  [-32, 144, 33, 26, 8, -2],
  [-11, 144, 27, 28, 11, -3],
] as const;

export function bindArchive(root: T.Group, shelf: boolean, mood: DungeonMoodId) {
  const body = root.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
  const count = body.geometry.getAttribute("position").count;
  body.geometry.setAttribute(
    "color",
    new T.BufferAttribute(new Float32Array(count * 4).fill(1), 4),
  );
  const brass = mood === "iron" || mood === "obsidian" ? [2.1, 3.1, 4.4] : [4.1, 2.55, 1.12];
  const leather =
    mood === "fungal" || mood === "verdant"
      ? [0.51, 2.25, 1.55]
      : mood === "ash" || mood === "molten"
        ? [3.4, 0.62, 0.24]
        : [2.75, 0.46, 0.6];
  // Reuse the grain and riveted straps on the oak atlas. RGBA tints
  // survive the static merge, so the hardware shares the original draw.
  function mount(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    tint: number[],
    rivet = false,
  ) {
    const uv = g.getAttribute("uv"),
      p = g.getAttribute("position");
    const color = new T.BufferAttribute(new Float32Array(p.count * 4), 4);
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      uv.setXY(
        i,
        (rivet ? 200 + 26 * u : 174 + 122 * v) / 2048,
        (1024 + (rivet ? 234 - 52 * v : 268 - 21 * u)) / 1536,
      );
      color.setXYZW(i, tint[0]!, tint[1]!, tint[2]!, 1);
    }
    g.setAttribute("color", color);
    const detail = new T.Mesh(g, body.material);
    detail.castShadow = detail.receiveShadow = true;
    detail.position.set(x, y, z);
    root.add(detail);
    return color;
  }
  if (shelf) {
    for (const [i, [x, y, height, z, width, lean]] of bindings.entries()) {
      const cloth = i % 3 === 0 ? leather : i % 3 === 1 ? [0.38, 1.55, 3.6] : [1.69, 1.52, 1.13];
      const spine = new T.PlaneGeometry(width / 100, height / 100, 3, 9);
      const p = spine.getAttribute("position");
      const color = mount(spine, x / 100, y / 100, z / 100, cloth);
      const rows = [1, 0.965, 0.82, 0.79, 0.76, 0.27, 0.24, 0.21, 0.04, 0];
      for (let j = 0; j < p.count; j++) {
        const row = Math.floor(j / 4),
          t = rows[row]!,
          edge = j % 4 === 0 || j % 4 === 3;
        const ridge = row === 3 || row === 6;
        const roll = edge ? -0.036 : row === 0 || row === 9 ? -0.022 : ridge ? 0.018 : 0.009;
        p.setXYZ(j, p.getX(j) + (lean * t) / 100, (height * t) / 100, roll);
        const tone = ridge ? brass : cloth;
        const gain = edge ? 0.38 : ridge ? 1.8 : 1;
        color.setXYZ(j, tone[0]! * gain, tone[1]! * gain, tone[2]! * gain);
      }
      spine.computeVertexNormals();
    }
  } else {
    for (const y of [0.3, 0.8, 1.4]) {
      for (const side of [-1, 1]) {
        const plate = new T.BoxGeometry(0.071, 0.196, 0.028);
        mount(plate, side * 0.396, y, 0.344, brass, true);
      }
      const clasp = new T.BoxGeometry(0.091, 0.181, 0.03);
      mount(clasp, 0, y, 0.321, brass, true);
      const loop = new T.TorusGeometry(0.049, 0.011, 5, 12);
      loop.rotateX(-0.22);
      mount(loop, 0, y - 0.042, 0.354, brass);
      mount(new T.OctahedronGeometry(0.027), 0, y + 0.009, 0.342, brass);
    }
  }
}
