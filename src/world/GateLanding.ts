import * as THREE from "three";
import type { BiomeId } from "../systems/BiomeIdentity";
import { stairElevation } from "../player/GateWalk";

// Small solid landmarks at the near piers, the bend and the room beyond.
// Bake the light into the same untextured draw as the sky of the final exit.
// Positions stay in gate space until the passage shader projects the recess.
export function gateLanding(id: BiomeId, light: THREE.Color, final: boolean) {
  const xyz: number[] = [],
    rgb: number[] = [],
    faces: number[] = [];
  const paint = new THREE.Color();
  const cube = new THREE.BoxGeometry();
  const cone = new THREE.CylinderGeometry(0.035, 0.5, 1, 6);
  const brim = new THREE.CylinderGeometry(0.26, 0.5, 1, 9);
  const column = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const leaf = new THREE.OctahedronGeometry(0.5);
  const ring = new THREE.TorusGeometry(0.5, 0.052, 5, 18);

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
  ) {
    const base = xyz.length / 3;
    const index = shape.index,
      pos = shape.getAttribute("position"),
      normal = shape.getAttribute("normal");
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    const floor = stairElevation(d);
    paint.setHex(color);
    const count = index?.count ?? pos.count;
    for (let i = 0; i < count; i++) faces.push(base + (index ? index.getX(i) : i));
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * width,
        v = pos.getY(i) * height;
      const h = y + u * s + v * c;
      xyz.push(x + u * c - v * s, floor + h, -d + pos.getZ(i) * length);
      const nx = normal.getX(i),
        ny = normal.getY(i);
      const key = Math.max(
        0,
        0.65 * (nx * s + ny * c) - 0.52 * (nx * c - ny * s) + 0.34 * normal.getZ(i),
      );
      const shade = power > 1 ? power : power * (0.27 + key) * (0.65 + 0.35 * Math.min(1, h * 3));
      const air = 0.003 + 0.033 * THREE.MathUtils.smoothstep(d, 7, 12);
      rgb.push(
        paint.r * shade + air * light.r,
        paint.g * shade + air * light.g,
        paint.b * shade + air * light.b,
      );
    }
  }

  const iron = 0x362c2c,
    oak = 0x70422a;
  if (final) {
    place(cube, 0, 1.77, 8.15, 4.2, 4.8, 0.02, 0xc3e2ff, 0, 3.8);
  } else {
    // The flue is visible past the last pair of piers, through the ironwork.
    if (id === "molten" || id === "iron") {
      for (let i = -4; i <= 4; i++) {
        const h = 1.77 - 0.04 * i * i;
        const x = i * 0.145;
        place(cube, x, h / 2, 11.09, 0.14, h, 0.09, 0xc7310f, 0, 1.45);
        place(cube, x, 0.21, 11.02, 0.14, 0.42, 0.09, 0xff952f, 0, 2.6);
        place(cube, x, 1.09, 10.94, 0.087, 2.18, 0.14, iron);
      }
      for (const h of [0.18, 0.83, 1.39, 1.81]) place(cube, 0, h, 10.8, 1.58, 0.092, 0.16, iron);
    }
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
          case "molten":
          case "iron": {
            const hot = id === "molten";
            const fire = hot ? 0xff5920 : 0xf67a32;
            // Riveted flue, recessed grate and a basin of banked coals.
            const basin = hot && (depth === 1.48 ? side === -1 : depth !== 8.45);
            const height = basin ? 0.83 + 0.09 * offset : 1.51 + 0.27 * offset;
            place(cube, x, height * 0.5, d, 0.41, height, 0.64, iron);
            place(
              cube,
              x,
              height * 0.47,
              d - 0.326,
              0.3,
              height * 0.54,
              0.016,
              fire,
              0,
              hot ? 1.75 : 1.1,
            );
            for (let j = -2; j <= 2; j++)
              place(
                cube,
                x + 0.071 * j,
                height * 0.47,
                d - 0.35,
                0.042,
                height * 0.59,
                0.051,
                0x42231d,
              );
            for (const h of [0.11, height * 0.47, height - 0.1]) {
              place(cube, x, h, d, 0.46, 0.074, 0.74, 0x83442d);
              for (const sign of [-1, 1])
                place(cube, x + sign * 0.15, h, d - 0.38, 0.045, 0.045, 0.048, 0xc07642, 0.67);
            }
            if (basin) {
              place(column, x, height, d, 0.42, 0.14, 0.42, 0x4c3027);
              place(brim, x, height + 0.18, d, 0.62, 0.28, 0.62, 0x8a4731, Math.PI);
              place(column, x, height + 0.32, d, 0.654, 0.066, 0.654, 0x4d3429);
              place(column, x, height + 0.36, d, 0.57, 0.023, 0.57, 0xfe4b16, 0, 2.3);
              for (let j = 0; j < 21; j++) {
                const radius = 0.043 * Math.sqrt(j);
                place(
                  cube,
                  x + radius * Math.sin(2.4 * j),
                  height + 0.419 - radius * 0.29,
                  d + radius * Math.cos(2.4 * j),
                  0.092,
                  0.079,
                  0.11,
                  j % 3 ? 0x4f2419 : 0xff741b,
                  j,
                  j % 3 ? 1 : 2.45,
                );
              }
            } else {
              const pipe = 3.54 - height;
              place(column, x, height + pipe / 2, d, 0.31, pipe, 0.31, 0x873a25);
              for (let j = 0; j < 4; j++)
                place(column, x, height + j * pipe * 0.31, d, 0.39, 0.093, 0.39, iron);
            }
            for (let i = 0; i < 6; i++)
              place(
                ring,
                x * 0.72,
                3.51 - i * 0.157,
                d,
                i % 2 ? 0.059 : 0.123,
                0.198,
                0.14,
                0x876557,
              );
            place(cube, x * 0.8, 3.41, d, 0.79, 0.18, 0.22, iron);
            break;
          }
          case "frost":
          case "obsidian": {
            const ice = id === "frost";
            for (let j = 0; j < 5; j++) {
              const h = (j === 2 ? 1.83 : 0.69 + 0.37 * Math.sin(9 * j + d)) * (far ? 1.52 : 1);
              const radius = 0.21 + h * 0.145;
              place(
                cone,
                x - 0.09 * side,
                h * 0.44,
                d + 0.23 * (j - 2),
                radius,
                h,
                radius,
                ice ? (j % 2 ? 0x89cbff : 0xc2f6ff) : j % 2 ? 0xb45be8 : 0x4b2763,
                side * (0.3 + 0.22 * Math.cos(j + d)),
              );
              place(
                cone,
                x * 0.82,
                3.56 - h * 0.18,
                d + 0.17 * j,
                0.14,
                h * 0.53,
                0.15,
                ice ? 0xc8f5ff : 0x572773,
                Math.PI + 0.13 * offset,
              );
            }
            place(
              cone,
              x * 0.67,
              0.31,
              d - 0.48,
              0.074,
              0.54,
              0.09,
              ice ? 0x80dbff : 0xc55afe,
              side * 0.28,
              1.6,
            );
            break;
          }
          case "fungal":
          case "verdant": {
            const mushroom = id === "fungal";
            place(column, x, 1.65, d, 0.24, 3.72, 0.3, mushroom ? 0x513451 : oak, 0.08 * offset);
            for (let j = 0; j < 5; j++) {
              const lean = 0.37 + 0.24 * Math.cos(d + j * 2);
              const h = 0.16 + 0.55 * j + 0.135 * Math.sin(d + 3 * j);
              const reach = side * (0.93 - lean * 0.27);
              if (mushroom) {
                const span = 0.32 + 0.37 * lean;
                const z = d + 0.24 * Math.sin(j * 2.2);
                place(brim, reach, h, z, span * 0.86, 0.09, span, 0x72d7bc, offset * 0.17, 1.17);
                place(
                  brim,
                  reach,
                  h + 0.081,
                  z,
                  span,
                  0.112,
                  span * 1.16,
                  j % 2 ? 0xb66277 : 0x935883,
                  offset * 0.17,
                );
                for (let k = -1; k <= 1; k++)
                  place(leaf, reach + 0.071 * k, h + 0.13, z - 0.082, 0.046, 0.036, 0.06, 0xeacfbf);
              } else {
                // A branch from the upright with small clusters at its tip.
                const angle = side * (0.35 + lean);
                const branch = 0.59 + lean * 0.44;
                const tip = x - branch * Math.sin(angle);
                const top = h + branch * Math.cos(angle);
                place(cone, (x + tip) / 2, (h + top) / 2, d, 0.13, branch, 0.14, oak, angle);
                for (let k = 0; k < 9; k++) {
                  const a = k * 2.4 + offset;
                  const l = 0.26 + 0.12 * Math.sin(k + d);
                  place(
                    leaf,
                    tip - Math.sin(a) * l * 0.38,
                    top + Math.cos(a) * l * 0.38,
                    d + Math.sin(k * 3.7) * 0.086,
                    0.14,
                    l,
                    0.07,
                    k % 2 ? 0x438344 : 0x729444,
                    a,
                  );
                }
              }
            }
            break;
          }

          case "sunken": {
            // A half-submerged sluice wheel and its iron-bound post.
            place(cube, x, 1.54, d, 0.27, 3.5, 0.32, oak);
            for (const h of [0.44, 1.69, 2.73]) place(cube, x, h, d, 0.31, 0.104, 0.39, iron);
            if (
              (depth === 1.48 && side === -1) ||
              depth === 6.14 ||
              (depth === 8.45 && side === -1)
            ) {
              place(ring, x, 0.78, d - 0.26, 1.36, 1.36, 1.75, 0x9c5c34);
              place(ring, x, 0.78, d - 0.29, 1.25, 1.25, 1.28, iron);
              for (let j = 0; j < 6; j++)
                place(cube, x, 0.78, d - 0.26, 0.052, 1.33, 0.12, oak, (j * Math.PI) / 6);
              place(cube, x, 0.78, d - 0.39, 0.21, 0.21, 0.17, iron);
            }
            place(cube, x * 0.87, 0.03, d, 0.62, 0.074, 0.99, 0x197072);
            for (let i = 0; i < 8; i++)
              place(
                cube,
                x * 0.67,
                0.08,
                d + i * 0.12 - 0.41,
                0.33 + 0.27 * Math.sin(i + d),
                0.022,
                0.072,
                0x65eade,
              );
            break;
          }
          case "grim":
          case "ancient": {
            place(column, x, 1.68, d, 0.34, 3.45, 0.34, 0x5e5749);
            place(cube, x, 1.04, d, 0.59, 0.21, 0.67, 0x635946);
            for (let i = -1; i <= 1; i++) {
              const h = 0.37 + 0.19 * Math.sin(d + i * 4);
              place(column, x * 0.74, 1.13 + h / 2, d + i * 0.19, 0.084, h, 0.084, 0xe6ba82);
              place(cone, x * 0.74, 1.19 + h, d + i * 0.19, 0.061, 0.164, 0.058, 0xffbe53, 0, 3.2);
            }
            place(cube, x * 0.83, 2.59, d, 0.34, 1.34, 0.042, id === "grim" ? 0x442735 : 0x812022);
            place(cube, x * 0.83, 2.57, d - 0.03, 0.043, 0.79, 0.018, 0xdfa457);
            place(cube, x * 0.83, 2.69, d - 0.03, 0.25, 0.066, 0.018, 0xdfa457);
            break;
          }
          case "ash": {
            place(cube, x, 1.6, d, 0.26, 3.72, 0.29, 0x362526, offset * 0.09);
            place(cube, x * 0.75, 2.94, d, 0.16, 1.43, 0.24, oak, side * -0.82);
            for (let i = 0; i < 8; i++) {
              place(
                cube,
                x * 0.86,
                0.07,
                d + 0.13 * i,
                0.56,
                0.22,
                0.24,
                0x6b6664,
                Math.sin(i) * 0.29,
              );
              place(cube, x * 0.57, 0.16, d + 0.126 * i, 0.071, 0.027, 0.091, 0xff5919, i, 1.3);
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
  }
  for (const primitive of [cube, cone, brim, column, leaf, ring]) primitive.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(faces);
  return geometry;
}
