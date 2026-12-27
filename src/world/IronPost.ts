import {
  bevelBoxGeometry,
  mergePlaced,
  studGeometry,
  type PlacedGeometry,
} from "./ObjectGeometryKit";

// Folded cheeks around a recessed web. Stay inside the original shoe and
// reuse the post's two material batches for all the joints.
export function ironCladding(height: number) {
  const parts: PlacedGeometry[] = [
    { geometry: bevelBoxGeometry([0.45, height, 0.43], 0.04), position: [0, height / 2, 0] },
  ];
  for (const side of [-1, 1]) {
    parts.push({
      geometry: bevelBoxGeometry([0.64, height - 0.48, 0.105], 0.018),
      position: [0, height / 2, side * 0.267],
    });
  }
  return mergePlaced(parts);
}

export function ironBands(parts: PlacedGeometry[], height: number) {
  for (const y of [0.6, height * 0.41, height * 0.41 + 0.21, height - 0.65]) {
    parts.push({
      geometry: bevelBoxGeometry([0.704, 0.124, 0.704], 0.016),
      position: [0, y, 0],
    });
    for (const side of [-1, 1]) {
      for (const bolt of [-0.234, 0.234])
        parts.push({
          geometry: studGeometry(0.042),
          position: [bolt, y, side * 0.352],
          scale: [1, 1, 0.62],
        });
    }
  }
}
