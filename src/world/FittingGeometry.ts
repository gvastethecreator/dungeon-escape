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

/** Measure a compact hidden cleat width behind solid upper wall fittings; 0 for organic or hollow pieces. */
export function wallCleatSpan(mood: DungeonMoodId, slot: number): number {
  if (ORGANIC_HARDWARE_BIOMES.has(mood)) return 0;
  const encoded = profiles[mood + "/" + slot];
  if (!encoded) return 0;
  const depth = atob(encoded);
  const n = Math.round(Math.sqrt(depth.length));
  // Mount row sits near +0.23 * height above center (v = 0.73 -> row ~ 0.27 * (n - 1)).
  const row = Math.round(0.27 * (n - 1));
  const mid = Math.floor(n / 2);
  // Require continuous interior thickness across the center so cleats never cross hollow openings.
  const centerStart = Math.max(1, Math.floor(n * 0.35));
  const centerEnd = Math.min(n - 2, Math.ceil(n * 0.65));
  for (let c = centerStart; c <= centerEnd; c++) {
    if (depth.charCodeAt(row * n + c) <= 1) return 0;
  }
  let left = mid;
  while (left > 1 && depth.charCodeAt(row * n + left - 1) > 1) left--;
  let right = mid;
  while (right < n - 2 && depth.charCodeAt(row * n + right + 1) > 1) right++;
  const span = (right - left) / (n - 1);
  return span < 0.34 ? 0 : Math.min(0.42, span * 0.56);
}

/** Organic and mineral ceiling drops grow from the vault rather than an iron cargo bracket. */
export function ceilingSocketEnabled(mood: DungeonMoodId): boolean {
  return !ORGANIC_CEILING_BIOMES.has(mood);
}

// One indexed shell per atlas slot. Encoded thickness stays strictly inside
// opaque texels (0 = empty, 1 = 0-thickness rim/wire skirt, 2..255 = interior
// relief) so front and back meet within 1 mm at the silhouette without splitting.
export function fittingGeometry(mood: DungeonMoodId, slot: number, size: number) {
  const depth = atob(profiles[mood + "/" + slot]!);
  const hanging = slot >= 20;
  const radius = Math.min(hanging ? 0.21 : 0.135, size * (hanging ? 0.16 : 0.115));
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
    const half = raw > 1 ? (radius * (raw - 1)) / 254 : 0;
    const x = (u - 0.5) * size,
      y = (v - 0.5) * size;
    front[i] = positions.length / 3;
    positions.push(x, y, hanging ? half + seamHalf : half * 1.45 + seamHalf);
    uv.push(u, v);
    back[i] = positions.length / 3;
    positions.push(x, y, hanging ? -(half + seamHalf) : -(half * 0.14 + seamHalf));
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
    // Cross two orthogonal relief shells around the hanging axis so open-room
    // fittings keep volumetric silhouette from every approach angle without
    // edge-on disappearance or billboard yaw pops.
    g.translate(0, topLift, 0);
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
    material.emissiveIntensity = hung ? 0.26 : 0.18;
    material.color.multiplyScalar(1.22);
    material.roughness = 0.42;
    material.metalness = 0.18;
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
