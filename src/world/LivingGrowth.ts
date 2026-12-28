import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData, GridCell } from "../dungeon/types";
import { gateApproach } from "./GatePassage";
import { salvagePart } from "./AbandonedPlaces";
import type { SceneGeometry } from "./SceneGeometry";
import type { ScenePlace } from "./ScenePlaces";
import { fernBed } from "./VerdantFerns";
import { trailingIvy } from "./TrailingIvy";
import { RootVault } from "./RootVault";
import { bracket, fruitingBell, mycelium } from "./FungalColony";
import { livingPassages } from "./LivingPassages";
import type { RoomLife } from "./RoomLife";

const { sin, cos } = Math;

// Leave the smaller stubs cold. Read the tallest wick from the scanned wax.
function gateVotives(
  gate: THREE.Matrix4,
  yaw: number,
  props: SceneGeometry,
  site: (place: ScenePlace, object: THREE.Object3D) => void,
) {
  const wax = salvagePart("candles"),
    p = wax.getAttribute("position");
  const tip = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) if (p.getY(i) > tip.y) tip.fromBufferAttribute(p, i);
  for (const side of [-1, 1]) {
    const anchor = new THREE.Object3D();
    anchor.position.set(side * 1.44, side < 0 ? 2.02 : 0.532, 0.575).applyMatrix4(gate);
    anchor.rotation.y = yaw + side * 0.24;
    anchor.scale.setScalar(side < 0 ? 0.75 : 0.64);
    anchor.updateMatrix();
    props.append(wax, anchor.matrix, 0xffefce);
    anchor.userData.wicks = [tip];
    site({ kind: "table", x: anchor.position.x, z: anchor.position.z, yaw }, anchor);
  }
  props.endCell(gate.elements[12], gate.elements[14]);
}

// Cut flutes into the outer bark using the existing longitudinal grain.
// Shape each branch before batching so the cell bounds include its ridges.
class VerdantRoots extends RootVault {
  override append(g: THREE.BufferGeometry, frame: THREE.Matrix4, color: number) {
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv"),
      normal = g.getAttribute("normal");
    const point = new THREE.Vector3(),
      n = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      const ridge = cos(10 * Math.PI * u + 2.4 * sin(6 * v));
      point
        .fromBufferAttribute(p, i)
        .addScaledVector(n.fromBufferAttribute(normal, i), u === 0 || u === 1 ? 0 : 0.021 * ridge);
      p.setXYZ(i, point.x, point.y, point.z);
      uv.setXY(i, 2 * u + 0.18 * sin(v * 4), 1.37 * v);
    }
    g.computeVertexNormals();
    g.computeBoundingBox();
    super.append(g, frame, color);
  }
}

export class LivingGrowth {
  // Keep the pale grain visible where the canopy crosses the unlit ceiling.
  // The textures belong to the floor library, the finish to this batch.
  bark(source: THREE.MeshStandardMaterial) {
    const bark = source.clone();
    bark.userData.sharedDungeonMaterial = false;
    bark.color.multiplyScalar(1.54);
    bark.normalScale.multiplyScalar(1.45);
    bark.emissive.setHex(0xffe5ab);
    bark.emissiveIntensity = 0.69;
    return bark;
  }

  private readonly openings: RoomLife["corners"] = [];

  mount(life: RoomLife) {
    life.corners.push(...this.openings);
    if (this.mood === "fungal") life.fungalCaps = this.mature;
  }

  private skylight(position: THREE.Vector3, yaw: number, power: number) {
    const { x, z } = position;
    this.openings.push({
      site: { x, z, yaw },
      position,
      passage: power,
      overhead: true,
      fracture: false,
      gain: 0,
    });
  }

  crossings(dungeon: DungeonData, tile: number, height: number) {
    livingPassages(dungeon, tile, (x, z, yaw, phase) => {
      const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, height, z);
      const side = phase % 2 ? -1 : 1;
      if (this.mood === "fungal") {
        // Smaller, staggered families along one side. Leave a clear view
        // under the gills and across the opposite wall.
        const drop = 1.41 + 0.24 * sin(phase);
        this.cap(frame, side * 0.63, 0, drop, 0.59, -side * 0.19);
        this.cap(frame, side * 0.28, 0.64, drop * 0.63, 0.34, side * 0.16);
        this.cap(frame, side * 0.72, -0.71, drop * 0.74, 0.27, side * 0.21);
        this.lights.push({
          position: new THREE.Vector3(side * 0.55, -drop - 0.27, 0).applyMatrix4(frame),
          power: 9,
          tint: 0xbde781,
        });
        return;
      }
      this.roots.branch(frame, [
        [-2.5, 0.22, 0.66, 0.27],
        [-1.24, -0.69, 0.35, 0.24],
        [-0.52, -0.56, 0.22, 0.16],
        [0.28, -0.73, -0.22, 0.115],
        [1.27, 0.14, -0.41, 0.078],
      ]);
      this.roots.endCell(x, z);
      for (let i = 0; i < 6; i++) {
        const u = -1.42 + i * 0.17;
        const leaf = new THREE.Matrix4().makeTranslation(u, -0.63, 0.31).premultiply(frame);
        this.ivy(leaf, 0.74 + 0.49 * sin(phase + i * 2.26), 0.41 * cos(i + phase));
      }
      this.skylight(new THREE.Vector3(-0.24, -1.66, side * 0.66).applyMatrix4(frame), yaw, 8);
    });
    // A fruiting cluster marks the opening at a junction even when
    // no torch is held. Do not double up with a lit crossing.
    if (this.mood === "fungal")
      for (const room of dungeon.rooms) {
        if (
          room.role !== "room" ||
          (dungeon.topology?.doorways.filter((d) => d.roomId === room.id).length ?? 0) < 3
        )
          continue;
        const mouth = dungeon.topology?.doorways.find((d) => d.roomId === room.id && d.outDy < 0);
        if (!mouth) continue;
        const p = gridToWorld(dungeon, mouth.cell, tile);
        if (this.lights.some((l) => Math.hypot(p.x - l.position.x, p.z - l.position.z) < 3.2))
          continue;
        const roof = new THREE.Matrix4().makeTranslation(p.x, height, p.z);
        const side = room.id % 2 ? 1 : -1;
        this.cap(roof, side * 0.54, 0.05, 1.72, 0.73, 0.12);
        this.cap(roof, -side * 0.31, 0.18, 1.46, 0.39, -0.21);
        this.cap(roof, -side * 0.15, 0.67, 1.22, 0.26, 0.23);
        // Follow the colony down the jamb to the roots. A doorway cell
        // may be off-centre in the opening, so find the actual stone.
        for (const s of [side, -side]) {
          const { x, y } = mouth.cell;
          let i = 1;
          while (i <= 3 && dungeon.grid[y - 1]?.[x + s * i]) i++;
          if (i > 3 || !dungeon.grid[y]?.[x + s * i]) continue;
          const wx = p.x + tile * s * i,
            wz = p.z - tile / 2;
          if (s !== side) {
            // The second fan grows just inside the passage. Backlight
            // the far edge without filling the corridor with light.
            const bed = new THREE.Matrix4()
              .makeRotationY((-s * Math.PI) / 2)
              .setPosition(wx - s * (tile / 2 + 0.02), 0.87, wz - 1.32);
            this.shelves(bed, 0.42, 3);
            this.lights.push({
              position: new THREE.Vector3(0, 0.28, 0.62).applyMatrix4(bed),
              power: 13,
              tint: 0xa6ce7c,
            });
            continue;
          }
          this.shelves(
            new THREE.Matrix4().makeTranslation(wx - s * 0.54, 0.23, wz + 0.02),
            0.35,
            5,
          );
          this.lights.push({
            position: new THREE.Vector3(wx - s * 0.55, 0.65, wz + 0.56),
            power: 14,
            tint: 0xb3d979,
          });
        }
        this.lights.push({
          position: new THREE.Vector3(p.x + side * 0.41, height - 2.06, p.z + 0.31),
          power: 18,
          tint: 0xbad86f,
        });
      }
  }

  readonly roots = new VerdantRoots();
  readonly lights: { position: THREE.Vector3; tint: number; power: number }[] = [];
  private readonly poses: THREE.Matrix4[] = [];
  private readonly caps: THREE.Matrix4[] = [];
  private readonly mature: THREE.Matrix4[] = [];
  private readonly cords: THREE.Matrix4[] = [];
  private readonly web: { bed: THREE.InstancedMesh; poses: THREE.Matrix4[] }[] = [];
  private pendant?: THREE.InstancedMesh;

  private readonly beds: THREE.Matrix4[] = [];
  private ferns?: THREE.InstancedMesh;

  fern(x: number, z: number, yaw: number, seed: number, corridor: boolean) {
    if (corridor && seed % 3) return;
    const face = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const size = corridor ? 0.48 : 1.12 + 0.21 * cos(seed * 1.8);
    if (!corridor && seed % 4 !== 0) {
      const sprout = new THREE.Matrix4()
        .makeTranslation(0.54 * sin(seed), 3.48, 0.04)
        .premultiply(face);
      this.ivy(sprout, 1.36, 0.24 * cos(seed));
      this.ivy(sprout, 0.72, -0.23);
    }
    for (const side of [-1, 1]) {
      const s = side < 0 ? size : size * 0.82;
      const bed = new THREE.Matrix4()
        .makeRotationY(seed * 3.1 + side)
        .scale(new THREE.Vector3(s, s, s))
        .setPosition(0.21 * sin(seed) + side * 0.58, 0.004, 0.42 * s)
        .premultiply(face);
      this.beds.push(bed);
    }
  }

  colony(
    x: number,
    z: number,
    yaw: number,
    seed: number,
    clear: boolean,
    ceiling: number,
    entranceCorner: boolean,
  ) {
    const bed = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const skew = 0.92 + 0.07 * sin(seed);
    // Lean the upper forks along the wall, never out into the aisle.
    const lean = 0.071 * sin(seed * 3.2);
    bed.multiply(new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0));
    bed.scale(new THREE.Vector3(skew, 1, 0.84 + 0.16 * cos(seed)));
    this.cords.push(bed);
    // A young fan above the web lights the forks below it while the
    // player is still looking for a torch. Keep the floor socket free.
    if (entranceCorner) {
      const crown = new THREE.Matrix4().makeTranslation(0.24, 2.28, 0.011).premultiply(bed);
      this.shelves(crown, 0.54, 4);
      this.shelves(
        new THREE.Matrix4().makeTranslation(-0.53, 0.163, 0.026).premultiply(bed),
        0.256,
        4,
      );
      this.lights.push({
        position: new THREE.Vector3(-0.41, 0.39, 0.52).applyMatrix4(bed),
        power: 5,
        tint: 0xbfdc6c,
      });
      this.lights.push({
        position: new THREE.Vector3(0.22, 2.03, 0.49).applyMatrix4(bed),
        power: 13,
        tint: 0xd2df76,
      });
    }
    if (!clear) return;
    // Follow the fork where the trunk emerges from the masonry.
    const shoot = new THREE.Matrix4().makeTranslation(0.44, 1.38, 0.041).premultiply(bed);
    if (cos(seed * 3.96) > 0.06) this.shelves(shoot, 0.19 + 0.068 * sin(seed), 3);
    const side = cos(seed * 1.13) > 0 ? 1 : -1;
    if (ceiling && cos(seed * 3.73) > 0.63) {
      const roof = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, ceiling, z);
      const drop = Math.min(1.84, ceiling - 2.48);
      this.cap(roof, side * 0.31, 0.55, drop, 0.54, side * 0.14);
      this.cap(roof, -side * 0.38, 0.72, drop * 0.76, 0.32, -side * 0.12);
      this.cap(roof, -side * 0.18, 0.41, drop * 0.9, 0.19, 0.06);
    }
    if (sin(seed * 2.17) < 0) return;
    // The same cord feeds a heavy lower fan, then smaller brackets
    // climbing the seam. Leave stretches of bare wall between colonies.
    const at = (u: number, y: number) =>
      new THREE.Matrix4().makeTranslation(side * u, y, 0.019).premultiply(bed);
    this.shelves(at(0.42, 0.093), 0.29, 3);
    this.shelves(at(0.23, 0.34 + 0.14 * cos(seed)), 0.18, 2);
    this.shelves(at(-0.18, 1.02 + 0.39 * sin(seed)), 0.15, 2);
    if (cos(seed * 3) > 0.18 && ceiling && cos(seed * 3.73) <= 0.63) {
      this.shelves(at(-0.38, 2.36), 0.41, 3);
      this.shelves(at(-0.02, 2.21), 0.21, 2);
    }
  }

  private shelves(frame: THREE.Matrix4, size: number, count: number) {
    const pose = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const r = size * (1 - 0.13 * i);
      pose.position.set(size * 0.84 * sin(i * 4), i * size * 0.58, -0.025);
      pose.rotation.set(0.13 * cos(i * 5 + size * 12), 0.14 * sin(i), 0.13 * sin(i * 11));
      pose.scale.setScalar(r);
      pose.updateMatrix();
      this.poses.push(pose.matrix.clone().premultiply(frame));
    }
  }

  wall(
    dungeon: DungeonData,
    tile: number,
    cell: GridCell,
    walls: readonly (readonly [number, number])[],
    rim: (x: number, z: number, yaw: number) => void,
  ) {
    const { x: i, y: j } = cell;
    const index = j * dungeon.width + i;
    const corridor = dungeon.topology?.corridors[index];
    const seed = i * 73 + j * 107;
    if (corridor ? seed % 5 : seed % 3) return;
    const [dx, dz] = walls[seed % walls.length]!;
    const yaw = Math.atan2(-dx, -dz),
      p = gridToWorld(dungeon, cell, tile);
    const x = p.x + (dx * tile) / 2,
      z = p.z + (dz * tile) / 2;
    if (this.mood === "verdant") {
      if (corridor) rim(p.x + dx * tile * 0.29, p.z + dz * tile * 0.29, yaw);
      const frame = new THREE.Matrix4().makeRotationY(yaw);
      const length = 0.77 + 0.28 * cos(seed);
      this.ivy(frame.setPosition(x, length * 1.08, z), length, 0.31 * sin(seed));
      this.ivy(
        frame.setPosition(x, 0.004, z),
        corridor ? 0.36 : length * 0.72,
        -0.94,
        -Math.PI / 2,
      );
      if (!corridor && seed % 2) {
        frame.setPosition(x + dz * 0.22, 0.66, z - dx * 0.22);
        this.ivy(frame, 0.61, 0.55);
      }
      return;
    }
    if (!corridor) {
      const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.09, z);
      this.shelves(frame, 0.21 + 0.06 * sin(seed), 2 + (seed % 4));
      this.shelves(new THREE.Matrix4().makeTranslation(0.31, 0.04, 0).premultiply(frame), 0.124, 2);
      this.lights.push({
        position: new THREE.Vector3(0.11, 0.21, 0.32).applyMatrix4(frame),
        tint: 0xbdde73,
        power: 1.22,
      });
      return;
    }
    const h = 0.87 + 0.56 * sin(seed);
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, h, z);
    this.shelves(frame, 0.16 + 0.04 * cos(seed * 7), 3 + (seed % 3));
    this.lights.push({
      position: new THREE.Vector3(0, 0.09, 0.28).applyMatrix4(frame),
      tint: 0xbade6f,
      power: 2.15,
    });
  }

  constructor(private readonly mood: "verdant" | "fungal") {}

  private cap(
    frame: THREE.Matrix4,
    x: number,
    z: number,
    drop: number,
    radius: number,
    tilt: number,
  ) {
    const pose = new THREE.Object3D();
    pose.rotation.set(0.1 * sin(x * 5), z * 2, tilt);
    pose.scale.set(radius, drop, radius * 0.87);
    pose.position.set(x, -drop, z);
    pose.updateMatrix();
    this.caps.push(pose.matrix.premultiply(frame));
    if (radius >= 0.85) this.mature.push(pose.matrix);
  }

  // The entrance opens towards the exit. The crossing roots hang entirely
  // above the lane and disappear back into the roof on both sides.
  entrance(dungeon: DungeonData, tile: number, height: number) {
    const { spawn, exit } = dungeon;
    const yaw = Math.atan2(spawn.x - exit.x, spawn.y - exit.y);
    const origin = gridToWorld(dungeon, spawn, tile);
    const frame = new THREE.Matrix4()
      .makeRotationY(yaw)
      .setPosition(origin.x - 6.8 * sin(yaw), height, origin.z - 6.8 * cos(yaw));
    if (this.mood === "fungal") {
      // One broad fruit and two younger clusters on either side of the opening.
      this.cap(frame, -0.86, 0.26, 1.51, 1.16, 0.16);
      this.cap(frame, -2.16, 0.63, 1.09, 0.69, -0.13);
      this.cap(frame, -1.97, 1.31, 1.68, 0.38, -0.16);
      this.cap(frame, 0.42, -0.28, 0.88, 0.56, 0.04);
      this.cap(frame, 1.76, -0.23, 1.34, 0.83, -0.13);
      this.cap(frame, 1.18, 0.52, 1.8, 0.34, 0.19);
      this.cap(frame, 2.54, 0.54, 1.59, 0.43, -0.15);
      this.lights.push({
        position: new THREE.Vector3(-0.86, -1.76, 0.26).applyMatrix4(frame),
        tint: 0xe1d451,
        power: 12.5,
      });
      // The smaller bells cast a much weaker plum reflection along the
      // opposite shoulder. Use the same distance-limited light pool.
      this.lights.push({
        position: new THREE.Vector3(2.54, -2.28, 0.54).applyMatrix4(frame),
        tint: 0xb85e91,
        power: 6.9,
      });
      return;
    }
    for (const side of [-1, 1]) {
      const arch = frame
        .clone()
        .multiply(new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI : 0));
      this.roots.branch(arch, [
        [-3.6, 0.24, 0.61, 0.57],
        [-2.61, -0.81, 0.36, 0.43],
        [-1.98, -1.11, 0.42, 0.34],
        [-0.67, -0.48, 0.11, 0.25],
        [0.17, -0.54, 0.15, 0.18],
        [1.23, 0.21, 0.91, 0.11],
      ]);
      this.roots.branch(arch, [
        [-2.6, -0.81, 0.36, 0.25],
        [-1.96, -0.96, 0.87, 0.21],
        [-1.18, -0.71, 1.14, 0.14],
        [-0.61, 0.12, 2.05, 0.076],
      ]);
      this.roots.branch(arch, [
        [-2.4, -0.93, 0.4, 0.17],
        [-2.83, -1.19, -0.2, 0.16],
        [-3.53, -0.89, -1.07, 0.14],
        [-4.05, 0.2, -2.02, 0.08],
      ]);
      this.roots.branch(arch, [
        [-3.63, 0.16, 0.78, 0.18],
        [-2.46, -0.91, 0.78, 0.11],
        [-1.93, -1.12, 0.72, 0.074],
        [-1.28, -0.71, 0.59, 0.066],
        [-0.72, -0.39, 0.33, 0.052],
        [0.1, -0.53, 0.23, 0.018],
      ]);
      for (const [x, y, z] of [
        [-2.46, -0.91, 0.78],
        [-1.93, -1.12, 0.72],
        [-1.28, -0.71, 0.59],
        [-0.72, -0.39, 0.33],
      ] as const) {
        const limb = new THREE.Matrix4().makeTranslation(x, y, z).premultiply(arch);
        this.ivy(limb, 0.52 + 0.2 * cos(x * 6), 0.94 * sin(x));
      }
      for (let i = 0; i < 10; i++) {
        const x = -2.55 + i * 0.18;
        const y = -1.02 + Math.max(0, x + 2) * 0.49;
        const shoot = new THREE.Matrix4()
          .makeTranslation(x, y, 0.43 - 0.25 * Math.max(0, x + 2))
          .premultiply(arch);
        this.ivy(
          shoot,
          0.51 + 0.39 * sin(i * 2.71 + side) + 0.2 * Math.abs(x / 2.5),
          0.45 * cos(i * 2.13),
        );
      }
    }
    this.roots.endCell(frame.elements[12], frame.elements[14]);
    this.skylight(new THREE.Vector3(-1.37, -1.92, 0.41).applyMatrix4(frame), yaw, 13);
  }

  private buttress(wall: THREE.Matrix4, side: number, height: number) {
    // Follow the arch down the masonry, fork around the stone and turn
    // along the floor. Small runners grow on the exposed side of each fork.
    this.roots.branch(wall, [
      [-side * 1.6, height + 0.17, 1.21, 0.26],
      [-side * 0.48, height - 0.82, 0.33, 0.19],
      [side * 0.48, 2.83, 0.21, 0.13],
      [side * 0.81, 2.16, 0.074, 0.12],
      [side * 0.6, 1.57, 0.17, 0.084],
      [side * 0.8, 0.56, 0.11, 0.071],
      [side * 0.54, 0.14, 0.29, 0.097],
      [side * 0.92, -0.08, 0.71, 0.035],
    ]);
    this.roots.branch(wall, [
      [side * 0.78, 0.56, 0.09, 0.095],
      [side * 0.92, 0.16, 0.15, 0.075],
      [side * 1.27, 0.073, 0.11, 0.05],
      [side * 1.74, -0.08, 0.36, 0.021],
    ]);
    for (const [u, y, z] of [
      [0.51, 2.85, 0.28],
      [0.72, 2.33, 0.18],
      [0.6, 1.56, 0.22],
      [0.84, 0.55, 0.18],
    ] as const) {
      const knot = new THREE.Matrix4().makeTranslation(side * u, y, z).premultiply(wall);
      this.ivy(knot, 0.49 + 0.16 * cos(y * 4), side * 0.24);
      this.ivy(knot, 0.27, -side * 0.45);
    }
  }

  private ivy(frame: THREE.Matrix4, length: number, lean: number, pitch = 0) {
    const pose = new THREE.Object3D();
    pose.scale.set(Math.min(1, length), length, Math.min(1, length));
    pose.rotation.set(pitch, 0, lean);
    pose.updateMatrix();
    this.poses.push(pose.matrix.premultiply(frame));
  }

  backdrop(
    frame: THREE.Matrix4,
    kind: ScenePlace["kind"],
    attached: boolean,
    height: number,
    variant: number,
  ) {
    if (kind === "barricade") return;
    // The anchor has already moved away from the entrance wall, and
    // towards the wall at the other seats. Keep the relief within the
    // shoulder of the masonry, even when the bench sits on a corner.
    const wall = new THREE.Matrix4()
      .makeTranslation(0, 0, kind === "arrival" ? -1.54 : -0.98)
      .premultiply(frame);
    const shrine = kind === "altar" || kind === "arrival" || kind === "vigil";
    const tangle = kind === "nest" || kind === "remains";
    const side = variant % 2 ? -1 : 1;
    if (this.mood === "fungal") {
      const roof = new THREE.Matrix4().makeTranslation(0, height, 0.91).premultiply(wall);
      if (!attached || tangle) {
        this.cap(roof, side * 0.31, 0, 1.84, 0.85, 0.18);
        this.cap(roof, -side * 0.54, 0.22, 1.31, 0.45, -0.21);
        this.cap(roof, -side * 0.39, 0.62, 1.69, 0.23, 0.12);
      }
      if (attached) {
        // The fans below head height stay shallow against the masonry.
        // The broad crown projects over the furniture above the player.
        const fans = (x: number, y: number, size: number, count: number, depth: number) => {
          const bed = new THREE.Matrix4()
            .makeScale(1, 1, depth)
            .setPosition(x * side, y, 0)
            .premultiply(wall);
          this.shelves(bed, size, count);
        };
        if (kind === "vigil") {
          // The fan spreads behind the watchman's shoulders. Keep the
          // space above his head open, unlike the hood of an altar.
          fans(-0.37, 1.24, 0.47, 4, 0.64);
          fans(0.44, 1.11, 0.4, 3, 0.7);
          fans(-0.61, 0.45, 0.28, 4, 0.9);
        } else if (shrine) {
          fans(0, 2.5, 0.86, 3, 1.21);
          fans(-0.56, 1.49, 0.39, 4, 0.77);
          fans(0.6, 0.77, 0.31, 5, 0.83);
        } else if (tangle) {
          fans(-0.32, 0.66, 0.51, 4, 0.62);
          fans(0.43, 1.24, 0.43, 4, 0.65);
        } else {
          fans(-0.32, 2.55, 0.74, 2, 1.32);
          fans(0.48, 1.87, 0.44, 4, 0.66);
          fans(0.67, 1.48, 0.18, 3, 1);
        }
      }
      this.lights.push({
        position: new THREE.Vector3(
          side * (shrine ? -0.48 : 0.26),
          shrine ? 1.89 : 1.71,
          0.78,
        ).applyMatrix4(wall),
        power: shrine ? 5.4 : 7.4,
        tint: kind === "vigil" ? 0xa0ca97 : tangle ? 0xb5bf67 : 0xeacf64,
      });
      return;
    }
    if (attached) this.buttress(wall, side, height);
    if (attached && kind === "vigil") {
      // A single leaning trunk and a torn curtain of ivy behind the watch.
      this.roots.branch(wall, [
        [side * 0.47, -0.18, -0.12, 0.32],
        [side * 0.69, 0.68, -0.07, 0.25],
        [side * 0.55, 1.36, -0.01, 0.2],
        [side * 0.17, 1.94, 0.03, 0.17],
        [-side * 0.46, 2.48, 0.16, 0.14],
        [-side * 0.74, height + 0.09, 0.68, 0.24],
      ]);
      this.roots.branch(wall, [
        [side * 0.41, 1.58, 0.035, 0.153],
        [side * 0.49, 2.28, 0.128, 0.11],
        [side * 0.26, 2.91, 0.24, 0.094],
        [side * 0.82, height + 0.14, 0.41, 0.054],
      ]);
      for (let i = 0; i < 7; i++) {
        const twig = new THREE.Matrix4()
          .makeTranslation(side * (0.17 - i * 0.105), 1.94 + i * 0.09, 0.09 + i * 0.019)
          .premultiply(wall);
        this.ivy(twig, 0.36 + 0.144 * i, -side * (0.24 + 0.17 * sin(i * 2.3)));
      }
      this.roots.endCell(frame.elements[12], frame.elements[14]);
      this.skylight(new THREE.Vector3(-side * 0.36, 2.16, 1.25).applyMatrix4(wall), 0.58, 6.4);
      return;
    }
    const top = tangle ? 1.78 : shrine ? 2.81 : 2.36;
    if (attached) {
      const trunk = (s: number) => {
        this.roots.branch(wall, [
          [s * 0.48, -0.12, -0.042, 0.23],
          [s * 0.77, 0.51, -0.019, 0.184],
          [s * 0.61, top * 0.57, 0.023, 0.166],
          [s * 0.74, top * 0.79, 0.018, 0.145],
          [s * 0.31, top - 0.06, 0.016, 0.138],
          [s * -0.16, top + 0.19, -0.18, 0.112],
        ]);
        this.roots.branch(wall, [
          [s * 0.77, 0.51, -0.018, 0.112],
          [s * 0.48, 0.77, 0.074, 0.068],
          [s * 0.61, top * 0.57, 0.15, 0.043],
          [s * 0.83, top * 0.78, -0.12, 0.04],
        ]);
        for (let j = 0; j < (tangle ? 6 : 3); j++) {
          this.ivy(
            new THREE.Matrix4()
              .makeTranslation(s * (0.71 - j * 0.048), top * 0.78 - j * 0.08, 0.07)
              .premultiply(wall),
            0.59 + 0.42 * cos(variant + j * 4),
            s * (j % 2 ? 0.41 : -0.21),
          );
        }
      };
      trunk(side);
      if (shrine || tangle) trunk(-side);
    }
    // A freestanding seat has no masonry behind it. Only grow from above.
    this.roots.branch(wall, [
      [-side * 1.33, height + 0.14, 0.71, 0.28],
      [-side * 0.48, height - 0.86, 0.29, 0.225],
      [side * 0.1, attached ? top + 0.08 : height - 1.23, attached ? 0.02 : 0.38, 0.18],
      [side * 0.83, height - 0.96, 0.3, 0.138],
      [side * 1.57, height + 0.18, 1.03, 0.083],
    ]);
    this.roots.endCell(frame.elements[12], frame.elements[14]);
    for (let i = 0; i < 4; i++) {
      const limb = new THREE.Matrix4()
        .makeTranslation(-side * 0.5, height - 0.86, 0.29)
        .premultiply(wall);
      this.ivy(limb, 0.74 + 0.39 * sin(variant + i * 4), -0.66 + i * 0.4);
    }
    this.skylight(
      new THREE.Vector3(side * 0.32, 2.22, 1.13).applyMatrix4(wall),
      0.3 * variant,
      shrine ? 5.6 : 8.4,
    );
  }

  // The centre of every fan sits in the soil. A low reflection strikes
  // the sides of the furniture without bleaching the upper half.
  private rosette(frame: THREE.Matrix4, size: number) {
    for (let i = 0; i < 4; i++) {
      const fan = new THREE.Matrix4()
        .makeRotationY(i * 1.72)
        .multiply(new THREE.Matrix4().makeRotationX(-0.24 - 0.18 * sin(i * 4)))
        .premultiply(frame);
      this.shelves(fan, size * (1 - 0.17 * i), 1);
    }
    this.lights.push({
      position: new THREE.Vector3(0, 0.21, 0.12).applyMatrix4(frame),
      tint: 0xa9e5a7,
      power: 1.64,
    });
  }

  furnishings(frame: THREE.Matrix4, variant: number, altar?: THREE.Box3) {
    if (altar) {
      // Use the settled stone centre, including its random lateral offset.
      const centre = altar.getCenter(new THREE.Vector3());
      const face = frame.clone().setPosition(centre.x, 0, centre.z);
      this.shelves(new THREE.Matrix4().makeTranslation(0, 0.34, 0.36).premultiply(face), 0.203, 4);
      this.shelves(
        new THREE.Matrix4().makeTranslation(-0.18, 0.18, 0.405).premultiply(face),
        0.145,
        2,
      );
    }
    this.rosette(
      new THREE.Matrix4()
        .makeTranslation(variant % 2 ? -0.11 : 0.13, 0.012, 0.63)
        .premultiply(frame),
      0.186,
    );
  }

  plinth({ x, z }: THREE.Vector3, height: number) {
    const frame = new THREE.Matrix4();
    if (this.mood === "verdant") {
      // Three bowed limbs curl around the key beam. Leave the inlay, beam
      // and the whole player-height circle around the key unobstructed.
      for (let i = 0; i < 3; i++) {
        frame.makeRotationY((i * 2 * Math.PI) / 3 + sin(x + z)).setPosition(x, height, z);
        this.roots.branch(frame, [
          [-0.36, 0.23, -3.43, 0.38],
          [-0.72, -0.79, -2.14, 0.28],
          [0.08, -1.18, -1.52, 0.22],
          [1.29, -1.04, -0.87, 0.18],
          [1.54, -0.71, 0.28, 0.12],
          [2.42, 0.15, 1.25, 0.09],
        ]);
        this.roots.branch(frame, [
          [-0.67, -0.77, -2.12, 0.16],
          [-1.29, -1.18, -1.11, 0.13],
          [-1.1, -0.89, -0.15, 0.08],
          [-0.71, 0.09, 0.55, 0.04],
        ]);
        for (let j = 0; j < 6; j++) {
          const foot = new THREE.Matrix4()
            .makeTranslation(0.08 + 0.21 * j, -1.17 + 0.017 * j, -1.52 + 0.104 * j)
            .premultiply(frame);
          this.ivy(foot, 0.46 + 0.39 * sin(i * 4 + j * 2.24), 0.38 * sin(j * 3.47 + i));
        }
      }
      this.roots.endCell(x, z);
      this.skylight(new THREE.Vector3(x, height - 1.79, z), 0.52, 10);
      for (const side of [-1, 1]) {
        frame
          .makeRotationY(side < 0 ? Math.PI : 0)
          .setPosition(x + 0.18 * side, 0.418, z + side * 0.32);
        this.ivy(frame, 0.384, side * 0.32);
        frame.setPosition(x + 0.14 * side, 0.006, z + side * 0.26);
        this.ivy(frame, 0.52, 0.85, -Math.PI / 2);
        this.ivy(frame, 0.38, -0.25, -Math.PI / 2);
      }
      return;
    }
    // Inward-facing fruit surrounds the central shaft. Uneven heights
    // separate the far caps from the near ones when circling the pedestal.
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5 + sin(x - z);
      frame.makeRotationY(angle).setPosition(x, height, z);
      const drop = 1.16 + 0.33 * sin(i * 3.81);
      this.cap(frame, 1.56, 0, drop, 0.73 + 0.14 * cos(i * 2.35), 0.19);
      this.cap(frame, 1.43, 0.78, drop * 0.76, 0.32, -0.18);
      if (i % 2 === 0) this.cap(frame, 2.04, 0.61, drop + 0.13, 0.26, 0.06);
    }
    this.lights.push({
      position: new THREE.Vector3(x, height - 2.02, z),
      power: 8.7,
      tint: 0xe1ed90,
    });
    // Keep every shelf below the seal and rooted in a carved side panel.
    for (const side of [-1, 1]) {
      frame
        .makeRotationY(side < 0 ? Math.PI : 0)
        .setPosition(x + side * 0.09, 0.14, z + side * 0.276);
      this.shelves(frame, side < 0 ? 0.127 : 0.092, 3);
    }
    this.rosette(frame.makeRotationY(-2.18).setPosition(x - 0.29, 0.012, z - 0.32), 0.15);
  }

  shoulder(x: number, z: number, yaw: number, side: number) {
    const foot = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0.008, z);
    this.ivy(foot, 0.69 + 0.156 * sin(x + z), side * 0.82, -Math.PI / 2);
    this.ivy(foot, 0.42, -side * 0.51, -Math.PI / 2);
  }

  timber(kind: ScenePlace["kind"], cell: { x: number; z: number }, yaw: number) {
    const cabinet = kind === "archive" || kind === "altar";
    if (!cabinet && kind !== "workbench" && kind !== "table") return;
    // Match the front edge of the upright carved oak in RoomGroups.
    const frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(cell.x, 0, cell.z);
    const edge = (x: number) =>
      new THREE.Matrix4()
        .makeTranslation(x, cabinet ? 1.78 : 1.22, cabinet ? -0.425 : -0.52)
        .premultiply(frame);
    this.ivy(edge(cabinet ? -0.31 : 0.57), cabinet ? 1.07 : 0.82, -0.13);
    this.ivy(edge(cabinet ? -0.36 : 0.61), 0.49, 0.32);
  }

  arrival(frame: THREE.Matrix4) {
    // The arrival seat is pulled 34 cm away from its wall cell.
    const wall = (x: number, y: number) =>
      new THREE.Matrix4().makeTranslation(x, y, -1.54).premultiply(frame);
    if (this.mood === "verdant") {
      this.ivy(wall(-0.78, 3.38), 1.65, 0.28);
      this.ivy(wall(-0.8, 3.38), 1.18, -0.36);
      this.ivy(wall(-0.56, 2.61), 1.26, -0.06);
      this.ivy(wall(0.72, 2.56), 1.47, 0.22);
      this.ivy(wall(0.76, 2.56), 0.73, -0.32);
      // The long shoots have reached the paving and turn towards the light.
      const foot = new THREE.Matrix4().makeTranslation(-0.32, 0.012, -0.23).premultiply(frame);
      this.ivy(foot, 0.96, -0.64, -Math.PI / 2);
      this.ivy(foot, 0.62, 0.33, -Math.PI / 2);
      this.ivy(foot, 0.85, -1.38, -Math.PI / 2);
      return;
    }
    this.shelves(wall(0.59, 1.24), 0.59, 4);
    this.shelves(wall(0.43, 2.24), 0.44, 3);
    this.shelves(wall(0.55, 0.89), 0.39, 2);
    this.shelves(wall(0.08, 0.35), 0.26, 4);
    this.shelves(wall(0.72, 1.32), 0.19, 2);
    this.shelves(wall(0.36, 0.12), 0.14, 2);
  }

  gate(
    dungeon: DungeonData,
    tile: number,
    props: SceneGeometry,
    site: (place: ScenePlace, object: THREE.Object3D) => void,
  ) {
    const { yaw } = gateApproach(dungeon);
    const { x, z } = gridToWorld(dungeon, dungeon.exit, tile);
    const gate = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    if (this.mood === "verdant") {
      gateVotives(gate, yaw, props, site);
      for (const side of [-1, 1]) {
        const foot = new THREE.Matrix4().makeTranslation(1.7 * side, 0.004, 0.84).premultiply(gate);
        this.beds.push(foot.scale(new THREE.Vector3(0.74, 0.72, 0.64)));
      }
      for (const side of [-1, 1]) {
        const ledge = (u: number, y: number) =>
          new THREE.Matrix4().makeTranslation(side * u, y, 0.64).premultiply(gate);
        this.ivy(ledge(1.73, 1.97), side < 0 ? 1.1 : 1.61, -0.1 * side);
        this.ivy(ledge(1.68, 1.97), 0.77, side * 0.18);
        this.ivy(ledge(1.43, 0.35), 0.32, side * 0.51);
        this.ivy(ledge(1.51, 0.006), 0.69, side * 0.8, -Math.PI / 2);
      }
      return;
    }
    for (const side of [-1, 1]) {
      const veil = new THREE.Matrix4().makeTranslation(side * 1.52, 0, 0.46).premultiply(gate);
      this.cords.push(veil.scale(new THREE.Vector3(0.38, 0.42, 0.47)));
      const base = new THREE.Matrix4().makeTranslation(side * 1.61, 0.013, 0.69).premultiply(gate);
      this.rosette(base, side < 0 ? 0.19 : 0.26);
      this.shelves(
        new THREE.Matrix4().makeTranslation(side * 1.39, 0.083, 0.64).premultiply(gate),
        0.154,
        side < 0 ? 3 : 2,
      );
      const y = side < 0 ? 1.23 : 0.73;
      const socket = new THREE.Matrix4().makeTranslation(side * 1.42, y, 0.52).premultiply(gate);
      this.shelves(socket, 0.21, side < 0 ? 5 : 3);
      this.lights.push({
        position: new THREE.Vector3(-side * 0.18, 0.14, 0.44).applyMatrix4(socket),
        tint: 0xc3f477,
        power: 4.5,
      });
    }
  }

  private mesh?: THREE.InstancedMesh;
  // The floor refreshes its nearby sets every three metres. Keep the full
  // floor sphere for frustum tests, and send only nearby transforms.
  around(x: number, z: number) {
    for (const { bed, poses } of this.web) this.nearby(bed, poses, x, z);
    if (this.ferns) this.nearby(this.ferns, this.beds, x, z);
    if (this.mesh) this.nearby(this.mesh, this.poses, x, z);
    if (this.pendant) this.nearby(this.pendant, this.caps, x, z);
  }

  private nearby(mesh: THREE.InstancedMesh, poses: THREE.Matrix4[], x: number, z: number) {
    mesh.count = 0;
    for (const pose of poses) {
      const e = pose.elements;
      if ((e[12] - x) ** 2 + (e[14] - z) ** 2 < 22 ** 2) mesh.setMatrixAt(mesh.count++, pose);
    }
    mesh.instanceMatrix.clearUpdateRanges();
    if (mesh.count) {
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  build(add: (mesh: THREE.Mesh) => void) {
    const vine = this.mood === "verdant";
    const mesh = new THREE.InstancedMesh(
      vine ? trailingIvy() : bracket(),
      vine
        ? new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.87,
            side: THREE.DoubleSide,
          })
        : new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      this.poses.length,
    );
    mesh.name = vine ? "Trailing ivy" : "Luminous bracket fungi";
    function register(batch: THREE.InstancedMesh, poses: THREE.Matrix4[]) {
      for (const [i, pose] of poses.entries()) batch.setMatrixAt(i, pose);
      batch.computeBoundingSphere();
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      add(batch);
    }
    this.mesh = mesh;
    register(mesh, this.poses);
    if (this.beds.length) {
      this.ferns = new THREE.InstancedMesh(fernBed(), mesh.material, this.beds.length);
      this.ferns.name = "Wall ferns";
      register(this.ferns, this.beds);
    }
    if (this.cords.length) {
      // Use the caps' shader for both exposures. Classify the wall once,
      // so unlit strands recede instead of drawing bright lines in fog.
      const lit: THREE.Matrix4[] = [],
        dim: THREE.Matrix4[] = [];
      for (const bed of this.cords) {
        const e = bed.elements;
        const near = this.lights.some(
          ({ position, power }) =>
            power > 2 && (position.x - e[12]) ** 2 + (position.z - e[14]) ** 2 < 1.92 ** 2,
        );
        (near ? lit : dim).push(bed);
      }
      const tissue = mycelium();
      for (const poses of [lit, dim]) {
        if (!poses.length) continue;
        const material = new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          color: poses === lit ? 0xe4e4ad : 0xa8875f,
        });
        const bed = new THREE.InstancedMesh(tissue, material, poses.length);
        bed.name = "Mycelium";
        this.web.push({ bed, poses });
        register(bed, poses);
      }
    }
    if (this.caps.length) {
      this.pendant = new THREE.InstancedMesh(fruitingBell(), mesh.material, this.caps.length);
      this.pendant.name = "Hanging fruiting bodies";
      register(this.pendant, this.caps);
    }
  }
}
