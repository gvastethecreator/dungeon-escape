import * as T from "three";
import { fadeBrocade, unravel } from "./WornCloth";
import { STANDARD_RETURN } from "./HangingMotion";
import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";

// the-textures 90b8e91. Top row, worn twill (weave-knit/linen, 225387)
// with two embroidered badges and a faded printed sheet. Bottom row,
// marble/black-gold, grunge/scratched-metal and wood/oak. The height
// channel is packed into occlusion, with the stitching in the normals.
const loader = new T.TextureLoader();
const load = (suffix: string) =>
  typeof Bun === "undefined"
    ? loader.loadAsync("/assets/models/livery" + suffix + ".webp")
    : new T.Texture();
const [map, normalMap, orm] = await Promise.all([load(""), load("-normal"), load("-orm")]);
if (typeof Bun === "undefined") map.image = fadeBrocade(map.image as HTMLImageElement);
map.colorSpace = T.SRGBColorSpace;
map.magFilter = T.NearestFilter;
for (const t of [map, normalMap, orm]) t.anisotropy = 4;
export const livery = new T.MeshStandardMaterial({
  name: "Weathered fittings and brocade",
  map,
  normalMap,
  aoMap: orm,
  roughnessMap: orm,
  metalnessMap: orm,
  roughness: 1,
  metalness: 0.65,
  normalScale: new T.Vector2(0.78, 0.78),
  emissiveMap: map,
  emissive: 0x706965,
  emissiveIntensity: 0.58,
});
livery.userData.sharedDungeonMaterial = true;

// UVs stay inside an eight-pixel gutter even on the turned edges.
export function swatch(g: T.BufferGeometry, slot: number) {
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      ((slot % 3) * 256 + 8 + 240 * uv.getX(i)) / 768,
      ((slot < 3 ? 256 : 0) + 8 + 240 * uv.getY(i)) / 512,
    );
  return g;
}

// Bake the cage and chain in their assembled coordinates. Project the
// scratched metal once per face so the thin bars don't compress the whole
// sheet into one pixel. Both renderers use these same bevel and pit colours.
export function pitIron(g: T.BufferGeometry) {
  if (g.hasAttribute("color")) return;
  const p = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  const tint = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    T.Triangle.getNormal(a, b, c, n);
    const floor = Math.abs(n.y) > 0.7;
    const side = Math.abs(n.x) > Math.abs(n.z);
    const shift = Math.round((a.y + b.y + c.y) / 3);
    const bevel = 1 - Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z));
    const wear = 0.44 + 0.24 * n.x - 0.16 * n.z + 3.1 * bevel;
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j);
      const u = floor || !side ? x : z;
      const v = floor ? z : y - shift;
      uv.setXY(j, 0.5 + u * 1.1, T.MathUtils.clamp(0.5 + v * 0.83, 0, 1));
      const rust = 0.5 + 0.5 * Math.sin(y * 38 - x * 17 + z * 22);
      tint.setXYZ(
        j,
        wear * (0.89 + 0.39 * rust),
        wear * (1 - 0.26 * rust),
        wear * (1 - 0.47 * rust),
      );
    }
  }
  swatch(g, 4);
  g.setAttribute("color", tint);
}

export const RAIL_HEIGHT = 1.82;

// Campaign rails face along X. Measure the actual turned post, including
// projecting rivets, bands and the cap, after its exit-room scale is set.
export function seatStandard(
  rail: T.Matrix4,
  pillar: T.Matrix4,
  post: { bounds: T.Box3; batches: readonly { geometry: T.BufferGeometry }[] },
) {
  const side = Math.sign(rail.elements[8]);
  const m = pillar.elements;
  let face = 0;
  for (const { geometry } of post.batches) {
    const points = geometry.getAttribute("position");
    for (let i = 0; i < points.count; i++)
      face = Math.max(face, side * (m[0] * points.getX(i) + m[8] * points.getZ(i)));
  }
  const top = m[13] + post.bounds.max.y * m[5];
  const scale = Math.min(rail.elements[5], (top - 0.14) / RAIL_HEIGHT);
  if (scale < rail.elements[5]) rail.scale(new T.Vector3().setScalar(scale / rail.elements[5]));
  // Even the deepest fold at full return and the iron eyelets must clear.
  const gap = Math.max(0.069, RAIL_HEIGHT * Math.sin(STANDARD_RETURN)) * scale + 0.012;
  rail.setPosition(
    m[12] + side * (face + gap),
    Math.min(0.41, top - 0.14 - RAIL_HEIGHT * scale),
    m[14],
  );
}

export function standard(variant: number) {
  const root = new T.Group();
  const paper = variant === 2;
  root.name = paper ? "Pinned safety bulletin" : "Wall banner";
  const parts: PlacedGeometry[] = [];
  const fabric = new T.PlaneGeometry(paper ? 0.85 : 1.02, paper ? 1.21 : 1.62, 32, 24);
  const p = fabric.getAttribute("position"),
    uv = fabric.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      drop = 1 - uv.getY(i),
      hem = drop ** 7;
    const fold = Math.sin(x * 22 + drop * 0.92) + 0.41 * Math.cos(x * 36 - drop * 1.8);
    const cut = paper
      ? 0.12 * Math.sin(x * 6)
      : variant === 1
        ? 0.47 * Math.abs(x)
        : 0.29 * Math.exp(-x * x * 50);
    p.setXYZ(
      i,
      x * (1 - drop * (paper ? 0.01 : 0.087)),
      RAIL_HEIGHT -
        drop * (paper ? 1.21 : 1.62) +
        hem * (cut + 0.04 * fold + (i % 7 === 0 ? 0.092 : 0)),
      0.048 +
        drop * ((paper ? 0.024 : 0.093) + (paper ? 0.014 : 0.06) * fold) +
        hem * (paper ? 0.077 : 0.028),
    );
  }
  if (!paper) unravel(fabric, variant);
  fabric.computeVertexNormals();
  parts.push({ geometry: swatch(fabric, variant) });
  if (!paper) {
    parts.push({
      geometry: swatch(new T.CylinderGeometry(0.032, 0.032, 1.25, 8), 4),
      position: [0, RAIL_HEIGHT, 0],
      rotation: [0, 0, Math.PI / 2],
    });
    for (const s of [-1, 1]) {
      parts.push({
        geometry: swatch(new T.SphereGeometry(0.065, 8, 5), 4),
        position: [s * 0.613, RAIL_HEIGHT, 0],
        scale: [1.2, 1, 1],
      });
      for (const x of [0.15, 0.43])
        parts.push({
          geometry: swatch(new T.TorusGeometry(0.054, 0.015, 5, 12), 4),
          position: [x * s, RAIL_HEIGHT, 0],
          rotation: [0, Math.PI / 2, 0],
        });
    }
  } else {
    parts.push({
      geometry: swatch(bevelBoxGeometry([0.96, 0.08, 0.075], 0.012), 4),
      position: [0, 1.81, 0.004],
    });
    for (const x of [-0.34, 0.33])
      parts.push({
        geometry: swatch(new T.SphereGeometry(0.026, 7, 5), 4),
        position: [x, 1.78, 0.051],
      });
  }
  const mesh = new T.Mesh(mergePlaced(parts), livery);
  mesh.name = root.name;
  mesh.castShadow = mesh.receiveShadow = true;
  root.add(mesh);
  return root;
}

// A deep lip, two hammered collars and a fluted foot catch the torch
// even when the player looks down almost vertically at an urn.
export function glaze(root: T.Group) {
  root.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const g = part.geometry as T.BufferGeometry,
      uv = g.getAttribute("uv");
    const body = part.name.includes("lathed body"),
      pot = part.material.userData.finish?.startsWith("black fired");
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      uv.setXY(
        i,
        body ? u * 0.5 : T.MathUtils.clamp(u, 0, 1),
        body
          ? T.MathUtils.clamp((g.getAttribute("position").getY(i) - 0.2) / 1.11, 0, 1)
          : T.MathUtils.clamp(v, 0, 1),
      );
    }
    part.geometry = swatch(g, pot ? 3 : 4);
    part.material = livery;
  });
  const bands: PlacedGeometry[] = [];
  for (const [r, y] of [
    [0.427, 0.413],
    [0.47, 0.94],
    [0.257, 1.28],
    [0.295, 0.218],
  ] as const)
    bands.push({
      geometry: swatch(new T.TorusGeometry(r, 0.035, 5, 24), 4),
      position: [0, y, 0],
      rotation: [Math.PI / 2, 0, 0],
    });
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    bands.push({
      geometry: swatch(new T.SphereGeometry(0.046, 5, 4), 4),
      position: [Math.sin(a) * 0.462, 0.894, Math.cos(a) * 0.462],
      scale: [1, 1.8, 1],
    });
  }
  const trim = new T.Mesh(mergePlaced(bands), livery);
  trim.castShadow = trim.receiveShadow = true;
  root.add(trim);
  return root;
}
