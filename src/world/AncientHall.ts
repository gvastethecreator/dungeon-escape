import * as THREE from "three";
import { crossing, HallBay } from "./HallBay";
import type { Floor } from "./FloorScenes";
import type { SceneGeometry } from "./SceneGeometry";

const oak = 0xeb9961,
  strap = 0x9a8067,
  brass = 0xffc164;

function truss(bay: HallBay, span: number, h: number) {
  const half = span / 2;
  bay.rail(oak, 0, h - 0.61, 0, span + 0.08, 0.315, 0.345);
  bay.rail(strap, 0, h - 0.77, 0, span, 0.045, 0.36);
  for (const side of [-1, 1]) {
    const x = side * half;
    bay.rail(oak, x * 0.52, h - 0.28, 0, span * 0.51, 0.17, 0.21, side * 0.111);
    bay.rail(oak, x - side * 0.135, h - 0.91, 0, 0.304, 1.52, 0.351);
    bay.rail(oak, x - side * 0.678, h - 1.062, 0, 1.524, 0.23, 0.249, side * 0.707);
    bay.carved("lintel", 0xccbb9f, x - side * 0.123, h - 1.849, 0, 0.534, 0.307, 0.504);
    for (const q of [0.3, 1.18]) {
      const bx = side * (half - q);
      bay.rail(strap, bx, h - 0.602, 0, 0.14, 0.383, 0.398);
      for (const face of [-1, 1])
        bay.geometry(
          new THREE.CylinderGeometry(0.037, 0.037, 0.049, 6),
          brass,
          bx,
          h - 0.62,
          0.205 * face,
          0,
          Math.PI / 2,
        );
    }
  }
}
export function ancientHall(floor: Floor, groups: SceneGeometry, props: SceneGeometry) {
  for (const step of [2, 5]) {
    const bay = crossing(floor, groups, props, step);
    if (!bay || bay.span < 4) continue;
    truss(bay.bay, bay.span, floor.height);
    bay.bay.finish(floor.site);
  }
}
