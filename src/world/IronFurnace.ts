import { studGeometry } from "./ObjectGeometryKit";
import type { WallBays } from "./WallBays";

const rivet = studGeometry(0.054);

// A splayed smoke hood over a hot throat. The ribs bear on the plinth,
// the grille disappears behind the lip, and the flue meets the ceiling.
export function furnace(b: WallBays, ceiling: number) {
  const soot = 0x473539,
    steel = 0x9f9486,
    scale = 0x79635b;
  b.block(soot, 0, 1.18, 0.04, 1.63, 2.36, 0.19);
  b.block(scale, 0, 0.155, 0.2, 1.84, 0.31, 0.57, 0, 0.94);
  b.block(steel, 0, 0.385, 0.18, 1.71, 0.15, 0.52);
  b.block(scale, 0, 0.68, 0.14, 1.52, 0.48, 0.4);
  b.block(steel, 0, 0.91, 0.2, 1.76, 0.17, 0.55);
  for (const side of [-1, 1]) {
    b.block(scale, side * 0.718, 1.53, 0.155, 0.26, 1.23, 0.42);
    b.block(steel, side * 0.75, 1.54, 0.374, 0.128, 1.21, 0.086);
    for (const y of [0.38, 0.91, 1.17, 1.92, 2.17])
      b.part(rivet, 0xe3b997, side * 0.735, y, y < 1 || y > 2 ? 0.45 : 0.425);
  }
  // The hottest bed lies behind the bars. Dark scale breaks the lip.
  for (let i = 0; i < 9; i++) {
    b.block(
      [0xffcc69, 0xffab39, 0xff7821, 0xf45c18, 0xcd3712, 0xad290a, 0x741905, 0x561608, 0x321209][
        i
      ]!,
      0,
      1.032 + i * 0.121,
      0.158,
      1.25,
      0.134,
      0.054,
      0,
      1,
      true,
    );
  }
  for (let i = -3; i <= 3; i++) {
    b.block(soot, i * 0.171, 1.53, 0.293, 0.072, 1.21, 0.122, i * 0.023);
    b.block(steel, i * 0.171, 1.039, 0.311, 0.124, 0.136, 0.15);
  }
  b.block(scale, 0, 1.82, 0.321, 1.286, 0.083, 0.113);
  b.block(steel, 0, 2.16, 0.19, 1.82, 0.224, 0.565);
  b.block(scale, 0, 2.612, 0.079, 1.71, 0.73, 0.68, 0, 0.55);
  for (const s of [-1, 1]) b.block(steel, s * 0.56, 2.594, 0.346, 0.095, 0.782, 0.121, s * 0.45);
  b.block(soot, 0, (ceiling + 2.89) * 0.5, 0.054, 0.89, ceiling - 2.86, 0.405);
  for (const y of [2.98, ceiling - 0.16]) b.block(steel, 0, y, 0.074, 1.052, 0.158, 0.48);
}

// A riveted traverse carries a caged strip of furnace light. Leave more
// than a door height clear even at the bottom of the two knees.
export function ironTruss(b: WallBays, h: number, width: number) {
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
  const panel = Math.min(width - 1.3, 2.4);
  b.block(0x39272a, 0, h - 0.66, 0, panel + 0.15, 0.36, 0.29);
  b.block(0xff8834, 0, h - 0.682, 0, panel, 0.165, 0.393, 0, 1, true);
  b.block(plate, 0, h - 0.828, 0, panel + 0.14, 0.134, 0.48);
  for (let i = -3; i <= 3; i++) b.block(lip, (i * panel) / 6, h - 0.674, 0, 0.059, 0.351, 0.446);
}
