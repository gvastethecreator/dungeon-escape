import * as THREE from "three";
import type { SeededRandom } from "../core/random";
import type { DungeonMoodId } from "../systems/DungeonMood";
import { ancientGeometry, type AncientProp } from "./AncientProps";
import type { ScenePlace } from "./ScenePlaces";
import { SceneGeometry, shape } from "./SceneGeometry";
import { deposit } from "./SurfaceWear";

const { box, chip, post, cap, round, hoop, bowl } = shape;
const bone = 0xead5a8,
  coal = 0x342725,
  leather = 0x9e5a36,
  wax = 0xe9c58a;
const models = new Map<AncientProp, THREE.BufferGeometry>();
function model(id: AncientProp) {
  let geometry = models.get(id);
  if (!geometry) {
    geometry = ancientGeometry(id, "floor", 1);
    models.set(id, geometry);
  }
  return geometry;
}

function growth(g: SceneGeometry, mood: DungeonMoodId, rng: SeededRandom, x: number, z: number) {
  const put = g.piece.bind(g);
  const tint = deposit[mood];
  for (let i = 0; i < 5; i++) {
    const a = rng.next() * 6.28;
    const u = x + Math.sin(a) * 0.21,
      v = z + Math.cos(a) * 0.21;
    const s = 0.058 + rng.next() * 0.207;
    switch (mood) {
      case "fungal":
        put(post, 0xe1cf9e, u, 0, v, s * 0.23, s, s * 0.21);
        put(cap, i % 2 ? 0xcc6b47 : 0xedb46b, u, s * 0.88, v, s, s * 0.45, s, a);
        for (let k = 0; k < 3; k++)
          put(
            box,
            0xc9af85,
            (u + x) * 0.5 + k * 0.023,
            0.01,
            (v + z) * 0.5,
            0.007,
            0.009,
            0.28,
            a - 0.13 * k,
          );
        break;
      case "iron":
        put(hoop, i % 2 ? tint : 0x65524b, u, 0, v, s, 0.07, s * 0.7, a, 0.26);
        put(post, 0xb9653c, u, 0.006, v - 0.08, 0.034, s, 0.034, a, 1.51);
        break;
      case "verdant":
      case "sunken":
        put(round, tint, u, 0, v, s * 1.4, s * 0.52, s, a);
        put(
          post,
          mood === "verdant" ? 0x836647 : 0x516732,
          u,
          0.016,
          v,
          0.075,
          s * 2.3,
          0.083,
          a,
          1.46,
        );
        if (mood === "sunken") put(bowl, 0xd2c2a0, u, s * 0.4, v, 0.067, 0.052, 0.067, a, 0.23);
        break;
      case "frost":
      case "obsidian":
        put(
          chip,
          i % 2 ? tint : mood === "frost" ? 0xecffff : 0x9892b7,
          u,
          0.008,
          v,
          s * 0.61,
          s * (mood === "frost" ? 0.48 : 1.3),
          s,
          a,
          0.36,
        );
        break;
      case "grim":
        put(post, 0xe5c798, u, 0, v, 0.077, s, 0.077, a, 0.07);
        put(round, wax, u, 0, v, s, 0.02, s * 0.9);
        break;
      case "backrooms":
        put(box, i === 0 ? 0xb88f56 : 0xe0dac3, u, 0.006 + i * 0.004, v, 0.22, 0.004, 0.31, a);
        break;
      default:
        put(
          chip,
          mood === "ancient" ? 0xb69974 : i % 2 ? coal : tint,
          u,
          0,
          v,
          s,
          s * 0.61,
          s * 0.83,
          a,
          0.29,
        );
    }
  }
}

export function abandonedPlace(
  kind: ScenePlace["kind"],
  mood: DungeonMoodId,
  rng: SeededRandom,
  standing: boolean,
) {
  const g = new SceneGeometry(),
    salvage = new SceneGeometry();
  const put = g.piece.bind(g);
  const iron = mood === "iron",
    fungal = mood === "fungal";
  const metal = iron ? 0xcd7342 : fungal ? 0x72805b : 0x806e5b;
  const cloth = iron ? 0xaf704d : fungal ? 0x8b9653 : mood === "frost" ? 0xbecad3 : 0xab8466;
  const oak = iron ? 0x945436 : fungal ? 0x7e734e : 0xa27149;
  const rust = iron ? 0xe38a4c : fungal ? 0xc5d28f : 0xffe4c5;
  const bag = (x: number, z: number) => {
    put(round, leather, x, 0, z, 0.42, 0.33, 0.35, 0.17);
    put(box, oak, x, 0.18, z + 0.07, 0.35, 0.089, 0.25, 0.12, 0.04, 0.39);
    for (const dx of [-0.11, 0.11]) {
      put(box, coal, x + dx, 0.045, z + 0.157, 0.043, 0.22, 0.04, 0.15, 0, 0.11);
      put(box, metal, x + dx, 0.112, z + 0.188, 0.059, 0.05, 0.023);
    }
  };
  const boot = (x: number, z: number) => {
    put(round, leather, x, 0.006, z, 0.152, 0.136, 0.29, 0.3);
    put(post, 0x663e2e, x - 0.023, 0.048, z - 0.07, 0.145, 0.182, 0.14, 0.3, 0.08);
    put(post, coal, x - 0.03, 0.22, z - 0.07, 0.113, 0.02, 0.108);
    for (let i = 0; i < 3; i++)
      put(box, cloth, x, 0.09 + i * 0.035, z, 0.092, 0.013, 0.017, 0.3, 0.17);
  };
  const dish = (x: number, y: number, z: number) => {
    put(bowl, oak, x, y, z, 0.239, 0.098, 0.239);
    put(post, coal, x, y + 0.056, z, 0.215, 0.022, 0.215);
    put(box, bone, x + 0.06, y + 0.08, z, 0.236, 0.016, 0.03, 0.6, 0.17);
  };
  const wicks: THREE.Vector3[] = [];
  const candle = (x: number, y: number, z: number, h: number) => {
    put(round, wax, x, y, z, 0.186, 0.028, 0.143);
    put(post, 0xffe2a4, x, y, z, 0.082, h, 0.082);
    const tip = put(post, coal, x, y + h, z, 0.012, 0.031, 0.012);
    wicks.push(new THREE.Vector3(x, tip, z));
    for (let i = 0; i < 3; i++)
      put(round, wax, x - 0.036 + i * 0.035, y, z + 0.036, 0.024, h * (0.51 + 0.2 * i), 0.024);
  };
  const height = standing ? 0.72 : 0.31;
  const bounds: THREE.Box3[] = [];
  const solid = (x: number, z: number, w: number, h: number, d: number) => {
    if (h > 0.48)
      bounds.push(
        new THREE.Box3(
          new THREE.Vector3(x - w / 2, 0, z - d / 2),
          new THREE.Vector3(x + w / 2, h, z + d / 2),
        ),
      );
  };
  if (mood === "backrooms") {
    // A swivel chair on its back, its five-spoke base turned into the room.
    put(box, 0x6c6051, -0.2, 0, -0.32, 0.66, 0.047, 0.67, 0.14);
    put(box, 0x624441, 0.24, 0, 0, 0.5, 0.085, 0.52, 0, 1.56);
    put(box, 0x493631, -0.04, 0, 0, 0.55, 0.09, 0.49);
    put(post, metal, 0.42, 0.2, 0, 0.078, 0.34, 0.078, 0, 1.57);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      put(
        box,
        coal,
        0.59,
        0.24 + Math.sin(a) * 0.117 - Math.abs(Math.sin(a)) * 0.115,
        Math.cos(a) * 0.117,
        0.054,
        0.042,
        0.23,
        0,
        0,
        -a,
      );
      put(round, coal, 0.59, 0.22 + Math.sin(a) * 0.21, 0.21 * Math.cos(a), 0.067, 0.07, 0.07);
    }
    growth(g, mood, rng, -0.29, 0.42);
  } else if (kind === "camp") {
    // A half-unrolled pallet and a missing boot beside the cold hearth.
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        s = 0.156 + rng.next() * 0.083;
      put(
        chip,
        i % 3 ? 0xa48e72 : 0x6c6254,
        0.31 * Math.sin(a),
        0,
        0.31 * Math.cos(a),
        s,
        s * 0.83,
        s * 0.91,
        a,
        0.15,
      );
    }
    put(post, coal, 0, 0.006, 0, 0.56, 0.022, 0.56);
    for (let i = 0; i < 7; i++) {
      const angle = i * 1.87;
      put(
        post,
        i % 3 ? 0x543630 : 0xb94828,
        0.112 * Math.cos(angle),
        0.024 + i * 0.009,
        0.112 * Math.sin(angle),
        0.057,
        0.33,
        0.064,
        angle,
        1.49,
      );
    }
    // Overlapping ragged strips follow the folds instead of a flat rectangle.
    for (let i = 0; i < 24; i++) {
      const u = -0.91 + i * 0.027,
        fold = 0.033 * Math.sin(i * 0.69) + 0.016 * Math.cos(i * 0.4);
      const length = 1.26 + 0.11 * Math.cos(i * 0.47) + rng.next() * 0.074;
      put(box, oak, u, 0, -0.18, 0.046, 0.065, 1.36 + rng.next() * 0.092, 0.093, 0.06);
      put(
        box,
        i % 8 === 0 ? oak : cloth,
        u,
        0.049,
        -0.21,
        0.049,
        0.07 + fold,
        length,
        0.092,
        0.03,
        0.018,
      );
      put(box, leather, u - 0.038, 0.119 + fold, -0.58, 0.044, 0.024, 0.055, 0.09);
      if (i % 4 !== 0)
        put(box, cloth, u + 0.064, 0.007, 0.42, 0.015, 0.019, 0.075 + rng.next() * 0.16, 0.1);
    }
    put(post, cloth, -0.69, 0.116, -0.82, 0.21, 0.65, 0.214, 0.1, 1.55);
    for (const x of [-0.9, -0.48])
      put(hoop, leather, x, 0.11, -0.82, 0.224, 0.28, 0.224, 0.1, 1.57);
    bag(0.56, -0.25);
    for (let i = 0; i < 4; i++)
      put(
        post,
        i % 2 ? oak : coal,
        0.39 + i * 0.062,
        0.009,
        -0.67,
        0.079,
        0.46 + rng.next() * 0.22,
        0.061,
        0.12,
        1.52,
      );
    boot(0.5, 0.28);
    dish(-0.33, 0, 0.49);
    growth(g, mood, rng, 0.61, -0.57);
  } else if (kind === "remains") {
    bag(0.46, 0.07);
    boot(-0.55, 0.54);
    put(round, cloth, -0.19, 0, -0.16, 0.44, 0.16, 0.85, 0.23);
    put(round, bone, -0.26, 0.057, -0.55, 0.229, 0.221, 0.236, 0, 0.23);
    for (const dx of [-1, 1]) {
      put(round, coal, -0.26 + dx * 0.044, 0.219, -0.49, 0.063, 0.05, 0.078);
      put(post, bone, -0.15 + dx * 0.28, 0.018, -0.11, 0.052, 0.39, 0.053, 0, 0.14, 1.36);
      for (let j = 0; j < 2; j++) {
        const u = -0.14 + dx * (0.109 + 0.071 * j),
          v = 0.233 + j * 0.309;
        put(post, bone, u, 0.012, v, 0.046, 0.31, 0.045, dx * 0.27, 0.04, 1.457);
        put(round, bone, u + 0.037 * dx, 0.018, v + 0.145, 0.082, 0.081, 0.078);
        put(
          post,
          bone,
          -0.18 + dx * (0.318 + j * 0.29),
          0.01,
          0.061,
          0.041,
          0.26,
          0.04,
          0.35 * dx,
          1.53,
        );
      }
      put(round, bone, -0.14 + dx * 0.071, 0.019, 0.066, 0.187, 0.137, 0.16);
      put(round, bone, -0.13 + dx * 0.2, 0.011, 0.717, 0.076, 0.069, 0.16);
      for (let i = 0; i < 6; i++)
        put(
          round,
          bone,
          -0.18 + dx * 0.097,
          0.138,
          -0.345 + i * 0.067,
          0.206,
          0.073,
          0.044,
          0.15,
          dx * 0.35,
        );
    }
    put(post, bone, -0.18, 0.14, -0.11, 0.064, 0.55, 0.066, 0.1, 0, 1.52);
  } else if (kind === "store") {
    const size = standing ? 1 : 0.56;
    salvage.piece(model("crate"), rust, -0.34, 0, -0.25, size, size, size, 0.13);
    salvage.piece(model("barrel"), rust, 0.42, 0.004, 0.14, size, size, size, -0.22, 1.55);
    solid(-0.34, -0.25, 0.88 * size, 0.67 * size, 0.81 * size);
    solid(0.42, 0.14, 0.99 * size, 0.8 * size, 0.85 * size);
    for (let i = 0; i < 5; i++)
      put(box, oak, -0.34, 0.012 + i * 0.045, 0.43, 0.68, 0.047, 0.087, 0.82 + i * 0.57, 0.027);
  } else if (kind === "cell") {
    const top = standing ? 0.87 : 0.42;
    put(box, 0xb9a589, -0.18, 0, -0.41, 0.9, top, 0.3, 0.03, 0.04);
    solid(-0.18, -0.41, 0.9, top, 0.3);
    for (let i = 0; i < 3; i++) {
      const x = i * 0.241 - 0.53;
      for (let j = 0; j < 4; j++)
        put(box, coal, x + j * 0.046, top * 0.54, -0.23, 0.013, 0.15, 0.014, 0, 0.039 * j);
      put(box, coal, x + 0.074, top * 0.55, -0.226, 0.21, 0.011, 0.017, 0, 0.57);
    }
    salvage.piece(model("cuffs"), rust, 0.04, 0.005, 0.31, 1, 1, 1, -0.37, 0.02, 1.56);
    dish(0.527, 0, -0.28);
  } else if (kind === "barricade") {
    const rise = standing ? 1.12 : 0.31;
    for (const x of [-0.45, 0.45]) put(box, oak, x, 0, -0.16, 0.126, rise, 0.14, 0.08, 0.09);
    for (let i = 0; i < 4; i++) {
      put(
        box,
        i % 2 ? oak : leather,
        0,
        i * rise * 0.2,
        -0.04,
        0.98 + rng.next() * 0.36,
        rise * 0.16,
        0.08,
        0.023,
        (i - 2) * 0.073,
      );
      for (const x of [-0.41, 0.41])
        put(round, metal, x, (i + 0.4) * rise * 0.2, 0.014, 0.04, 0.044, 0.035);
    }
    solid(0, -0.15, 1.11, rise, 0.24);
    put(box, oak, 0.23, 0.02, 0.25, 0.14, 0.11, 1.26, -0.67, 0.1);
    salvage.piece(model("weights"), rust, -0.29, 0, 0.41, 0.69, 0.69, 0.69, 0.6, 0, 1.52);
  } else if (kind === "nest") {
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4;
      put(
        post,
        i % 2 ? cloth : oak,
        0.46 * Math.sin(a),
        0.018 + i * 0.004,
        0.41 * Math.cos(a),
        0.038,
        0.53,
        0.044,
        a,
        1.43,
      );
    }
    for (let i = 0; i < 5; i++)
      put(
        round,
        bone,
        0.19 * Math.sin(i * 1.26),
        0.005,
        0.17 * Math.cos(i * 1.26),
        0.18,
        0.26,
        0.18,
        0.14,
        i * 0.13,
      );
    growth(g, mood, rng, 0.24, -0.52);
  } else {
    const altar = kind === "altar";
    const stone = 0xb6a38a;
    if (altar) {
      put(box, stone, 0, 0, -0.23, 0.91, 0.099, 0.59);
      put(box, 0x928370, 0, 0.096, -0.23, 0.78, height - 0.096, 0.46);
      put(box, stone, 0, height, -0.23, 1.03, 0.09, 0.63);
      put(box, 0x883f2e, 0, height * 0.34, 0.093, 0.249, height * 0.66 + 0.105, 0.022);
      put(hoop, 0xc99c58, 0, height * 0.61, 0.109, 0.145, 0.13, 0.145, 0, 0, 1.57);
      for (let i = 0; i < 6; i++)
        candle(i % 2 ? 0.33 : -0.35, height + 0.09, -0.46 + 0.157 * (i >> 1), 0.128 + i * 0.022);
      dish(0, height + 0.09, -0.18);
      candle(0.44, 0, 0.3, 0.16);
    } else {
      for (const x of [-0.457, 0.457])
        for (const z of [-0.42, -0.061]) put(box, oak, x, 0, z, 0.102, height, 0.105, 0.1, 0.072);
      for (let i = 0; i < 4; i++)
        put(
          box,
          i % 2 ? oak : leather,
          0,
          height,
          -0.51 + i * 0.175,
          1.22,
          0.079,
          0.167,
          0.009 * i,
        );
      if (kind === "workshop") {
        salvage.piece(
          model("tools"),
          rust,
          -0.14,
          height + 0.079,
          -0.26,
          0.72,
          0.72,
          0.72,
          -0.11,
          0,
          1.571,
        );
        put(bowl, metal, 0.23, 0, 0.44, 0.34, 0.36, 0.34, 0.17, 1.23);
        put(hoop, coal, 0.43, 0.006, 0.39, 0.29, 0.26, 0.31, 0.26, 0.92);
      } else {
        for (const x of [-0.32, 0.32]) dish(x, height + 0.079, -0.138);
        candle(0.066, height + 0.08, -0.407, 0.21);
        put(post, metal, 0.16, height + 0.082, -0.082, 0.094, 0.16, 0.094, 0.11, 1.47);
        boot(-0.37, 0.32);
      }
    }
    solid(0, -0.23, 1.1, height + 0.08, 0.64);
  }
  if (kind !== "camp" && mood !== "backrooms") {
    growth(
      g,
      mood,
      rng,
      (rng.chance(0.5) ? 1 : -1) * (0.46 + rng.next() * 0.18),
      rng.next() * 0.97 - 0.45,
    );
    if (fungal) {
      for (let i = 0; i < 12; i++)
        put(
          chip,
          0x617744,
          rng.next() * 1.19 - 0.6,
          0.004,
          rng.next() * 0.52 - 0.46,
          0.21,
          0.066,
          0.16,
          i * 0.24,
        );
    } else if (iron) {
      // Snapped cable and corroded links under the work.
      for (let i = 0; i < 10; i++)
        put(
          hoop,
          i % 3 ? metal : coal,
          0.46 - i * 0.084,
          0.009,
          0.43 + 0.076 * Math.sin(i * 0.79),
          0.136,
          0.106,
          0.084,
          0.32 * Math.cos(i * 0.79),
          (i % 2) * 0.97,
        );
    }
  }
  return { geometry: g.build(), salvage: salvage.build(), bounds, wicks };
}
