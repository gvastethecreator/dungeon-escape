import * as THREE from "three";
import type { DungeonMaterials } from "./MaterialLibrary";
import type { ScenePlace } from "./ScenePlaces";
import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";

// Keep both tubes on the existing emissive mesh so their flicker, reduced
// motion and visibility follow the same fixture without extra draws.
export function officeTubes(root: THREE.Object3D) {
  for (const lamp of root.children) {
    if (
      !(lamp instanceof THREE.Mesh) ||
      !(lamp.material instanceof THREE.MeshStandardMaterial) ||
      lamp.name !== "Fluorescent light panel glow"
    )
      continue;
    lamp.material.emissive.setHex(0xffa522);
    lamp.material.color.setHex(0xffc353);
    lamp.geometry.dispose();
    lamp.geometry = mergePlaced(
      [-1, 1].map((side) => ({
        geometry: new THREE.CylinderGeometry(0.029, 0.029, 1.41, 10).rotateZ(Math.PI / 2),
        position: [0, -0.008, side * 0.098],
      })),
    );
  }
}

export function ballast(index: number) {
  // The live strip still follows tubeStrength, including reduced motion.
  const pieces: PlacedGeometry[] = [{ geometry: bevelBoxGeometry([1.56, 0.042, 0.036], 0.005) }];
  for (const end of [-1, 1]) {
    const width = end === 1 && index % 3 === 1 ? 0.245 : 0.082;
    pieces.push({
      geometry: bevelBoxGeometry([width, 0.056, 0.33], 0.008),
      position: [end * (0.78 - width / 2), 0, 0],
    });
  }
  if (index % 3 === 1)
    pieces.push({
      geometry: bevelBoxGeometry([1.48, 0.034, 0.139], 0.012),
      position: [0, -0.012, 0.081],
    });
  return mergePlaced(pieces);
}

// The entry fixture has pulled out of the grid at one end. The fluorescent
// mesh, existing light and wires move together, well above the player.
export function slippedLight(root: THREE.Group, frame: THREE.Mesh, dx: number, dz: number) {
  const drop = 1.16,
    tilt = -0.245;
  root.position.y -= drop;
  root.rotation.y = Math.atan2(-dx, -dz) + 0.12;
  frame.rotation.z = tilt;
  for (const lamp of root.children) {
    if (lamp === frame) continue;
    lamp.rotation.z = tilt;
    lamp.position.applyAxisAngle(new THREE.Vector3(0, 0, 1), tilt);
  }
  const parts: PlacedGeometry[] = [
    { geometry: bevelBoxGeometry([1.86, 0.075, 0.59], 0.016), position: [0, drop, 0] },
  ];
  for (const side of [-1, 1]) {
    const x = side * 0.68 * Math.cos(tilt),
      y = side * 0.68 * Math.sin(tilt);
    parts.push({
      geometry: bevelBoxGeometry([0.106, 0.068, 0.16], 0.008),
      position: [x, drop - 0.054, 0],
    });
    parts.push({
      geometry: new THREE.CylinderGeometry(0.012, 0.012, drop - y, 6),
      position: [x, (drop + y) / 2, 0],
    });
    parts.push({
      geometry: bevelBoxGeometry([0.085, 0.13, 0.11], 0.013),
      position: [x, y + 0.042, 0],
    });
  }
  const cable = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.41, drop, 0),
    new THREE.Vector3(0.29, 0.52, 0.14),
    new THREE.Vector3(-0.12, 0.25, 0.13),
    new THREE.Vector3(-0.19, 0.065, 0),
  ]);
  parts.push({ geometry: new THREE.TubeGeometry(cable, 12, 0.022, 6) });
  root.add(new THREE.Mesh(mergePlaced(parts), frame.material));
}

// Conduit and stamped return-air grilles stay inside the existing plinth.
export function officeDuct(parts: PlacedGeometry[], height: number) {
  for (let i = 0; i < 4; i++) {
    const yaw = (i * Math.PI) / 2;
    function fitting(x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
      const g = bevelBoxGeometry([w, h, d], 0.005);
      g.rotateX(tilt).translate(x, y, z).rotateY(yaw);
      parts.push({ geometry: g });
    }
    fitting(-0.235, height / 2, 0.332, 0.046, height - 0.58, 0.048);
    for (const y of [0.55, 1.88, height - 0.56]) fitting(-0.235, y, 0.353, 0.087, 0.051, 0.028);
    const y = i % 2 ? 1.37 : 0.85;
    for (const side of [-1, 1]) {
      fitting(0.041 + side * 0.176, y, 0.329, 0.027, 0.437, 0.039);
      fitting(0.041, y + side * 0.207, 0.329, 0.333, 0.029, 0.039);
    }
    for (let j = -3; j <= 3; j++) fitting(0.041, y + j * 0.053, 0.342, 0.326, 0.025, 0.062, 0.52);
  }
}

// All dimensions are in metres. The same pieces go through the floor batch
// and the map's static prop baker, so the drawers count towards the footprint.
export type OfficePiece = "files" | "desk" | "chair" | "archive" | "tray";
export function officePiece(kind: ScenePlace["kind"]): OfficePiece {
  if (kind === "arrival" || kind === "cell" || kind === "vigil") return "files";
  return kind === "remains" || kind === "nest" ? "chair" : "desk";
}

// The room batch reads tint directly. Static archives keep their enamel
// and label colours in the four-channel attribute preserved by the baker.
export function paintArchive(root: THREE.Group) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const tint = new THREE.Color(part.userData.tint ?? 0xffffff);
    const n = part.geometry.getAttribute("position").count;
    const paint = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      tint.toArray(paint, i * 4);
      paint[i * 4 + 3] = 1;
    }
    part.geometry.setAttribute("color", new THREE.BufferAttribute(paint, 4));
  });
}

export function officeModel(
  m: DungeonMaterials,
  variant: number,
  kind: OfficePiece,
  panels?: Map<string, THREE.BufferGeometry>,
) {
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
    // Only the floor batch shares shapes. The archive baker paints each panel's geometry.
    const shape = `${width}:${height}:${depth}:${bevel}`;
    let geometry = panels?.get(shape);
    if (!geometry) {
      geometry = bevelBoxGeometry([width, height, depth], bevel);
      panels?.set(shape, geometry);
    }
    const part = new THREE.Mesh(geometry, material);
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
    // Folded returns protect the front corners. Keep the lips inside
    // the overhang so the cabinet footprint and routes stay unchanged.
    for (const side of [-1, 1]) {
      panel(
        m.iron,
        0xdfba79,
        x + side * 0.263,
        height / 2,
        z + 0.309,
        0.019,
        height - 0.095,
        0.021,
      );
      panel(m.iron, 0xba905d, x + side * 0.268, height - 0.021, z, 0.011, 0.024, 0.626, 0.004);
    }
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
  if (kind === "tray") {
    // The missing in-tray, still full of unsorted mail.
    panel(m.iron, dark, 0, 0.018, 0, 0.37, 0.036, 0.441);
    for (const sign of [-1, 1])
      panel(m.paintedSteel, enamel, sign * 0.18, 0.069, 0, 0.018, 0.132, 0.44);
    panel(m.paintedSteel, enamel, 0, 0.074, -0.211, 0.367, 0.143, 0.021);
    for (let i = 0; i < 4 + variant * 3; i++) {
      panel(
        m.ceramic,
        i % 4 ? 0xe8dfc7 : 0xba8f46,
        0,
        0.043 + i * 0.014,
        0.026 + i * 0.004,
        0.249,
        0.014,
        0.344,
      ).rotation.y = 0.12 * Math.sin(i * 3.54 + variant);
    }
  }
  if (kind === "files") files(4, 0, 0);
  if (kind === "archive") {
    files(5, -0.28, 0);
    files(variant % 2 ? 3 : 4, 0.28, 0);
  }
  if (kind === "desk") {
    files(2, 0.51, 0);
    panel(m.wood, 0xa47751, 0, 0.74, 0, 1.64, 0.067, 0.76, 0.019);
    panel(m.iron, dark, 0, 0.69, -0.29, 1.51, 0.05, 0.048);
    panel(m.paintedSteel, enamel, -0.23, 0.5, -0.29, 0.99, 0.33, 0.033);
    for (const z of [-0.29, 0.29]) panel(m.iron, dark, -0.73, 0.36, z, 0.061, 0.72, 0.062);
    // A shell and inset screen, with an unpowered keyboard left askew.
    if (variant % 3 !== 2) {
      panel(m.paintedSteel, dark, -0.24, 0.817, -0.12, 0.41, 0.089, 0.35, 0.025);
      panel(m.ceramic, enamel, -0.24, 1.04, -0.13, 0.48, 0.39, 0.38, 0.036);
      for (let i = 0; i < 6; i++) {
        panel(m.iron, 0x39332c, -0.24, 1.12 - i * 0.027, -0.321, 0.31, 0.012, 0.009, 0.002);
      }
      panel(m.iron, 0x30342c, -0.24, 1.05, 0.06, 0.397, 0.296, 0.035, 0.017);
      panel(m.ceramic, 0xf1dfad, -0.082, 0.877, 0.062, 0.042, 0.019, 0.013);
      panel(m.ceramic, enamel, -0.31, 0.795, 0.244, 0.49, 0.04, 0.172).rotation.y = -0.12;
      // Folded monitor lead with a disconnected plug on the desk.
      const cord = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.4, 0.9, -0.31),
            new THREE.Vector3(-0.59, 0.795, -0.32),
            new THREE.Vector3(-0.72, 0.79, -0.06),
            new THREE.Vector3(-0.59, 0.79, 0.18),
          ]),
          12,
          0.012,
          5,
        ),
        m.iron,
      );
      cord.userData.tint = 0x332629;
      root.add(cord);
      panel(m.iron, dark, -0.581, 0.796, 0.202, 0.055, 0.038, 0.075).rotation.y = 0.38;
      for (let row = 0; row < 4; row++)
        panel(m.iron, dark, -0.31, 0.818, 0.19 + row * 0.033, 0.44, 0.012, 0.023).rotation.y =
          -0.12;
    }
    for (let j = 0; j < 4; j++)
      panel(
        m.ceramic,
        j ? 0xfdeabd : 0xb57942,
        0.39,
        0.779 + j * 0.009,
        0.07,
        0.24,
        0.009,
        0.316,
      ).rotation.y = 0.34 - j * 0.16;
    const chair = officeModel(m, variant, "chair", panels);
    chair.position.set(-0.24, 0, 0.62);
    chair.rotation.y = Math.PI + (variant % 2 ? 0.39 : -0.08);
    root.add(chair);
  }
  if (kind === "chair") {
    const vinyl = variant % 2 ? 0x7c4935 : 0x596754;
    panel(m.cloth, vinyl, 0, 0.451, 0, 0.49, 0.098, 0.43, 0.043);
    panel(m.cloth, vinyl, 0, 0.777, -0.216, 0.46, 0.313, 0.088, 0.041).rotation.x = -0.13;
    for (const side of [-1, 1]) {
      // A bound vinyl edge and brass buttons, mounted on the same curve as the back.
      panel(m.cloth, 0xd3aa6c, 0, 0.451, side * 0.213, 0.443, 0.009, 0.012, 0.004);
      panel(m.cloth, 0xd3aa6c, side * 0.243, 0.451, 0, 0.012, 0.009, 0.392, 0.004);
      for (const y of [0.72, 0.837])
        panel(
          m.iron,
          0xc9b580,
          side * 0.115,
          y,
          -0.173 - (y - 0.777) * 0.13,
          0.028,
          0.028,
          0.015,
          0.007,
        );
      const x = side * 0.184;
      panel(m.iron, dark, x, 0.025, 0, 0.045, 0.05, 0.48);
      panel(m.iron, 0x928e7c, x, 0.223, 0.19, 0.036, 0.445, 0.04);
      panel(m.iron, dark, x, 0.406, 0, 0.042, 0.047, 0.45);
      panel(m.iron, 0x928e7c, x, 0.611, -0.23, 0.04, 0.425, 0.041).rotation.x = -0.13;
    }
  }
  return root;
}
