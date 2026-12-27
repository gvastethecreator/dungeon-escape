import * as THREE from "three";

// Positions and normals are already in floor space on these static batches.
// Frost catches on upward-facing lips but leaves the underside and feet dark.
export function frostRime(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const c = g.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i);
    if (h < 0.04 || h > 1.8 || n.getY(i) <= 0.12) continue;
    const grain = Math.sin(23 * p.getX(i) + 17 * p.getZ(i) + 5 * h);
    const rim = THREE.MathUtils.smoothstep(n.getY(i) + 0.22 * grain, 0.14, 0.96);
    c.setXYZ(i, c.getX(i) + 0.51 * rim, c.getY(i) + 1.04 * rim, c.getZ(i) + 1.52 * rim);
  }
}
