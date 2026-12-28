import * as THREE from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { salvagePart } from "./AbandonedPlaces";
import { SceneGeometry } from "./SceneGeometry";

// Keep chips below the step height, inside the occupied cell. Share the
// existing salvage draw and end the cluster at the column for culling.
export function* chippedFeet(batch: SceneGeometry, dungeon: DungeonData, tile: number) {
  const shards = salvagePart("shards");
  const pose = new THREE.Matrix4();
  for (const cell of dungeon.decoration ?? []) {
    if (cell.kind !== "pillar") continue;
    yield;
    const { x, z } = gridToWorld(dungeon, cell, tile);
    const angle = cell.rot + Math.sin(cell.x * 7 + cell.y);
    for (const turn of [angle, angle + 0.65]) {
      pose.makeRotationY(turn + 1.1);
      pose.setPosition(x + 0.68 * Math.sin(turn), 0.003, z + 0.68 * Math.cos(turn));
      batch.append(shards, pose, 0xba91d6);
    }
    batch.endCell(x, z);
  }
}

// The scan is turned independently of the wall. Follow its own transform,
// including the scale, so the lip and every run of wax stay in contact.
export class ObsidianRelics extends SceneGeometry {
  private readonly altar = salvagePart("altar");
  private readonly candles = salvagePart("candles");

  constructor(private readonly fittings: SceneGeometry) {
    super();
  }

  // Keep the shadowed recesses dark and catch light on the carved bevels.
  override *build(material: THREE.Material, name: string) {
    const batch = yield* super.build(material, name);
    if (!batch) return;
    const g = batch.mesh.geometry;
    const n = g.getAttribute("normal");
    const color = g.getAttribute("color");
    for (let i = 0; i < color.count; i++) {
      if (i % 8192 === 0) yield;
      const up = n.getY(i);
      const edge = Math.max(0, 1 - Math.abs(up - 0.73) * 3);
      const gain = 0.53 + Math.max(0, up) + 4.3 * edge;
      color.setXYZ(i, color.getX(i) * gain, color.getY(i) * gain, color.getZ(i) * gain);
    }
    return batch;
  }

  override append(g: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number) {
    if (g === this.candles) return super.append(g, matrix, 0xc4888b);
    if (g !== this.altar) return super.append(g, matrix, color);
    super.append(g, matrix, 0x55387e);
    // The uppermost 18 cm belong to the offering bowl.
    const top = 1.137;
    const lip = g.boundingBox!.max.z - 0.002;
    const pose = new THREE.Matrix4();
    const wax = (part: THREE.BufferGeometry, x: number, y: number, z: number, tint: number) => {
      part.translate(0, y, 0);
      part.computeBoundingBox();
      pose.makeTranslation(x, 0, z).premultiply(matrix);
      this.fittings.append(part, pose, tint);
      part.dispose();
    };
    const pool = new THREE.CylinderGeometry(0.118, 0.147, 0.039, 11).scale(1, 1, 1.37);
    wax(pool, -0.067, top - 0.012, lip - 0.177, 0xffe7c6);
    for (const [i, length] of [0.08, 0.12, 0.33, 0.24, 0.095, 0.15, 0.063].entries()) {
      const x = -0.202 + i * 0.039;
      const drip = new THREE.CylinderGeometry(0.031, 0.009, length, 6);
      wax(
        drip,
        x,
        top - length / 2,
        lip + 0.002 + 0.008 * Math.sin(i * 4),
        i % 2 ? 0xffbd9c : 0xfff2c7,
      );
    }
    this.fittings.endCell(matrix.elements[12], matrix.elements[14]);
  }
}
