import * as THREE from "three";
import { livery, swatch } from "./Livery";
import { bevelBoxGeometry, mergePlaced, type PlacedGeometry } from "./ObjectGeometryKit";

// Weathered boards between the straps, and two strips of pitted iron on
// the existing 2048 x 1536 atlas. Keep a consistent scale across joints.
export function oakGrain(
  g: THREE.BufferGeometry,
  iron: boolean | "band" = false,
  offset = 0,
  furniture = false,
) {
  const p = g.getAttribute("position"),
    uv = g.getAttribute("uv"),
    normal = g.getAttribute("normal");
  g.computeBoundingBox();
  const bounds = g.boundingBox!,
    size = bounds.getSize(new THREE.Vector3()),
    c = bounds.getCenter(new THREE.Vector3());
  const along = size.y > size.x && size.y > size.z ? 1 : size.z > size.x ? 2 : 0;
  for (let i = 0; i < p.count; i++) {
    const u = p.getComponent(i, along) - c.getComponent(along);
    const a = (along + 1) % 3,
      b = (along + 2) % 3;
    const across =
      Math.abs(normal.getComponent(i, a)) > Math.abs(normal.getComponent(i, b)) ? b : a;
    const v = p.getComponent(i, across) - c.getComponent(across);
    const x = u * Math.min(154, 174 / size.getComponent(along));
    const y = v * Math.min(154, 39 / size.getComponent(across));
    // Sample the top rail of the watcher lock. Short sections keep
    // to the rust patches either side of its central rivet.
    if (furniture) {
      // A different rip cut on every plank. Keep all four cut faces on
      // one board, well clear of the open joints on the atlas.
      const row = (offset % 2 ? 58 : 181) + 14 * Math.sin(offset * 2.39);
      const start = iron ? 384 : 640;
      uv.setXY(
        i,
        (start + x * 0.98 + 20 * Math.cos(offset * 4.81)) / 768,
        ((iron ? 128 : row) + y * 1.21) / 512,
      );
    } else if (iron === "band") {
      const center = size.getComponent(along) > 0.54 ? 216 : 146;
      const halfWidth = center === 216 ? 117 : 48;
      const s = u * Math.min(164, (halfWidth / size.getComponent(along)) * 2);
      uv.setXY(i, (center + s) / 512, (96 + y * 1.14) / 512);
    } else if (iron) uv.setXY(i, (850 + x * 0.19) / 2048, (1363 + y * 0.44) / 1536);
    else uv.setXY(i, (273 + x) / 2048, (1287 + y + 5 * Math.sin(offset * 17)) / 1536);
  }
  return g;
}

export function oakFurniture(kind: string) {
  const parts: PlacedGeometry[] = [];
  const stock = (g: THREE.BufferGeometry, metal = false, offset = parts.length) =>
    oakGrain(g, metal, offset, true);
  function strap(x: number, y: number, z: number, length: number) {
    plank(x, y, z, 0.064, 0.022, length, true);
    for (const side of sides) pin(x, y + 0.005, z + side * (length * 0.5 - 0.045));
  }
  function plank(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    iron = false,
    roll = 0,
    pitch = 0,
  ) {
    const g = stock(bevelBoxGeometry([w, h, d], iron ? 0.006 : 0.012), iron, parts.length);
    parts.push({ geometry: g, position: [x, y, z], rotation: [pitch, 0, roll] });
  }
  const pin = (x: number, y: number, z: number) =>
    parts.push({
      geometry: stock(new THREE.IcosahedronGeometry(0.019), true),
      position: [x, y, z],
    });
  const sides = [-1, 1];
  function crate(x: number, z: number, l: number) {
    const h = l * 0.92;
    for (const side of sides) strap(x + side * l * 0.34, h, z, l * 0.97);
    // Folded clasp on the reinforced lip.
    plank(x, h - 0.104, z + l * 0.5 + 0.04, 0.124, 0.18, 0.033, true);
    parts.push({
      geometry: stock(new THREE.TorusGeometry(0.052, 0.011, 5, 10), true),
      position: [x, h - 0.143, z + l * 0.5 + 0.066],
    });
    pin(x, h - 0.066, z + l * 0.5 + 0.058);
    for (let i = 0; i < 4; i++) {
      const c = l * ((i - 1.5) / 4);
      plank(x + c, h - 0.035, z, l * 0.25 - 0.004, 0.054, l - 0.058);
      for (const sign of sides) {
        plank(x + c, h / 2, z + sign * (l / 2 - 0.044), l * 0.25 - 0.004, h - 0.02, 0.055);
        plank(x + sign * (l / 2 - 0.044), h / 2, z + c, 0.054, h - 0.02, l * 0.25 - 0.004);
      }
    }
    for (const side of sides) {
      for (const end of sides) {
        const y = h / 2 + end * (h / 2 - 0.055);
        plank(x, y, z + (side * l) / 2, l, 0.11, 0.061);
        plank(x + (side * l) / 2, y, z, 0.061, 0.11, l);
        plank(x + side * (l / 2 - 0.05), h / 2, z + end * (l / 2 - 0.008), 0.113, h, 0.1, true);
        for (const yy of [0.062, h - 0.062])
          pin(x + side * (l / 2 - 0.05), yy, z + end * (l / 2 + 0.043));
      }
      plank(x, h / 2, z + side * (l / 2 - 0.007), l * 0.97, 0.087, 0.055, false, side * 0.69);
    }
  }
  function cask(x: number, z: number, h: number) {
    const r = h * 0.39;
    const profile = [
      [0.84, 0],
      [0.91, 0.13],
      [1, 0.46],
      [0.99, 0.62],
      [0.91, 0.89],
      [0.84, 1],
    ];
    for (let i = 0; i < 14; i++) {
      const g = new THREE.LatheGeometry(
        profile.map(([w, y]) => new THREE.Vector2(w! * r, y! * h)),
        2,
        (i * Math.PI) / 7,
        Math.PI / 7,
      );
      const uv = g.getAttribute("uv"),
        p = g.getAttribute("position");
      for (let j = 0; j < p.count; j++) {
        const inset = j < 6 || j >= 12 ? 0.966 : 1;
        p.setXYZ(j, p.getX(j) * inset, p.getY(j), p.getZ(j) * inset);
        uv.setXY(
          j,
          (640 + (p.getY(j) / h - 0.5) * 178 + 23 * Math.sin(i * 7)) / 768,
          ((i % 2 ? 58 : 181) + 40 * (uv.getX(j) - 0.5) + 19 * Math.cos(i * 4)) / 512,
        );
      }
      g.computeVertexNormals();
      parts.push({ geometry: g, position: [x, 0, z] });
    }
    for (const [y, w] of [
      [0.064, 0.9],
      [0.27, 0.976],
      [0.735, 0.983],
      [0.94, 0.9],
    ] as const) {
      const g = new THREE.CylinderGeometry(
        (w + (y < 0.5 ? 0.026 : -0.026)) * r,
        (w + (y < 0.5 ? -0.026 : 0.026)) * r,
        0.073 * h,
        28,
        1,
        true,
      );
      const uv = g.getAttribute("uv");
      for (let j = 0; j < uv.count; j++)
        uv.setXY(
          j,
          (384 + 206 * ((j % 7) / 6 - 0.5)) / 768,
          (68 + 98 * y + 25 * (uv.getY(j) - 0.5)) / 512,
        );
      parts.push({ geometry: g, position: [x, y * h, z] });
      for (let j = 0; j < 7; j++)
        pin(
          x + Math.sin((j * 2 * Math.PI) / 7) * w * r,
          y * h,
          z + Math.cos((j * 2 * Math.PI) / 7) * w * r,
        );
    }
    // Rope at the shoulder, a hammered tap and seams between the lid boards.
    for (const y of [0.818, 0.846])
      parts.push({
        geometry: stock(new THREE.TorusGeometry((y < 0.83 ? 0.951 : 0.94) * r, 0.016 * h, 5, 28)),
        position: [x, h * y, z],
        rotation: [Math.PI / 2, 0, 0],
      });
    if (x < 0) {
      parts.push({
        geometry: stock(new THREE.CylinderGeometry(0.042, 0.058, 0.131, 8), true),
        position: [x, h * 0.396, z + r + 0.029],
        rotation: [Math.PI / 2, 0, 0],
      });
      plank(x, h * 0.431, z + r + 0.05, 0.028, 0.162, 0.031, true);
      plank(x, h * 0.515, z + r + 0.05, 0.141, 0.032, 0.037, true);
    }
    for (const s of sides) strap(x + s * r * 0.46, h + 0.001, z, r * 1.34);
    parts.push({
      geometry: stock(new THREE.TorusGeometry(r * 0.831, 0.014, 5, 28), true),
      position: [x, h - 0.003, z],
      rotation: [Math.PI / 2, 0, 0],
    });
    for (const k of [-2, -1, 0, 1, 2]) {
      const c = r * k * 0.29;
      plank(x + c, h - 0.006, z, 0.009, 0.008, 2 * Math.sqrt((r * 0.82) ** 2 - c * c), true);
    }
    parts.push({
      geometry: stock(new THREE.CylinderGeometry(r * 0.845, r * 0.86, 0.042, 28)),
      position: [x, h - 0.028, z],
    });
    parts.push({
      geometry: stock(new THREE.CylinderGeometry(0.05, 0.047, 0.028, 10), true),
      position: [x + 0.057, h - 0.001, z + 0.09],
    });
  }
  function volume(x: number, y: number, z: number, k: number) {
    const start = parts.length;
    const leaves = bevelBoxGeometry([0.32, 0.078, 0.215], 0.007);
    const uv = leaves.getAttribute("uv");
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, 0.11 + 0.27 * uv.getX(i), 0.18 + 0.125 * uv.getY(i));
    parts.push({ geometry: swatch(leaves, 2), position: [x, y, z] });
    for (const side of sides) {
      const cover = bevelBoxGeometry([0.346, 0.017, 0.232], 0.006);
      const pos = cover.getAttribute("position"),
        coords = cover.getAttribute("uv");
      for (let i = 0; i < pos.count; i++)
        coords.setXY(i, 0.5 + pos.getX(i) * 2.64, 0.5 - pos.getZ(i) * 3.85);
      parts.push({ geometry: swatch(cover, k), position: [x, y + side * 0.039, z] });
    }
    plank(x, y, z + 0.106, 0.336, 0.089, 0.019, true);
    for (const u of [-0.113, 0.113]) plank(x + u, y, z + 0.112, 0.026, 0.091, 0.016, true);
    // Keep each clasp and cover with its own book as the pile shifts.
    if (kind !== "fallen-archive") return;
    const yaw = 0.164 * Math.sin(x * 17 + y * 35 + z * 7);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (let i = start; i < parts.length; i++) {
      const part = parts[i]!;
      const [px, py, pz] = part.position!;
      part.position = [x + (px - x) * c + (pz - z) * s, py, z + (pz - z) * c - (px - x) * s];
      part.rotation = [0, yaw, 0];
    }
  }
  switch (kind) {
    case "fallen-archive": {
      // Same bounds as the overturned ossuary. The bindings and
      // loose books sit inside the carcass, below the damaged front rail.
      for (const s of sides) {
        plank(0.495 * s, 0.365, 0, 0.08, 0.73, 1.78);
        plank(0.495 * s, 0.67, 0, 0.08, 0.082, 1.78, true);
        plank(0, 0.365, s * 0.849, 0.91, 0.73, 0.082);
        for (const end of sides) {
          plank(end * 0.364, 0.36, s * 0.879, 0.066, 0.71, 0.022, true);
          for (const y of [0.095, 0.615]) pin(end * 0.364, y, s * 0.87);
        }
      }
      for (let i = -1; i <= 1; i++) {
        const z = 0.54 * i;
        plank(0, 0.48, z, 0.91, 0.066, 0.536);
        if (i) plank(0, 0.582, z * 0.5, 0.91, 0.251, 0.048);
        for (const side of sides) {
          const x = side * 0.22;
          const count = 1 + Number(i === side);
          for (let j = 0; j < count; j++)
            volume(
              x + 0.014 * j,
              0.561 + 0.095 * j,
              z + side * 0.033,
              (i + j + (side > 0 ? 1 : 0) + 2) % 2,
            );
        }
      }
      break;
    }
    case "crates":
      crate(-0.315, 0, 0.803);
      crate(0.452, 0.186, 0.56);
      break;
    case "barrels":
      cask(-0.31, -0.102, 1.02);
      cask(0.408, 0.145, 0.765);
      break;
    case "weapon-rack":
      for (const s of sides) {
        plank(0.548 * s, 0.901, -0.12, 0.109, 1.8, 0.13);
        plank(0.548 * s, 0.065, -0.055, 0.163, 0.13, 0.906);
        for (const y of [0.29, 1.26, 1.7]) {
          plank(0.548 * s, y, -0.12, 0.123, 0.096, 0.15, true);
          pin(0.548 * s, y, -0.037);
        }
      }
      for (const y of [0.245, 1.201]) plank(0, y, -0.097, 1.01, 0.177, 0.099);
      plank(0, 0.093, 0.056, 1.05, 0.067, 0.205);
      for (let j = -1; j <= 1; j++) {
        const x = 0.319 * j;
        plank(x, 0.848, 0.056, 0.057, 1.46, 0.059);
        // An iron saddle fixes each haft against the upper rail.
        for (const sign of sides) plank(x + sign * 0.043, 1.205, 0.022, 0.024, 0.069, 0.163, true);
        plank(x, 1.205, 0.103, 0.108, 0.07, 0.027, true);
        pin(x, 1.205, 0.122);
        for (const y of [0.235, 0.399, 1.423, 1.494]) plank(x, y, 0.056, 0.074, 0.029, 0.074, true);
        const blade =
          j === 0
            ? new THREE.OctahedronGeometry(1).scale(0.087, 0.193, 0.032)
            : bevelBoxGeometry([0.23, 0.168, 0.054], 0.011);
        const p = blade.getAttribute("position"),
          uv = blade.getAttribute("uv");
        // Flare the bit away from the eye. The cutting edge samples
        // exposed steel on the worn trim of the same atlas.
        for (let i = 0; i < p.count; i++) {
          const edge = j === 0 ? Math.abs(p.getX(i)) > 0.06 : p.getX(i) * j > 0.085;
          if (j !== 0 && edge) p.setY(i, p.getY(i) * 1.59);
          uv.setXY(i, (edge ? 442 : 325) / 768, (123 + 316 * p.getY(i)) / 512);
        }
        blade.computeVertexNormals();
        parts.push({ geometry: blade, position: [x + j * 0.052, 1.64, 0.056] });
      }
      break;
    case "bench":
    case "chair":
    case "writing-desk":
    case "table": {
      const seat = kind === "chair",
        table = kind === "table" || kind === "writing-desk";
      const w = seat ? 0.68 : 1.71,
        h = table ? 0.89 : 0.517,
        d = table ? 0.68 : 0.612;
      for (const s of sides) {
        strap(s * (w * 0.5 - 0.107), h + 0.008, 0, d * 0.99);
        if (!seat)
          for (const v of sides)
            plank(
              s * (w * 0.5 - 0.265),
              h - 0.248,
              v * (d * 0.5 - 0.12),
              0.41,
              0.082,
              0.075,
              false,
              s * 0.73,
            );
        for (const v of sides)
          plank(s * (w * 0.5 - 0.11), h - 0.079, v * (d * 0.5 - 0.008), 0.065, 0.17, 0.037, true);
      }
      if (kind === "table") {
        // The middle of the runner lies on the boards. Its free end turns
        // down over the front arris, with the heavier thread in the hem.
        const runner = new THREE.PlaneGeometry(0.48, 1, 16, 24);
        const p = runner.getAttribute("position"),
          uv = runner.getAttribute("uv");
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i),
            length = (1 - uv.getY(i)) * 1.08;
          const fall = Math.max(0, length - 0.675);
          const pleat = fall * (0.05 + 0.036 * Math.sin(x * 44));
          p.setXYZ(
            i,
            0.34 + x,
            h + 0.013 - fall - 0.047 * fall * Math.cos(x * 25),
            Math.min(0.352, -0.323 + length) + pleat,
          );
        }
        runner.computeVertexNormals();
        parts.push({ geometry: swatch(runner, 1) });
      }
      if (table) {
        // Two bound volumes, with lighter exposed page edges.
        for (let k = 0; k < (kind === "table" ? 1 : 2); k++) {
          const x = -0.35 + k * 0.095,
            z = 0.043 - k * 0.134,
            y = h + 0.056 + k * 0.092;
          volume(x, y, z, k);
        }
      }
      for (let i = -1; i <= 1; i++)
        plank(0, h - 0.041, (d * i) / 3, w, 0.086, d / 3 - 0.005, false, i * 0.004);
      for (const s of sides) {
        const x = (w / 2 - 0.116) * s;
        for (const t of sides) {
          const tall = seat && t === -1;
          const z = t * (d / 2 - 0.096);
          const length = tall ? 1.12 : h - 0.071;
          plank(x, length / 2, z, 0.103, length, 0.105);
          plank(x, 0.068, z, 0.112, 0.098, 0.115, true);
          pin(x, h - 0.14, z + t * 0.057);
        }
        plank(x, h - 0.143, 0, 0.115, 0.124, d - 0.045);
        plank(x, 0.204, 0, 0.077, 0.069, d - 0.182);
      }
      plank(0, 0.204, 0, w - 0.224, 0.088, 0.074);
      for (const s of sides) plank(0, h - 0.144, (d / 2 - 0.099) * s, w - 0.23, 0.094, 0.066);
      // Corner irons wrap over the end grain. Pairs of nails pick up
      // light as the viewer passes the front and back aprons.
      for (const sign of sides) {
        const x = sign * (w / 2 - 0.064);
        plank(x, h - 0.038, 0, 0.063, 0.097, d + 0.008, true);
        for (const z of sides) pin(x, h + 0.009, z * (d / 2 - 0.076));
        if (table) plank(x - sign * 0.149, h - 0.234, 0, 0.071, 0.367, 0.081, false, sign * 0.74);
        if (seat) plank(x - sign * 0.052, 1.094, -0.212, 0.108, 0.071, 0.112, true);
      }
      if (seat) for (const y of [0.79, 1.013]) plank(0, y, -0.212, w - 0.09, 0.148, 0.079);
      break;
    }
    default:
      return;
  }
  const geometry = mergePlaced(parts);
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, livery);
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
