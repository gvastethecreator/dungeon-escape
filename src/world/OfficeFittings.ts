import * as THREE from "three";
import type { DungeonMaterials } from "./MaterialLibrary";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

// All dimensions are in metres. The same pieces go through the floor batch
// and the map's static prop baker, so the drawers count towards the footprint.
export function officeModel(m: DungeonMaterials, variant: number) {
  const root = new THREE.Group();
  const enamel = variant % 2 ? 0x9da993 : 0xd3c69f;
  const dark = 0x514c42;
  function panel(
    material: THREE.Material,
    tint: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    bevel = 0.008,
  ) {
    const part = new THREE.Mesh(bevelBoxGeometry([width, height, depth], bevel), material);
    part.userData.tint = tint;
    part.position.set(x, y, z);
    root.add(part);
    return part;
  }
  function files(rows: number, x: number, z: number) {
    const height = rows * 0.315 + 0.065;
    panel(m.iron, dark, x, 0.033, z, 0.48, 0.066, 0.57);
    panel(m.paintedSteel, enamel, x, height / 2 + 0.028, z, 0.53, height - 0.056, 0.62, 0.016);
    panel(m.paintedSteel, enamel, x, height, z, 0.55, 0.026, 0.64);
    for (let i = 0; i < rows; i++) {
      const y = 0.218 + i * 0.315;
      const gap = i === variant % rows ? 0.21 : 0;
      const front = z + 0.322 + gap;
      if (gap) {
        panel(m.iron, dark, x, y - 0.05, z + 0.4, 0.44, 0.16, 0.23);
        for (let j = 0; j < 5; j++) {
          const folder = panel(
            m.ceramic,
            j % 2 ? 0xc19962 : 0xffefca,
            x,
            y + 0.045 + (j % 3) * 0.017,
            z + 0.34 + j * 0.036,
            0.38,
            0.19,
            0.018,
          );
          folder.rotation.x = 0.14;
        }
      }
      panel(m.paintedSteel, enamel, x, y, front, 0.49, 0.298, 0.035);
      panel(m.iron, dark, x, y + 0.067, front + 0.022, 0.178, 0.069, 0.012);
      if ((i + variant) % 3 !== 1)
        panel(m.ceramic, 0xfff0c7, x, y + 0.067, front + 0.03, 0.153, 0.046, 0.006);
      for (const sign of [-1, 1])
        panel(m.iron, dark, x + sign * 0.087, y - 0.036, front + 0.038, 0.022, 0.026, 0.053);
      panel(m.iron, 0xa7a18e, x, y - 0.036, front + 0.066, 0.196, 0.025, 0.021);
    }
  }
  files(4, 0, 0);
  return root;
}
