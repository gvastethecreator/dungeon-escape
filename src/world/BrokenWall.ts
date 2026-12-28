import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BREACH_DEPTH } from "../dungeon/Breach";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import type { DungeonMaterials } from "./MaterialLibrary";
import { bevelBoxGeometry, projectBoxUvs, createBoneGeometry } from "./ObjectGeometryKit";
import { dungeonWallUvOffset, setTileUvOffsets, wallWeathering } from "./ResidentShell";

type Finish = keyof DungeonMaterials | "glow";
type Point = [number, number, number];
const white = 0xffffff;
const pi = Math.PI;

// Wall-local: +Z looks out into the old room. All stone returns, chips,
// furnishings and light sources are baked into the resident slab at load.
export function brokenWall(
  d: DungeonData,
  tile: number,
  height: number,
  wall: T.MeshStandardMaterial,
  finish: (key: keyof DungeonMaterials) => T.MeshStandardMaterial,
) {
  const h = d.hiddenRoom!;
  const mood = d.options.biome!;
  const room = new T.Group();
  room.name = "Broken wall · " + mood;
  const p = gridToWorld(d, h.approach, tile);
  room.position.set(p.x + (h.dx * tile) / 2, 0, p.z + (h.dy * tile) / 2);
  room.rotation.y = Math.atan2(-h.dx, -h.dy);
  const parts = new Map<Finish, T.BufferGeometry[]>();
  const mineral = mood === "frost" ? "ice" : mood === "obsidian" ? "crystal" : "stone";
  const glow = {
    ancient: 0xffbb68,
    frost: 0x6af0ff,
    molten: 0xff5a17,
    grim: 0xff8547,
    verdant: 0xffdd71,
    ash: 0xff6827,
    iron: 0xff9b47,
    obsidian: 0xd07bff,
    sunken: 0x51ffdf,
    fungal: 0xff9773,
    backrooms: 0xfff5c0,
  }[mood];
  const base = h.sill,
    back = -tile * 3 + 0.12,
    lip = -BREACH_DEPTH;
  let serial = d.seedHash;
  const rand = () => {
    serial = (Math.imul(serial, 1664525) + 1013904223) | 0;
    return (serial >>> 0) / 4294967296;
  };
  function put(
    key: Finish,
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    tint = white,
    rz = 0,
    ry = 0,
    rx = 0,
  ) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    geo.clearGroups();
    const attr = geo.getAttribute("position");
    const rgb = new T.Color(tint);
    const colors = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i++) {
      const v = key === "glow" ? 1 : 0.59 + 0.41 * Math.min(1, Math.max(0, attr.getY(i) * 3.2));
      colors[3 * i] = rgb.r * v;
      colors[3 * i + 1] = rgb.g * v;
      colors[3 * i + 2] = rgb.b * v;
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key)!.push(geo);
  }
  function block(
    key: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    t: number,
    color = white,
    rz = 0,
    ry = 0,
    rx = 0,
  ) {
    put(
      key,
      bevelBoxGeometry([w, h, t], Math.min(0.034, Math.min(w, h, t) * 0.16)),
      x,
      y,
      z,
      color,
      rz,
      ry,
      rx,
    );
  }
  function rod(key: Finish, a: Point, b: Point, r: number, tip = r, col = white) {
    const v = new T.Vector3(...a),
      dir = new T.Vector3(...b).sub(v);
    v.addScaledVector(dir, 0.5);
    const g = new T.CylinderGeometry(tip, r, dir.length(), key === "glow" ? 6 : 9);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()),
    );
    put(key, g, v.x, v.y, v.z, col);
  }
  function ring(key: Finish, x: number, y: number, z: number, r: number, t: number, color = white) {
    put(key, new T.TorusGeometry(r, t, 6, 24), x, y, z, color);
  }
  function lamp(x: number, y: number, z: number, power: number) {
    const l = new T.PointLight(glow, power, 5, 2);
    l.position.set(x, y, z);
    l.userData.keyLight = true;
    room.add(l);
  }
  // Use the neighbouring wall's continuous course spacing on both faces.
  const half = tile / 2 + 0.004;
  const frame = new T.Shape();
  frame.moveTo(-half, -0.04);
  frame.lineTo(half, -0.04);
  frame.lineTo(half, height + 0.01);
  frame.lineTo(-half, height + 0.01);
  frame.closePath();
  const hole = new T.Path();
  for (const [i, a] of h.edge.entries()) {
    if (!i) hole.moveTo(a.x, a.y);
    else hole.lineTo(a.x, a.y);
  }
  hole.closePath();
  frame.holes.push(hole);
  const slab = new T.ExtrudeGeometry(frame, { depth: BREACH_DEPTH, bevelEnabled: false }).translate(
    0,
    0,
    lip,
  );
  const offset = dungeonWallUvOffset(h.cells[0]!, -h.dx, -h.dy)[0];
  projectBoxUvs(slab, "y", [0.31, 0], tile / 0.62);
  const uv = slab.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * 0.74) / 0.62);
  const run = h.dy ? h.cells[0]!.y : h.cells[0]!.x;
  setTileUvOffsets(
    slab,
    new Float32Array([offset * 0.62, mood === "molten" ? 0.083 * Math.sin(2.91 * run) : 0]),
    new Float32Array([wallWeathering(mood), 0]),
  );
  // The same instanced surface shader applies torch falloff and patina
  // across the join, even where a flat panel becomes a broken return.
  const panel = new T.InstancedMesh(slab, wall, 1);
  panel.setMatrixAt(0, new T.Matrix4());
  panel.name = "Masonry with broken return";
  panel.castShadow = panel.receiveShadow = true;
  room.add(panel);
  // A torn band follows every segment, with uneven thickness, steep
  // fractured facets and a dark undercut. Do not bridge the opening.
  for (const front of [1, -1]) {
    const edge = h.edge.map(({ x, y }) => {
      const a = Math.atan2(y - base - 0.67, x);
      const r = 0.086 + rand() * 0.21;
      return { x, y, ox: x + Math.cos(a) * r, oy: y + Math.sin(a) * r, z: rand() * 0.086 + 0.027 };
    });
    const z = front === 1 ? 0 : lip;
    for (let i = base ? 0 : 1; i < edge.length; i++) {
      const a = edge[i]!,
        b = edge[(i + 1) % edge.length]!;
      const A = [a.x, a.y, z],
        B = [b.x, b.y, z],
        C = [b.ox, b.oy, z + b.z * front],
        D = [a.ox, a.oy, z + a.z * front];
      const E = [a.ox, a.oy, z - 0.013 * front],
        F = [b.ox, b.oy, z - 0.013 * front];
      const g = new T.BufferGeometry();
      const faces = [A, D, B, D, C, B, D, E, C, C, E, F];
      if (front === -1) faces.reverse();
      g.setAttribute("position", new T.Float32BufferAttribute(faces.flat(), 3));
      g.computeVertexNormals();
      put(
        mood === "backrooms" ? "ceramic" : mood === "iron" ? "iron" : mineral,
        projectBoxUvs(g, "y"),
        0,
        0,
        0,
        i % 3 === 2 ? 0xc3b4a1 : white,
      );
    }
  }
  // Splits taper into the unbroken courses beyond the spalled edge.
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      let x = sign * (0.49 + i * 0.24),
        y = base + 1.45 - i * i * 0.2;
      for (let k = 0; k < 5; k++) {
        const nx = x + sign * (0.1 + rand() * 0.19),
          ny = y + (i < 2 ? 0.35 : -0.27) * (rand() + 0.25);
        if (ny < 0.04) break;
        rod("stone", [x, y, 0.004], [nx, ny, 0.004], 0.006 * (5 - k), 0.006 * (4 - k), 0x291f19);
        if (k === 2)
          rod(
            "stone",
            [nx, ny, 0.004],
            [nx + 0.06 * sign, ny + 0.24, 0.004],
            0.012,
            0.001,
            0x2c211e,
          );
        x = nx;
        y = ny;
      }
    }
  }
  for (let i = 0; i < 54; i++) {
    const large = i % 4 === 0;
    const r = large ? 0.09 + 0.1 * rand() : 0.018 + rand() * 0.065;
    const x = (i % 2 ? 1 : -1) * (large ? 0.81 + rand() * 0.28 : rand() * 1.17);
    const z = i % 5 < 3 ? 0.04 + rand() ** 2 * 1.22 : lip - rand() ** 2 * 1.34;
    const chip = new T.DodecahedronGeometry(r).scale(1.32, 0.45, 0.86);
    put(
      mood === "backrooms" ? "ceramic" : mineral,
      projectBoxUvs(chip, "y"),
      x,
      0.018,
      z,
      i % 3 ? white : 0xb9a78e,
      rand() * 0.48,
      i,
    );
  }
  // Local motifs recur on the broken lip and at the source of the spill
  // on the far wall, where the two chests frame the centrepiece.
  switch (mood) {
    case "ancient":
    case "grim": {
      const tomb = mood === "grim";
      for (const sign of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          block(
            "stone",
            sign * (1.55 + 0.018 * Math.sin(i)),
            0.29 + i * 0.57,
            back,
            0.45,
            0.556,
            0.38,
            i % 2 ? 0xd9c8b8 : white,
          );
        }
        for (const y of [0.18, 2.28]) block("stone", sign * 1.55, y, back, 0.68, 0.22, 0.64);
        for (let k = 0; k < 4; k++) {
          const x = sign * (0.32 + k * 0.22),
            y = 1.08 + rand() * 0.3;
          rod("bone", [x, 0.76, back + 0.18], [x, y, back + 0.18], 0.063);
          rod("glow", [x, y, back + 0.18], [x + 0.012, y + 0.15, back + 0.18], 0.039, 0.002);
        }
      }
      for (let i = 0; i < 11; i++) {
        const a = ((i + 0.5) * pi) / 11;
        const r = 1.54 + rand() * 0.07;
        block(
          "stone",
          Math.cos(a) * r,
          2.4 + Math.sin(a) * r,
          back,
          0.44,
          0.46,
          0.4,
          white,
          a - pi / 2,
        );
      }
      block("stone", 0, 0.47, back, 2.76, 0.64, 0.57);
      block("stone", 0, 0.76, back, 2.84, 0.14, 0.72);
      if (tomb) {
        for (const z of [0.088, back + 0.23]) {
          const y = z > 0 ? base + 2.18 : 2.55;
          block("iron", 0, y, z, 0.16, 1.22, 0.16, white, 0.14);
          block("iron", -0.022, y + 0.15, z, 0.96, 0.15, 0.18, white, 0.14);
          ring("brass", -0.022, y + 0.15, z + 0.06, 0.3, 0.03);
        }
        for (let i = 0; i < 12; i++)
          put(
            "bone",
            createBoneGeometry(0.36, 0.034),
            rand() * 2 - 1,
            0.07,
            back + 0.33 + rand() * 0.43,
            white,
            1.5,
            0,
            i,
          );
      } else {
        for (let i = 0; i < 7; i++) {
          const a = ((i + 0.55) * pi) / 7;
          if (i !== 1 && i !== 4)
            block(
              "stone",
              Math.cos(a) * 1.16,
              base + 0.83 + Math.sin(a) * 0.94,
              0.04,
              0.46,
              0.265,
              0.225,
              white,
              a - pi / 2 + 0.13 * ((i % 3) - 1),
            );
        }
        ring("brass", 0, 2.32, back + 0.2, 0.89, 0.068);
        ring("glow", 0, 2.32, back + 0.15, 0.77, 0.024);
        for (const a of [-1, 1]) {
          block("brass", a * 0.26, 2.3, back + 0.23, 0.16, 1.18, 0.15, white, a * 0.51);
          block("brass", a * 0.26, 1.99, back + 0.23, 0.12, 0.74, 0.12, white, -a * 0.72);
        }
      }
      break;
    }
    case "frost":
    case "obsidian": {
      const ice = mood === "frost";
      for (let i = 0; i < 43; i++) {
        const mouth = i < 15,
          sign = i % 2 ? 1 : -1;
        const x = mouth ? sign * (1.03 + 0.27 * rand()) : rand() * 3.36 - 1.68;
        const y = ice ? (mouth ? base + 1.74 + rand() * 0.48 : height) : 0;
        const size = mouth ? 0.44 + rand() * 0.56 : 1.02 + rand() * 2.12;
        const rad = size * (ice ? 0.095 : 0.135);
        const z = mouth ? 0.08 + rand() * 0.06 : back + 0.06 + rand() * 0.41;
        const tip = ice ? 0.001 : 0.025;
        const prism = new T.CylinderGeometry(tip, rad, size, 5).rotateY(i);
        prism.computeVertexNormals();
        put(
          mineral,
          projectBoxUvs(prism.toNonIndexed(), "y"),
          x,
          y + (ice ? -1 : 1) * size * 0.45,
          z,
          i % 2 ? white : ice ? 0x97dfff : 0xb68ccf,
          (ice ? pi : 0) - sign * rand() * 0.38,
        );
        if (!mouth && i % 3 === 0)
          rod(
            "glow",
            [x, y, z],
            [x + 0.06, y + (ice ? -1 : 1) * size * 0.65, z + 0.08],
            rad * 0.4,
            0.004,
          );
      }
      if (ice) {
        for (let i = 0; i < 5; i++)
          block(
            "ice",
            (i - 2) * 0.58,
            0.24,
            back + 0.24,
            0.64,
            0.38 + rand() * 0.52,
            0.51,
            white,
            i * 0.13,
          );
      } else {
        for (const a of [1, -1])
          rod("glow", [a * 0.93, base + 0.41, 0.09], [a * 1.29, base + 1.4, 0.07], 0.011, 0.002);
      }
      break;
    }
    case "ash":
    case "backrooms": {
      const office = mood === "backrooms";
      for (const sign of [-1, 1]) {
        const wood = office ? 0xffd5ac : 0x825444;
        block("wood", sign * 1.13, base + 1.04, 0.025, 0.103, 2.19, 0.17, wood, 0.028 * sign);
        for (let i = 0; i < 5; i++) {
          const y = base + 1.29 + i * 0.185;
          const w = 0.39 + rand() * 0.53;
          const x = sign * (1.33 - w * 0.5);
          const slant = sign * (rand() - 0.24) * 0.49;
          block(
            office ? "ceramic" : "wood",
            x,
            y,
            0.127,
            w,
            0.16,
            office ? 0.036 : 0.12,
            office ? 0xffedb4 : wood,
            slant,
            0.16 * sign,
          );
          rod("iron", [sign * 1.11, y, 0.12], [sign * 1.11, y, 0.237], 0.018);
        }
        if (office) {
          for (let i = 0; i < 4; i++) {
            const x = sign * (0.93 + 0.12 * rand()),
              y = base + i * 0.24 + 0.12;
            // Paper curls out from the broken gypsum.
            const paper = new T.CylinderGeometry(0.135, 0.17, 0.19, 9, 1, true, 0, 3.96).rotateZ(
              pi / 2,
            );
            put("cloth", paper, x, y, 0.034, 0xffefaf, 0.63 * sign, 0.26);
          }
          for (let i = 0; i < 4; i++) {
            const x = sign * (0.48 + 0.18 * (i % 2)),
              y = 0.18 + i * 0.35;
            block("wood", x, y, back + 0.25, 0.75, 0.346, 0.64, 0xffdb9a, 0, 0.07 * (i % 3));
            block("ceramic", x, y, back + 0.589, 0.27, 0.105, 0.014);
            block("iron", x, y + 0.036, back + 0.611, 0.18, 0.043, 0.012);
          }
        } else {
          for (let i = 0; i < 5; i++)
            block(
              "wood",
              sign * (i * 0.34 + 0.19),
              1.33,
              back,
              0.32,
              2.82,
              0.15,
              wood,
              0.13 * sign,
            );
          block("wood", sign * 0.73, 1.82, back + 0.18, 0.19, 3.94, 0.22, wood, sign * 0.58);
          for (let i = 0; i < 15; i++)
            block(
              "glow",
              sign * rand() * 1.44,
              0.055,
              back + rand() * 0.85,
              0.035 + rand() * 0.13,
              0.032,
              0.07,
              white,
              0,
              i,
            );
        }
      }
      if (office) {
        const line = new T.CatmullRomCurve3([
          new T.Vector3(-1.14, base + 2.55, 0.08),
          new T.Vector3(-0.51, base + 1.74, 0.22),
          new T.Vector3(0.08, base + 1.9, 0.24),
          new T.Vector3(1.15, base + 2.99, 0.05),
        ]);
        put("iron", new T.TubeGeometry(line, 19, 0.025, 6), 0, 0, 0);
        block("iron", 0, 2.72, back, 2.28, 0.39, 0.24, white, -0.12);
        for (const n of [-1, 1])
          block("glow", 0, 2.72 + n * 0.088, back + 0.14, 2.08, 0.074, 0.075, white, -0.12);
      }
      break;
    }
    case "verdant":
    case "fungal": {
      for (const sign of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const mouth = i < 3,
            z = mouth ? 0.097 : back + 0.18 + rand() * 0.3,
            x = mouth ? 1.09 : rand() * 1.5;
          const curve = new T.CatmullRomCurve3(
            Array.from(
              { length: 7 },
              (_, k) =>
                new T.Vector3(
                  sign * (x + 0.107 * Math.sin(k * 2 + i) + (mouth && k > 2 ? -0.2 * (k - 2) : 0)),
                  k * 0.72,
                  z + 0.052 * Math.sin(i + k),
                ),
            ),
          );
          put("root", new T.TubeGeometry(curve, 21, i % 2 ? 0.062 : 0.098, 6), 0, 0, 0);
          for (let k = 0; k < 6; k++) {
            const q = curve.getPoint(rand() * 0.83),
              r = 0.084 + rand() * 0.153;
            if (mood === "fungal") {
              rod("bone", [q.x, q.y, q.z], [q.x, q.y + 0.094, q.z + 0.113], r * 0.27);
              const cap = new T.SphereGeometry(r, 8, 4, 0, 2 * pi, 0, pi / 2).scale(1, 0.68, 1);
              put("cloth", cap, q.x, q.y + 0.084, q.z + 0.162, i % 2 ? 0xff8555 : 0xe8c6a5);
              rod(
                "glow",
                [q.x, q.y + 0.068, q.z + 0.162],
                [q.x, q.y + 0.085, q.z + 0.162],
                r * 0.81,
                r,
              );
            } else {
              const leaf = new T.OctahedronGeometry(r).scale(0.36, 1, 0.16);
              put(
                "cloth",
                leaf,
                q.x,
                q.y,
                q.z + 0.079,
                k % 2 ? 0x94e259 : 0xc7e578,
                rand() * 2.6 - 1.3,
                rand(),
              );
              if (k === 1)
                put("glow", new T.IcosahedronGeometry(0.04), q.x, q.y - 0.12, q.z + 0.122);
            }
          }
        }
      }
      break;
    }
    case "iron":
    case "sunken":
    case "molten": {
      const wet = mood === "sunken",
        forge = mood === "molten";
      for (const sign of [-1, 1]) {
        if (wet) {
          if (sign === 1) ring("iron", 0, base + 0.75, 0.026, 1.29, 0.089);
          for (let k = 0; k < 7; k++)
            block(
              "ice",
              sign * (0.78 + 0.47 * rand()),
              0.018,
              1.46 * rand(),
              0.52,
              0.021,
              0.43,
              0x8dece8,
              0,
              rand(),
            );
        } else {
          for (let k = 0; k < 4; k++) {
            const x = sign * 1.12,
              y = base + 0.23 + k * 0.43;
            block(
              forge ? "stone" : "iron",
              x,
              y,
              0.094,
              0.28,
              0.394,
              0.17,
              white,
              sign * (rand() - 0.5) * 0.46,
            );
            if (!forge) rod("iron", [x, y, 0.16], [x, y, 0.244], 0.061, 0.046);
          }
          if (!forge && sign === 1)
            for (let k = 0; k < 6; k++) {
              const x = (k - 2.5) * 0.4;
              block(
                "iron",
                x,
                base + 1.82,
                0.111,
                0.37,
                0.46,
                0.065,
                white,
                0.17 * sign,
                0,
                (rand() - 0.5) * 0.74,
              );
            }
        }
        rod("iron", [sign * 1.41, 0, back + 0.14], [sign * 1.41, height, back + 0.14], 0.18);
        for (let k = 0; k < 6; k++)
          rod(
            "iron",
            [sign * 1.41, k * 0.73, back + 0.14],
            [sign * 1.41, k * 0.73 + 0.11, back + 0.14],
            0.24,
          );
      }
      ring("iron", 0, 1.89, back + 0.13, 1.15, 0.135);
      ring("glow", 0, 1.89, back + 0.08, 0.97, 0.048);
      if (wet) {
        ring("brass", 0, 1.89, back + 0.24, 0.74, 0.064);
        for (let k = 0; k < 4; k++)
          block("brass", 0, 1.89, back + 0.2, 0.074, 1.46, 0.096, white, (pi * k) / 4);
        rod("iron", [0, 1.89, back + 0.08], [0, 1.89, back + 0.33], 0.172);
      } else {
        for (let k = -4; k <= 4; k++) {
          const x = k * 0.217;
          block(
            forge ? "glow" : "iron",
            x,
            1.89,
            back + 0.094,
            forge ? 0.142 : 0.085,
            2 * Math.sqrt(1 - x * x),
            0.12,
          );
        }
        for (let k = -1; k <= 1; k++)
          block("iron", 0, 1.89 + k * 0.47, back + 0.25, 2.16, 0.113, 0.12);
      }
      break;
    }
  }
  lamp(0, base + 0.54, lip - 0.48, 4.6);
  lamp(0, 1.48, back + 1.32, 5.2);
  for (const [key, geos] of parts) {
    const g = mergeGeometries(geos, false)!;
    const m =
      key === "glow"
        ? new T.MeshBasicMaterial({
            color: new T.Color(glow).multiplyScalar(2.6),
            vertexColors: true,
          })
        : finish(key);
    const mesh = new T.Mesh(g, m);
    mesh.name = "Hidden room · " + key;
    mesh.receiveShadow = true;
    mesh.castShadow = key !== "glow";
    room.add(mesh);
  }
  return room;
}
