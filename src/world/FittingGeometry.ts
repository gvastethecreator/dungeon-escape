import * as THREE from "three";
import sections from "./FittingDepth.generated.json";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { BiomeDecorMaterial } from "./BiomeDecorMaterial";
import { softenCloseLight } from "./CloseLight";

const profiles: Record<string, string> = sections;

// One indexed shell per atlas slot. Both faces meet at a shared rim.
// The wall face is seated against its cleat. Suspended pieces need the
// same silhouette from the other end of the passage.
export function fittingGeometry(mood: DungeonMoodId, slot: number, size: number) {
  const depth = atob(profiles[mood + "/" + slot]!);
  const hanging = slot >= 20;
  const radius = Math.min(hanging ? 0.21 : 0.115, size * (hanging ? 0.19 : 0.12));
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
  return g;
}

export function temperFitting(material: BiomeDecorMaterial) {
  // The rear is modelled. Avoid blending its highlights through the front.
  material.side = THREE.FrontSide;
  material.color.multiplyScalar(material.userData.biomeSpriteWallDecal ? 0.72 : 1.14);
  material.emissiveIntensity *= 0.36;
  softenCloseLight(material, new THREE.Uniform(0.3));
}
