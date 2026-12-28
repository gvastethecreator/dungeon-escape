import { swatch } from "./Livery";
import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";
import * as THREE from "three";
import sections from "./FittingDepth.generated.json";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import { softenCloseLight } from "./CloseLight";

const profiles: Record<string, string> = sections;

// Rehang intact leaves, bundled roots, a honeycomb, pressed foliage,
// masonry and sap in the six torn-out wall frames. Slot IDs still describe
// placement and dimensions. Relief and albedo must use the same new cell.
const verdantFrames = [0, 18, 2, 3, 13, 16, 6, 15, 11, 14];
export function wallArtworkSlot(mood: DungeonMoodId, slot: number) {
  return mood === "verdant" ? verdantFrames[slot]! : slot;
}

// One indexed shell per atlas slot. Both faces meet at a shared rim.
// The wall face is seated against its cleat. Suspended pieces need the
// same silhouette from the other end of the passage.
export function fittingGeometry(mood: DungeonMoodId, slot: number, size: number) {
  const depth = atob(profiles[mood + "/" + slot]!);
  const hanging = slot >= 20;
  const radius = Math.min(hanging ? 0.26 : 0.143, size * (hanging ? 0.19 : 0.12));
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const front: number[] = [],
    back: number[] = [];
  const n = 25;
  for (let i = 0; i < depth.length; i++) {
    const u = (i % n) / (n - 1),
      v = 1 - Math.floor(i / n) / (n - 1);
    const half = (radius * depth.charCodeAt(i)) / 255;
    const x = (u - 0.5) * size,
      y = (v - 0.5) * size;
    front[i] = positions.length / 3;
    positions.push(x, y, hanging ? half : half * 1.55);
    uv.push(u, v);
    back[i] = front[i]!;
    if (half) {
      back[i] = positions.length / 3;
      positions.push(x, y, hanging ? -half : -half * 0.16);
      uv.push(u, v);
    }
  }
  function face(a: number, b: number, c: number) {
    if (front[a] === back[a] && front[b] === back[b] && front[c] === back[c]) return;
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
  if (mood === "molten" && slot === 23) {
    // Two weather vanes share a yoke. Turn the blades across each other
    // so one still catches light when the other is edge-on.
    g.translate(0, -size * 0.5, 0);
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
  return g;
}

export function temperFitting(material: BiomeDecorMaterial) {
  // The rear is modelled. Avoid blending its highlights through the front.
  material.side = THREE.FrontSide;
  const hung = !material.userData.biomeSpriteWallDecal;
  // The baked shadow belongs in the seams. Avoid applying the wall's
  // full pigment a second time to the exposed metal and pale edges.
  material.color.lerp(new THREE.Color(0xfff2da), 0.48).multiplyScalar(hung ? 1.68 : 1.23);
  material.emissiveMap = material.map;
  material.emissive.setRGB(0.68, 0.72, 0.8);
  material.emissiveIntensity = hung ? 0.55 : 0.46;
  const mood = material.userData.biomeMood;
  if (mood === "ash" || mood === "molten") {
    // Warm reflected light on soot-stained edges. The atlas keeps the
    // blackened cavities dark when the player is carrying no light.
    material.emissive.setRGB(1, 0.83, 0.64);
    material.emissiveIntensity = hung ? 1.48 : 1.24;
  } else if (mood === "obsidian") {
    // Deep glass has almost black albedo. Tint the reflected facets only.
    material.emissive.setRGB(0.78, 0.55, 1);
    material.emissiveIntensity = hung ? 3.4 : 1.84;
    material.color.multiplyScalar(1.75);
  }
  material.normalScale.setScalar(1.19);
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
