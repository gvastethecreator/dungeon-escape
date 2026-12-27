import type { ResidentEnemyRuntime } from "./ResidentEnemyRuntime";
import type { DungeonData } from "../dungeon/types";
import { FLOOR } from "../dungeon/generateDungeon";
import * as THREE from "three";

/** Conservative visibility for the static slab. Only solid, full-height walls
 * block rays. Doors, creatures, props and effects never act as occluders. */
export class FloorSight {
  private readonly batches: THREE.InstancedMesh[] = [];
  private readonly fixtures: { mesh: THREE.InstancedMesh; boxes: THREE.Box3[]; version: number }[] =
    [];
  private readonly groups: { mesh: THREE.Mesh; boxes: THREE.Box3[] }[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly actorBox = new THREE.Box3();
  private enemies: ResidentEnemyRuntime | null = null;
  private gate: THREE.Group | null = null;
  private readonly gateBox = new THREE.Box3();
  private readonly frustum = new THREE.Frustum();
  private readonly clip = new THREE.Matrix4();
  private left = new Int32Array(0);
  private right = new Int32Array(0);
  private culled = false;

  bind(root: THREE.Group | null, gate: THREE.Group | null = null) {
    this.restore();
    this.batches.length = 0;
    this.fixtures.length = 0;
    this.groups.length = 0;
    this.gate = gate;
    // The projected stair and haze stay inside the visible masonry.
    if (gate) {
      gate.updateWorldMatrix(true, false);
      this.gateBox.setFromObject(gate.getObjectByName("Vaulted masonry")!);
    }
    root?.traverse((item) => {
      if (item instanceof THREE.Mesh && item.userData.roomBounds) {
        this.groups.push({ mesh: item, boxes: item.userData.roomBounds });
        return;
      }
      if (!(item instanceof THREE.InstancedMesh)) return;
      const owner = item.parent?.userData.runtimeBatchOwner;
      if (
        owner === "resident-chests" ||
        owner === "resident-door-frames" ||
        item.userData.spatialChunkRole === "dressing" ||
        item.userData.floorSightInstances
      ) {
        if (!item.geometry.boundingBox) item.geometry.computeBoundingBox();
        this.fixtures.push({
          mesh: item,
          boxes: Array.from({ length: item.count }, () => new THREE.Box3()),
          version: -1,
        });
      } else if (item.userData.spatialChunkKey != null) {
        item.visible = true;
        this.batches.push(item);
      }
    });
  }

  restore() {
    if (!this.culled) return;
    for (const batch of this.batches) batch.visible = true;
    for (const { mesh } of this.fixtures) mesh.visible = true;
    for (const { mesh } of this.groups) mesh.visible = true;
    if (this.gate) this.gate.visible = true;
    if (this.enemies) {
      for (const batch of this.enemies.billboardBatches) batch.visible = true;
      this.enemies = null;
    }
    this.culled = false;
  }

  update(
    d: DungeonData,
    camera: THREE.PerspectiveCamera,
    tile: number,
    enemies: ResidentEnemyRuntime | null,
  ) {
    const x = camera.position.x / tile + d.width / 2;
    const z = camera.position.z / tile + d.height / 2;
    if (d.grid[Math.floor(z)]?.[Math.floor(x)] !== FLOOR) return this.restore();
    if (this.left.length !== d.height) {
      this.left = new Int32Array(d.height);
      this.right = new Int32Array(d.height);
    }
    this.left.fill(d.width);
    this.right.fill(-1);
    this.sweep(d, x, z, 1, false);
    this.sweep(d, x, z, -1, false);
    this.sweep(d, z, x, 1, true);
    this.sweep(d, z, x, -1, true);

    camera.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    // Tagged batches are identity transforms in the single-floor world.
    // Keep one extra tile around the sight lines for corners and wall caps.
    for (const batch of this.batches) {
      batch.visible = this.inSight(batch.boundingBox!, d, tile);
    }
    // Merged room meshes have no per-instance transforms. Their nearby
    // bounds follow the active index ranges rather than the entire map.
    for (const { mesh, boxes } of this.groups) {
      mesh.visible = !boxes.length;
      for (const box of boxes)
        if (this.inSight(box, d, tile)) {
          mesh.visible = true;
          break;
        }
    }
    // These batches span the floor. Test the individual pieces, refreshing
    // the cached floor-local bounds only when an instance moves.
    for (const fixture of this.fixtures) {
      const { mesh, boxes } = fixture;
      if (fixture.version !== mesh.instanceMatrix.version) {
        for (let i = 0; i < boxes.length; i++) {
          mesh.getMatrixAt(i, this.matrix);
          boxes[i]!.copy(mesh.geometry.boundingBox!).applyMatrix4(this.matrix);
        }
        fixture.version = mesh.instanceMatrix.version;
      }
      mesh.visible = false;
      for (const box of boxes)
        if (this.inSight(box, d, tile)) {
          mesh.visible = true;
          break;
        }
    }
    if (this.gate) this.gate.visible = this.inSight(this.gateBox, d, tile);
    this.enemies = enemies;
    if (enemies) {
      for (const batch of enemies.billboardBatches) batch.visible = false;
      for (const actor of enemies.actors) {
        if (actor.batch.visible) continue;
        // Enclose all four billboard corners for any yaw and knockback roll.
        const radius = Math.hypot(actor.scaleX, actor.scaleY) * 0.5;
        this.actorBox.min.copy(actor.position).addScalar(-radius);
        this.actorBox.max.copy(actor.position).addScalar(radius);
        actor.batch.visible = this.inSight(this.actorBox, d, tile);
      }
    }
    this.culled = true;
  }

  private inSight(box: THREE.Box3, d: DungeonData, tile: number) {
    if (!this.frustum.intersectsBox(box)) return false;
    const a = Math.floor(box.min.x / tile + d.width / 2) - 1;
    const b = Math.floor(box.max.x / tile + d.width / 2) + 1;
    const end = Math.min(d.height - 1, Math.floor(box.max.z / tile + d.height / 2) + 1);
    for (let j = Math.max(0, Math.floor(box.min.z / tile + d.height / 2) - 1); j <= end; j++) {
      if (this.right[j]! >= a && this.left[j]! <= b && this.right[j]! >= 0) return true;
    }
    return false;
  }

  // Sweep four 90-degree cones, one row at a time. At every grid line,
  // any surviving ray must pass through a floor cell in that row. Carry
  // the entire span between the outermost openings, including any gaps.
  private sweep(d: DungeonData, u: number, v: number, sign: number, swap: boolean) {
    let lo = -1,
      hi = 1;
    const n = swap ? d.width : d.height;
    for (let row = Math.floor(v); row >= 0 && row < n; row += sign) {
      const far = (row + (sign > 0 ? 1 : 0) - v) * sign;
      const near = Math.max(0, far - 1);
      const a = Math.floor(u + lo * (lo < 0 ? far : near) - 0.001);
      const b = Math.floor(u + hi * (hi > 0 ? far : near) + 0.001);
      let first = Infinity,
        last = -Infinity;
      for (let i = a; i <= b; i++) {
        const x = swap ? row : i,
          z = swap ? i : row;
        if (d.grid[z]?.[x] !== FLOOR) continue;
        this.left[z] = Math.min(this.left[z]!, x);
        this.right[z] = Math.max(this.right[z]!, x);
        first = Math.min(first, i);
        last = i;
      }
      if (last < first) break;
      if (far > 0) {
        lo = Math.max(lo, (first - u - 0.001) / far);
        hi = Math.min(hi, (last + 1 - u + 0.001) / far);
        if (hi < lo) break;
      }
    }
  }
}
