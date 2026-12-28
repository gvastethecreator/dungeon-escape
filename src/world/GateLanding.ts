import * as THREE from "three";
import type { BiomeId } from "../systems/BiomeIdentity";
import { fernBed } from "./VerdantFerns";
import { trailingIvy } from "./TrailingIvy";
import { bracket } from "./FungalColony";
import { ridge } from "./FrozenMasonry";
import { hangingIce } from "./FrostDetail";
import { stairElevation } from "../player/GateWalk";

// Small solid landmarks at the near piers, the bend and the room beyond.
// Scanned props with their own surface maps are batched separately.
// Positions stay in gate space until the passage shader projects the recess.
export function gateLanding(id: BiomeId, light: THREE.Color, final: boolean) {
  const xyz: number[] = [],
    rgb: number[] = [],
    faces: number[] = [];
  const uv: number[] = [];
  const paint = new THREE.Color();
  const cube = new THREE.BoxGeometry();
  const cone = new THREE.CylinderGeometry(0.035, 0.5, 1, 6);

  function place(
    shape: THREE.BufferGeometry,
    x: number,
    y: number,
    d: number,
    width: number,
    height: number,
    length: number,
    color: number,
    tilt = 0,
    power = 1,
    yaw = 0,
  ) {
    const base = xyz.length / 3;
    const index = shape.index,
      pos = shape.getAttribute("position"),
      normal = shape.getAttribute("normal");
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    const floor = stairElevation(d);
    const pigment = shape.getAttribute("color");
    const native = shape.getAttribute("uv");
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    paint.setHex(color);
    const count = index?.count ?? pos.count;
    for (let i = 0; i < count; i++) faces.push(base + (index ? index.getX(i) : i));
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * width,
        v = pos.getY(i) * height;
      const h = y + u * s + v * c;
      const lateral = u * c - v * s;
      const z = pos.getZ(i) * length;
      const px = x + lateral * cy + z * sy;
      const pz = -d + z * cy - lateral * sy;
      xyz.push(px, floor + h, pz);
      if (native && (pigment || shape !== cube)) uv.push(native.getX(i), native.getY(i));
      else uv.push((px + pz * 0.77) * 0.62, (floor + h + pz * 0.16) * 0.54);
      if (pigment) paint.fromBufferAttribute(pigment, i);
      const nx = normal.getX(i),
        ny = normal.getY(i);
      const key = Math.max(
        0,
        0.65 * (nx * s + ny * c) - 0.52 * (nx * c - ny * s) + 0.34 * normal.getZ(i),
      );
      const shade = pigment
        ? power * (0.53 + Math.abs(ny) * 0.45)
        : power > 1
          ? power
          : power * (0.27 + key) * (0.65 + 0.35 * Math.min(1, h * 3));
      const air = 0.003 + 0.033 * THREE.MathUtils.smoothstep(d, 7, 12);
      rgb.push(
        paint.r * shade + air * light.r,
        paint.g * shade + air * light.g,
        paint.b * shade + air * light.b,
      );
    }
  }

  if (final) {
    place(cube, 0, 1.77, 8.15, 4.2, 4.8, 0.02, 0xc3e2ff, 0, 3.8);
  } else {
    const fan = id === "fungal" ? bracket() : undefined;
    const fern = id === "verdant" ? fernBed() : undefined;
    const vine = id === "verdant" ? trailingIvy() : undefined;
    const beam = new THREE.Object3D(),
      tip = new THREE.Object3D();
    for (const side of [-1, 1]) {
      for (const depth of [1.48, 3.73, 6.14, 8.45, 10.68]) {
        const d = depth + side * 0.21;
        // Leave patches of bare wall between groups. Keep the office ceiling continuous.
        if (
          id !== "backrooms" &&
          ((depth === 3.73 && side === 1) ||
            (depth === 6.14 && side === -1) ||
            (depth === 10.68 && side === 1))
        )
          continue;
        const x = side * 0.98;
        const far = d > 7;
        const offset = Math.sin(d * 14);
        switch (id) {
          case "frost":
          case "obsidian": {
            // A broken cornice follows the bed joint on one side. Only the
            // exposed edges carry icicles. Elsewhere the drift is at foot level.
            const ice = id === "frost";
            const phase = d * 5.74 + side;
            const upper = Math.sin(phase) > -0.32;
            const span = 1.34 + 0.63 * Math.cos(phase);
            const crust = ridge(phase, 19);
            const lip = upper ? 2.67 + 0.33 * offset : 0.08;
            const face = (-side * Math.PI) / 2;
            place(
              crust,
              side * 1.15,
              lip,
              d,
              span,
              upper ? 0.48 : 0.82,
              upper ? 0.47 : 0.69,
              ice ? 0x9ecced : 0xb671e3,
              0,
              ice ? 1.55 : 1,
              face,
            );
            place(
              crust,
              side * 1.15,
              lip - 0.045,
              d,
              span,
              0.3,
              0.43,
              ice ? 0xb6d2f6 : 0x753e84,
              Math.PI,
              1,
              face,
            );
            crust.dispose();
            if (!upper) break;
            beam.position.set(x, lip, -d);
            beam.rotation.y = face;
            const count = Math.floor(span * 8);
            for (let j = 0; j < count; j++) {
              hangingIce(tip, beam, j, j - count / 2);
              const height = tip.scale.y * (1.08 + 0.5 * offset);
              place(
                cone,
                side * 0.99 + tip.position.x,
                lip - height * 0.44,
                d - tip.position.z,
                tip.scale.x * 1.5,
                height,
                tip.scale.z * 1.65,
                ice ? 0xa3eaff : 0x9456c7,
                Math.PI + tip.rotation.z,
                1.27 + 0.17 * Math.sin(j * 2),
                tip.rotation.y,
              );
            }
            break;
          }
          case "verdant": {
            if (!vine || !fern) break;
            // Use the room's folded ivy and fern geometry and its own vertex
            // pigmentation. Vines trail from joints rather than upright poles.
            const group = Math.floor(3.2 + 1.7 * Math.sin(d * 4.81));
            for (let j = 0; j < group; j++) {
              const angle = d * 7.13 + j * 2.4;
              const length = 1.36 + 0.68 * Math.sin(angle) + 0.29 * offset;
              place(
                vine,
                side * (0.99 - 0.12 * Math.cos(angle)),
                3.42,
                d + 0.29 * (j - group / 2),
                1.47,
                length,
                1.69,
                0xffffff,
                -side * 0.11 + 0.095 * Math.sin(angle),
                1.42,
                -side * (0.79 + 0.67 * Math.sin(angle)),
              );
            }
            if (offset < 0.8 || !far) {
              const scale = 0.71 + 0.29 * Math.cos(d * 2.74);
              place(fern, x, 0.015, d + 0.16, scale, scale * 1.28, scale, 0xffffff, 0, 0.85, d);
            }
            break;
          }
          case "fungal": {
            if (!fan) break;
            const centre = 1.2 + 0.79 * Math.sin(d * 2.3);
            const count = 4 + Math.round(2 * offset);
            for (let j = 0; j < count; j++) {
              const scale = 0.25 + 0.19 * (1 + Math.cos(d * 4 + j * 2.7));
              const h = centre + 0.17 * (j - count / 2);
              const z = d + 0.29 * Math.sin(j * 2.7 + d);
              place(
                fan,
                side * 1.095,
                h,
                z,
                scale * 0.79,
                scale * 0.8,
                scale,
                0xffffff,
                0.21 * Math.sin(d + j),
                4.8,
                (-side * Math.PI) / 2 + 0.28 * Math.cos(j),
              );
            }
            break;
          }
          case "backrooms": {
            place(cube, x, 1.47, d, 0.3, 3.12, 0.73, 0xe9d791);
            place(cube, x, 0.109, d, 0.35, 0.21, 0.79, 0x766243);
            if (side === 1) {
              place(cube, 0, 3.12, d, 2.38, 0.086, 2.31, 0x827c59);
              place(cube, 0, 3.05, d, 0.65, 0.061, 1.45, 0xfff8bb, 0, 2.1);
              place(cube, 0, 3.01, d, 0.056, 0.04, 1.47, 0x6b6248);
            }
            break;
          }
        }
      }
    }
    fan?.dispose();
    fern?.dispose();
    vine?.dispose();
  }
  for (const primitive of [cube, cone]) primitive.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  return geometry;
}
