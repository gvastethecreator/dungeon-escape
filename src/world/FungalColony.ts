import * as THREE from "three";
import { pendantFungus } from "./PendantFungus";

const { sin, cos } = Math;

export function fruitingBell() {
  const g = pendantFungus();
  const color = g.getAttribute("color");
  for (let i = 0; i < color.count; i++) {
    const r = color.getX(i),
      green = color.getY(i),
      b = color.getZ(i);
    // A wine-coloured stem bleeds into an ochre rim. Darken the folds
    // underneath, keeping the narrow growing edge luminous.
    if (green > r) color.setXYZ(i, r * 2.36, green * 1.47, b * 0.52);
    else color.setXYZ(i, r * 3.13, green * 1.58, b * 1.49);
  }
  return g;
}

// A fan backed into the wall. Alternate deep and shallow folds underneath
// the scalloped lip, sharing the pendant caps' baked colour material.
export function bracket() {
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const profile = [
    [0, 0.34, 0x26131b],
    [0.31, 0.31, 0x622033],
    [0.53, 0.24, 0x481629],
    [0.65, 0.18, 0x8a2f3c],
    [0.78, 0.15, 0x65202d],
    [0.91, 0.08, 0xad433a],
    [0.98, 0.038, 0xd58248],
    [1, 0, 0xecc863],
    [0.99, -0.044, 0xc2a445],
    [0.93, -0.079, 0x9d883e],
    [0.69, -0.13, 0x78612d],
    [0.31, -0.31, 0x503a22],
    [0, -0.57, 0x231019],
  ];
  const tint = new THREE.Color();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40 - 0.5) * 3.68;
    const reach = 1 + 0.084 * sin(7 * a) + 0.035 * cos(13 * a);
    for (const [j, [r, h, c]] of profile.entries()) {
      const groove = j >= 9 && i % 2 && r > 0;
      const y = h + r * (0.093 * cos(4 * a) + 0.047 * sin(11 * a)) + (groove ? 0.066 : 0);
      points.push(sin(a) * reach * r, y, cos(a) * reach * r * 0.77);
      tint
        .setHex(c)
        .multiplyScalar(
          (groove ? 0.043 : 0.59 + 0.23 * cos(i * 2.3 + j)) * (1 - 0.41 * Math.abs(sin(a))),
        );
      if (j >= 6 && j <= 9) tint.multiplyScalar(j === 7 ? 2.8 : 1.72);
      colors.push(tint.r, tint.g, tint.b);
      if (i && j) {
        const p = i * profile.length + j,
          q = p - profile.length;
        indices.push(q - 1, q, p, p, p - 1, q - 1);
      }
    }
  }
  const geometry = surface(points, colors, indices);
  // Follow the fan around the scalloped rim and back along the gills.
  const uv = new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, Math.floor(i / profile.length) / 40, (i % profile.length) / (profile.length - 1));
  }
  geometry.setAttribute("uv", uv);
  geometry.computeVertexNormals();
  return geometry;
}

function surface(points: number[], colors: number[], indices: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

type Node = [number, number, number, number];

// The local wall is z=0. The same cords fork upward into the roof and
// spread out over the floor. Keep the tall strands flush with the stone.
export function mycelium() {
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tint = new THREE.Color();
  const axis = new THREE.Vector3(),
    u = new THREE.Vector3(),
    v = new THREE.Vector3();
  const normal = new THREE.Vector3(),
    light = new THREE.Vector3(-0.42, 0.76, 0.5).normalize();
  function cord(nodes: Node[], pin = false) {
    const path = nodes.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(path);
    const steps = (nodes.length - 1) * 3;
    const p = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        k = Math.min(nodes.length - 2, Math.floor(i / 3));
      curve.getPoint(t, p);
      curve.getTangent(t, axis);
      if (!i) u.set(0, 0, 1);
      v.crossVectors(axis, u).normalize();
      u.crossVectors(v, axis).normalize();
      const radius = THREE.MathUtils.lerp(nodes[k]![3], nodes[k + 1]![3], i / 3 - k);
      const wall = Math.min(1, Math.max(0, (p.y - 0.22) * 3));
      p.x += wall * (0.054 * sin(i * 2.8) + 0.017 * cos(i * 1.7));
      p.z -= wall * (0.004 + 0.006 * sin(i * 1.72));
      const b = points.length / 3;
      for (let j = 0; j < 6; j++) {
        const angle = (j * Math.PI) / 3 + t * 3;
        normal.copy(u).multiplyScalar(cos(angle)).addScaledVector(v, sin(angle));
        const r = radius * (1 - wall * 0.44) * (1 + 0.35 * cos(3 * angle + i));
        points.push(p.x + r * normal.x, p.y + r * normal.y, p.z + r * normal.z);
        tint
          .setHex(pin ? 0xe2d04d : 0xa99855)
          .multiplyScalar(
            (0.22 + 1.32 * Math.max(0, normal.dot(light)) ** 2) * (0.78 + 0.46 * sin(i * 1.18 + j)),
          );
        tint.multiplyScalar(pin ? 3.6 : 1.24 - 0.15 * wall);
        colors.push(tint.r, tint.g, tint.b);
        if (i) {
          const a = b + j,
            c = b + ((j + 1) % 6);
          indices.push(a - 6, a, c, c, c - 6, a - 6);
        }
      }
    }
  }
  cord([
    [-0.94, -0.05, 0.59, 0.018],
    [-0.39, 0.09, 0.24, 0.061],
    [-0.48, 0.38, 0.02, 0.085],
    [-0.1, 0.91, 0.021, 0.053],
    [0.42, 1.37, 0.015, 0.043],
    [0.67, 1.91, 0.007, 0.035],
    [1.16, 2.21, -0.04, 0.014],
  ]);
  cord([
    [-0.41, 0.32, 0.017, 0.042],
    [-1.08, 0.87, 0.011, 0.03],
    [-1.19, 1.64, 0.013, 0.031],
    [-1.14, 2.16, 0.013, 0.035],
    [-0.53, 2.85, 0.017, 0.042],
    [0.1, 3.21, 0.013, 0.031],
    [0.31, 4.01, 0.019, 0.043],
    [0.87, 4.46, 0.54, 0.016],
  ]);
  cord([
    [-0.52, 2.81, 0.015, 0.043],
    [0.11, 2.61, 0.012, 0.036],
    [0.48, 2.8, 0.01, 0.021],
    [0.91, 2.59, -0.028, 0.006],
  ]);
  cord([
    [0.45, 1.4, 0.013, 0.026],
    [0.66, 1.02, 0.005, 0.016],
    [0.86, 0.91, -0.018, 0.009],
  ]);
  cord([
    [-1.2, -0.05, 0.14, 0.036],
    [-0.63, 0.12, 0.17, 0.062],
    [-0.28, 0.09, 0.34, 0.087],
    [0.35, 0.08, 0.19, 0.063],
    [0.75, 0.14, 0.21, 0.057],
    [1.24, -0.05, 0.15, 0.015],
  ]);
  cord([
    [-0.47, 0.21, 0.07, 0.062],
    [-0.09, 0.08, 0.42, 0.043],
    [0.34, 0.038, 0.52, 0.034],
    [0.68, 0.041, 0.87, 0.022],
    [1.05, -0.029, 0.94, 0.009],
  ]);
  cord([
    [-0.48, 0.31, 0.03, 0.034],
    [-0.29, 0.54, 0.04, 0.017],
    [0.02, 0.98, 0.044, 0.026],
    [0.31, 1.22, 0.048, 0.018],
    [0.67, 1.91, 0.026, 0.015],
    [0.78, 2.23, -0.024, 0.005],
  ]);
  cord([
    [-0.94, -0.04, 0.92, 0.011],
    [-0.47, 0.034, 0.56, 0.036],
    [0.12, 0.14, 0.29, 0.054],
    [0.58, 0.03, 0.48, 0.047],
    [1.06, -0.04, 0.52, 0.008],
  ]);
  // Fruiting pins sprout from the same two knots as the runners.
  for (const [x, z] of [
    [-0.47, 0.56],
    [0.58, 0.48],
  ] as const) {
    for (let i = 0; i < 3; i++) {
      const dx = 0.06 * cos(i * 2.6 + z),
        dz = 0.067 * sin(i * 2.6);
      const h = 0.14 + 0.08 * cos(i * 5 + x);
      cord([
        [x, 0.018, z, 0.017],
        [x + dx, h * 0.64, z + dz, 0.009],
        [x + dx * 1.32, h, z + dz, 0.011],
      ]);
      cord(
        [
          [x + dx * 1.32, h - 0.019, z + dz, 0.008],
          [x + dx * 1.32, h + 0.006, z + dz, 0.027],
          [x + dx * 1.32, h + 0.032, z + dz, 0.001],
        ],
        true,
      );
    }
  }
  return surface(points, colors, indices);
}
