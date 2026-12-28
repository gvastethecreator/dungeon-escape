import { Matrix4, Object3D, Vector3 } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart, type Piece } from "./AbandonedPlaces";
import type { FireTraces } from "./FireTraces";
import type { SceneGeometry } from "./SceneGeometry";

// Work in the plane of the opening. Positive Z faces the approaching player.
export class BurntHalls {
  readonly heat: FireTraces["sources"] = [];
  private readonly frame = new Matrix4();
  private readonly pose = new Object3D();
  private readonly size = new Vector3();
  private yaw = 0;

  constructor(
    private readonly stone: SceneGeometry,
    private readonly height: number,
  ) {}

  private face(x: number, z: number, yaw: number) {
    this.frame.makeRotationY(yaw).setPosition(x, 0, z);
    this.yaw = yaw;
  }

  private piece(
    part: Piece,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    turn = 0,
    roll = 0,
  ) {
    const g = salvagePart(part);
    const size = g.boundingBox!.getSize(this.size);
    const pose = this.pose;
    pose.rotation.set(0, turn, roll, "ZXY");
    pose.scale.set(w / size.x, h / size.y, d / size.z);
    pose.position.set(x, y, z);
    pose.updateMatrix();
    pose.matrix.multiply(new Matrix4().makeTranslation(0, -size.y / 2, 0));
    this.stone.append(g, pose.matrix.premultiply(this.frame), tint);
  }

  private source(
    kind: FireTraces["sources"][number]["kind"],
    x: number,
    y: number,
    z: number,
    power: number,
  ) {
    const p = new Vector3(x, y, z).applyMatrix4(this.frame);
    this.heat.push({
      kind,
      x: p.x,
      y,
      z: p.z,
      yaw: this.yaw,
      power,
      radius: 4.1,
      tint: 0xff772c,
      gain: 0,
    });
  }

  // Rest each springer on the actual wall even where the approach widens.
  entrance(dungeon: DungeonData, tile: number) {
    const dx = Math.sign(dungeon.exit.x - dungeon.spawn.x);
    const dz = Math.sign(dungeon.exit.y - dungeon.spawn.y);
    if (Math.abs(dx) + Math.abs(dz) !== 1) return;
    let half = Infinity;
    for (const distance of [2, 3, 4]) {
      const x = dungeon.spawn.x + distance * dx,
        y = dungeon.spawn.y + distance * dz;
      if (!dungeon.grid[y]?.[x]) break;
      let left = 0,
        right = 0;
      while (left < 3 && dungeon.grid[y - (left + 1) * dx]?.[x + (left + 1) * dz]) left++;
      while (right < 3 && dungeon.grid[y + (right + 1) * dx]?.[x - (right + 1) * dz]) right++;
      const span = ((1 + left + right) * tile) / 2;
      if (span >= half || left === 3 || right === 3) continue;
      const p = gridToWorld(dungeon, { x, y }, tile);
      const shift = ((right - left) * tile) / 2;
      this.face(p.x - dz * shift, p.z + dx * shift, Math.atan2(-dx, -dz));
      half = span;
    }
    if (!Number.isFinite(half)) return;
    this.kiln(half);
    const p = new Vector3().setFromMatrixPosition(this.frame);
    this.stone.endCell(p.x, p.z);
  }

  private kiln(half: number) {
    const spring = 2.32,
      rise = this.height - spring - 0.51;
    // Fan individually worn stones around an elliptical intrados. The inner
    // edge of the piers stays recessed in the collision wall below the spring.
    for (const side of [-1, 1]) {
      const x = side * (half + 0.19);
      this.piece("column", x, 1.15, 0, 0.63, 1.97, 0.76, 0xb89b8a, side * 0.14);
      this.piece("lintel", x, 0.16, 0, 0.75, 0.36, 0.97, 0xa48977);
      this.piece("lintel", x, 2.29, 0, 0.96, 0.39, 1.02, 0xd2b29a);
    }
    const count = half < 2 ? 9 : 15;
    const step = Math.PI / count;
    for (let i = 0; i < count; i++) {
      const a = (i - (count - 1) / 2) * step;
      const u = Math.sin(a),
        v = Math.cos(a);
      const width = Math.hypot(half * v, rise * u) * step;
      const crown = Math.abs(a) < 0.01;
      this.piece(
        "lintel",
        half * u,
        spring + rise * v,
        0,
        crown ? 1.14 : 0.84,
        crown ? 1.25 : 0.94,
        1.24 * width,
        crown ? 0xe6c3a2 : i % 2 ? 0xb69b8a : 0xc2afa2,
        Math.PI / 2,
        -Math.atan2(rise * u, half * v),
      );
    }
    this.source("kiln", 0, this.height - 0.86, 0.7, 14);
  }
}
