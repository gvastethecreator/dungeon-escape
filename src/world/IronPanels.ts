import * as THREE from "three";

// Fold each plate back into its cleat. The gauge and handwheel have a
// round crown, the stamped covers have a bevel and an inset centre.
export function pressedPanel(id: string, size: number) {
  const round =
    id === "shattered-pressure-gauge" ||
    id === "broken-hatch-wheel" ||
    id === "split-relief-diaphragm";
  const g = new THREE.PlaneGeometry(size, size, 12, 12);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / size,
      y = p.getY(i) / size;
    const radius = round ? Math.hypot(x, y) : Math.max(Math.abs(x), Math.abs(y) * 1.13);
    const lip = THREE.MathUtils.smoothstep(radius, 0.24, 0.335);
    const edge = THREE.MathUtils.smoothstep(radius, 0.33, 0.44);
    const depth = round ? 0.079 - 0.027 * lip : 0.018 + 0.032 * lip;
    p.setZ(i, depth * (1 - edge) - 0.027 * edge);
  }
  g.computeVertexNormals();
  return g;
}
