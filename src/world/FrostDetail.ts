import * as THREE from "three";

// Positions and normals are already in floor space on these static batches.
// Frost catches on upward-facing lips but leaves the underside and feet dark.
export function frostRime(g: THREE.BufferGeometry, start: number, end: number) {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const c = g.getAttribute("color");
  for (let i = start; i < end; i++) {
    const h = p.getY(i);
    if (h < 0.04 || h > 1.8) continue;
    const grain = Math.sin(23 * p.getX(i) + 17 * p.getZ(i) + 5 * h);
    const rim = THREE.MathUtils.smoothstep(n.getY(i) + 0.32 * grain, -0.12, 0.96);
    c.setXYZ(i, c.getX(i) + 1.63 * rim, c.getY(i) + 3.04 * rim, c.getZ(i) + 3.8 * rim);
  }
}

// Long ice at one end of the fracture, then a shorter branching row.
// Bury each root in the ceiling even on the shortest tilted needles.
export function hangingIce(piece: THREE.Object3D, beam: THREE.Object3D, i: number, t: number) {
  const phase = beam.position.x * 3.17 + beam.position.z * 7.29;
  const a = phase + i * 2.4;
  const fork = i % 4 === 1;
  const taper = 1 - Math.abs(t - 2.6 * Math.sin(phase)) * 0.079;
  const length = 0.14 + taper * (0.27 + 0.21 * Math.cos(a)) * (fork ? 0.66 : 1.12);
  const w = 0.027 + length * 0.135;
  const x = t * 0.089;
  const z = (fork ? 0.13 : -0.02) + 0.047 * Math.cos(2 * a) + 0.19 * x * x;
  const c = Math.cos(beam.rotation.y),
    s = Math.sin(beam.rotation.y);
  piece.position.set(x * c + z * s, 0.05 - length * 0.5, z * c - x * s);
  piece.scale.set(w, length, w * (0.82 + 0.17 * Math.sin(a)));
  piece.rotation.set(Math.cos(a) * 0.08, a, Math.sin(a) * 0.135);
  return 0.13 + length * 0.46;
}

// Small splits use the parent shelf's facets, UVs and draw call.
export function iceChips(variant: number) {
  return Array.from({ length: 3 }, (_, i) => {
    const a = variant * 1.63 + i * 0.42;
    const radius = 0.72 + 0.12 * i;
    return [
      Math.sin(a) * radius,
      Math.cos(a) * radius,
      0.13 - i * 0.015,
      0.095,
      0.17 - i * 0.027,
      0.027,
    ] as const;
  });
}
