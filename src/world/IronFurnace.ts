import * as THREE from "three";
import type { RoomMotes } from "./RoomMotes";
import { coal, spillCoals, gantry, hoist } from "./IronFoundry";
import type { WallBays } from "./WallBays";

const rivet = new THREE.CylinderGeometry(0.04, 0.057, 0.045, 8).rotateX(Math.PI / 2);

// Heat tapers toward the throat. The centre of each tongue rises above
// the clinker, rolling back into the hood behind the grille.
const bed = new THREE.PlaneGeometry(1.24, 1.14).translate(0, 0.108, 0);
const tongues = new THREE.PlaneGeometry(1.22, 0.7, 20, 1);
const face = tongues.getAttribute("position");
for (let i = 0; i < face.count; i++) {
  const x = face.getX(i);
  if (face.getY(i) < 0) {
    face.setY(
      i,
      -0.21 - 0.13 * Math.cos(x * 35) - 0.09 * Math.sin(x * 51) - 0.09 * Math.cos(x * 5),
    );
    face.setZ(i, -0.052 * Math.abs(Math.sin(x * 22)));
  }
}
tongues.translate(0, 0.16, 0);
tongues.computeVertexNormals();

// A splayed smoke hood over a hot throat. The ribs bear on the plinth,
// the grille disappears behind the lip, and the flue meets the ceiling.
export function furnace(b: WallBays, ceiling: number, shutter: boolean) {
  const soot = 0x302425,
    steel = 0xb3967c,
    scale = 0x865e48;
  b.block(soot, 0, 1.18, 0.04, 1.63, 2.36, 0.19);
  b.block(scale, 0, 0.155, 0.2, 1.84, 0.31, 0.57, 0, 0.94);
  b.block(steel, 0, 0.385, 0.18, 1.71, 0.15, 0.52);
  b.block(scale, 0, 0.68, 0.14, 1.52, 0.48, 0.4);
  b.block(steel, 0, 0.91, 0.2, 1.76, 0.17, 0.55);
  for (const side of [-1, 1]) {
    b.block(scale, side * 0.718, 1.53, 0.155, 0.26, 1.23, 0.42);
    b.block(steel, side * 0.75, 1.54, 0.374, 0.128, 1.21, 0.086);
    for (const y of [0.38, 0.91, 1.17, 1.92, 2.17])
      b.part(rivet, 0xbd9c7f, side * 0.735, y, y < 1 || y > 2 ? 0.45 : 0.425);
  }
  // Three arched vents under the sill, with a yellow clinker bed
  // behind the damper. The heat stays in the existing coals batch.
  for (const x of [-0.42, 0, 0.42]) {
    b.block(soot, x, 0.654, 0.356, 0.314, 0.253, 0.061);
    for (const dx of [-0.076, 0, 0.076]) {
      b.block(0xff8a22, x + dx, 0.65, 0.39, 0.035, dx === 0 ? 0.183 : 0.127, 0.016, 0, 1, true);
    }
  }
  // The hottest bed lies behind the bars. Dark scale breaks the lip.
  // Turn the gradient over so the bed glows strongest at the bottom.
  b.part(bed, 0xfc410b, 0, 1.634, 0.178, Math.PI, 0, 0, true);
  b.part(tongues, 0xffb12b, 0, 1.447, 0.251, Math.PI, 0, 0, true);
  for (let i = -5; i <= 5; i++) {
    b.part(
      coal,
      i % 3 ? 0xff7b12 : 0xffcc44,
      i * 0.094,
      1.154 + 0.065 * Math.cos(i * 3.8),
      0.241,
      i * 0.9,
      i,
      0,
      true,
    );
  }
  for (let i = -5; i <= 5; i++) {
    const burnt = i % 3 === 0;
    b.part(
      coal,
      burnt ? 0x542318 : i % 2 ? 0xd53606 : 0xff9d2a,
      i * 0.097,
      1.018 + Math.cos(i * 8) * 0.064,
      0.32,
      i,
      i * 0.97,
      0,
      !burnt,
    );
  }
  spillCoals(b, shutter ? 1 : -1, 0.46);
  if (shutter) {
    for (let i = 0; i < 5; i++) b.block(scale, 0, 1.17 + i * 0.199, 0.324, 1.28, 0.093, 0.1);
    for (const x of [-0.34, 0.34]) b.block(steel, x, 1.54, 0.366, 0.076, 1.12, 0.091);
  } else
    for (let i = -3; i <= 3; i++) {
      b.block(soot, i * 0.171, 1.53, 0.321, 0.055, 1.21, 0.086, i * 0.023);
      b.block(steel, i * 0.171, 1.039, 0.311, 0.124, 0.136, 0.15);
    }
  if (!shutter) b.block(scale, 0, 1.82, 0.321, 1.286, 0.083, 0.113);
  for (const y of [0.91, 2.16]) {
    for (const x of [-0.55, -0.29, 0, 0.29, 0.55]) b.part(rivet, 0xb89370, x, y, 0.472);
  }
  b.block(steel, 0, 2.16, 0.19, 1.82, 0.224, 0.565);
  b.block(scale, 0, 2.612, 0.079, 1.71, 0.73, 0.68, 0, 0.55);
  for (const s of [-1, 1]) b.block(steel, s * 0.56, 2.594, 0.346, 0.095, 0.782, 0.121, s * 0.45);
  b.block(soot, 0, (ceiling + 2.89) * 0.5, 0.054, 0.89, ceiling - 2.86, 0.405);
  for (const y of [2.98, ceiling - 0.16]) b.block(steel, 0, y, 0.074, 1.052, 0.158, 0.48);
}

// A riveted traverse carries a caged strip of furnace light. Leave more
// than a door height clear even at the bottom of the two knees.
export function ironTruss(b: WallBays, h: number, width: number, returning: boolean) {
  const plate = 0x978d84,
    lip = 0xdfbc91;
  b.block(plate, 0, h - 0.23, 0, width + 0.12, 0.5, 0.32);
  for (const y of [h - 0.08, h - 0.47]) b.block(lip, 0, y, 0, width + 0.14, 0.105, 0.54);
  const half = width / 2;
  for (const s of [-1, 1]) {
    b.block(plate, s * (half - 0.11), h - 0.77, 0, 0.32, 1.11, 0.57);
    b.block(lip, s * (half - 0.13), h - 1.31, 0, 0.38, 0.155, 0.67);
    b.block(plate, s * (half - 0.622), h - 0.82, 0, 0.195, 1.24, 0.32, s * 0.829);
    for (const z of [-0.185, 0.185])
      for (const x of [0.41, 0.71, half - 0.21]) b.part(rivet, lip, s * (half - x), h - 0.267, z);
  }
  // Stagger the two hoists on the same side of a gallery as the span reverses.
  if (width > 4) {
    hoist(b, h, returning ? half - 1.25 : -1.35);
    gantry(b, h - 0.43, returning ? -1 : 1, 0.21);
  }
  coalBasket(b, h, Math.min(width - 1.3, 1.54));
}

// Use ceiling straps instead of a girder when an existing hanger takes
// up the last bay beside a wall.
export function suspendedBasket(b: WallBays, h: number) {
  b.block(0x705249, 0, h - 0.092, 0, 1.86, 0.222, 0.67);
  for (const side of [-1, 1]) {
    b.block(0x8e7362, side * 0.67, h - 0.375, 0, 0.132, 0.53, 0.39);
    b.part(rivet, 0xbd9c7f, side * 0.67, h - 0.278, 0.191);
  }
  coalBasket(b, h, 1.54);
  gantry(b, h - 0.13, Math.cos(b.frame.elements[12] + b.frame.elements[14]) > 0 ? 1 : -1, 0.24);
}

function coalBasket(b: WallBays, h: number, panel: number) {
  const plate = 0x978d84,
    lip = 0xdfbc91;
  b.block(0x39272a, 0, h - 0.613, 0, panel + 0.134, 0.302, 0.45);
  b.block(0x78391d, 0, h - 0.934, 0, panel, 0.018, 0.565, 0, 1, true);
  b.block(plate, 0, h - 0.993, 0, panel + 0.025, 0.143, 0.563);
  for (const side of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const x = (i * panel) / 9;
      b.part(
        coal,
        i % 3 ? 0xff8f13 : 0xffda42,
        x,
        h - 0.833 + 0.024 * Math.cos(i * 3),
        side * 0.14,
        i,
        0.635 * i,
        0,
        true,
      );
      b.part(
        coal,
        i % 2 ? 0xbc4213 : 0x632209,
        x,
        h - 0.765,
        side * 0.155,
        i * 0.62,
        0.567 * i,
        0,
        true,
      );
    }
    for (let i = -3; i <= 3; i++)
      b.block(lip, (i * panel) / 6, h - 0.801, side * 0.24, 0.066, 0.397, 0.083, 0, 0.74);
  }
}

// Draughts pull sparks out of the mouth and back up under the hood.
// Hot flakes from the overhead grating fall in shorter, staggered showers.
export function furnaceSparks(
  motes: RoomMotes,
  x: number,
  y: number,
  z: number,
  yaw: number,
  high: boolean,
  t: number,
  gain: number,
) {
  const phase = (t + Math.abs(x * 0.71 + z * 0.29)) % (high ? 3.4 : 2.6);
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  for (let i = 0; i < 4; i++) {
    const age = phase - i * 0.071;
    if (age <= 0 || age >= 1.03) continue;
    const across = 0.49 * Math.sin(x + i * 8.1) + age * 0.12 * Math.sin(i + age * 5);
    const reach = high ? 0.15 * Math.sin(4 * age + i) : 0.32 + 0.47 * Math.sin(2.62 * age);
    const h = high ? y - 0.012 - 1.66 * age * age : 1.08 + age * (0.96 + 0.071 * i);
    const width = (0.006 + 0.003 * Math.cos(i)) * Math.sin(age * 3);
    motes.add(
      "ember",
      x + c * across + s * reach,
      h,
      z - s * across + c * reach,
      width,
      width * (high ? 2.65 : 1.62),
      yaw,
      1.49,
      i % 3 ? 0xff9238 : 0xffde84,
      gain * (1 - age * 0.72),
    );
  }
}
