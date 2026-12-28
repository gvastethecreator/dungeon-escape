import * as THREE from "three";
import { ENEMY_HARD_CAP } from "../game/DifficultyDirector";
import type { CreatureReaction } from "./PowerReactions";

const ease = THREE.MathUtils.smoothstep;
const grain = (n: number) => 0.5 + 0.5 * Math.sin(n * 43.51 + Math.cos(n * 25.2) * 5);

// Shared edges tessellate the pose exactly during the hold. On release each
// cell splits into a tented front and back around the same ragged perimeter.
function fracture(cols: number, rows: number, slash = 0) {
  const points = Array.from({ length: (cols + 1) * (rows + 1) }, (_, i) => {
    const x = i % (cols + 1),
      y = Math.floor(i / (cols + 1));
    const u = (x + (x > 0 && x < cols ? (grain(i) - 0.5) * 0.65 : 0)) / cols;
    let v = y / rows;
    if (y > 0 && y < rows)
      v = slash
        ? (y === 1 ? 0.37 : 0.63) + slash * (u - 0.5) * 0.56
        : (y + (grain(i + 19) - 0.5) * 0.71) / rows;
    return { u, v };
  });
  return Array.from({ length: cols * rows }, (_, i) => {
    const row = Math.floor(i / cols),
      j = i + row;
    const rim = [points[j]!, points[j + 1]!, points[j + cols + 2]!, points[j + cols + 1]!];
    const u = rim.reduce((sum, p) => sum + p.u, 0) * 0.25,
      v = rim.reduce((sum, p) => sum + p.v, 0) * 0.25;
    return { rim, u, v, row, seed: grain(i + 12) };
  });
}
const cuts = [fracture(1, 3, -1), fracture(1, 3, 1)] as const;
const hold = fracture(1, 1),
  cluster = fracture(3, 3),
  shock = fracture(5, 4),
  pyre = fracture(8, 3),
  ice = fracture(6, 4);
const perPiece = 6;
const capacity = ENEMY_HARD_CAP * pyre.length * perPiece;
const order = [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 1, 0, 5, 2, 1, 5, 3, 2, 5, 0, 3, 5];
function dynamic(stride: number) {
  return new THREE.BufferAttribute(new Float32Array(capacity * stride), stride).setUsage(
    THREE.DynamicDrawUsage,
  );
}

export class SpriteFragments {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly vertices = dynamic(3);
  private readonly uv = dynamic(2);
  private readonly color = dynamic(3);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private count = 0;
  constructor(map: THREE.Texture) {
    this.geometry.setAttribute("position", this.vertices);
    this.geometry.setAttribute("uv", this.uv);
    this.geometry.setAttribute("color", this.color);
    const indices = new Uint16Array((capacity / perPiece) * order.length);
    for (let i = 0; i < indices.length; i++)
      indices[i] = Math.floor(i / order.length) * perPiece + order[i % order.length]!;
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        map,
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaTest: 0.24,
      }),
    );
    this.mesh.name = "Fractured creature silhouettes";
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  warmup(visible: boolean) {
    this.mesh.visible = visible;
    if (visible) this.geometry.setDrawRange(0, 3);
  }
  begin() {
    this.count = 0;
  }
  breakPose(fx: CreatureReaction, reduced: boolean, distance: number) {
    const d = fx.death,
      t = d.age;
    if (!d.cause || t > 1.32) return;
    const fire = d.cause === "fire",
      cut = d.cause === "brand";
    let tiles = shock;
    if (d.crowd) tiles = t < -0.03 ? hold : cluster;
    else if (cut) tiles = cuts[fx.sign > 0 ? 1 : 0];
    else if (d.ice) tiles = ice;
    else if (fire) tiles = pyre;
    const m = d.pose.elements,
      frame = d.frame;
    const motion = reduced ? 0.24 : 1;
    const speed = motion * d.force;
    // Keep a point-blank burst out of the eye, even if the player dashes through it.
    const clearance = ease(distance, 0.22, 0.96);
    const heat = motion * clearance;
    const height = Math.hypot(m[4], m[5], m[6]),
      width = Math.hypot(m[0], m[1], m[2]);
    const radius = Math.min(1.65, Math.max(0.65, height));
    const faceX = m[8],
      faceZ = m[10];
    const roll = Math.atan2(m[1] * height, m[5] * width);
    for (const tile of tiles) {
      const { u, v, row, seed, rim } = tile;
      const q = (seed + fx.variation) % 1;
      const age = Math.max(
        0,
        t - (cut ? 0.094 + 0.03 * row : fire ? 0.17 * (1 - v) : 0.105 + 0.075 * q),
      );
      const open = ease(age, 0, 0.14);
      const collapse = ease(age, 0.59 + q * 0.18, 1.02 + 0.12 * q);
      const scale = (1 - collapse) * (1 - (cut ? 0.13 : 0.17) * open) * clearance;
      if (scale < 0.004) continue;
      const band = row - 1;
      const away = cut ? 0.66 + 0.35 * row : fire ? 0.22 + q * 0.42 : 0.53 + 1.43 * q;
      const throwDistance = Math.min(d.reach, away * speed * (1 - Math.exp(-4 * age)));
      const spread = cut
        ? -band * fx.sign * 0.58
        : fire
          ? (u - 0.5) * 0.82
          : (u - 0.5) * (1.47 + q * 1.61) + 0.32 * (q - 0.5);
      const side = radius * spread * speed * (1 - Math.exp(-6 * age));
      const dx = u - 0.5,
        dy = v - 0.5;
      const cx = d.center.x + dx * m[0] + dy * m[4] + fx.dx * throwDistance + fx.dz * side;
      const cz = d.center.z + dx * m[2] + dy * m[6] + fx.dz * throwDistance - fx.dx * side;
      const lift = fire ? 1.7 + q * 3.3 : cut ? 1.45 * band + 1.34 : 1.76 + 3.11 * v + 2.3 * q;
      const rise = motion * age * lift - age * age * (fire ? 4.9 : 8.7);
      const startY = d.center.y + dx * m[1] + dy * m[5];
      const floor = 0.017 + open * scale * radius * (cut ? 0.091 : 0.046);
      const y = Math.min(d.ceiling - 0.07, Math.max(floor, startY + rise));
      const spin =
        roll + motion * Math.min(age, 0.57) * (cut ? band * fx.sign * 1.93 : (q - 0.5) * 16);
      const ca = Math.cos(spin),
        sa = Math.sin(spin);
      const turn = motion * Math.min(age, 0.55) * (cut ? 2.1 + 0.52 * row : 4.3 + q * 6);
      const ct = Math.cos(turn),
        st = Math.sin(turn);
      const depth = open * scale * radius * (cut ? 0.083 : 0.055);
      const incandescent =
        heat * ease(t, -0.03, 0.07) * (1 - ease(age, 0.09, fire ? 0.88 : d.ice ? 0.71 : 0.53));
      const base = (1 - collapse) * (fire ? 0.048 : 1.05 + 0.45 * open);
      for (let k = 0; k < perPiece; k++) {
        const p = k < 4 ? rim[k]! : tile;
        const x = (p.u - u) * width * scale,
          h = (p.v - v) * height * scale;
        const across = x * ca - h * sa,
          vertical = x * sa + h * ca;
        const bulge = k < 4 ? 0 : k === 4 ? depth : -depth;
        const along = vertical * st + bulge * ct;
        const idx = this.count++;
        this.vertices.setXYZ(
          idx,
          cx + faceZ * across + faceX * along,
          Math.max(0.012, y + vertical * ct - bulge * st),
          cz - faceX * across + faceZ * along,
        );
        this.uv.setXY(idx, frame.x + p.u * frame.z, frame.y + p.v * frame.w);
        const rimLight = k < 4 ? 1 : 0.055;
        const glow = incandescent * (fire ? 5 + q * 12 : cut ? 7 : 3 + q * 4) * rimLight;
        const shade = base * (k === 5 ? 0.54 : 1);
        if (d.ice)
          this.color.setXYZ(
            idx,
            shade * 0.43 + glow * 0.34,
            shade + glow * 1.7,
            shade * 2.7 + glow * 4,
          );
        else
          this.color.setXYZ(
            idx,
            shade + glow * 4,
            shade + glow * (cut ? 1.8 : 0.73),
            shade + glow * 0.08,
          );
      }
    }
  }
  end() {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, (this.count / perPiece) * order.length);
    if (this.count) {
      this.update(this.vertices);
      this.update(this.uv);
      this.update(this.color);
    }
  }
  private update(attribute: THREE.BufferAttribute) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
