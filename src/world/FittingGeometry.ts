import { swatch } from "./Livery";
import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";
import * as THREE from "three";
import sections from "./FittingDepth.generated.json";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import { softenCloseLight } from "./CloseLight";

const profiles: Record<string, string> = sections;

// Remap genuinely torn or empty wall slots to intact same-biome atlas motifs.
// Slot IDs still describe placement and dimensions; relief and albedo follow.
const WALL_SLOT_REMAPS: Partial<Record<DungeonMoodId, readonly number[]>> = {
  ash: [0, 14, 2, 3, 4, 5, 6, 7, 8, 9],
  obsidian: [0, 1, 2, 3, 11, 5, 6, 10, 8, 9],
  verdant: [0, 18, 2, 3, 13, 16, 19, 17, 11, 12],
};
export function wallArtworkSlot(mood: DungeonMoodId, slot: number) {
  return WALL_SLOT_REMAPS[mood]?.[slot] ?? slot;
}

const ORGANIC_HARDWARE_BIOMES = new Set<DungeonMoodId>(["verdant", "fungal", "obsidian"]);
const ORGANIC_CEILING_BIOMES = new Set<DungeonMoodId>(["frost", "obsidian", "verdant", "fungal"]);
// Planar architectural ceiling fixtures should read as one solid suspended slab
// rather than two intersecting 90-degree cards like an open book.
const SINGLE_PLANE_CEILING_SLOTS: Partial<Record<DungeonMoodId, ReadonlySet<number>>> = {
  backrooms: new Set([20, 21, 24, 25, 26]),
};

/** Measure a compact hidden cleat width behind solid upper wall fittings; 0 for organic or hollow pieces. */
export function wallCleatSpan(mood: DungeonMoodId, slot: number): number {
  if (ORGANIC_HARDWARE_BIOMES.has(mood)) return 0;
  // Backrooms telephone junction box sits flush against the wall on its own housing.
  if (mood === "backrooms" && slot === 7) return 0;
  const encoded = profiles[mood + "/" + slot];
  if (!encoded) return 0;
  const depth = atob(encoded);
  const n = Math.round(Math.sqrt(depth.length));
  // Mount row sits near +0.23 * height above center (v = 0.73 -> row ~ 0.27 * (n - 1)).
  const row = Math.round(0.27 * (n - 1));
  const mid = Math.floor(n / 2);
  // Require continuous solid interior thickness across the center so cleats never cross hollow openings
  // or poke through shallow edges.
  const centerStart = Math.max(1, Math.floor(n * 0.35));
  const centerEnd = Math.min(n - 2, Math.ceil(n * 0.65));
  for (let c = centerStart; c <= centerEnd; c++) {
    if (depth.charCodeAt(row * n + c) < 100) return 0;
  }
  let left = mid;
  while (left > 1 && depth.charCodeAt(row * n + left - 1) >= 100) left--;
  let right = mid;
  while (right < n - 2 && depth.charCodeAt(row * n + right + 1) >= 100) right++;
  const span = (right - left) / (n - 1);
  return span < 0.34 ? 0 : Math.min(0.42, span * 0.56);
}

/** Organic and mineral ceiling drops grow from the vault rather than an iron cargo bracket. */
export function ceilingSocketEnabled(mood: DungeonMoodId): boolean {
  return !ORGANIC_CEILING_BIOMES.has(mood);
}

type Vec3 = readonly [number, number, number];
type Vec2 = readonly [number, number];

interface MeshBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function createMeshBuilder(): MeshBuilder {
  return { positions: [], normals: [], uvs: [], indices: [] };
}

function pushQuad(
  b: MeshBuilder,
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  uv0: Vec2,
  uv1: Vec2,
  uv2: Vec2,
  uv3: Vec2,
): void {
  const ux = p1[0] - p0[0],
    uy = p1[1] - p0[1],
    uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0],
    vy = p2[1] - p0[1],
    vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  const base = b.positions.length / 3;
  b.positions.push(...p0, ...p1, ...p2, ...p3);
  b.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uvs.push(...uv0, ...uv1, ...uv2, ...uv3);
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function finalizeBuilder(b: MeshBuilder): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
  g.setIndex(b.indices);
  return g;
}

function uvRect(
  u0: number,
  u1: number,
  vBottom: number,
  vTop: number,
): readonly [Vec2, Vec2, Vec2, Vec2] {
  return [
    [u0 / 256, 1 - vBottom / 256],
    [u1 / 256, 1 - vBottom / 256],
    [u1 / 256, 1 - vTop / 256],
    [u0 / 256, 1 - vTop / 256],
  ];
}

function pushTexturedBox(
  b: MeshBuilder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  faces: {
    front: readonly [Vec2, Vec2, Vec2, Vec2];
    back: readonly [Vec2, Vec2, Vec2, Vec2];
    right: readonly [Vec2, Vec2, Vec2, Vec2];
    left: readonly [Vec2, Vec2, Vec2, Vec2];
    top: readonly [Vec2, Vec2, Vec2, Vec2];
    bottom: readonly [Vec2, Vec2, Vec2, Vec2];
  },
): void {
  pushQuad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ...faces.front);
  pushQuad(b, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ...faces.back);
  pushQuad(b, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ...faces.right);
  pushQuad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ...faces.left);
  pushQuad(b, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ...faces.top);
  pushQuad(b, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ...faces.bottom);
}

// Physical 3D metal junction box + side mounting ear + gently draping wall wires,
// mapped directly to Backrooms atlas slot 7 so terminals and sides stay rigid at 68 deg.
function telephoneJunctionBoxGeometry(size: number): THREE.BufferGeometry {
  const b = createMeshBuilder();
  const px = (x: number) => (x / 256 - 0.5) * size;
  const py = (y: number) => (0.5 - y / 256) * size;
  const zBack = -0.022 * size;
  const zFront = 0.028 * size;

  // Flat front faceplate preserving exact rounded silhouette, screws and terminals.
  pushQuad(
    b,
    [px(44), py(173), zFront],
    [px(210), py(173), zFront],
    [px(210), py(24), zFront],
    [px(44), py(24), zFront],
    ...uvRect(44, 210, 173, 24),
  );

  // Solid chamfered rectangular box perimeter sampling clean opaque metal rims.
  const ring: readonly (readonly [number, number])[] = [
    [56, 170],
    [198, 170],
    [206, 162],
    [206, 36],
    [198, 28],
    [56, 28],
    [48, 36],
    [48, 162],
  ];
  const sideUvs: readonly (readonly [Vec2, Vec2, Vec2, Vec2])[] = [
    uvRect(64, 100, 165, 159), // bottom
    uvRect(52, 58, 86, 62), // bottom-right chamfer
    uvRect(199, 206, 154, 46), // right
    uvRect(52, 58, 86, 62), // top-right chamfer
    uvRect(190, 66, 37, 31), // top
    uvRect(52, 58, 86, 62), // top-left chamfer
    uvRect(50, 57, 46, 154), // left
    uvRect(52, 58, 86, 62), // bottom-left chamfer
  ];
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[(i + 1) % ring.length]!;
    pushQuad(
      b,
      [px(ax), py(ay), zBack],
      [px(bx), py(by), zBack],
      [px(bx), py(by), zFront],
      [px(ax), py(ay), zFront],
      ...sideUvs[i]!,
    );
  }

  // Right-side mounting ear / conduit boss recessed cleanly behind the main box face.
  const earFront = 0.004 * size;
  pushQuad(
    b,
    [px(206), py(138), earFront],
    [px(226), py(138), earFront],
    [px(226), py(90), earFront],
    [px(206), py(90), earFront],
    ...uvRect(206, 226, 138, 90),
  );
  const bossRim = uvRect(210, 218, 128, 98);
  const earRing: readonly (readonly [number, number])[] = [
    [206, 131],
    [220, 131],
    [223, 126],
    [223, 100],
    [220, 95],
    [206, 95],
  ];
  for (let i = 0; i < earRing.length - 1; i++) {
    const [ax, ay] = earRing[i]!;
    const [bx, by] = earRing[i + 1]!;
    pushQuad(
      b,
      [px(ax), py(ay), zBack],
      [px(bx), py(by), zBack],
      [px(bx), py(by), earFront],
      [px(ax), py(ay), earFront],
      ...bossRim,
    );
  }

  // Dangling wires exiting gently from beneath the lower box lip and resting near the wall.
  const rows = 10;
  const cols = 12;
  const wireZ = (t: number) => {
    const u = Math.min(1, t / 0.72);
    const s = u * u * (3 - 2 * u);
    return (zFront - 0.005 * size) * (1 - s) + -0.012 * size * s;
  };
  const backGap = 0.0014 * size;
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows;
    const t1 = (r + 1) / rows;
    const y0px = 171 + t0 * (234 - 171);
    const y1px = 171 + t1 * (234 - 171);
    const z0 = wireZ(t0);
    const z1 = wireZ(t1);
    for (let c = 0; c < cols; c++) {
      const x0px = 28 + (c / cols) * (210 - 28);
      const x1px = 28 + ((c + 1) / cols) * (210 - 28);
      const [uv0, uv1, uv2, uv3] = uvRect(x0px, x1px, y1px, y0px);
      pushQuad(
        b,
        [px(x0px), py(y1px), z1],
        [px(x1px), py(y1px), z1],
        [px(x1px), py(y0px), z0],
        [px(x0px), py(y0px), z0],
        uv0,
        uv1,
        uv2,
        uv3,
      );
      pushQuad(
        b,
        [px(x1px), py(y1px), z1 - backGap],
        [px(x0px), py(y1px), z1 - backGap],
        [px(x0px), py(y0px), z0 - backGap],
        [px(x1px), py(y0px), z0 - backGap],
        uv1,
        uv0,
        uv3,
        uv2,
      );
    }
  }
  return finalizeBuilder(b);
}

// Physical 3D PA loudspeaker cabinet + flared megaphone horn + recessed acoustic throat +
// conduit rod + ceiling bracket mapped to Backrooms atlas slot 27 (zero crossed-card crease).
function emergencySpeakerGeometry(size: number): THREE.BufferGeometry {
  const b = createMeshBuilder();
  const px = (x: number) => (x / 256 - 0.5) * size;
  const py = (y: number) => (0.5 - y / 256) * size;
  const pz = (z: number) => (z / 256) * size;

  const cabPlain = uvRect(126, 160, 156, 128);
  const cabLeft = uvRect(124, 134, 212, 132);
  const hornPlain = uvRect(96, 118, 200, 140);
  const hornLipUv = uvRect(89, 94, 214, 126);
  const hornDark = uvRect(138, 156, 186, 170);
  const hornGrille = uvRect(138, 156, 200, 166);
  const bracketUv = uvRect(127, 141, 37, 25);
  const rodUv = uvRect(133, 136, 102, 52);

  // 1. Ceiling junction box.
  pushTexturedBox(b, px(126), px(144), py(39), py(24), pz(-10), pz(10), {
    front: bracketUv,
    back: bracketUv,
    right: bracketUv,
    left: bracketUv,
    top: bracketUv,
    bottom: bracketUv,
  });

  // 2. Six-sided vertical conduit rod from ceiling bracket into top of speaker cabinet.
  const rodX = px(135);
  const rodR = pz(3.4);
  const rodTop = py(38);
  const rodBot = py(124);
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = rodX + Math.sin(a0) * rodR,
      z0 = Math.cos(a0) * rodR;
    const x1 = rodX + Math.sin(a1) * rodR,
      z1 = Math.cos(a1) * rodR;
    pushQuad(b, [x0, rodBot, z0], [x1, rodBot, z1], [x1, rodTop, z1], [x0, rodTop, z0], ...rodUv);
  }

  // 3. Rectangular speaker cabinet (+Z / -Z show original louvered sides; rear/top/bottom stay solid).
  const cabX0 = px(121),
    cabX1 = px(167);
  const cabY0 = py(225),
    cabY1 = py(122);
  const cabZ = pz(30);
  pushTexturedBox(b, cabX0, cabX1, cabY0, cabY1, -cabZ, cabZ, {
    front: uvRect(123, 165, 221, 126),
    back: uvRect(165, 123, 221, 126),
    right: cabPlain,
    left: cabLeft,
    top: cabPlain,
    bottom: cabPlain,
  });

  // 4. Flared megaphone horn extending in -X from the cabinet front face.
  const tX = cabX0;
  const fX = px(93);
  const lX = px(88);
  const tY0 = py(212),
    tY1 = py(134),
    tZ = pz(22);
  const fY0 = py(228),
    fY1 = py(112),
    fZ = pz(44);
  const hornSideFront = uvRect(94, 120, 209, 137);
  const hornSideBack = uvRect(120, 94, 209, 137);

  // Outer tapered bell walls (+Z, -Z, +Y, -Y).
  pushQuad(b, [fX, fY0, fZ], [tX, tY0, tZ], [tX, tY1, tZ], [fX, fY1, fZ], ...hornSideFront);
  pushQuad(b, [tX, tY0, -tZ], [fX, fY0, -fZ], [fX, fY1, -fZ], [tX, tY1, -tZ], ...hornSideBack);
  pushQuad(b, [fX, fY1, fZ], [tX, tY1, tZ], [tX, tY1, -tZ], [fX, fY1, -fZ], ...hornPlain);
  pushQuad(b, [fX, fY0, -fZ], [tX, tY0, -tZ], [tX, tY0, tZ], [fX, fY0, fZ], ...hornPlain);

  // Straight outer lip collar (px 93 -> 88).
  pushQuad(b, [lX, fY0, fZ], [fX, fY0, fZ], [fX, fY1, fZ], [lX, fY1, fZ], ...hornLipUv);
  pushQuad(b, [fX, fY0, -fZ], [lX, fY0, -fZ], [lX, fY1, -fZ], [fX, fY1, -fZ], ...hornLipUv);
  pushQuad(b, [lX, fY1, fZ], [fX, fY1, fZ], [fX, fY1, -fZ], [lX, fY1, -fZ], ...hornLipUv);
  pushQuad(b, [lX, fY0, -fZ], [fX, fY0, -fZ], [fX, fY0, fZ], [lX, fY0, fZ], ...hornLipUv);

  // Front lip rim frame around mouth opening (facing -X) + recessed dark inner horn funnel.
  const mY0 = py(221),
    mY1 = py(119),
    mZ = pz(37);
  pushQuad(b, [lX, mY1, -fZ], [lX, mY1, fZ], [lX, fY1, fZ], [lX, fY1, -fZ], ...cabLeft);
  pushQuad(b, [lX, fY0, -fZ], [lX, fY0, fZ], [lX, mY0, fZ], [lX, mY0, -fZ], ...cabLeft);
  pushQuad(b, [lX, mY0, mZ], [lX, mY0, fZ], [lX, mY1, fZ], [lX, mY1, mZ], ...cabLeft);
  pushQuad(b, [lX, mY0, -fZ], [lX, mY0, -mZ], [lX, mY1, -mZ], [lX, mY1, -fZ], ...cabLeft);

  // Recessed inner funnel walls tapering back to a shaded acoustic driver cap at px 112.
  const dX = px(112);
  const dY0 = py(194),
    dY1 = py(148),
    dZ = pz(16);
  pushQuad(b, [dX, dY0, dZ], [lX, mY0, mZ], [lX, mY1, mZ], [dX, dY1, dZ], ...hornDark);
  pushQuad(b, [lX, mY0, -mZ], [dX, dY0, -dZ], [dX, dY1, -dZ], [lX, mY1, -mZ], ...hornDark);
  pushQuad(b, [dX, dY1, dZ], [lX, mY1, mZ], [lX, mY1, -mZ], [dX, dY1, -dZ], ...hornDark);
  pushQuad(b, [lX, mY0, -mZ], [lX, mY0, mZ], [dX, dY0, dZ], [dX, dY0, -dZ], ...hornDark);
  pushQuad(b, [dX, dY0, -dZ], [dX, dY0, dZ], [dX, dY1, dZ], [dX, dY1, -dZ], ...hornGrille);

  const g = finalizeBuilder(b);
  // Lift transparent top cell margin (24 px) so the bracket embeds cleanly into the ceiling socket.
  g.translate(0, (24 / 256) * size + 0.008, 0);
  return g;
}

// One indexed shell per atlas slot. Encoded thickness stays strictly inside
// opaque texels (0 = empty, 1 = 0-thickness rim/wire skirt, 2..255 = interior
// relief) with bounded bas-relief depth so side edges stay solid without
// horizontal UV stretching or splitting.
export function fittingGeometry(mood: DungeonMoodId, slot: number, size: number) {
  if (mood === "backrooms" && slot === 7) return telephoneJunctionBoxGeometry(size);
  if (mood === "backrooms" && slot === 27) return emergencySpeakerGeometry(size);
  const depth = atob(profiles[mood + "/" + slot]!);
  const hanging = slot >= 20;
  const wallDepth = Math.min(0.052, size * 0.048);
  const hangHalf = Math.min(0.055, size * 0.048);
  const wallBaseZ = -0.01;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const front: number[] = [],
    back: number[] = [],
    covered: boolean[] = [];
  const n = Math.round(Math.sqrt(depth.length));
  const seamHalf = hanging ? 0.0005 : 0.0008;
  let topRow = n - 1;
  for (let i = 0; i < depth.length; i++) {
    const col = i % n,
      row = Math.floor(i / n);
    const u = col / (n - 1),
      v = 1 - row / (n - 1);
    const raw = depth.charCodeAt(i);
    const isCovered = raw > 0;
    covered[i] = isCovered;
    if (isCovered && row < topRow) topRow = row;
    const norm = raw > 1 ? (raw - 1) / 254 : 0;
    const x = (u - 0.5) * size,
      y = (v - 0.5) * size;
    front[i] = positions.length / 3;
    positions.push(
      x,
      y,
      hanging ? norm * hangHalf + seamHalf : wallBaseZ + norm * wallDepth + seamHalf,
    );
    uv.push(u, v);
    back[i] = positions.length / 3;
    positions.push(x, y, hanging ? -(norm * hangHalf + seamHalf) : wallBaseZ - seamHalf);
    uv.push(u, v);
  }
  function face(a: number, b: number, c: number) {
    if (!covered[a] && !covered[b] && !covered[c]) return;
    indices.push(front[a]!, front[b]!, front[c]!, back[c]!, back[b]!, back[a]!);
  }
  for (let i = 0; i < depth.length - n; i++) {
    if (i % n === n - 1) continue;
    face(i, i + n, i + 1);
    face(i + 1, i + n, i + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  if (hanging) {
    // Lift transparent top cell padding so the upper solid edge seats cleanly
    // against the vault instead of floating detached beneath the ceiling.
    const topLift = Math.max(0, ((topRow + 0.5) / (n - 1)) * size - 0.015);
    if (mood === "molten" && slot === 23) {
      // Two weather vanes share a yoke. Turn the blades across each other
      // so one still catches light when the other is edge-on.
      g.translate(0, -size * 0.5 + topLift, 0);
      const pair = mergePlaced(
        [-1, 1].map((s) => ({
          geometry: g,
          position: [s * 0.081, 0, 0],
          rotation: [0, s * 0.71, s * 0.17],
          scale: [1.18, s > 0 ? 0.86 : 1, 1],
        })),
      );
      return pair.translate(0, size * 0.5, 0);
    }
    g.translate(0, topLift, 0);
    if (SINGLE_PLANE_CEILING_SLOTS[mood]?.has(slot)) {
      return g;
    }
    // Cross two orthogonal slim relief shells around the hanging axis for
    // radial/organic hanging clusters so they keep 360-degree silhouette
    // without edge-on disappearance or billboard yaw pops.
    return mergePlaced([{ geometry: g }, { geometry: g, rotation: [0, Math.PI / 2, 0] }]);
  }
  return g;
}

export function temperFitting(material: BiomeDecorMaterial) {
  // The rear is modelled. Avoid blending its highlights through the front,
  // and write depth on crisp cutouts so crossed hangings and pipes sort cleanly.
  material.side = THREE.FrontSide;
  material.depthWrite = true;
  material.alphaTest = Math.max(material.alphaTest, 0.36);
  const hung = !material.userData.biomeSpriteWallDecal;
  // Preserve aged biome desaturation while letting direct torchlight read relief.
  material.color.lerp(new THREE.Color(0xfff2da), 0.28).multiplyScalar(hung ? 1.18 : 1.06);
  material.emissiveMap = material.map;
  material.emissive.setRGB(0.55, 0.58, 0.65);
  material.emissiveIntensity = hung ? 0.09 : 0.08;
  const mood = material.userData.biomeMood;
  if (mood === "ash" || mood === "molten") {
    // Subtle warm ember trace without making soot glow in unlit rooms.
    material.emissive.setRGB(0.88, 0.68, 0.48);
    material.emissiveIntensity = hung ? 0.14 : 0.12;
  } else if (mood === "obsidian") {
    // Volcanic glass catches torch speculars cleanly without neon violet self-glow.
    material.emissive.setRGB(0.64, 0.44, 0.92);
    material.emissiveIntensity = hung ? 0.36 : 0.18;
    material.color.multiplyScalar(1.22);
    material.roughness = 0.42;
    material.metalness = 0.18;
  } else if (mood === "backrooms" && hung) {
    // Keep suspended office fixtures barely legible against dark ceilings when unlit.
    material.emissiveIntensity = 0.16;
  }
  material.normalScale.setScalar(1.28);
  softenCloseLight(material, new THREE.Uniform(0.3));
}

// A stepped strap with two rivet heads. Reuse the same instanced draw
// on walls and ceilings, turning the punched edge out toward the room.
export function cleatGeometry() {
  const parts: PlacedGeometry[] = [{ geometry: bevelBoxGeometry([0.98, 0.68, 0.48], 0.14) }];
  for (const side of [-1, 1]) {
    parts.push({
      geometry: bevelBoxGeometry([0.157, 0.93, 0.65], 0.078),
      position: [side * 0.35, 0, 0],
    });
    parts.push({
      geometry: new THREE.CylinderGeometry(0.15, 0.21, 0.32, 6),
      rotation: [Math.PI / 2, 0, 0],
      scale: [0.25, 1, 1],
      position: [side * 0.35, 0, 0.36],
    });
  }
  return swatch(mergePlaced(parts), 4);
}

// Even-numbered galleries use two logical slots. Change the subjects on
// those same mounts, keeping the portrait eyes on their original anchors.
export function gallerySubject(mood: DungeonMoodId, slot: number) {
  if (slot === 0 && ["grim", "iron", "sunken", "fungal"].includes(mood)) return 1;
  if (slot === 2 && ["molten", "ash", "obsidian", "verdant"].includes(mood)) return 3;
  return slot;
}

// Offsets in the 256 px cells of iron-ash-wall-art. The old square bevel
// landed in transparent margins on all four cards.
export function galleryRelief(subject: number) {
  const g = new THREE.PlaneGeometry(2.3, 2.3, 24, 24);
  const p = g.getAttribute("position"),
    uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const x = uv.getX(i) * 256,
      y = (1 - uv.getY(i)) * 256;
    let z = 0.018;
    if (subject === 3) {
      const drop = THREE.MathUtils.smoothstep(y, 23, 208);
      z =
        0.042 +
        drop * (0.02 + 0.021 * Math.sin(x * 0.142 + drop * 1.9)) +
        0.036 * Math.exp(-(((y - 29) / 7) ** 2));
    } else {
      const inset =
        subject === 0
          ? Math.min(46 - Math.abs(x - 136), y - 43, 231 - y)
          : subject === 1
            ? Math.min(60 - Math.hypot(x - 116, Math.min(0, y - 101)), 221 - y)
            : Math.min(95 - Math.abs(x - 133), 70 - Math.abs(y - 116));
      const width = subject === 2 ? 13 : 18;
      const lip =
        THREE.MathUtils.smoothstep(inset, -3, 4) *
        (1 - THREE.MathUtils.smoothstep(inset, width - 6, width));
      z += 0.067 * lip;
    }
    p.setZ(i, z);
  }
  g.computeVertexNormals();
  return g;
}
