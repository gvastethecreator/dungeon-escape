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
salvageMaterial.color.setRGB(0.6, 0.74, 0.86);
salvageMaterial.normalScale.setScalar(0.82);

export type Piece =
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
type SalvageMood = Exclude<DungeonMoodId, "backrooms">;
const entries: Record<SalvageMood, Arrangement> = {
  inferno: ["altar", "bones", "roots", "candles"],
  ancient: ["bed", "hearth", "bag", "bowl"],
  ash: ["lintel", "hearth", "column", "boot"],
  molten: ["altar", "hearth", "rocks", "bowl"],
  fungal: ["roots", "bones", "rocks", "bowl"],
  iron: ["ladder", "candles", "bag", "boot"],
  frost: ["watch", "bag", "rocks", "boot"],
  grim: ["altar", "candles", "bones", "shards"],
  sunken: ["planks", "roots", "bag", "shards"],
  verdant: ["altar", "roots", "candles", "bowl"],
  obsidian: ["altar", "candles", "bones", "shards"],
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
  archive: [
    ["sacks", "planks", "shards", "bag"],
    ["planks", "sacks", "boot", "spoon"],
    ["bag", "planks", "sacks", "bowl"],
  ],
  workbench: [
    ["planks", "bag", "bowl", "spoon"],
    ["sacks", "shards", "bag", "boot"],
    ["planks", "candles", "rocks", "spoon"],
  ],
  vigil: [
    ["watch", "bones", "candles", "boot"],
    ["watch", "rocks", "bag", "shards"],
    ["watch", "bones", "roots", "bowl"],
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
  mood: SalvageMood,
  variant: number,
  anchor: THREE.Matrix4,
  rng: SeededRandom,
  againstWall: boolean,
) {
  const { kind } = place;
  const entry = kind === "arrival" || kind === "camp";
  const [primary, second, third, small] = entry ? entries[mood] : rooms[kind][variant % 3]!;
  const overgrown = mood === "fungal" || mood === "verdant";
  const salvage: Record<SalvageMood, Piece> = {
    inferno: "bones",
    ancient: "shards",
    iron: entry ? "shards" : "planks",
    fungal: "roots",
    sunken: "roots",
    molten: "shards",
    ash: "planks",
    frost: "rocks",
    grim: "shards",
    verdant: "roots",
    obsidian: entry ? "rocks" : "shards",
  };
  const cover = salvage[mood];
  const main: Piece = primary === "column" ? (kind === "workshop" ? "ladder" : "lintel") : primary;
  const companions: Piece[] = ["rocks", "sacks", "bag", "planks", "bones", "roots", "shards"];
  const contacts: { x: number; z: number; w: number; d: number; yaw: number }[] = [];
  const wicks: THREE.Vector3[] = [],
    bounds: THREE.Box3[] = [];
  const sign = variant % 2 ? -1 : 1;
  const pose = new THREE.Object3D(),
    matrix = new THREE.Matrix4();
  function put(name: Piece, x: number, z: number, size: number, yaw: number, y = 0) {
    if (name === "column" && !(entry && mood === "ash")) name = "rocks";
    if (name === "ladder" && !againstWall) name = "planks";
    const g = salvagePart(name);
    pose.position.set(sign * x, y, z);
    pose.scale.setScalar(size);
    // Only a shattered drum remains beside the Ash hearth, low enough to step over.
    if (mood === "ash" && name === "column") pose.scale.y = 0.35;
    pose.rotation.y = sign * (yaw + (rng.next() - 0.5) * 0.18);
    // Correct the slant of the scanned bedding and lean the rungs into the wall.
    if (name === "bed") {
      pose.rotation.order = "YXZ";
      pose.rotation.x = -0.29;
      pose.rotation.y += 0.17;
    } else if (name === "ladder") {
      pose.rotation.order = "YXZ";
      pose.rotation.x = 0.42 + rng.next() * 0.1;
      pose.rotation.y = 0.31;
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
      const back = name === "ladder" ? -(entry ? 1.54 : 0.98) - sloped.min.z : 0;
      pose.position.y += lift;
      pose.position.z += back;
      sloped.translate(v.set(0, lift, back));
    }
    pose.updateMatrix();
    matrix.multiplyMatrices(anchor, pose.matrix);
    const tint =
      mood === "frost"
        ? 0xc9e7ff
        : overgrown
          ? mood === "fungal" && name !== "roots"
            ? 0xffe7dc
            : 0xb3dc8e
          : mood === "iron"
            ? 0xe5ab81
            : mood === "ash" || mood === "molten"
              ? 0xb6a29b
              : mood === "sunken"
                ? 0x90cabe
                : mood === "obsidian"
                  ? 0xb697d9
                  : mood === "inferno"
                    ? 0xb47f77
                    : 0xffffff;
    const charred = mood === "ash" && (name === "planks" || name === "ladder" || name === "sacks");
    batch.append(g, matrix, charred ? (name === "sacks" ? 0x928276 : 0x746963) : tint);
    if (y === 0) {
      const foot = box.getCenter(new THREE.Vector3()).applyMatrix4(matrix);
      if (name === "ladder") {
        foot.x += 0.38 * size * Math.sin(place.yaw);
        foot.z += 0.38 * size * Math.cos(place.yaw);
      }
      contacts.push({
        x: foot.x,
        z: foot.z,
        w: box.max.x * size * 2.8,
        d: name === "ladder" ? 0.84 : box.max.z * size * 2.8,
        yaw: pose.rotation.y + place.yaw,
      });
    }
    if (sloped) {
      if (sloped.max.y - sloped.min.y > 0.43) bounds.push(sloped.applyMatrix4(anchor));
    } else if (box.max.y * pose.scale.y > 0.43) bounds.push(box.clone().applyMatrix4(matrix));
    if (name === "candles") {
      for (const tip of wickTips) wicks.push(tip.clone().applyMatrix4(pose.matrix));
    }
    return box.max.y * pose.scale.y + y;
  }
  // The back of the largest piece sits inside the masonry. Keep low
  // companions to one side or on the shelf instead of forming a row.
  const wide = main === "bed" || main === "lintel";
  const x = wide ? 0 : rng.next() * 0.28 - 0.14;
  const z =
    kind === "camp"
      ? mood === "molten"
        ? -0.9
        : -0.78
      : kind === "arrival"
        ? -0.57
        : main === "watch"
          ? -0.31
          : wide
            ? -0.43
            : -0.39;
  // The Grim arrival faces the spawn lane. Keep the plinth and its wax
  // against the wall even at the widest rotation.
  const shrine = mood === "grim" && kind === "arrival";
  const depth = shrine ? -1.12 : z;
  const h = put(
    main,
    x,
    depth,
    shrine ? 0.6 : main === "watch" ? 0.94 : wide ? 1 : 0.95,
    wide ? Math.PI / 2 : rng.next() * 0.66 - 0.33,
  );
  if (second === "candles" && main === "altar") put(second, x, depth, 0.81, 0, h - 0.04);
  else if (second === "hearth") put(second, 0, 0, 1, 0.35);
  else
    put(
      second,
      0.61 + rng.next() * 0.15,
      rng.next() * 0.35 - 0.06,
      0.74 + rng.next() * 0.11,
      -0.52,
    );
  const side = entry
    ? third
    : variant < 3
      ? third
      : companions[Math.floor(variant / 3) % companions.length]!;
  put(side, -0.69 - rng.next() * 0.18, wide ? 0.23 : 0.36, 0.62 + rng.next() * 0.19, 0.57);
  put(small, variant % 3 === 0 ? 0.34 : -0.31, 0.72 + rng.next() * 0.26, 0.92, rng.next() * 4);
  // A single dense foot rather than an isolated trail across the lane.
  const rubble = entry
    ? cover
    : companions[(variant + Math.floor(variant / 3)) % companions.length]!;
  put(
    overgrown ? "roots" : rubble,
    -0.48,
    entry ? 0.65 : 0.12,
    0.48 + rng.next() * 0.18,
    rng.next() * 5,
  );
  put(cover, 0.54, entry ? 0.61 : 0.48, 0.5 + rng.next() * 0.2, rng.next() * 4);
  if (overgrown) put("roots", 0.1, 0.03, 0.87, 2.1);
  return { bounds, wicks, contacts };
}

// Local peaks of the wax stubs in the final, simplified model.
export const wickTips = [
  new THREE.Vector3(0.02, 0.45, -0.052),
  new THREE.Vector3(-0.088, 0.361, -0.011),
  new THREE.Vector3(0.11, 0.327, -0.007),
  new THREE.Vector3(-0.034, 0.295, 0.061),
];
