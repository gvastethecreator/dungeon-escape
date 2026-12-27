import * as THREE from "three";
import { createDungeonProp } from "./DungeonPropKit";
import { SceneGeometry } from "./SceneGeometry";
import type { DungeonMaterials } from "./MaterialLibrary";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ScenePlace } from "./ScenePlaces";
import { salvagePart, type Piece } from "./AbandonedPlaces";

type Fixture =
  | "chair"
  | "table"
  | "crates"
  | "bench"
  | "barrels"
  | "coffin"
  | "lectern"
  | "weapon-rack";
const desks: Record<ScenePlace["kind"], Fixture> = {
  altar: "lectern",
  cell: "bench",
  remains: "chair",
  table: "table",
  store: "crates",
  workshop: "weapon-rack",
  nest: "barrels",
  archive: "lectern",
  workbench: "table",
  vigil: "coffin",
  arrival: "chair",
  camp: "bench",
  barricade: "crates",
};
const leavings: Record<DungeonMoodId, readonly Piece[]> = {
  ancient: ["sacks", "bones", "shards"],
  iron: ["planks", "sacks", "bag"],
  ash: ["rocks", "planks", "bones"],
  fungal: ["roots", "bones", "shards"],
  frost: ["sacks", "rocks", "bag"],
  verdant: ["roots", "shards", "planks"],
  backrooms: ["bag", "planks", "sacks"],
  sunken: ["planks", "roots", "bowl"],
  obsidian: ["shards", "rocks", "bones"],
  molten: ["rocks", "shards", "sacks"],
  grim: ["bones", "planks", "boot"],
};

// Bake existing carpentry into a single spatially culled material batch.
// Cache only within a floor build: the source meshes never go into the scene.
export class RoomGroups extends SceneGeometry {
  private readonly models = new Map<Fixture, THREE.Group>();
  constructor(
    private readonly materials: DungeonMaterials,
    private readonly mood: DungeonMoodId,
    private readonly height: number,
  ) {
    super();
  }
  fixture(place: ScenePlace, variant: number) {
    const { kind, x, z, yaw } = place;
    const office = this.mood === "backrooms";
    let key = desks[kind];
    if (office)
      key =
        (
          {
            remains: "chair",
            cell: "bench",
            altar: "table",
            workshop: "table",
            nest: "chair",
            vigil: "bench",
          } as Partial<Record<ScenePlace["kind"], Fixture>>
        )[kind] ?? key;
    else if (this.mood === "iron" && kind === "vigil") key = "barrels";
    return this.furniture(key, variant, x, z, yaw, false);
  }

  private furniture(
    key: Fixture,
    variant: number,
    x: number,
    z: number,
    yaw: number,
    fallen: boolean,
  ) {
    let template = this.models.get(key);
    if (!template) {
      template = createDungeonProp(key, this.materials, variant % 3);
      if (key === "table" && this.mood === "backrooms") {
        const chair = createDungeonProp("chair", this.materials, variant % 3);
        chair.position.set(-0.48, 0, 0.79);
        chair.rotation.y = Math.PI + 0.24;
        template.add(chair);
      }
      template.updateMatrixWorld(true);
      this.models.set(key, template);
    }
    const box = new THREE.Box3().setFromObject(template, true);
    const roll = new THREE.Matrix4().makeRotationZ(fallen ? Math.PI / 2 : 0);
    if (fallen) box.applyMatrix4(roll);
    const size = box.getSize(new THREE.Vector3());
    const scale = fallen
      ? Math.min(0.43 / size.y, 1.28 / size.x)
      : Math.min(1.3, 1.88 / size.x, 1.38 / size.z, 2.12 / size.y);
    const center = box.getCenter(new THREE.Vector3());
    const matrix = new THREE.Matrix4()
      .makeRotationY(yaw)
      .scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(x, 0.005, z)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
    const bounds = box.applyMatrix4(matrix);
    if (fallen) matrix.multiply(roll);
    template.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const base = new THREE.Matrix4().multiplyMatrices(matrix, o.matrixWorld);
      const tint =
        o.material === this.materials.iron
          ? 0x777979
          : this.mood === "backrooms"
            ? 0xe5d6a4
            : 0xf3eeee;
      if (o instanceof THREE.InstancedMesh) {
        const m = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          this.append(g, m.premultiply(base), tint);
        }
      } else this.append(g, base, tint);
    });
    this.endCell(x, z);
    return bounds;
  }
  // A pair of slack service lines or exposed roots joins two ceiling anchors.
  hang(x: number, z: number, yaw: number, seed: number) {
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, this.height + 0.06, z);
    for (let i = 0; i < 2; i++) {
      const drop = 1.22 + 0.47 * Math.sin(seed + i);
      const cable = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-1.31, 0, 0),
          new THREE.Vector3(-0.81, -drop * 0.71, 0.08),
          new THREE.Vector3(0.29, -drop, i * 0.21),
          new THREE.Vector3(1.13, 0, 0.24),
        ]),
        16,
        0.028 + i * 0.012,
        5,
      );
      cable.computeBoundingBox();
      this.append(cable, frame, 0xffffff);
      cable.dispose();
    }
    this.endCell(x, z);
  }
  // The overturned seat rests on its side below the step-over height.
  overturnedChair(x: number, z: number, yaw: number, variant: number) {
    this.furniture("chair", variant, x, z, yaw + variant * 0.67, true);
  }
  remnants(batch: SceneGeometry, x: number, z: number, yaw: number, index: number) {
    const parts = leavings[this.mood];
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.008, z);
    const count = this.mood === "backrooms" ? 1 + (index % 2) : 3;
    for (let j = 0; j < count; j++) {
      const g = salvagePart(parts[(index + j) % parts.length]!);
      const box = g.boundingBox!,
        span = box.getSize(new THREE.Vector3());
      const s = Math.min(
        (j === 0 ? 0.43 : 0.31) / span.y,
        (j === 0 ? 1.38 : 0.82) / Math.max(span.x, span.z),
      );
      const m = new THREE.Matrix4()
        .makeRotationY(index + j * 1.65)
        .scale(new THREE.Vector3(s, s, s))
        .setPosition(j === 0 ? 0 : j === 1 ? -0.49 : 0.56, -box.min.y * s, j === 0 ? -0.15 : 0.38);
      batch.append(g, m.premultiply(frame), this.mood === "fungal" ? 0x93cf87 : 0xf0dbc0);
    }
    batch.endCell(x, z);
  }
}
