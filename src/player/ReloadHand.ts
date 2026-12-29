import * as THREE from "three";
import type { PumpShotgunAssembly } from "../world/ShotgunFactory";

// Rectangles in the original gauntlet's 384 px atlas. Sharing the support
// material keeps the grain, normal map and torch response through the grip change.
type Patch = readonly [number, number, number, number];
const hide: Patch = [72, 148, 132, 220],
  seam: Patch = [87, 240, 114, 264],
  steel: Patch = [42, 234, 67, 256],
  edge: Patch = [44, 231, 67, 234];

// Millimetres relative to the aligned cartridge. The patch covers the strip
// from the previous ring. The last three coordinates describe the seated pose.
type Ring = [number, number, number, number, number, Patch, number?, number?, number?];

function articulatedGlove(material: THREE.MeshStandardMaterial) {
  const indices: number[] = [],
    uv: number[] = [];
  const grip: number[] = [],
    press: number[] = [];
  const sides = 12;
  function loft(rings: Ring[], axis: "palm" | "finger" | "thumb") {
    for (const vertices of [grip, press]) {
      let previous: THREE.Vector3[] = [];
      const centers = rings.map(([x, y, z, , , , px = x, py = y, pz = z]) =>
        vertices === grip ? new THREE.Vector3(x, y, z) : new THREE.Vector3(px, py, pz),
      );
      const ref = axis === "thumb" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      rings.forEach(([, , , width, depth, patch], i) => {
        const tangent = centers[Math.min(i + 1, centers.length - 1)]!.clone()
          .sub(centers[Math.max(i - 1, 0)]!)
          .normalize();
        const u = new THREE.Vector3().crossVectors(ref, tangent).normalize();
        const v = new THREE.Vector3().crossVectors(tangent, u);
        const plated = patch === steel || patch === edge;
        const ring = [];
        for (let j = 0; j < sides; j++) {
          const angle = (j * Math.PI * 2) / sides;
          // Raise the outer half of each plate. Keep the contact pads flush
          // against the cartridge and leave a dark joint between plates.
          const back = axis === "thumb" ? j >= 8 || j <= 1 : j >= 10 || j <= 2;
          const rim = plated && back ? (patch === edge ? 2.5 : 1.5) : 0;
          ring.push(
            centers[i]!.clone()
              .addScaledVector(u, (width + rim) * Math.cos(angle))
              .addScaledVector(v, depth * Math.sin(angle)),
          );
        }
        if (i > 0) {
          for (let j = 0; j < sides; j++) {
            const next = (j + 1) % sides;
            const a = vertices.length / 3;
            // Split faces at panel edges for hard highlights and independent UVs.
            for (const p of [previous[j]!, previous[next]!, ring[j]!, ring[next]!])
              vertices.push(p.x / 1000, p.y / 1000, p.z / 1000);
            if (vertices === press) continue;
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            const inside = axis === "thumb" ? j >= 2 && j < 7 : j >= 3 && j < 9;
            const [x, y, right, bottom] = plated && inside ? hide : patch;
            const step = (right - x) / 6;
            const left = x + ((j + 3) % 6) * step;
            uv.push(left, y, left + step, y, left, bottom, left + step, bottom);
          }
        }
        previous = ring;
      });
    }
  }

  // Wrist, rolled cuff and metacarpals. The palm sits outboard of the steel.
  loft(
    [
      [-85, -166, -10, 40, 44, hide],
      [-82, -150, -8, 52, 59, seam],
      [-81, -146, -7, 55, 60, edge],
      [-80, -140, -6, 55, 60, steel],
      [-79, -135, -5, 48, 54, seam],
      [-77, -126, -2, 42, 49, hide],
      [-75, -119, 1, 41, 49, hide],
      [-72, -114, 3, 40, 48, seam],
      [-70, -109, 5, 41, 50, steel],
      [-68, -106, 7, 41, 52, edge],
      [-66, -100, 10, 38, 53, steel],
      [-63, -83, 18, 32, 56, steel],
      [-62, -79, 20, 31, 56, seam],
      [-61, -69, 25, 28, 56, hide],
      [-58, -58, 29, 22, 50, hide],
      [-56, -53, 30, 0, 0, hide],
    ],
    "palm",
  );
  // Two fingers cradle the paper. The ring and little fingers fold into the
  // palm. As the thumb takes the load, the fingertips clear the collar.
  for (let i = 0; i < 4; i++) {
    const z = -6 + 27 * i,
      y = i < 2 ? 4.28 - i * 0.73 : -i * 4 - 7,
      r = 14 - i * 0.7;
    loft(
      [
        [-62, -79 + y, z - 10, 15, r, hide],
        [-67, -64 + y, z - 7, 16, r, steel],
        [-68, -58 + y, z - 5, 16, r, edge],
        [-67, -49 + y, z - 3, 15, r, steel],
        [-64, -43 + y, z - 2, 13, r, seam],
        [-56, -28 + y, z, 15, r, steel, -58, -32 + y, z],
        [-50, -23 + y, z, 14, r, steel, -51, -30 + y, z],
        [-46, -22 + y, z, 13, r, edge, -46, -31 + y, z],
        [-42, -22 + y, z, 12, r, seam, -42, -33 + y, z],
        [-32, -24 + y, z, 13, r, steel, -35, -39 + y, z],
        [-23, -27 + y, z, 12, r - 1, seam, -30, -47 + y, z],
        [-14, -29 + y, z, 12, r - 1, hide, -30, -54 + y, z],
        [-6, -30 + y, z, 10, r - 2, hide, -32, -60 + y, z],
        [-1, -30 + y, z, 6, r - 5, hide, -35, -64 + y, z],
        [1, -30 + y, z, 0, 0, hide, -38, -65 + y, z],
      ],
      "finger",
    );
  }
  loft(
    [
      [-52, -93, 61, 23, 22, hide],
      [-38, -77, 97, 22, 21, hide, -23, -83, 106],
      [-32, -60, 108, 19, 18, steel, -11, -64, 110],
      [-28, -51, 111, 19, 18, steel, -5, -53, 98],
      [-24, -38, 110, 18, 18, edge, 0, -42, 81],
      [-21, -32, 108, 16, 16, seam, 1, -37, 71],
      [-16, -12, 85, 17, 17, steel, 1, -13, 38],
      [-15, -3, 72, 17, 17, steel, -3, -5, 27],
      [-10, 0, 69, 17, 17, edge, -2, -1, 19],
      [-7, 1, 67, 16, 16, seam, -3, 0, 15],
      [-3, 1, 60, 15, 15, steel, -1, 0, 7],
      [-1, 0, 54, 12, 11, hide, 0, 0, 1],
      [0, 0, 51, 6, 6, hide, 0, 0, -2],
      [0, 0, 49.3, 0, 0, hide, 0, 0, -3.7],
    ],
    "thumb",
  );

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(
      uv.map((v) => v / 384),
      2,
    ),
  );
  const seated = new THREE.Float32BufferAttribute(press, 3);
  geometry.setAttribute("position", seated);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [seated];
  geometry.morphAttributes.normal = [geometry.getAttribute("normal").clone()];
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(grip, 3));
  geometry.computeVertexNormals();
  const glove = new THREE.Mesh(geometry, material);
  glove.name = "Loading glove";
  return glove;
}

// Cut a copy at the wrist, leaving the shared pump, trigger and free hands intact.
export function createReloadHand(support: NonNullable<PumpShotgunAssembly["support"]>) {
  const glove = articulatedGlove(support.material);
  const sleeve = support.clone();
  sleeve.name = "Loading sleeve";
  const geo = (sleeve.geometry = support.geometry.clone());
  const points = geo.getAttribute("position");
  const axis = new THREE.Vector3(-0.69, -0.37, 0.62).normalize();
  const wrist = new THREE.Vector3(-0.102, -0.073, 0.05);
  const turn = new THREE.Quaternion().setFromUnitVectors(
    axis,
    new THREE.Vector3(-0.32, -0.96, -0.13).normalize(),
  );
  const p = new THREE.Vector3();
  const inside = [];
  for (let i = 0; i < points.count; i++) {
    p.fromBufferAttribute(points, i).multiply(support.scale).applyQuaternion(support.quaternion);
    inside.push(p.dot(axis) > 0.122);
  }
  const index = geo.index!,
    triangles = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (inside[a] && inside[b] && inside[c]) triangles.push(a, b, c);
  }
  geo.setIndex(triangles);
  sleeve.quaternion.premultiply(turn);
  sleeve.scale.multiplyScalar(0.76);
  sleeve.position.set(-0.08, -0.134, -0.005).addScaledVector(wrist.applyQuaternion(turn), -0.76);
  glove.add(sleeve);
  glove.visible = false;
  return glove;
}
