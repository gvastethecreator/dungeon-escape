import * as THREE from "three";
import { stairProfile, type StairLanding } from "./FloorStair";
import type { WorldPoint } from "../dungeon/gridCollision";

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

function project(
  mesh: ReturnType<typeof panel>,
  scorch: boolean,
  side: number,
  depth: number,
  diameter: number,
) {
  const { geometry } = mesh;
  const n = geometry.parameters.widthSegments;
  const cell = diameter / n;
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
    if (diameter) {
      const dx = u * diameter,
        dy = v * diameter;
      position.setXYZ(
        i,
        snap(dx, side, cell, stairProfile.sides) / diameter,
        snap(dy, depth, cell, stairProfile.edges) / diameter,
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
  private base = 0;

  constructor() {
    const color = new THREE.Color();
    const rim = new THREE.Color(0.67, 0.48, 0.15);
    for (const mesh of [this.tile, this.scorch]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.018;
      project(mesh, mesh === this.scorch, 0, 0, 0);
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

  place(center: WorldPoint, width: number, landing?: StairLanding) {
    const side = landing?.side(center) ?? 0;
    const depth = landing?.depth(center) ?? 0;
    const raised = landing && stairProfile.overlaps(side, depth, (width * sealScale) / 2);
    if (!raised && !this.width) return 0;
    const yaw = raised ? landing.yaw : 0;
    if (
      raised &&
      this.width === width &&
      this.side === side &&
      this.depth === depth &&
      this.tile.rotation.y === yaw
    )
      return this.base;
    this.side = side;
    this.depth = depth;
    this.width = raised ? width : 0;
    this.base = raised ? stairProfile.height(side, depth) : 0;
    for (const mesh of [this.tile, this.scorch]) {
      mesh.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
      // The projecting stone lip stands 4.5 mm above each tread.
      mesh.position.y = raised ? 0.006 : 0.018;
      const scorch = mesh === this.scorch;
      project(mesh, scorch, side, depth, this.width * (scorch ? scorchScale : sealScale));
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
