import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { ShotgunRoom } from "./ShotgunSurface";
import { LIQUID_SURFACE_Y } from "./LiquidSectionKit";

const capacity = 180;
const fans = [20, 10, 6, 6, 6];
const stride = fans.reduce((total, count) => total + 1 + count, 0);
const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;

function mark() {
  return {
    center: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    color: new THREE.Color(),
    age: 0,
    life: 0,
    water: false,
    landed: false,
    angle: 0,
    skid: 0,
    radius: 0,
    seed: 0,
    left: 0,
    right: 0,
    low: 0,
    high: 0,
    // Local tangent, bitangent, delayed gravity and meniscus brightness.
    shape: new Float32Array(stride * 4),
  };
}

// Store the footprint at impact. Only the extent and wetness change after that.
// Each fan has its own perimeter, with small beads ahead of the leading edge.
export class ImpactStains {
  private readonly marks = Array.from({ length: capacity }, mark);
  private cursor = 0;
  private readonly positions = new THREE.BufferAttribute(
    new Float32Array(capacity * stride * 3),
    3,
  );
  private readonly normals = new THREE.BufferAttribute(new Float32Array(capacity * stride * 3), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(capacity * stride * 4), 4);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  constructor() {
    const g = new THREE.BufferGeometry();
    const indices: number[] = [];
    for (let i = 0; i < capacity; i++) {
      let base = i * stride;
      for (const n of fans) {
        for (let j = 0; j < n; j++) indices.push(base, base + j + 1, base + 1 + ((j + 1) % n));
        base += n + 1;
      }
    }
    g.setIndex(indices);
    g.setAttribute("position", this.positions.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", this.normals.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", this.colors.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        roughness: 0.61,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    );
    this.mesh.name = "Running stains";
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.warmup(false);
  }
  warmup(on: boolean) {
    this.mesh.visible = on;
    this.mesh.geometry.setDrawRange(0, on ? 3 : 0);
  }
  private sameFloor(room: ShotgunRoom, x: number, z: number, liquid: boolean) {
    if (!isFloorCell(room.dungeon, x, z)) return false;
    const masks = room.props?.liquidKit?.masks;
    const index = z * room.dungeon.width + x;
    return liquid === !!(masks?.pools[index] || masks?.lakes[index]);
  }
  land(
    room: ShotgunRoom,
    p: THREE.Vector3,
    n: THREE.Vector3,
    v: THREE.Vector3,
    r: number,
    color: number,
    delay: number,
    seed: number,
  ) {
    const { tile, dungeon, floor = 0 } = room;
    const i = (p.x + n.x * 0.01) / tile + dungeon.width / 2,
      j = (p.z + n.z * 0.01) / tile + dungeon.height / 2;
    const x = Math.floor(i),
      z = Math.floor(j);
    if (!isFloorCell(dungeon, x, z)) return;
    const wall = n.y === 0;
    const masks = room.props?.liquidKit?.masks;
    const index = z * dungeon.width + x;
    const liquid = !wall && !!(masks?.pools[index] || masks?.lakes[index]);
    if (liquid && (room.mood === "molten" || room.mood === "obsidian")) return;
    const m = this.marks[this.cursor++ % capacity]!;
    m.water = liquid && room.mood !== "frost";
    m.life = m.water ? 1.36 : 8 + seed * 4;
    m.age = -delay;
    m.center.copy(p).addScaledVector(n, 0.003 + (liquid ? LIQUID_SURFACE_Y + 0.004 : 0));
    m.normal.copy(n);
    m.color.setHex(color);
    // u cross v = receiver normal. On a wall, v is always up.
    const a = wall ? v.x * n.z - v.z * n.x : v.x;
    const b = wall ? v.y : -v.z;
    m.angle = Math.atan2(b, a);
    m.skid = m.water
      ? 1.1
      : room.mood === "frost" && !wall
        ? 2.6
        : 1 + Math.min(1.12, Math.hypot(a, b) * 0.08);
    const reach = Math.min(tile * 0.42, r * 4);
    let left = -reach,
      right = reach,
      low = -reach,
      high = reach;
    if (wall) {
      // Extend across a seam only when the wall continues on the next cell.
      const fraction = n.x ? (n.x > 0 ? 1 - j + z : j - z) : n.z > 0 ? i - x : 1 - i + x;
      for (let side = -1; side <= 1; side += 2) {
        const col = x + side * n.z,
          row = z - side * n.x;
        if (isFloorCell(dungeon, col, row) && !isFloorCell(dungeon, col - n.x, row - n.z)) continue;
        if (side < 0) left = -fraction * tile;
        else right = (1 - fraction) * tile;
      }
      low = floor + 0.005 - p.y;
      high = floor + room.height - 0.014 - p.y;
    } else {
      // Follow uninterrupted paving across a seam. When two edges meet,
      // also check the diagonal so the fan cannot bridge an open corner.
      left = (x - i) * tile;
      right = left + tile;
      high = (j - z) * tile;
      low = high - tile;
      const side = i - x < 0.5 ? -1 : 1;
      const row = j - z < 0.5 ? -1 : 1;
      const crossX = this.sameFloor(room, x + side, z, liquid);
      const crossZ = this.sameFloor(room, x, z + row, liquid);
      if (crossX) {
        if (side < 0) left -= tile;
        else right += tile;
      }
      if (crossZ && (!crossX || this.sameFloor(room, x + side, z + row, liquid))) {
        if (row < 0) high += tile;
        else low -= tile;
      }
    }
    // Snapshot contact bounds now. Build the fan when the drop lands,
    // spreading simultaneous kills over their actual flight times.
    m.landed = false;
    m.radius = r;
    m.seed = seed;
    m.left = left;
    m.right = right;
    m.low = low;
    m.high = high;
  }

  private shape(m: ReturnType<typeof mark>) {
    m.landed = true;
    const { angle, skid, radius: r, seed, left, right, low, high } = m;
    const wall = m.normal.y === 0;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    let k = 0;
    for (let f = 0; f < fans.length; f++) {
      const count = fans[f]!;
      const drip = f === 1 && wall;
      const base = f === 0 ? 0 : f === 1 ? -0.34 : 1.05 + 0.58 * Math.sin(seed * 79 + f * 19);
      const side = f === 0 ? 0 : (f % 2 ? 1 : -1) * (0.36 + 0.58 * Math.sin(f + seed * 7) ** 2);
      const radius = f === 0 ? 1 : f === 1 ? 0.52 : 0.07 + 0.16 * Math.cos(f * 13 + seed * 47) ** 2;
      for (let q = -1; q < count; q++) {
        const t = (q * Math.PI * 2) / count;
        const jitter =
          Math.sin(13 * t + seed * 127 + f) * 0.21 + Math.cos(3 * t + seed * 17) * 0.17;
        const edge = q < 0 ? 0 : radius * (1 + jitter);
        const along = (base + edge * Math.cos(t)) * skid;
        const across = side + edge * Math.sin(t) * (0.83 - 0.16 * Math.cos(t));
        const u = drip ? 0.43 * seed - 0.22 + edge * Math.cos(t) * 0.26 : c * along - s * across;
        const h = drip ? edge * Math.sin(t) * 0.44 : s * along + c * across;
        const y = clamp(r * h, low, high);
        m.shape[k++] = clamp(r * u, left, right);
        m.shape[k++] = y;
        m.shape[k++] = drip
          ? Math.max(low - y, -r * (1.9 + seed * 3.1) * (q < 0 ? 0.5 : 0.5 - 0.5 * Math.sin(t)))
          : 0;
        m.shape[k++] = q < 0 ? 0.69 : 0.19 + 1.11 * Math.max(0, Math.cos(t + angle - 1.4)) ** 5;
      }
    }
  }

  update(dt: number) {
    let count = 0,
      pending = false;
    for (const m of this.marks) {
      if (m.age >= m.life) continue;
      m.age += dt;
      if (m.age >= m.life) continue;
      pending = true;
      if (m.age < 0) continue;
      if (!m.landed) this.shape(m);
      const { age, life, water, center, normal: n, color } = m;
      const f = age / life;
      const size = water
        ? 0.23 + 0.77 * smooth(f, 0, 1)
        : 0.38 + 0.45 * smooth(age, 0, 0.09) + 0.17 * smooth(age, 0.09, 1.35);
      const run = smooth(age, 0.08, 1.55);
      const wet = 1 - smooth(age, 0.28, 4.5);
      const alpha = water ? 0.68 * (1 - f) ** 2 : 0.81 * (1 - smooth(f, 0.82, 1));
      const shape = m.shape;
      for (let i = 0; i < stride; i++) {
        const k = i * 4;
        const u = shape[k]! * size,
          v = shape[k + 1]! * size + run * shape[k + 2]!;
        this.positions.setXYZ(
          count,
          center.x + u * (n.z + n.y),
          center.y + v * (1 - n.y),
          center.z - u * n.x - v * n.y,
        );
        this.normals.setXYZ(count, n.x, n.y, n.z);
        const value = 0.105 + wet * shape[k + 3]! * 0.88;
        this.colors.setXYZW(
          count++,
          color.r * value,
          color.g * value,
          color.b * value,
          i === 0 ? alpha : water ? alpha * 0.23 : alpha * (0.56 + 0.36 * shape[k + 3]!),
        );
      }
    }
    this.mesh.visible = count > 0;
    this.mesh.geometry.setDrawRange(0, (count / stride) * (stride - fans.length) * 3);
    if (count) {
      this.positions.needsUpdate = this.normals.needsUpdate = this.colors.needsUpdate = true;
    }
    return pending;
  }
}
