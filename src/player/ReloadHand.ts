import * as THREE from "three";
import { softenCloseLight } from "../world/CloseLight";
import { preserveItemExposure } from "../world/PickupMaterial";
import type { PumpShotgunAssembly } from "../world/ShotgunFactory";

// Millimetres relative to the aligned cartridge. Each ring describes a section
// of the glove, with the last three coordinates giving its seated pose.
type Ring = [number, number, number, number, number, number, number?, number?, number?];
const hide = 0x512c25,
  seam = 0x25191a,
  steel = 0x615757,
  edge = 0x998575;

function articulatedGlove() {
  const indices: number[] = [],
    colors: number[] = [];
  const grip: number[] = [],
    press: number[] = [];
  const sides = 12;
  const color = new THREE.Color();
  function loft(rings: Ring[], axis: "palm" | "finger" | "thumb") {
    const start = grip.length / 3;
    for (const vertices of [grip, press]) {
      const centers = rings.map(([x, y, z, , , , px = x, py = y, pz = z]) =>
        vertices === grip ? new THREE.Vector3(x, y, z) : new THREE.Vector3(px, py, pz),
      );
      const ref = axis === "thumb" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      rings.forEach(([, , , width, depth, tint], i) => {
        const tangent = centers[Math.min(i + 1, centers.length - 1)]!.clone()
          .sub(centers[Math.max(i - 1, 0)]!)
          .normalize();
        const u = new THREE.Vector3().crossVectors(ref, tangent).normalize();
        const v = new THREE.Vector3().crossVectors(tangent, u);
        for (let j = 0; j < sides; j++) {
          const angle = (j * Math.PI * 2) / sides;
          const p = centers[i]!.clone()
            .addScaledVector(u, width * Math.cos(angle))
            .addScaledVector(v, depth * Math.sin(angle));
          vertices.push(p.x / 1000, p.y / 1000, p.z / 1000);
          if (vertices === press) continue;
          // Dark leather at the folds, burnished plates on the backs of the knuckles.
          const plated = tint === steel || tint === edge;
          const back = axis === "thumb" ? p.x < centers[i]!.x : p.x <= centers[i]!.x + 2;
          color.setHex(plated && !back && axis !== "palm" ? hide : tint);
          color.multiplyScalar(0.58 + 0.62 * Math.sin(17 * j + 9 * i) ** 2);
          colors.push(color.r, color.g, color.b);
          if (i === 0) continue;
          const a = start + (i - 1) * sides + j,
            b = start + (i - 1) * sides + ((j + 1) % sides);
          indices.push(a, b, a + sides, b, b + sides, a + sides);
        }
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
        [-56, -28 + y, z, 15, r, hide, -58, -32 + y, z],
        [-50, -23 + y, z, 14, r, steel, -51, -30 + y, z],
        [-46, -22 + y, z, 13, r, edge, -46, -31 + y, z],
        [-42, -22 + y, z, 12, r, seam, -42, -33 + y, z],
        [-32, -24 + y, z, 13, r, hide, -35, -39 + y, z],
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
      [-67, -94, 47, 24, 23, hide],
      [-54, -76, 72, 25, 24, hide, -54, -76, 57],
      [-44, -55, 86, 20, 20, seam, -45, -55, 53],
      [-40, -48, 90, 20, 20, steel, -40, -48, 51],
      [-34, -36, 91, 19, 19, edge, -31, -37, 47],
      [-31, -31, 90, 17, 17, seam, -27, -32, 44],
      [-22, -8, 74, 18, 18, hide, -16, -9, 33],
      [-15, -3, 72, 17, 17, steel, -10, -4, 25],
      [-10, 0, 69, 17, 17, edge, -5, -1, 19],
      [-7, 1, 67, 16, 16, seam, -3, 0, 15],
      [-3, 1, 60, 15, 15, hide, -1, 0, 7],
      [-1, 0, 54, 12, 11, hide, 0, 0, 1],
      [0, 0, 51, 6, 6, hide, 0, 0, -2],
      [0, 0, 49.3, 0, 0, hide, 0, 0, -3.7],
    ],
    "thumb",
  );

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const seated = new THREE.Float32BufferAttribute(press, 3);
  geometry.setAttribute("position", seated);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [seated];
  geometry.morphAttributes.normal = [geometry.getAttribute("normal").clone()];
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(grip, 3));
  geometry.computeVertexNormals();
  const finish = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.29,
  });
  preserveItemExposure(finish);
  softenCloseLight(finish);
  const glove = new THREE.Mesh(geometry, finish);
  glove.name = "Loading glove";
  return glove;
}

// Cut a copy at the wrist, leaving the shared pump, trigger and free hands intact.
export function createReloadHand(support: NonNullable<PumpShotgunAssembly["support"]>) {
  const glove = articulatedGlove();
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
