import * as THREE from "three";
import { FireJoinery, footOffset } from "./FireJoinery";
import type { DungeonMaterials } from "./MaterialLibrary";
import { salvageMaterial, salvagePart, type Piece } from "./AbandonedPlaces";
import { SceneGeometry } from "./SceneGeometry";
import { stairElevation } from "../player/GateWalk";
import type { BiomeId } from "../systems/BiomeIdentity";

// Batch in local gate coordinates. SceneGeometry keeps the Weathered
// atlas UVs, contact shading and inverse-transpose normals of each piece.
export function furnishings(id: BiomeId, materials: DungeonMaterials) {
  if (!["molten", "grim", "ancient", "ash", "iron", "sunken", "fungal"].includes(id)) return [];
  const iron = new FireJoinery(),
    wood = new FireJoinery();
  const embers = new SceneGeometry();
  const frame = new THREE.Matrix4();
  const wet = id === "sunken";
  const batch = new SceneGeometry();
  const pose = new THREE.Object3D();
  for (const side of [-1, 1]) {
    for (const depth of [1.48, 3.73, 6.14, 8.45, 10.68]) {
      if (
        (depth === 3.73 && side > 0) ||
        (depth === 6.14 && side < 0) ||
        (depth === 10.68 && side > 0)
      )
        continue;
      const d = depth + side * 0.21;
      const variation = Math.sin(2.3 * d);
      function add(
        piece: Piece,
        x: number,
        y: number,
        width: number,
        height: number,
        length: number,
        tint: number,
        turn = 0,
        wall = false,
      ) {
        pose.rotation.set(0, turn, wall ? (side * Math.PI) / 2 : 0, "ZXY");
        pose.position.set(side * x, stairElevation(d) + y, -d);
        pose.scale.set(width, height, length);
        pose.updateMatrix();
        batch.append(salvagePart(piece), pose.matrix, tint);
      }
      const floor = stairElevation(d);
      frame.makeTranslation(side * 0.97, floor, -d);
      if (wet || id === "ash") {
        wood.beam(frame, 0, -0.18, 0, 3.73, 0, 0.29, wet ? 0xf4f4e2 : 0xbda285);
        if (!wet) {
          wood.beam(frame, 0, 3.39, -side * 0.72, 2.54, 0, 0.19, 0x926d51, true);
          add("rocks", 0.94, -0.04, 0.98, 0.71, 1.53, 0x726561, d);
          embers.append(
            salvagePart("shards"),
            new THREE.Matrix4()
              .makeScale(0.62, 0.37, 0.9)
              .setPosition(side * 0.8, floor + 0.04, -d),
            0xef4a0e,
          );
          continue;
        }
        for (const h of [0.39, 1.37, 2.72]) {
          const collar = new THREE.BoxGeometry(0.32, 0.092, 0.28);
          iron.append(
            collar,
            frame
              .clone()
              .multiply(new THREE.Matrix4().makeTranslation(0, h, 0))
              .multiply(footOffset(collar)),
            0x74685f,
          );
          collar.dispose();
          for (const sign of [-1, 1])
            iron.beam(
              frame,
              sign * 0.087,
              h + 0.028,
              sign * 0.087,
              h + 0.063,
              0.142,
              0.037,
              0xffda8e,
            );
        }
        if (depth === 6.14 || (side < 0 && (depth === 1.48 || depth === 8.45)))
          sluice(
            wood,
            iron,
            frame.makeRotationY(-side * 0.61).setPosition(side * 0.77, floor + 0.77, -d + 0.33),
          );
      } else if (id === "molten" || id === "iron") {
        // The same rolled collars, chain links and refractory lining as the foundry.
        if (id === "molten" && (depth === 3.73 || depth === 6.14 || (depth === 1.48 && side < 0))) {
          const rim = 1.12 + variation * 0.19;
          frame.makeScale(0.54, 0.78, 0.54).setPosition(side * 0.83, floor + rim, -d);
          iron.crucible(frame, 0, (3.72 - rim) / 0.78);
          for (let j = 0; j < 2; j++) {
            pose.rotation.set(0.08 * j, d + j * 2, 0.12 * j);
            pose.scale.set(0.6 - j * 0.12, 0.24 - j * 0.09, 0.6 - j * 0.12);
            pose.position.set(
              side * 0.83 + 0.034 * Math.sin(d + j),
              floor + rim - 0.057 + j * 0.057,
              -d,
            );
            pose.updateMatrix();
            (j === 1 ? embers : batch).append(
              salvagePart("rocks"),
              pose.matrix,
              j === 1 ? 0xff5812 : 0x985231,
            );
          }
        } else {
          frame
            .makeRotationZ(-Math.PI / 2)
            .setPosition(side * 0.95, floor + 1.42 + 0.39 * variation, -d);
          iron.pipe(frame, 2.38, 0, 0, 0.211);
          iron.pipe(frame, 2.38, -side * 0.113, -0.31, 0.088);
        }
      } else if (id === "fungal") {
        add("roots", 1.19, 1.2 + 0.79 * variation, 1.69, 0.71, 1.3, 0xab6585, d, true);
        add("rocks", 1.05, -0.08, 0.86, 0.6 + 0.19 * variation, 1.38, 0x9b7896, d);
      } else if (id === "grim" || id === "ancient") {
        const altar = variation > -0.2;
        const h = (altar ? 1.06 : 0.66) + 0.27 * variation;
        add(
          altar ? "altar" : "column",
          1,
          -0.08,
          altar ? 0.61 : 0.83,
          (h + 0.08) / (altar ? 1.31 : 1.1),
          0.84,
          0xb9a7a1,
          -side * 1.5,
        );
        add("lintel", 1, h - 0.13, 0.88, 0.36, 0.67, 0xbaa18a);
        add("candles", 0.885, h + 0.02, 1.12, 1.12 + 0.22 * variation, 1.16, 0xffedb7, variation);
        if (altar) add("bones", 0.94, 0.015, 0.69, 0.85, 0.96, 0xd9c49a, d);
      }
    }
  }
  const groups: {
    geometry: THREE.BufferGeometry;
    source: THREE.MeshStandardMaterial;
    gain: number;
    hot: boolean;
  }[] = [];
  function finish(
    parts: SceneGeometry,
    source: THREE.MeshStandardMaterial,
    gain: number,
    hot = false,
  ) {
    const pages = parts.build(source, "Passage furnishings");
    let page = pages.next();
    while (!page.done) page = pages.next();
    if (!page.value) return;
    const geometry = page.value.mesh.geometry;
    // Retain the joinery unwrap, but use coarser grain at arm's length.
    if (source !== salvageMaterial) {
      const uv = geometry.getAttribute("uv");
      const color = geometry.getAttribute("color");
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i),
          v = uv.getY(i);
        if (parts === iron && !wet) {
          // FireJoinery.pipe centres V on the hot seam. Soot collects at the lips.
          const soot = THREE.MathUtils.smoothstep(Math.abs(v), 0.11, 0.21);
          color.setXYZ(
            i,
            color.getX(i) * (0.22 + 0.55 * soot),
            color.getY(i) * (0.18 + 0.78 * soot),
            color.getZ(i) * (0.12 + soot),
          );
        }
        uv.setXY(i, u * 0.32, v * 0.29);
      }
    }
    groups.push({ geometry, source, gain, hot });
  }
  finish(batch, salvageMaterial, 1);
  finish(wood, materials.wood, 1.64);
  finish(iron, materials.iron, 0.92);
  if (iron.hot) finish(iron.hot, materials.iron, 6.7, true);
  finish(embers, salvageMaterial, 4.6, true);
  return groups;
}

function sluice(wood: FireJoinery, iron: FireJoinery, frame: THREE.Matrix4) {
  // Centre the joinery on the axle, keeping the original UVs around the rim.
  function rim(batch: SceneGeometry, g: THREE.BufferGeometry, z: number, tint: number) {
    batch.append(
      g,
      frame
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation(0, 0, z))
        .multiply(footOffset(g)),
      tint,
    );
    g.dispose();
  }
  rim(wood, new THREE.TorusGeometry(0.56, 0.064, 8, 40), 0, 0xe0c797);
  rim(iron, new THREE.TorusGeometry(0.611, 0.036, 6, 40), 0.015, 0x917f70);
  rim(iron, new THREE.CylinderGeometry(0.124, 0.123, 0.33, 14).rotateX(Math.PI / 2), 0, 0xa98d76);
  rim(
    iron,
    new THREE.CylinderGeometry(0.064, 0.072, 0.063, 8).rotateX(Math.PI / 2),
    0.182,
    0xffc270,
  );
  for (let j = 0; j < 5; j++) {
    const a = (j * Math.PI) / 5,
      x = 0.56 * Math.cos(a),
      y = 0.56 * Math.sin(a);
    wood.beam(frame, -x, -y, x, y, 0, 0.092, 0xe5d2b4);
    for (const sign of [-1, 1])
      iron.beam(
        frame,
        x * sign * 0.9,
        y * sign * 0.9,
        x * sign * 1.06,
        y * sign * 1.06,
        0.064,
        0.061,
        0xdda788,
      );
  }
}

// Two narrow, uneven channels follow the stair fall. Only the wave normals move.
export function runoff() {
  const g = new THREE.PlaneGeometry(1, 1, 3, 96);
  const p = g.getAttribute("position"),
    uv = g.getAttribute("uv");
  const color = new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const d = Math.floor(i / 4) * 0.125 + 0.52;
    const side = i % 4 < 2 ? -1 : 1;
    const bank = i % 4 === 1 || i % 4 === 2;
    const x =
      side * (bank ? 0.74 + 0.07 * Math.sin(d * 4.2 + side) + 0.05 * Math.sin(d * 13) : 1.19);
    p.setXYZ(i, x, stairElevation(d) + 0.047, -d);
    uv.setXY(i, x * 0.54, d * 0.52);
    const value = bank ? 1 : 0.32;
    color.setXYZ(i, value, value, value);
  }
  const index: number[] = [];
  for (let i = 0; i < p.count - 4; i += 2) index.push(i, i + 1, i + 4, i + 4, i + 1, i + 5);
  g.setIndex(index);
  g.setAttribute("color", color);
  g.computeVertexNormals();
  return g;
}
