import type { GroundContact } from "./GroundContact";
import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import { salvagePart, wickTips, type Piece } from "./AbandonedPlaces";
import { bevelBoxGeometry } from "./ObjectGeometryKit";
import type { SceneGeometry } from "./SceneGeometry";
import type { Floor } from "./FloorScenes";

// Trace a cross section between real wall faces. Skip open junctions.
export function crossing(floor: Floor, groups: SceneGeometry, props: SceneGeometry, step: number) {
  const { dungeon: d, tile } = floor;
  const dx = Math.sign(d.exit.x - d.spawn.x),
    dz = Math.sign(d.exit.y - d.spawn.y);
  const cell = { x: d.spawn.x + dx * step, y: d.spawn.y + dz * step };
  if (Math.abs(dx) + Math.abs(dz) !== 1 || !d.grid[cell.y]?.[cell.x]) return;
  let left = 0,
    right = 0;
  while (d.grid[cell.y - (left + 1) * dx]?.[cell.x + (left + 1) * dz]) left++;
  while (d.grid[cell.y + (right + 1) * dx]?.[cell.x - (right + 1) * dz]) right++;
  if (left + right > 3) return;
  const shift = (right - left) * 0.5 * tile;
  const p = gridToWorld(d, cell, tile);
  return {
    bay: new HallBay(groups, props, p.x - dz * shift, p.z + dx * shift, Math.atan2(-dx, -dz)),
    span: (1 + left + right) * tile,
  };
}

// Build in metres, with +Z facing the viewer. Reuse the two spatial batches
// so a whole assembly leaves the draw list together.
export class HallBay {
  private readonly frame: THREE.Matrix4;
  private readonly tips: THREE.Vector3[] = [];
  constructor(
    readonly fittings: SceneGeometry,
    readonly stone: SceneGeometry,
    readonly x: number,
    readonly z: number,
    readonly yaw: number,
    private readonly contact?: GroundContact,
  ) {
    this.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  }

  geometry(
    g: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    roll = 0,
    pitch = 0,
    turn = 0,
    batch = this.fittings,
  ) {
    // SceneGeometry shades the foot using local Y. Give suspended pieces
    // their height above the floor so the lower half is not tinted black.
    g.translate(0, y, 0);
    g.computeBoundingBox();
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(pitch, turn, roll, "YXZ"))
      .setPosition(x, y, z)
      .multiply(new THREE.Matrix4().makeTranslation(0, -y, 0));
    batch.append(g, m.premultiply(this.frame), color);
    g.dispose();
  }
  rail(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    pitch = 0,
  ) {
    this.geometry(
      bevelBoxGeometry([w, h, d], Math.min(0.029, h * 0.14, d * 0.14, w * 0.14)),
      color,
      x,
      y,
      z,
      roll,
      pitch,
    );
  }
  carved(
    name: Piece,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    turn = 0,
    roll = 0,
  ) {
    const g = salvagePart(name),
      size = g.boundingBox!.getSize(new THREE.Vector3());
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0, turn, roll, "YXZ"))
      .scale(size.set(w / size.x, h / size.y, d / size.z))
      .setPosition(x, y, z);
    if (name === "candles") for (const tip of wickTips) this.tips.push(tip.clone().applyMatrix4(m));
    m.premultiply(this.frame);
    this.contact?.project(g, m);
    this.stone.append(g, m, color);
  }
  finish(site: Floor["site"]) {
    this.fittings.endCell(this.x, this.z);
    this.stone.endCell(this.x, this.z);
    if (!this.tips.length) return;
    const anchor = new THREE.Object3D();
    anchor.position.set(this.x, 0, this.z);
    anchor.rotation.y = this.yaw;
    anchor.userData.wicks = this.tips;
    site({ kind: "vigil", x: this.x, z: this.z, yaw: this.yaw }, anchor);
  }
}
