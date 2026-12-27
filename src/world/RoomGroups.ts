import * as THREE from "three";

import { officeModel, officePiece, type OfficePiece } from "./OfficeFittings";
import { SceneGeometry } from "./SceneGeometry";
import type { DungeonMaterials } from "./MaterialLibrary";
import type { DungeonMoodId } from "../systems/DungeonMood";
import type { ScenePlace } from "./ScenePlaces";
import { ancientFurniture } from "./AncientScenery";
import { salvagePart, salvageMaterial, type Piece } from "./AbandonedPlaces";

// The floor batch and individual map sockets share these arrangements.
// Centre each tilted scan on its actual footprint, not the rotated AABB.
export function reclaimed(kind: string, grim = false) {
  const group = new THREE.Group();
  function set(
    mesh: THREE.Mesh,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
  ) {
    const g = mesh.geometry;
    g.rotateX(rx);
    g.rotateY(ry);
    g.computeBoundingBox();
    const box = g.boundingBox!,
      size = box.getSize(new THREE.Vector3()),
      c = box.getCenter(new THREE.Vector3());
    g.translate(-c.x, -box.min.y, -c.z);
    g.scale(w / size.x, h / size.y, d / size.z);
    g.translate(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const salvage = (name: Piece) => new THREE.Mesh(salvagePart(name).clone(), salvageMaterial);
  switch (kind) {
    case "obsidian-pillar":
      set(salvage("lintel"), 0, 0, 0, 1.02, 0.38, 1.02);
      set(salvage("column"), 0, 0.24, 0, 0.79, 2.28, 0.79);
      set(salvage("lintel"), 0, 2.26, 0, 0.97, 0.4, 0.97, 0, Math.PI / 2);
      break;
    case "pillar":
      set(salvage("lintel"), 0, 0, 0, 1.02, 0.38, 1.02);
      set(salvage("column"), 0, 0.28, 0, 0.74, 1.37, 0.74);
      set(salvage("column"), 0, 1.29, 0, 0.72, 1.22, 0.72, Math.PI, 0.64);
      set(salvage("lintel"), 0, 2.37, 0, 1.02, 0.36, 1.02, 0, Math.PI / 2);
      break;
    case "bench":
      set(salvage("lintel"), 0, 0, 0, 1.76, 0.6, 0.65, 0, Math.PI / 2);
      set(salvage("bag"), -0.51, 0.45, 0, 0.5, 0.32, 0.45);
      break;
    case "crates":
      set(salvage("sacks"), -0.24, 0, -0.04, 1.02, 1.15, 0.95);
      set(salvage("bag"), 0.42, 0, 0.2, 0.68, 0.49, 0.68, 0, 0.34);
      break;
    case "barrels":
      set(salvage("roots"), 0, 0, 0, 1.44, 0.64, 1.17);
      set(salvage("rocks"), -0.12, 0.14, -0.09, 0.98, 0.86, 0.82);
      break;
    case "weapon-rack":
      set(salvage("ladder"), 0, 0, -0.24, 1.18, 1.86, 0.72, 0.46, 0.31);
      set(salvage("planks"), -0.08, 0, 0.24, 1.45, 0.44, 0.72, 0, 0.14);
      break;
    case "chair":
      set(salvage("watch"), 0, 0, 0, 1.53, 1.12, 1.31);
      break;
    case "lectern":
      set(ancientFurniture("ossuary-cabinet").children[0] as THREE.Mesh, 0, 0, 0, 1.07, 1.78, 0.73);
      break;
    case "sarco":
    case "coffin":
      set(
        ancientFurniture("ossuary-cabinet").children[0] as THREE.Mesh,
        0,
        0,
        0,
        1.06,
        0.77,
        1.89,
        -Math.PI / 2,
      );
      // Close both under-modelled ends with weathered boards from the
      // salvage atlas. Their relief picks up the hand light from either side.
      for (const end of [-1, 1])
        set(salvage("planks"), 0, 0.035, end * 0.911, 1.04, 0.675, 0.096, (-end * Math.PI) / 2);
      if (grim) {
        set(salvage("planks"), 0, 0.69, 0, 1.01, 0.16, 1.81, 0, 0.06);
        set(salvage("bones"), -0.1, 0.75, -0.49, 0.62, 0.23, 0.54, 0, -0.47);
      } else set(salvage("bones"), 0, 0.65, 0.16, 0.81, 0.28, 0.73);
      break;
    case "table":
      set(ancientFurniture("bookshelf").children[0] as THREE.Mesh, 0, 0, 0, 1.73, 1.22, 0.64);
      set(salvage("boot"), 0.49, 0, 0.48, 0.29, 0.34, 0.43, 0, -0.45);
      break;
    default:
      return;
  }
  return group;
}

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
const leavings: Record<Exclude<DungeonMoodId, "backrooms">, readonly Piece[]> = {
  ancient: ["sacks", "bones", "shards"],
  iron: ["planks", "sacks", "bag"],
  ash: ["planks", "bones", "boot", "lintel", "rocks", "bag", "planks", "shards"],
  fungal: ["roots", "bones", "shards", "rocks", "bowl", "planks", "bones"],
  frost: ["sacks", "rocks", "boot", "planks", "bag", "shards", "bones"],
  verdant: ["roots", "shards", "planks", "bag", "roots", "rocks", "bowl"],
  sunken: ["planks", "roots", "bowl", "shards", "boot", "bag", "bones", "planks", "spoon"],
  obsidian: ["shards", "rocks", "bones"],
  molten: ["rocks", "bowl", "shards", "lintel", "rocks", "planks", "bowl"],
  grim: ["bones", "planks", "boot"],
};

// Bake existing carpentry into a single spatially culled material batch.
// Cache only within a floor build: the source meshes never go into the scene.
export class RoomGroups extends SceneGeometry {
  private readonly models = new Map<string, THREE.Group>();
  constructor(
    private readonly materials: DungeonMaterials,
    private readonly mood: DungeonMoodId,
    private readonly height: number,
  ) {
    super();
  }
  fixture(
    place: ScenePlace,
    variant: number,
    props: SceneGeometry,
    wallYaw: number | undefined,
    cell: { x: number; z: number },
  ) {
    const { kind, x, z, yaw } = place;
    if (this.mood === "backrooms") {
      return this.furniture(officePiece(kind), variant, x, z, yaw, false);
    } else {
      let key = desks[kind];
      if (this.mood === "iron" && kind === "vigil") key = "crates";
      if (this.mood === "molten" && key === "weapon-rack") key = "bench";
      if (this.mood === "ash" && key === "weapon-rack") key = "crates";
      let source = this.models.get(key);
      if (!source) {
        source = reclaimed(key, this.mood === "grim")!;
        this.models.set(key, source);
      }
      const shelf = key === "table" || key === "lectern";
      const frame = new THREE.Matrix4()
        .makeRotationY(shelf ? (wallYaw ?? yaw) : yaw)
        .setPosition(x, 0.004, z);
      if (shelf && wallYaw !== undefined) {
        const shift = key === "table" ? 0.84 : 0.79;
        frame.setPosition(
          cell.x - Math.sin(wallYaw) * shift,
          0.004,
          cell.z - Math.cos(wallYaw) * shift,
        );
      }
      const bounds = new THREE.Box3();
      const tint =
        this.mood === "fungal" || this.mood === "verdant"
          ? this.mood === "fungal"
            ? 0xfce1ce
            : 0xc7df94
          : this.mood === "sunken"
            ? 0x99e4d4
            : this.mood === "iron"
              ? 0xe0aa83
              : 0xefdecb;
      for (const child of source.children) {
        if (!(child instanceof THREE.Mesh)) continue;
        const g = child.geometry;
        let placement = frame;
        if (shelf && wallYaw === undefined) {
          // Rest on the back, keeping the spine centred in its cell.
          if (child.material === salvageMaterial)
            placement = frame.clone().multiply(new THREE.Matrix4().makeTranslation(0.48, 0, -0.34));
          else {
            const box = g.boundingBox!;
            placement = frame
              .clone()
              .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
              .multiply(new THREE.Matrix4().makeTranslation(0, -box.max.y / 2, -box.min.z));
          }
        }
        bounds.union(g.boundingBox!.clone().applyMatrix4(placement));
        const batch = child.material === salvageMaterial ? props : this;
        const burned = this.mood === "ash" && (key === "crates" || key === "coffin" || shelf);
        batch.append(g, placement, burned ? 0x978377 : tint);
      }
      this.endCell(x, z);
      props.endCell(x, z);
      return bounds;
    }
  }

  // Keep the first file spill and the abandoned seat low. Campaign rooms
  // already get a standing workstation in the adjacent, checked bay.
  officeSite(place: ScenePlace, variant: number) {
    const { kind, x, z, yaw } = place;
    if (kind === "remains") {
      this.overturnedChair(x, z, yaw, variant);
      return [];
    }
    if (kind === "altar" || kind === "table" || kind === "archive") {
      this.furniture("tray", variant, x, z, yaw, false);
      return [];
    }
    return [this.furniture(officePiece(kind), variant, x, z, yaw, false)];
  }

  private furniture(
    key: OfficePiece,
    variant: number,
    x: number,
    z: number,
    yaw: number,
    fallen: boolean,
  ) {
    const id = key + (variant % 3);
    let template = this.models.get(id);
    if (!template) {
      template = officeModel(this.materials, variant % 3, key);
      template.updateMatrixWorld(true);
      this.models.set(id, template);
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
      this.append(g, base, o.userData.tint);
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
      this.append(cable, frame, 0x584c42);
      cable.dispose();
    }
    this.endCell(x, z);
  }
  // The overturned seat rests on its side below the step-over height.
  overturnedChair(x: number, z: number, yaw: number, variant: number) {
    this.furniture("chair", variant, x, z, yaw + variant * 0.67, true);
  }
  remnants(batch: SceneGeometry, x: number, z: number, yaw: number, index: number) {
    if (this.mood === "backrooms") {
      this.furniture("tray", index, x, z, yaw + index * 0.59, false);
      return;
    }
    const parts = leavings[this.mood];
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.008, z);
    for (let j = 0; j < 3; j++) {
      const piece = parts[(index + j) % parts.length]!;
      const g = salvagePart(piece);
      const box = g.boundingBox!,
        span = box.getSize(new THREE.Vector3());
      const s = Math.min(
        (j === 0 ? 0.43 : 0.31) / span.y,
        (j === 0 ? 1.38 : 0.82) / Math.max(span.x, span.z),
        this.mood === "molten" && piece === "bowl" ? 1.54 : Infinity,
        this.mood === "ash" && piece === "boot" ? 1.12 : Infinity,
      );
      const m = new THREE.Matrix4()
        .makeRotationY(index + j * 1.65)
        .scale(new THREE.Vector3(s, s, s))
        .setPosition(j === 0 ? 0 : j === 1 ? -0.49 : 0.56, -box.min.y * s, j === 0 ? -0.15 : 0.38);
      const patina = this.mood === "fungal" && piece === "roots";
      const burnt = this.mood === "ash" && (piece === "planks" || piece === "bag");
      const tint = burnt ? 0x83736c : patina ? 0x93cf87 : 0xf0dbc0;
      batch.append(g, m.premultiply(frame), tint);
    }
    batch.endCell(x, z);
  }
}
