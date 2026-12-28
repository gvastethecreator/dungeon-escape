import * as THREE from "three";
import { projectBoxUvs } from "./ObjectGeometryKit";
import type { WallBays } from "./WallBays";

// Broken basalt has broad cleavage faces, a narrow glancing edge and
// an oblique cap. Keep the narrower internal splinters luminous.
function blade(radius: number, length: number) {
  const heel = [],
    shoulder = [],
    positions: number[] = [];
  const tip = [radius * 0.36, length, radius * 0.18];
  const facets = 7;
  for (let i = 0; i < facets; i++) {
    const angle = (2 * Math.PI * i) / facets;
    const x = Math.cos(angle) * radius,
      z = Math.sin(angle) * radius;
    heel.push([x, 0, z]);
    shoulder.push([x * 0.79, length - (1.14 + Math.sin(angle + 0.7) * 0.51) * radius, z * 0.77]);
  }
  for (let i = 0; i < facets; i++) {
    const next = (i + 1) % facets;
    const a = heel[i]!,
      b = heel[next]!,
      c = shoulder[i]!,
      d = shoulder[next]!;
    positions.push(...a, ...c, ...d, ...a, ...d, ...b, ...c, ...tip, ...d, ...a, ...b, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return projectBoxUvs(g, "y");
}

const basalt = blade(0.285, 1.36),
  talus = blade(0.21, 0.63),
  lance = blade(0.137, 1.09),
  sliver = blade(0.064, 0.71);
const black = 0x625672,
  ash = 0xa199b8,
  iris = 0x9d57f2;

// A seam runs through the rock instead of sitting on top of the wall.
// Most of the fan is opaque even looking straight into the light.
export function geode(b: WallBays, flip: number) {
  for (let i = -2; i <= 2; i++) {
    b.part(basalt, i % 2 ? black : ash, i * 0.317, -0.14, 0.043, -i * 0.106, 0.061, i);
    b.part(talus, black, i * 0.329, -0.062, 0.246, -i * 0.13, 0.054, 2 * i);
  }
  b.part(basalt, black, -0.16, 1.1, 0, 0.34, 0.022, 0.38);
  b.part(basalt, black, 0.17, 1.11, 0, -0.39, 0.056, 1.37);
  b.part(lance, iris, 0.04, 1.04, 0.194, flip * 0.09, 0.039, 1, true);
  b.part(lance, 0x7237b1, -0.08, 1.03, 0.12, 0.48, 0.123, 2.19, true);
  b.part(lance, 0x7b42ce, 0.071, 1.06, 0.115, -0.52, 0.086, 0.83, true);
  for (let i = -3; i <= 3; i++) {
    const light = i % 3 !== 0;
    b.part(sliver, light ? 0xf7baff : ash, i * 0.111, 0.89, 0.31, -i * 0.189, 0.19, i, light);
  }
}
