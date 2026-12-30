import * as THREE from "three";
import { stairProfile, type StairLanding } from "./FloorStair";
import type { EnemyClearance } from "./EnemyClearance";
import {
  overlapsWorldCollider,
  type WorldCollider,
  type WorldPoint,
} from "../dungeon/gridCollision";

const fade = THREE.MathUtils.smoothstep;
const sealScale = 1.02;
const scorchScale = 0.82;

// Shared by both renderers. The floor and the shaft use normal alpha so the
// ivory centre keeps its colour even against a brightly lit wall.
function panel(name: string, columns: number, rows: number, order: number) {
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const colors = new THREE.BufferAttribute(
    new Float32Array(geometry.attributes.position.count * 4),
    4,
  );
  geometry.setAttribute("color", colors);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
      fog: false,
    }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

// Collapse the two grid lines straddling a step onto its edge. Each
// tread keeps its own vertices there, so no triangle bridges the drop.
function snap(offset: number, center: number, cell: number, edges: number[]) {
  for (const edge of edges) {
    const delta = edge - center - offset;
    if (Math.abs(delta) <= cell + 1e-9) return edge - center;
  }
  return offset;
}

// Sweep the whole quad from the target to its final position. A wall
// blocks it when the two axes overlap at the same fraction of the sweep.
// Testing just the centre or the vertices would leak around corners.
function blocked(walls: WorldCollider[], left: number, right: number, near: number, far: number) {
  for (const { minX, maxX, minZ, maxZ } of walls) {
    if (
      minX >= Math.max(right, 0) ||
      maxX <= Math.min(left, 0) ||
      minZ >= Math.max(far, 0) ||
      maxZ <= Math.min(near, 0)
    )
      continue;
    const enterX = minX > 0 ? minX / right : maxX < 0 ? maxX / left : 0;
    const enterZ = minZ > 0 ? minZ / far : maxZ < 0 ? maxZ / near : 0;
    const exitX = left > 0 ? maxX / left : right < 0 ? minX / right : 1;
    const exitZ = near > 0 ? maxZ / near : far < 0 ? minZ / far : 1;
    if (Math.max(enterX, enterZ) < Math.min(exitX, exitZ, 1)) return true;
  }
  return false;
}

function project(
  mesh: ReturnType<typeof panel>,
  scorch: boolean,
  side: number,
  depth: number,
  size: number,
  walls: WorldCollider[],
  raised: boolean,
) {
  const { geometry } = mesh;
  const n = geometry.parameters.widthSegments;
  const cell = size / n;
  const position = geometry.getAttribute("position");
  const tint = geometry.getAttribute("color");
  const index = geometry.index!;
  const color = new THREE.Color();
  const rim = new THREE.Color(0xe9bc5f);
  let count = 0;
  for (let i = 0; i < position.count; i++) {
    const col = i % (n + 1);
    const row = Math.floor(i / (n + 1));
    const u = col / n - 0.5,
      v = 0.5 - row / n;
    if (raised) {
      const dx = u * size,
        dy = v * size;
      position.setXYZ(
        i,
        snap(dx, side, cell, stairProfile.sides) / size,
        snap(dy, depth, cell, stairProfile.edges) / size,
        stairProfile.height(side + dx, depth + dy),
      );
    } else position.setXYZ(i, u, v, 0);
    const x = 2 * position.getX(i),
      z = 2 * position.getY(i);
    if (scorch) {
      const grain = 0.5 + 0.5 * Math.sin(i * 19.45 + Math.cos(i * 32));
      const d = Math.hypot(x, z) + grain * 0.16;
      tint.setXYZW(i, 0.044 + grain * 0.05, 0.021, 0.008, 1 - fade(d, 0.45, 1));
    } else {
      const d = Math.hypot(x, z);
      color.setRGB(2.8, 2.48, 1.72).lerp(rim, fade(d, 0.74, 1));
      tint.setXYZW(i, color.r, color.g, color.b, 1 - fade(d, 0.81, 1));
    }

    if (!row || !col) continue;
    const a = i - n - 2,
      b = i - 1,
      d = a + 1;
    const h = position.getZ(i);
    if (h !== position.getZ(a) || h !== position.getZ(b) || h !== position.getZ(d)) continue;
    if (
      walls.length &&
      blocked(
        walls,
        position.getX(a) * size,
        position.getX(i) * size,
        position.getY(i) * size,
        position.getY(a) * size,
      )
    )
      continue;
    index.array[count++] = a;
    index.array[count++] = b;
    index.array[count++] = d;
    index.array[count++] = b;
    index.array[count++] = i;
    index.array[count++] = d;
  }
  geometry.setDrawRange(0, count);
  position.needsUpdate = tint.needsUpdate = index.needsUpdate = true;
}

export class SunColumn {
  readonly shaft = panel("Sun column", 32, 1, 2);
  readonly tile = panel("Sun seal", 24, 24, 1);
  readonly scorch = panel("Sun scorch", 32, 32, 0);
  private side = 0;
  private depth = 0;
  private width = 0;
  private raised = false;
  private base = 0;
  private readonly nearby: WorldCollider[] = [];
  private readonly walls: WorldCollider[] = [];

  constructor() {
    const color = new THREE.Color();
    const rim = new THREE.Color(0.67, 0.48, 0.15);
    for (const mesh of [this.tile, this.scorch]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.018;
      project(mesh, mesh === this.scorch, 0, 0, 0, this.walls, false);
    }
    const position = this.shaft.geometry.getAttribute("position");
    const tint = this.shaft.geometry.getAttribute("color");
    for (let i = 0; i < position.count; i++) {
      const x = Math.abs(2 * position.getX(i));
      // The dungeon grades linear values through ACES. Keep the white
      // stripe narrow and let the walls show through the outer gold.
      color.setRGB(3.8, 3.55, 3.02).lerp(rim, fade(x, 0.12, 0.59));
      color.r += 0.55 * (1 - fade(x, 0.32, 0.86));
      tint.setXYZW(i, color.r, color.g, color.b, 1 - 0.81 * fade(x, 0.45, 1.09));
    }
  }

  private updateWalls(center: WorldPoint, yaw: number) {
    if (!this.walls.length && !this.nearby.length) return false;
    const c = Math.round(Math.cos(yaw)),
      s = Math.round(Math.sin(yaw));
    let changed = this.walls.length !== this.nearby.length;
    for (let i = 0; i < this.nearby.length; i++) {
      // Every landing is cardinal. Express both opposite corners in the
      // panel axes, relative to the target, before testing the grid.
      const box = this.nearby[i]!;
      const x1 = box.minX - center.x,
        x2 = box.maxX - center.x;
      const z1 = box.minZ - center.z,
        z2 = box.maxZ - center.z;
      const u1 = c * x1 - s * z1,
        u2 = c * x2 - s * z2;
      const v1 = -s * x1 - c * z1,
        v2 = -s * x2 - c * z2;
      const minX = Math.min(u1, u2),
        maxX = Math.max(u1, u2);
      const minZ = Math.min(v1, v2),
        maxZ = Math.max(v1, v2);
      const w = this.walls[i];
      if (w && w.minX === minX && w.maxX === maxX && w.minZ === minZ && w.maxZ === maxZ) continue;
      if (w) {
        w.minX = minX;
        w.maxX = maxX;
        w.minZ = minZ;
        w.maxZ = maxZ;
      } else this.walls.push({ minX, maxX, minZ, maxZ });
      changed = true;
    }
    this.walls.length = this.nearby.length;
    this.nearby.length = 0;
    return changed;
  }

  place(
    center: WorldPoint,
    width: number,
    landing?: StairLanding,
    clearance?: EnemyClearance,
    grille?: THREE.Mesh,
  ) {
    const radius = (width * sealScale) / 2;
    const side = landing?.side(center) ?? 0;
    const depth = landing?.depth(center) ?? 0;
    const raised = !!landing && stairProfile.overlaps(side, depth, radius);
    const yaw = raised ? landing.yaw : 0;
    clearance?.wallsAround(center, radius, this.nearby);
    if (landing) {
      if (!clearance)
        for (const wall of landing.colliders)
          if (overlapsWorldCollider(center, radius, wall)) this.nearby.push(wall);
      for (const wall of landing.jambs)
        if (overlapsWorldCollider(center, radius, wall)) this.nearby.push(wall);
      if (
        grille?.visible &&
        grille.position.y < 0.01 &&
        overlapsWorldCollider(center, radius, landing.shutter)
      )
        this.nearby.push(landing.shutter);
    }
    const changed = this.updateWalls(center, yaw);
    const projectedWidth = raised || this.walls.length ? width : 0;
    if (
      !changed &&
      this.width === projectedWidth &&
      raised === this.raised &&
      (!raised || (this.side === side && this.depth === depth && this.tile.rotation.y === yaw))
    )
      return this.base;
    this.side = side;
    this.depth = depth;
    this.width = projectedWidth;
    this.raised = raised;
    this.base = raised ? stairProfile.height(side, depth) : 0;
    for (const mesh of [this.tile, this.scorch]) {
      mesh.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
      // The projecting stone lip stands 4.5 mm above each tread.
      mesh.position.y = raised ? 0.006 : 0.018;
      const scorch = mesh === this.scorch;
      const scale = scorch ? scorchScale : sealScale;
      project(mesh, scorch, side, depth, width * scale, this.walls, raised);
    }
    return this.base;
  }

  update(
    frame: number,
    width: number,
    height: number,
    yaw: number,
    strength: number,
    reduced: boolean,
  ) {
    const { shaft, tile, scorch } = this;
    const close = THREE.MathUtils.clamp((frame - 96) / 41, 0, 1);
    const light = reduced
      ? fade(frame, 32, 54)
      : 0.12 * fade(frame, 39, 40) + 0.88 * fade(frame, 42, 43);
    const beam = light * (1 - fade(close, reduced ? 0 : 0.76, 1));
    // A late change to reduced motion holds the current width, even if
    // the column has already narrowed to a thread.
    const span = reduced ? (shaft.visible ? shaft.scale.x : width * 0.8) : width * (1 - close);
    shaft.visible = beam > 0;
    shaft.rotation.y = yaw;
    shaft.position.y = (height + this.base) / 2;
    shaft.scale.set(span, height - this.base, 1);
    const core = reduced ? 0.32 : 1 - fade(close, 0, 1) * 0.91;
    shaft.material.color.setRGB(core, core * (1 - close * 0.38), core * (1 - close * 0.84));
    shaft.material.opacity = strength * beam * (reduced ? 0.43 : 0.96);

    const ground = fade(frame, 22, reduced ? 38 : 25) * (1 - fade(frame, 87, 111));
    tile.visible = ground > 0;
    tile.scale.set(width * sealScale, width * sealScale, 1);
    tile.material.color.setScalar(reduced ? 0.41 : 1);
    tile.material.opacity = strength * ground * (reduced ? 0.48 : 0.96);
    scorch.visible = frame > 92;
    scorch.scale.set(width * scorchScale, width * scorchScale, 1);
    scorch.material.opacity = strength * 0.86 * fade(frame, 92, 117) * (1 - fade(frame, 144, 166));
    return (ground * 0.28 + beam * 0.72) * strength * (reduced ? 0.35 : 1);
  }
}
