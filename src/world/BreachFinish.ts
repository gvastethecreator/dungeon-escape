import * as T from "three";
import { OBJECT_TEXTURE_METERS } from "./ObjectGeometryKit";

// One atlas for every room. the-textures d4d77a12, clockwise from top left:
// ridged-fractal/cliff 110716, grunge/scratched-metal 161421,
// concrete/plaster 145115 and wood/oak 7621. The height pass darkens
// recesses in the albedo and occlusion. Metal is confined to bare steel.
const loader = new T.TextureLoader();
const read = (url: string) =>
  typeof Bun === "undefined" ? loader.loadAsync(url) : new T.Texture();
const [map, normal, orm] = await Promise.all([
  read("/assets/models/breach.webp"),
  read("/assets/models/breach-normal.webp"),
  read("/assets/models/breach-orm.webp"),
]);
map.colorSpace = T.SRGBColorSpace;
map.magFilter = T.NearestFilter;
for (const t of [map, normal, orm]) {
  t.minFilter = T.LinearMipmapLinearFilter;
  t.anisotropy = 4;
}
export const breachFinish = new T.MeshStandardMaterial({
  map,
  normalMap: normal,
  normalScale: new T.Vector2(0.81, 0.81),
  aoMap: orm,
  aoMapIntensity: 0.74,
  roughnessMap: orm,
  metalnessMap: orm,
  roughness: 1,
  metalness: 0.67,
  vertexColors: true,
});
breachFinish.userData.sharedDungeonMaterial = true;

// Fit the local projection inside a single swatch with an eight-pixel
// bleed for mipmaps. Let short pieces sample different parts of a board.
export function fitFractureUvs(g: T.BufferGeometry, surface: string, seed: number) {
  const oak = surface === "wood";
  const col = surface === "iron" || surface === "ceramic";
  const upper = surface === "stone" || surface === "iron";
  const uv = g.getAttribute("uv");
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i),
      y = uv.getY(i);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  // Box UVs follow the longest local axis in V. Oak runs horizontally
  // in the bake. Pick one uninterrupted board and rotate the cut.
  const half = seed % 2 ? 0.5 : 0;
  const spanX = oak ? 0.4 : 1,
    spanY = oak ? (half ? 0.81 : 0.93) : 1;
  const density = OBJECT_TEXTURE_METERS / 1.62;
  const sx = Math.min(density, spanX / (x1 - x0)),
    sy = Math.min(density, spanY / (y1 - y0));
  const xShift = (spanX - (x1 - x0) * sx) * (0.5 + 0.5 * Math.sin(seed * 4.861));
  const yShift = (spanY - (y1 - y0) * sy) * (0.5 + 0.5 * Math.cos(seed * 3.192));
  const left = col ? 264 : 8,
    bottom = upper ? 264 : 8;
  for (let i = 0; i < uv.count; i++) {
    const x = (uv.getX(i) - x0) * sx + xShift,
      y = (uv.getY(i) - y0) * sy + yShift;
    uv.setXY(
      i,
      (left + 240 * (oak ? 0.03 + y : x)) / 512,
      (bottom + 240 * (oak ? half + 0.46 - x : y)) / 512,
    );
  }
}
