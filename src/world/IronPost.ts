import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";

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
