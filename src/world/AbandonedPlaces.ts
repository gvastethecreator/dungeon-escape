import * as THREE from "three";
import type { SeededRandom } from "../core/random";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { loadModel } from "./LoadModel";
import type { SceneGeometry } from "./SceneGeometry";
import type { ScenePlace } from "./ScenePlaces";

const { scene } = await loadModel("/assets/models/abandoned.glb");
export const salvageMaterial = (
  scene.getObjectByName("watch") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
).material;
salvageMaterial.vertexColors = true;
salvageMaterial.userData.sharedDungeonMaterial = true;
salvageMaterial.userData.roomFinish = true;
salvageMaterial.color.setRGB(0.6, 0.74, 0.86);
salvageMaterial.normalScale.setScalar(0.82);

type Piece =
  | "watch"
  | "bed"
  | "bag"
  | "sacks"
  | "boot"
  | "bowl"
  | "shards"
  | "spoon"
  | "chip"
  | "rocks"
  | "column"
  | "lintel"
  | "planks"
  | "ladder"
  | "bones"
  | "roots"
  | "altar"
  | "hearth"
  | "candles";
export function salvagePart(name: Piece): THREE.BufferGeometry {
  const mesh = scene.getObjectByName(name);
  if (!(mesh instanceof THREE.Mesh)) throw new Error("Missing furnishing " + name);
  return mesh.geometry;
}

type Arrangement = readonly [Piece, Piece, Piece, Piece];
const entries: Record<DungeonMoodId, Arrangement> = {
  ancient: ["bed", "hearth", "bag", "bowl"],
  ash: ["lintel", "hearth", "sacks", "boot"],
  molten: ["rocks", "hearth", "column", "shards"],
  fungal: ["roots", "bones", "rocks", "bowl"],
  iron: ["ladder", "candles", "sacks", "boot"],
  frost: ["watch", "bag", "rocks", "boot"],
  grim: ["bones", "candles", "lintel", "shards"],
  sunken: ["planks", "roots", "bag", "shards"],
  verdant: ["column", "roots", "candles", "bowl"],
  backrooms: ["sacks", "planks", "bag", "spoon"],
  obsidian: ["altar", "candles", "bones", "spoon"],
};
const rooms: Record<Exclude<ScenePlace["kind"], "camp" | "arrival">, readonly Arrangement[]> = {
  remains: [
    ["watch", "bag", "boot", "bowl"],
    ["watch", "rocks", "bones", "spoon"],
    ["watch", "candles", "shards", "boot"],
  ],
  cell: [
    ["bed", "bowl", "boot", "spoon"],
    ["planks", "sacks", "shards", "spoon"],
    ["rocks", "bag", "bowl", "spoon"],
  ],
  altar: [
    ["altar", "candles", "bones", "bowl"],
    ["altar", "candles", "rocks", "shards"],
    ["altar", "candles", "roots", "spoon"],
  ],
  table: [
    ["lintel", "candles", "bowl", "boot"],
    ["planks", "candles", "bag", "bowl"],
    ["column", "candles", "bowl", "shards"],
  ],
  store: [
    ["sacks", "bag", "planks", "boot"],
    ["ladder", "sacks", "bowl", "bag"],
    ["planks", "sacks", "shards", "bag"],
  ],
  barricade: [
    ["planks", "rocks", "sacks", "boot"],
    ["lintel", "planks", "bag", "shards"],
    ["column", "rocks", "planks", "bones"],
  ],
  workshop: [
    ["ladder", "planks", "bag", "boot"],
    ["planks", "bag", "sacks", "shards"],
    ["column", "ladder", "rocks", "spoon"],
  ],
  nest: [
    ["roots", "bones", "bag", "shards"],
    ["bones", "roots", "rocks", "boot"],
    ["rocks", "roots", "bones", "bowl"],
  ],
};

export function abandonedPlace(
  batch: SceneGeometry,
  place: ScenePlace,
  mood: DungeonMoodId,
  variant: number,
  anchor: THREE.Matrix4,
  rng: SeededRandom,
) {
  const { kind } = place;
  const [main, second, third, small] =
    kind === "arrival" || kind === "camp" ? entries[mood] : rooms[kind][variant]!;
  const wicks: THREE.Vector3[] = [],
    bounds: THREE.Box3[] = [];
  const sign = variant === 1 ? -1 : 1;
  const pose = new THREE.Object3D(),
    matrix = new THREE.Matrix4();
  function put(name: Piece, x: number, z: number, size: number, yaw: number, y = 0) {
    const g = salvagePart(name);
    pose.position.set(sign * x, y, z);
    pose.scale.setScalar(size);
    pose.rotation.y = sign * (yaw + (rng.next() - 0.5) * 0.18);
    // Correct the slant of the scanned bedding and lean the rungs into the wall.
    if (name === "bed") {
      pose.rotation.order = "YXZ";
      pose.rotation.x = -0.29;
      pose.rotation.y += 0.17;
    } else if (name === "ladder") {
      pose.rotation.order = "YXZ";
      pose.rotation.x = 0.57;
      pose.rotation.y += 0.31;
    } else pose.rotation.x = 0;
    pose.updateMatrix();
    const box = g.boundingBox!;
    let sloped: THREE.Box3 | undefined;

    if (name === "bed" || name === "ladder") {
      const p = g.getAttribute("position"),
        v = new THREE.Vector3();
      // The source ladder lies diagonally in its bounding box. Transforming
      // the box would leave a solid wedge of air in front of the rungs.
      sloped = new THREE.Box3();
      for (let i = 0; i < p.count; i++)
        sloped.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(pose.matrix));
      const lift = y - sloped.min.y;
      pose.position.y += lift;
      sloped.translate(v.set(0, lift, 0));
    }
    pose.updateMatrix();
    matrix.multiplyMatrices(anchor, pose.matrix);
    batch.append(g, matrix, mood === "frost" ? 0xb6d6ed : mood === "fungal" ? 0xd3e2c0 : 0xffffff);
    if (sloped) {
      if (sloped.max.y - sloped.min.y > 0.43) bounds.push(sloped.applyMatrix4(anchor));
    } else if (box.max.y * size > 0.43) bounds.push(box.clone().applyMatrix4(matrix));
    if (name === "candles") {
      for (const tip of wickTips) wicks.push(tip.clone().applyMatrix4(pose.matrix));
    }
    return box.max.y * size + y;
  }
  // The back of the largest piece sits inside the masonry. Keep low
  // companions to one side or on the shelf instead of forming a row.
  const wide = main === "bed" || main === "lintel";
  const x = wide ? 0 : variant === 2 ? 0.17 : -0.17;
  const z =
    kind === "camp"
      ? -0.78
      : kind === "arrival"
        ? -0.57
        : main === "watch"
          ? -0.31
          : wide
            ? -0.43
            : -0.39;
  const h = put(
    main,
    x,
    z,
    main === "watch" ? 0.94 : wide ? 1 : 0.95,
    wide ? Math.PI / 2 : variant === 2 ? -0.22 : 0.12,
  );
  if (second === "candles" && main === "altar") put(second, x, z, 0.81, 0, h - 0.04);
  else if (second === "hearth") put(second, 0, 0, 1, 0.35);
  else put(second, variant === 2 ? -0.7 : 0.66, variant === 0 ? 0.22 : -0.06, 0.78, -0.49);
  put(third, variant === 2 ? 0.81 : -0.75, wide ? 0.23 : 0.45, 0.69, 0.57);
  put(small, variant === 0 ? 0.34 : -0.31, variant === 2 ? 1.04 : 0.84, 0.95, -0.52);
  return { bounds, wicks };
}

// Local peaks of the wax stubs in the final, simplified model.
const wickTips = [
  new THREE.Vector3(0.02, 0.45, -0.052),
  new THREE.Vector3(-0.088, 0.361, -0.011),
  new THREE.Vector3(0.11, 0.327, -0.007),
  new THREE.Vector3(-0.034, 0.295, 0.061),
];
