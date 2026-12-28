import { breachPrintRadius } from "../dungeon/Breach";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { Flight, Support } from "./ImpactReceivers";
import * as THREE from "three";
import { isFloorCell } from "../dungeon/generateDungeon";
import type { ShotgunRoom } from "./ShotgunSurface";
import { LIQUID_SURFACE_Y } from "./LiquidSectionKit";

// A small, neutral indirect term preserves the pigment in shadow. Keep
// the standard lighting pass for actual torch and muzzle reflections.
export function prepareFluidMaterial(material: THREE.MeshStandardMaterial, energy: number) {
  const ambient = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  ambient.needsUpdate = true;
  material.lightMap = ambient;
  material.lightMapIntensity = energy;
  tagOwnedMaterialTextures(material, [ambient]);
}

export const machineOil = { dark: 0x110e16, bright: 0x283656, bone: 0x9e7a44, mist: 0x27314d };
const capacity = 576;
const rim = 24;
const fans = [rim, 10, 8, 10, 8];
// A fine drop cannot spend the reserve for the next group of kills.
const primaryReserve = 96;
const stride = rim + fans.reduce((total, count) => total + 1 + count, 0);
const indicesPerMark = (stride - fans.length + rim) * 3;
const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;

function mark() {
  return {
    center: new THREE.Vector3(),
    support: undefined as Support | undefined,
    floor: 0,
    anchor: new THREE.Vector3(),
    face: new THREE.Vector3(),
    u: new THREE.Vector3(),
    v: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    color: new THREE.Color(),
    age: 0,
    radius: 0,
    pigment: 0,
    primary: false,
    transmission: 1,
    nextUpdate: 0,
    priority: 0,
    angle: NaN,
    life: 0,
    water: false,
    // Local tangent, bitangent, delayed gravity and meniscus brightness.
    shape: new Float32Array(stride * 4),
  };
}

// Store the footprint at impact. Only the extent and wetness change after that.
// Each fan has its own perimeter, with small beads ahead of the leading edge.
export class ImpactStains {
  private readonly marks = Array.from({ length: capacity }, mark);
  private cursor = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly ink = new THREE.Color();
  private readonly eye = new THREE.Vector3();
  private hasView = false;
  private readonly reusable: ReturnType<typeof mark>[] = [];
  private ranked = false;
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 1.7);

  view(camera?: THREE.PerspectiveCamera) {
    this.ranked = false;
    this.hasView = !!camera;
    if (!camera) return;
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    this.eye.setFromMatrixPosition(camera.matrixWorld);
  }
  private reserve(primary: boolean) {
    if (this.cursor < (primary ? capacity : capacity - primaryReserve))
      return this.marks[this.cursor++]!;
    // Rank at most once per frame, even for simultaneous landings.
    if (!this.ranked) {
      this.ranked = true;
      this.reusable.length = 0;
      for (let slot = 0; slot < this.cursor; slot++) {
        const m = this.marks[slot]!;
        if (m.age >= m.life) m.priority = Infinity;
        else {
          if (!this.hasView) continue;
          this.bounds.center.copy(m.center);
          if (this.frustum.intersectsSphere(this.bounds)) continue;
          m.priority = m.age + Math.min(90, this.eye.distanceToSquared(m.center) * 0.1);
        }
        this.reusable.push(m);
      }
      this.reusable.sort((a, b) => a.priority - b.priority);
    }
    return this.reusable.pop();
  }
  private readonly positions = new THREE.BufferAttribute(
    new Float32Array(capacity * stride * 3),
    3,
  );
  private readonly normals = new THREE.BufferAttribute(new Float32Array(capacity * stride * 3), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(capacity * stride * 4), 4);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  constructor() {
    const g = new THREE.BufferGeometry();
    const indices = new Uint16Array(capacity * indicesPerMark);
    let index = 0;
    for (let i = 0; i < capacity; i++) {
      let base = i * stride;
      for (const n of fans) {
        for (let j = 0; j < n; j++) {
          const a = base + j + 1,
            b = base + 1 + ((j + 1) % n);
          indices[index++] = base;
          indices[index++] = a;
          indices[index++] = b;
          if (base === i * stride) {
            // A separate narrow rim keeps a wet glint from interpolating
            // across the whole print like a bright triangular wedge.
            indices[index++] = a;
            indices[index++] = a + rim;
            indices[index++] = b + rim;
            indices[index++] = a;
            indices[index++] = b + rim;
            indices[index++] = b;
          }
        }
        if (base === i * stride) base += rim;
        base += n + 1;
      }
    }
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    g.setAttribute("position", this.positions.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(capacity * stride * 2), 2));
    g.setAttribute("normal", this.normals.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", this.colors.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        roughness: 0.47,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    );
    prepareFluidMaterial(this.mesh.material, 3.18);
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
    flight?: Flight,
    primary = false,
  ) {
    const { tile, dungeon, floor = 0 } = room;
    const i = (p.x + n.x * 0.01) / tile + dungeon.width / 2,
      j = (p.z + n.z * 0.01) / tile + dungeon.height / 2;
    const x = Math.floor(i),
      z = Math.floor(j);
    if (!isFloorCell(dungeon, x, z)) return;
    const support = flight?.support;
    if (!support && dungeon.hiddenRoom) {
      r = breachPrintRadius(dungeon, dungeon.hiddenRoom, tile, p.x, p.y - floor, p.z, n, r);
      if (r < 0.002) return;
    }
    const face = support ? flight!.localNormal : n;
    const wall = face.y === 0;
    const masks = room.props?.liquidKit?.masks;
    const index = z * dungeon.width + x;
    const liquid = !support && n.y > 0 && !wall && !!(masks?.pools[index] || masks?.lakes[index]);
    if (liquid && (room.mood === "molten" || room.mood === "obsidian")) return;
    // Consolidate coalescing drops only on the same rigid face. Do not
    // reset their spread or lift a dry stain off the surface.
    const packed = this.cursor >= capacity;
    // Keep the receiver visible through successive layers. Estimate the
    // fraction already wet using only coplanar prints on this rigid face.
    let coverage = 0;
    const start = support || (packed && primary) ? 0 : Math.max(0, this.cursor - 48);
    for (let k = this.cursor - 1; k >= start; k--) {
      const old = this.marks[k]!;
      if (old.age >= old.life || old.water || old.support !== support || old.normal.dot(n) < 0.999)
        continue;
      const distance = old.center.distanceToSquared(p);
      if (distance > (old.radius + r) ** 2) continue;
      const gap =
        (old.center.x - p.x) * n.x + (old.center.y - p.y) * n.y + (old.center.z - p.z) * n.z;
      if (Math.abs(gap) > 0.014) continue;
      if (old.pigment === color)
        coverage +=
          Math.min(1, (old.radius * old.radius) / (r * r)) * (1 - distance / (old.radius + r) ** 2);
      if (primary && !packed) continue;
      if (!primary && (old.pigment !== color || old.radius < r * 0.86)) continue;
      if (distance > (old.radius * (primary ? 0.98 : 0.52)) ** 2) continue;
      if (primary) {
        old.transmission = 1;
        old.color.lerp(this.ink.setHex(color), 0.9);
        old.pigment = color;
      }
      if (old.age > 2.9) old.age = 2.9;
      old.nextUpdate = 0;
      return;
    }
    const m = this.reserve(primary);
    if (!m) return;
    m.radius = r;
    m.transmission = 1 / (1 + 1.45 * coverage * (1 + coverage));
    // The fresh wet edge stays distinct even on a dry print.
    if (primary) m.transmission = Math.max(m.transmission, support ? 0.24 : 0.53);
    m.primary = primary;
    m.pigment = color;
    m.nextUpdate = 0;
    m.support = support;
    m.floor = floor;
    m.face.copy(face);
    m.anchor.copy(p);
    if (support) {
      m.anchor.y -= floor;
      m.anchor.applyMatrix4(support.inverse);
    }
    m.water = liquid && room.mood !== "frost";
    m.life = m.water ? 1.85 : Infinity;
    m.age = -delay;
    m.center.copy(p).addScaledVector(n, 0.003 + (liquid ? LIQUID_SURFACE_Y + 0.004 : 0));
    m.normal.copy(n);
    if (support) m.anchor.addScaledVector(face, 0.006);
    this.align(m);
    m.color.setHex(color);
    // Keep the transmitted red at the rim. Deeper pools absorb it.
    if (m.color.r > m.color.g * 5 && m.color.r > m.color.b * 4)
      m.color.multiply(this.ink.setRGB(0.47, 2.1, 1.8));
    // u cross v = receiver normal. On a wall, v is always up.
    const a = v.dot(m.u),
      b = v.dot(m.v);
    const angle = Math.atan2(b, a);
    r *= clamp(0.81 + Math.abs(v.dot(n)) * 0.022, 0.8, 1.22);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const skid = m.water
      ? 1.1
      : room.mood === "frost" && !wall
        ? 2.6
        : 1 + Math.min(0.82, Math.hypot(a, b) * 0.055);
    const reach = Math.min(tile * 0.42, r * 4);
    let left = -reach,
      right = reach,
      low = -reach,
      high = reach;
    if (support) {
      const u = face.y ? m.anchor.x : m.anchor.x * face.z - m.anchor.z * face.x;
      const h = face.y ? -m.anchor.z * face.y : m.anchor.y;
      const w = face.x ? support.half.z : support.half.x;
      const height = face.y ? support.half.z : support.half.y;
      left = -w - u;
      right = w - u;
      low = -height - h;
      high = height - h;
    } else if (wall) {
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
    if (!support && face.y < 0) {
      const t = low;
      low = -high;
      high = -t;
    }
    let k = 0;
    for (let f = 0; f < fans.length; f++) {
      const count = fans[f]!;
      // Each wall rivulet has a continuous channel and a round pendant
      // bead. Both use the same travel, including at the bottom of a leaf.
      const run = wall && f > 0;
      const bead = run && f % 2 === 0;
      const wide = f <= 2;
      const offset = wide ? 0.37 * seed - 0.27 : 0.59 - 0.28 * seed;
      const down = Math.min(-low, r * (wide ? 1.1 + seed * 2.35 : 0.77 + (1 - seed) * 1.46));
      const width = wide ? 0.055 + 0.035 * seed : 0.038 + 0.026 * seed;
      const base = f === 0 ? 0 : f === 1 ? -0.24 : 1.14 + 0.56 * Math.sin(seed * 79 + f * 19);
      const side = f === 0 ? 0 : (f % 2 ? 1 : -1) * (0.31 + 0.53 * Math.sin(f + seed * 7) ** 2);
      const radius =
        f === 0 ? 1 : f === 1 ? 0.51 : 0.084 + 0.096 * Math.cos(f * 13 + seed * 47) ** 2;
      for (let q = -1; q < count; q++) {
        const t = (q * Math.PI * 2) / count;
        const dx = q < 0 ? 0 : Math.cos(t),
          dy = q < 0 ? 0 : Math.sin(t);
        let u: number,
          h: number,
          fall = 0;
        if (run) {
          const fraction = bead ? 1 : (1 - dy) * 0.5;
          const bend = 0.08 * Math.sin(seed * 97 + (wide ? 0 : 3)) * fraction;
          u = offset + bend + width * dx * (bead ? 1.52 : 0.69 + 0.27 * dy);
          h = dy * (bead ? width * 1.95 : 0.119);
          fall = -down * fraction;
        } else {
          // Low-frequency lobes follow the incoming tangent. A second,
          // smaller scale breaks up their edges without radial spikes.
          const edge =
            radius *
            (0.78 +
              0.124 * Math.sin(3 * t + seed * 19 + f) +
              0.086 * Math.cos(5 * t + seed * 53) +
              0.049 * Math.sin(8 * t + seed * 27));
          const along = (base + edge * dx) * skid;
          const across = side + edge * dy * (0.86 - 0.18 * dx);
          u = c * along - s * across;
          h = s * along + c * across;
        }
        if (!f && q >= 0) {
          const outer = k + rim * 4;
          m.shape[outer] = clamp(r * u, left, right);
          m.shape[outer + 1] = clamp(r * h, low, high);
          m.shape[outer + 2] = 0;
          const ridge = 0.5 + 0.5 * Math.sin(t * 5 + seed * 41);
          const width = 0.068 + 0.18 * ridge;
          const slope = 0.77 * (s * dx + c * dy) - 0.64 * (c * dx - s * dy);
          m.shape[outer + 3] = (0.24 + 0.76 * ridge) * (slope > 0 ? slope ** 2 : 0.38 * slope ** 4);
          u *= 1 - width;
          h *= 1 - width;
        }
        const y = clamp(r * h, low, high);
        m.shape[k++] = clamp(r * u, left, right);
        m.shape[k++] = y;
        m.shape[k++] = Math.max(low - y, fall);
        m.shape[k++] = q < 0 || f === 0 ? 0 : 0.69 * Math.max(0, dy * 0.71 - dx * 0.7) ** 5;
      }
      if (!f) k += rim * 4;
    }
  }

  private align(m: ReturnType<typeof mark>) {
    const { face: n, support } = m;
    if (n.y && (n.x || n.z)) m.u.set(n.z, 0, -n.x).normalize();
    else m.u.set(n.z + Math.abs(n.y), 0, -n.x);
    m.v.crossVectors(n, m.u);
    if (!support) return;
    support.sync();
    m.center.copy(m.anchor).applyMatrix4(support.pose);
    m.center.y += m.floor;
    m.normal.copy(n).transformDirection(support.pose);
    m.u.applyMatrix4(support.pose).sub(support.center);
    m.v.applyMatrix4(support.pose).sub(support.center);
  }
  update(dt: number) {
    let first = Infinity,
      last = 0,
      active = false;
    for (let slot = 0; slot < this.cursor; slot++) {
      const m = this.marks[slot]!;
      if (m.age >= m.life) continue;
      m.age += dt;
      let count = slot * stride;
      const alive = m.age < m.life;
      if (alive) active = true;
      const joint = m.support?.hinge;
      const angle = joint ? joint.rotation.x + joint.rotation.y : 0;
      if (alive && m.age < m.nextUpdate && m.angle === angle) continue;
      first = Math.min(first, count);
      last = count + stride;
      if (!alive) {
        for (let j = 0; j < stride; j++) this.positions.setXYZ(count + j, 0, 0, 0);
        continue;
      }
      if (joint) this.align(m);
      m.angle = angle;
      // Once the splash settles, dry slowly. Stagger uploads by age.
      m.nextUpdate =
        m.age >= 6 ? Infinity : m.age + (m.age < 0.15 ? 0 : m.age < 2.9 ? 0.032 : 0.103);
      const { age, life, water, center, normal: n, color } = m;
      const f = age / life;
      const size = water
        ? 0.23 + 0.77 * smooth(f, 0, 1)
        : 0.38 + 0.45 * smooth(age, 0, 0.09) + 0.17 * smooth(age, 0.09, 1.35);
      const run = smooth(age, 0.04, 2.9);
      const wet = 1 - smooth(age, 0.45, 6);
      const oil = m.pigment === machineOil.bright || m.pigment === machineOil.dark;
      const alpha = water
        ? 0.68 * (1 - f) ** 2
        : (m.primary ? (oil ? 0.88 : 0.64) : 0.47) * (m.support ? 0.7 : 1) * m.transmission;
      const edgeScale = (0.36 * wet) / Math.max(0.015, m.radius);
      const fresh = 1 - smooth(age, 0.6, 1.55);
      // Only the exposed lip of a pool reflects light. Stacked oil
      // prints otherwise add up to a silver patch under the torch.
      const shineGain = oil ? 0.26 + 0.32 * fresh : 0.13 + 0.39 * fresh;
      const shape = m.shape;
      for (let i = 0; i < stride; i++) {
        const k = i * 4;
        const u = shape[k]! * size,
          v = shape[k + 1]! * size + run * shape[k + 2]!;
        this.positions.setXYZ(
          count,
          center.x + u * m.u.x + v * m.v.x,
          center.y + u * m.u.y + v * m.v.y,
          center.z + u * m.u.z + v * m.v.z,
        );
        // The meniscus curves towards the perimeter. Only this edge
        // catches a sharp reflection. The centre lets the grain show.
        const lip = shape[k + 3]!;
        const du = u * edgeScale,
          dv = shape[k + 1]! * edgeScale;
        this.normals.setXYZ(
          count,
          n.x + m.u.x * du + m.v.x * dv,
          n.y + m.u.y * du + m.v.y * dv,
          n.z + m.u.z * du + m.v.z * dv,
        );
        const edge = wet * lip * (oil ? m.transmission : 1);
        const value = (n.y > 0.7 ? 0.038 : 0.062) + wet * (oil ? 0.105 : 0.167) + edge * 0.21;
        const shine = edge * shineGain;
        this.colors.setXYZW(
          count++,
          color.r * value + shine * 0.78,
          color.g * value + shine * 0.85,
          color.b * value + shine,
          i === 0
            ? alpha
            : water
              ? alpha * 0.23
              : Math.min(
                  0.9,
                  alpha * (i <= rim ? 0.72 : i <= 2 * rim ? 0.39 : 0.79) +
                    (m.primary ? 0.62 : 0.29) * edge,
                ),
        );
      }
    }
    this.mesh.visible = active;
    this.mesh.geometry.setDrawRange(0, this.cursor * indicesPerMark);
    if (last)
      for (const attr of [this.positions, this.normals, this.colors]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(first * attr.itemSize, (last - first) * attr.itemSize);
        attr.needsUpdate = true;
      }
    return active;
  }
}
