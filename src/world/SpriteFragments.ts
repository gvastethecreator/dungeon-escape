import { markDrawnRange } from "./DrawRange";
import * as THREE from "three";
import { ENEMY_HARD_CAP } from "../game/DifficultyDirector";
import type { CreatureReaction } from "./PowerReactions";

const ease = THREE.MathUtils.smoothstep;
const grain = (n: number) => 0.5 + 0.5 * Math.sin(n * 43.51 + Math.cos(n * 25.2) * 5);

const seam = (u: number, slash: number) => 0.5 + slash * (u - 0.5) * 0.55;
const bevel = 0.043;

// Shared edges tessellate the pose exactly during the hold. On release each
// cell splits into a tented front and back around the same ragged perimeter.
export function fracture(cols: number, rows: number, slash = 0) {
  const points = Array.from({ length: (cols + 1) * (rows + 1) }, (_, i) => {
    const x = i % (cols + 1),
      y = Math.floor(i / (cols + 1));
    const u = (x + (!slash && x > 0 && x < cols ? (grain(i) - 0.5) * 0.65 : 0)) / cols;
    let v = y / rows;
    if (y > 0 && y < rows)
      v = slash ? seam(u, slash) + (y - 2) * bevel : (y + (grain(i + 19) - 0.5) * 0.71) / rows;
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
// The two narrow rows meet along the blade. All cells on one side
// share a pivot so that the head and legs separate as two intact pieces.
const cuts = [fracture(6, 4, -1), fracture(6, 4, 1)] as const;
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
    if (!d.cause) return;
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
    const speed = motion * d.force * (d.foreground ? 0.68 : 1);
    // Keep a point-blank burst out of the eye, even if the player dashes through it.
    const clearance = cut ? ease(distance, 0.18, 0.55) : ease(distance, 0.22, 0.96);
    const heat = motion * clearance;
    const height = Math.hypot(m[4], m[5], m[6]),
      width = Math.hypot(m[0], m[1], m[2]);
    const radius = Math.min(1.65, Math.max(0.65, height * d.height));
    const faceX = m[8],
      faceZ = m[10];
    const roll = Math.atan2(m[1] * height, m[5] * width);
    for (const tile of tiles) {
      const { row, seed, rim } = tile;
      const band = row < 2 ? -1 : 1;
      const u = cut ? 0.5 : tile.u;
      const v = cut ? 0.5 + 0.22 * band : tile.v;
      const q = (seed + fx.variation) % 1;
      const age = Math.max(0, t - (cut ? 0.217 : fire ? 0.17 * (1 - v) : 0.105 + 0.075 * q));
      const open = ease(age, 0, 0.14);
      const collapse = d.foreground
        ? ease(age, 2.27 + q * 0.74, 2.97 + q * 0.54)
        : cut
          ? ease(age, 0.72, 1.125)
          : ease(age, 0.59 + q * 0.18, 1.02 + 0.12 * q);
      const scale = (1 - collapse) * (cut ? 1 : 1 - 0.17 * open) * clearance;
      if (scale < 0.004) continue;
      const away = cut ? 0.27 + 0.14 * band : fire ? 0.22 + q * 0.42 : 0.53 + 1.43 * q;
      const throwDistance = Math.min(d.reach, away * speed * (1 - Math.exp(-4 * age)));
      const spread = cut
        ? band * fx.sign * 0.38
        : fire
          ? (u - 0.5) * 0.82
          : (u - 0.5) * (1.47 + q * 1.61) + 0.32 * (q - 0.5);
      const side = radius * spread * speed * (1 - Math.exp(-6 * age));
      const dx = (u - 0.5) * d.width,
        dy = (v - 0.5) * d.height;
      const cx = d.center.x + dx * m[0] + dy * m[4] + fx.dx * throwDistance + fx.dz * side;
      const cz = d.center.z + dx * m[2] + dy * m[6] + fx.dz * throwDistance - fx.dx * side;
      const lift = fire ? 1.7 + q * 3.3 : cut ? 0.98 * band + 1.18 : 1.76 + 3.11 * v + 2.3 * q;
      const rise = motion * age * lift - age * age * (fire ? 4.9 : cut ? 6.7 : 8.7);
      const startY = d.center.y + dx * m[1] + dy * m[5];
      const floor = 0.017 + open * scale * radius * (cut ? 0.14 : 0.046);
      const y = Math.min(d.ceiling - 0.07, Math.max(floor, startY + rise));
      const spin =
        roll + motion * Math.min(age, 0.57) * (cut ? band * fx.sign * 0.97 : (q - 0.5) * 16);
      const ca = Math.cos(spin),
        sa = Math.sin(spin);
      const tumble = motion * Math.min(age, 0.55) * (4.3 + q * 6);
      const turn = cut
        ? -(1.47 + 0.055 * band) * ease(age, 0, reduced ? 0.68 : 0.52)
        : d.foreground
          ? THREE.MathUtils.lerp(tumble, Math.PI * (q < 0.48 ? 0.5 : 1.5), ease(age, 0.48, 0.79))
          : tumble;
      const ct = Math.cos(turn),
        st = Math.sin(turn);
      const depth = open * scale * radius * (cut ? 0.026 : 0.055);
      const incandescent =
        heat *
        (fire ? 1 : ease(t, -0.03, 0.07)) *
        (1 - ease(age, 0.09, fire ? 0.88 : d.ice ? 0.71 : 0.53));
      // Keep the intact, heated surface until each individual tear opens.
      const skin = fire ? 1 - ease(age, 0, 0.26) : 0;
      // As the skin chars, leave a thin warm edge on the falling scraps.
      // Keep the reduced-motion version legible without a brighter ignition.
      const coal = fire ? (1 - skin) * (1 - collapse) * clearance * (0.72 + 0.58 * q) : 0;
      const base = (1 - collapse) * (fire ? 0.048 + skin + 0.28 * coal : 1.05 + 0.45 * open);
      for (let k = 0; k < perPiece; k++) {
        const p = k < 4 ? rim[k]! : tile;
        const x = (p.u - u) * width * d.width * scale,
          h = (p.v - v) * height * d.height * scale;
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
        if (cut) {
          const edge = 1 - ease(Math.abs(p.v - seam(p.u, fx.sign)), 0, bevel);
          const sweep = t - 0.125 * p.u;
          const line = edge * ease(sweep, 0, 0.031) * (1 - collapse);
          const white = line * heat * (1 - ease(sweep, 0.13, 0.235));
          const shade = (1 - collapse) * (2.19 - 1.4 * ease(age, 0.42, 0.97));
          this.color.setXYZ(
            idx,
            shade + 29 * line + 620 * white,
            shade + 350 * white,
            shade + 180 * white,
          );
          continue;
        }
        const rimLight = k < 4 ? 1 - 0.49 * skin : 0.055 + 0.34 * skin;
        const ember = d.foreground ? open * (1 - collapse) * (0.42 + 0.25 * q) : 0;
        const glow = (incandescent * (fire ? 5 + q * 12 : 3 + q * 4) + ember + coal) * rimLight;
        const shade = base * (k === 5 ? 0.54 : 1);
        if (d.ice)
          this.color.setXYZ(
            idx,
            shade * 0.43 + glow * 0.34,
            shade + glow * 1.7,
            shade * 2.7 + glow * 4,
          );
        else this.color.setXYZ(idx, shade + glow * 4, shade + glow * 0.73, shade + glow * 0.08);
      }
    }
  }
  end() {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, (this.count / perPiece) * order.length);
    if (this.count) {
      markDrawnRange(this.vertices, this.count);
      markDrawnRange(this.uv, this.count);
      markDrawnRange(this.color, this.count);
    }
  }
  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
