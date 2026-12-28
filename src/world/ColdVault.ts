import * as THREE from "three";
import { gridToWorld, worldToGrid } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { RoomLife } from "./RoomLife";
import { SceneGeometry } from "./SceneGeometry";
import { salvagePart, type Piece } from "./AbandonedPlaces";

// All distances in a bay are relative to its wall, with +Z facing the room.
// Each bay gets one index range for the existing room visibility pass.
export class ColdVault extends SceneGeometry {
  private readonly base = new THREE.Matrix4();
  private readonly pose = new THREE.Object3D();
  private readonly placement = new THREE.Matrix4();

  constructor(
    readonly dungeon: DungeonData,
    readonly tile: number,
    readonly height: number,
    readonly life: RoomLife,
    readonly props: SceneGeometry,
  ) {
    super();
  }

  at(x: number, z: number, yaw: number, y = 0, scale = 1) {
    this.base
      .makeRotationY(yaw)
      .scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(x, y, z);
  }

  piece(
    part: THREE.BufferGeometry | Piece,
    color: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    roll = 0,
    yaw = 0,
    pitch = 0,
  ) {
    const p = this.pose;
    p.position.set(x, y, z);
    p.scale.set(w, h, d);
    p.rotation.set(pitch, yaw, roll, "YXZ");
    p.updateMatrix();
    this.placement.multiplyMatrices(this.base, p.matrix);
    if (typeof part === "string") this.props.append(salvagePart(part), this.placement, color);
    else this.append(part, this.placement, color);
  }

  override build(material: THREE.Material, name: string) {
    const batch = super.build(material, name);
    if (batch) this.finishSurface?.(batch.mesh.geometry);
    return batch;
  }

  finishSurface?: (geometry: THREE.BufferGeometry) => void;

  hasWall(x: number) {
    const { dungeon: g, tile } = this;
    const c = worldToGrid(g, new THREE.Vector3(x, 0, -0.18).applyMatrix4(this.base), tile);
    const inner = worldToGrid(g, new THREE.Vector3(x, 0, 0.18).applyMatrix4(this.base), tile);
    return !g.grid[c.y]?.[c.x] && !!g.grid[inner.y]?.[inner.x];
  }

  finish() {
    const x = this.base.elements[12];
    const z = this.base.elements[14];
    this.endCell(x, z);
    this.props.endCell(x, z);
  }

  // A physical opening uses the local light pool. It stays visible at close
  // range where the distant gallery bounce fades out.
  light(x: number, y: number, z: number, power: number) {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(this.base);
    const yaw = Math.atan2(this.base.elements[8], this.base.elements[10]);
    this.life.corners.push({
      position: p,
      site: { x: p.x, z: p.z, yaw },
      overhead: true,
      fracture: false,
      gain: 0,
      passage: power,
    });
  }

  // A staged scene may sit against a column instead. Only use masonry
  // seats, and find the wall plane independently of the prop's offset.
  walls(draw: (entry: boolean, phase: number) => void) {
    const { dungeon: g, tile } = this;
    for (const site of this.life.sites) {
      const c = worldToGrid(g, site, tile);
      const dx = Math.round(Math.sin(site.yaw)),
        dz = Math.round(Math.cos(site.yaw));
      if (g.grid[c.y - dz]?.[c.x - dx] || g.topology?.roomIds[c.y * g.width + c.x] === g.exitRoomId)
        continue;
      const p = gridToWorld(g, c, tile);
      this.at(p.x - dx * tile * 0.5, p.z - dz * tile * 0.5, site.yaw);
      draw(site.kind === "arrival", site.phase);
      this.finish();
    }
  }

  mouths(draw: (entry: boolean, phase: number, half: number) => void) {
    const { dungeon: g, tile } = this;
    for (const { roomId, cell, outDx: dx, outDy: dz } of g.topology?.doorways ?? []) {
      if (roomId === g.exitRoomId) continue;
      const p = gridToWorld(g, cell, tile);
      // Campaign door cells mark a route, not necessarily the middle of
      // the opening. Measure the cut on the corridor side of the plane.
      const wing = (side: number) => {
        let n = 0;
        while (
          n < 2 &&
          g.grid[cell.y + dz - side * dx * (n + 1)]?.[cell.x + dx + side * dz * (n + 1)]
        )
          n++;
        return n;
      };
      const a = wing(-1),
        b = wing(1),
        shift = (b - a) * tile * 0.5;
      this.at(
        p.x + dx * tile * 0.5 + shift * dz,
        p.z + dz * tile * 0.5 - shift * dx,
        Math.atan2(-dx, -dz),
      );
      draw(roomId === g.entranceRoomId, cell.x * 4.21 + cell.y * 7.7, (1 + a + b) * tile * 0.5);
      this.finish();
    }
  }
}
