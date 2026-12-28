import * as THREE from "three";
import { getDungeonMaterialVariant, type DungeonMaterials } from "./MaterialLibrary";
import {
  bevelBoxGeometry,
  mergePlaced,
  studGeometry,
  type PlacedGeometry,
} from "./ObjectGeometryKit";

// Reuse the existing panel texture at a finer scale on the riveted frames.
export function forgePlate(base: DungeonMaterials["iron"], wall: THREE.MeshStandardMaterial) {
  return getDungeonMaterialVariant(base, "riveted-forge-plate", (plate) => {
    plate.map = wall.map;
    plate.normalMap = wall.normalMap;
    plate.normalScale.setScalar(1.6);
    plate.roughnessMap = wall.roughnessMap;
    plate.aoMap = wall.aoMap;
    plate.color.setHex(0xede2d6);
    plate.metalness = 0.28;
    plate.roughness = 0.73;
  });
}

export function ironPostFinish(base: DungeonMaterials["iron"]) {
  return getDungeonMaterialVariant(base, "forge-post", (web) => {
    web.color.setHex(0xadafb7);
    web.vertexColors = true;
    web.roughness = 0.52;
    web.emissiveIntensity = 0.016;
  });
}

// Four angle irons frame a dark recessed web. The braces lap over the web
// and fit between the flanges, including on the two narrow gate posts.
export function ironCladding(height: number) {
  const parts: PlacedGeometry[] = [
    { geometry: bevelBoxGeometry([0.52, height, 0.52], 0.035), position: [0, height / 2, 0] },
  ];
  const rail = bevelBoxGeometry([0.146, height - 0.36, 0.146], 0.02);
  for (const x of [-0.266, 0.266])
    for (const z of [-0.266, 0.266]) parts.push({ geometry: rail, position: [x, height / 2, z] });
  for (const end of [0, height]) {
    const sign = end ? -1 : 1;
    parts.push(
      {
        geometry: bevelBoxGeometry([0.87, 0.18, 0.87], 0.028),
        position: [0, end + sign * 0.09, 0],
      },
      {
        geometry: bevelBoxGeometry(
          [0.79, 0.3, 0.79],
          0.021,
          end ? { bottomScale: 0.8 } : { topScale: 0.8 },
        ),
        position: [0, end + sign * 0.32, 0],
      },
    );
  }
  const g = mergePlaced(parts);
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal");
  const colors = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4);
  for (let i = 0; i < p.count; i++) {
    const side = Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i)));
    const cut = 1 - Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)));
    const wear = side < 0.27 ? 0.27 : 0.97 + cut * 6;
    colors.setXYZW(i, wear, wear * 0.99, wear * 0.96, 1);
  }
  g.setAttribute("color", colors);
  return g;
}

export function ironBands(parts: PlacedGeometry[], height: number) {
  const collar = bevelBoxGeometry([0.739, 0.123, 0.739], 0.017);
  const tie = bevelBoxGeometry([0.524, 0.088, 0.064], 0.015);
  const bolt = studGeometry(0.052);
  const middle = height * 0.42;
  for (const y of [0.48, middle - 0.126, middle + 0.126, height - 0.48])
    parts.push({ geometry: collar, position: [0, y, 0] });
  for (let face = 0; face < 4; face++) {
    const yaw = (face * Math.PI) / 2;
    const at = (x: number, y: number, z: number): [number, number, number] => [
      x * Math.cos(yaw) + z * Math.sin(yaw),
      y,
      z * Math.cos(yaw) - x * Math.sin(yaw),
    ];
    for (const [bottom, top] of [
      [0.54, middle - 0.18],
      [middle + 0.18, height - 0.54],
    ] as const) {
      const count = Math.max(1, Math.round((top - bottom) / 0.58));
      const rise = (top - bottom) / count;
      for (let i = 1; i < count; i++) {
        const x = i % 2 ? 0.211 : -0.211,
          y = bottom + i * rise;
        parts.push(
          {
            geometry: collar,
            position: at(x, y, 0.333),
            rotation: [0, yaw, 0],
            scale: [0.22, 1.23, 0.071],
          },
          { geometry: bolt, position: at(x, y, 0.365), rotation: [0, yaw, 0] },
        );
      }
      for (let i = 0; i < count; i++) {
        parts.push({
          geometry: tie,
          position: at(0, bottom + (i + 0.5) * rise, 0.29),
          rotation: [0, yaw, (i % 2 ? -1 : 1) * Math.atan2(rise, 0.42)],
          scale: [Math.hypot(rise, 0.45) / 0.524, 1, 1],
        });
      }
    }
    for (const y of [0.48, middle - 0.126, middle + 0.126, height - 0.48])
      for (const x of [-0.266, 0.266])
        parts.push({
          geometry: bolt,
          position: at(x, y, 0.37),
          rotation: [0, yaw, 0],
          scale: [1, 1, 0.69],
        });
  }
}
