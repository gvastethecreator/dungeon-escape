import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BiomeSurfaceTextures } from "./AssetLibrary";

// An enclosed stair with its own spill and shadow baked into the vertices.
// Both renderers sample the map's ordinary wall and floor albedos.
export function createPassage() {
  const root = new THREE.Group();
  root.name = "Gate stair";
  root.matrixAutoUpdate = false;
  const stone = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
  });
  const paving = stone.clone();
  const walls: THREE.BufferGeometry[] = [],
    steps: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      walls.push(box(0.25, 4.8, 1.01, 1.31 * side, 2.4, -i - 0.53));
      if (i % 2 === 0) {
        for (let j = 0; j < 6; j++)
          walls.push(box(0.35, 0.406, 0.4, side * 1.14, 0.21 + 0.41 * j + 0.13 * i, -i - 0.41));
        for (let j = 0; j < 5; j++) {
          const a = (side * (j + 0.5) * Math.PI) / 10;
          walls.push(
            new THREE.BoxGeometry(0.376, 0.31, 0.42)
              .rotateZ(-a)
              .translate(1.11 * Math.sin(a), 2.44 + 0.13 * i + 1.11 * Math.cos(a), -i - 0.41),
          );
        }
      }
    }
  }
  walls.push(box(2.5, 0.27, 8, 0, 4.06, -4));
  // Broken outer lip of the vault. The last arch frames the daylight.
  for (let i = -5; i <= 5; i++) {
    const a = (i * Math.PI) / 11;
    const r = 1.07 + 0.04 * Math.sin(i * 3.7);
    walls.push(
      new THREE.BoxGeometry(0.363, 0.54, 0.53)
        .rotateZ(-a)
        .translate(r * Math.sin(a), 2.65 + r * Math.cos(a), -7.37 + 0.083 * Math.sin(7 * i)),
    );
  }
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      walls.push(
        box(0.42, 0.44, 0.49, side * (1.04 + 0.036 * Math.cos(i * 3)), 1.51 + i * 0.41, -7.33),
      );
    }
  for (let i = 0; i < 16; i++) {
    const h = Math.max(0, i - 3) * 0.115;
    const offset = 0.29 * Math.sin(4 * i);
    steps.push(
      box(1.21 + offset, 0.22, 0.499, -0.605 + offset / 2, h - 0.103, -0.25 - i * 0.5),
      box(1.21 - offset, 0.22, 0.499, 0.605 + offset / 2, h - 0.103, -0.25 - i * 0.5),
    );
  }
  // The underside and back of the steps and exterior of the vault are sealed.
  for (const part of [...walls, ...steps]) {
    const indices = part.index!;
    const normals = part.getAttribute("normal");
    const keep: number[] = [];
    for (let i = 0; i < indices.count; i += 3) {
      const j = indices.getX(i);
      if (normals.getZ(j) < -0.9 || (steps.includes(part) && normals.getY(j) < 0)) continue;
      keep.push(j, indices.getX(i + 1), indices.getX(i + 2));
    }
    part.setIndex(keep);
  }
  function surface(parts: THREE.BufferGeometry[], mat: THREE.MeshBasicMaterial) {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const pos = geometry.getAttribute("position"),
      uv = geometry.getAttribute("uv"),
      normal = geometry.getAttribute("normal");
    const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geometry.setAttribute("color", colors);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      uv.setXY(
        i,
        (Math.abs(normal.getX(i)) > 0.6 ? z : x) * 0.48,
        (Math.abs(normal.getY(i)) > 0.6 ? z : y) * 0.48,
      );
    }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
    return (light: THREE.Color, final: boolean) => {
      const col = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const depth = -pos.getZ(i),
          x = pos.getX(i);
        const direct =
          0.36 + 0.53 * Math.max(0, normal.getY(i)) + 0.27 * Math.max(0, -normal.getZ(i));
        const glow =
          0.16 +
          Math.exp(-Math.pow(depth - 3.1, 2) * 0.81) * 0.94 +
          Math.pow(depth / 8, 4) * (final ? 6.8 : 2.6);
        col
          .copy(light)
          .multiplyScalar(direct * glow * (1 - 0.24 * Math.abs(x)))
          .addScalar(0.052 + 0.05 * direct);
        colors.setXYZ(i, col.r, col.g, col.b);
      }
      colors.needsUpdate = true;
    };
  }
  const shade = surface(walls, stone),
    shadeFloor = surface(steps, paving);
  const mist = new THREE.MeshBasicMaterial({ fog: false });
  const sky = new THREE.Mesh(box(2.6, 4.7, 0.1, 0, 2.4, -7.96), mist);
  sky.frustumCulled = false;
  root.add(sky);
  // One translucent batch for layered haze, hanging roots and drifting grit.
  const air = new THREE.BufferGeometry();
  const veil = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    fog: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  veil.forceSinglePass = true;
  const dust = new THREE.Mesh(air, veil);
  dust.frustumCulled = false;
  root.add(dust);
  const eye = new THREE.Vector3();
  function atmosphere(light: THREE.Color, final: boolean) {
    const points: number[] = [],
      colors: number[] = [];
    function vertex(x: number, y: number, z: number, alpha: number, value = 1) {
      points.push(x, y, z);
      colors.push(light.r * value, light.g * value, light.b * value, alpha);
    }
    for (let layer = 0; layer < 7; layer++) {
      const depth = 7.8 - layer * 0.91;
      const opacity = (final ? 0.24 : 0.044) * (depth / 8) ** 2;
      for (const x of [-3, 3, 0]) vertex(x, x === 0 ? 10 : -2, -depth, opacity);
    }
    if (final) {
      for (let i = 0; i < 19; i++) {
        const side = i % 2 ? 1 : -1;
        let x = side * (0.78 + 0.42 * Math.sin(i * 31)),
          y = 4.46 + 0.27 * Math.sin(i * 16);
        const z = -5.3 - 2.35 * (0.5 + 0.5 * Math.cos(i * 53));
        for (let j = 0; j < 6; j++) {
          const nx = x + 0.065 * Math.sin(i * 17 + j * 2.3),
            ny = y - 0.24 - 0.14 * Math.cos(i * 4 + j);
          const r = 0.049 - 0.008 * j;
          for (const [u, v] of [
            [x - r, y],
            [x + r, y],
            [nx - r + 0.008, ny],
            [nx - r + 0.008, ny],
            [nx + r - 0.008, ny],
            [x + r, y],
          ] as const)
            vertex(u, v, z, 0.94, 0.014);
          x = nx;
          y = ny;
        }
      }
    }
    for (let i = 0; i < 108; i++) {
      const x = 1.06 * Math.sin(34 * i),
        y = 2 + 1.51 * Math.cos(21 * i),
        z = -0.48 - 7.27 * ((i * 0.618) % 1);
      const r = 0.0016 + 0.0019 * (i % 4);
      vertex(x - r, y, z, 0.27, 3);
      vertex(x + r, y, z, 0.52, 3);
      vertex(x, y + r * 1.65, z, 0.85, 3);
    }
    air.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    air.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  }
  atmosphere(new THREE.Color(0xffffff), false);
  // The stair travels with the player while the old floor releases its resources.
  function enter(gate: THREE.Group) {
    const scene = new THREE.Scene();
    scene.position.copy(gate.position);
    scene.rotation.copy(gate.rotation);
    scene.add(root);
    root.matrix.identity();
    root.matrixWorldNeedsUpdate = true;
    root.visible = true;
    return {
      scene,
      advance(clock: number, reduced: boolean) {
        if (!reduced)
          dust.position.set(
            0.06 * Math.sin(clock * 1.8),
            0.13 * Math.sin(clock),
            0.035 * Math.cos(clock),
          );
      },
      dispose() {
        for (const mesh of root.children as THREE.Mesh[]) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        root.removeFromParent();
      },
    };
  }
  return {
    root,
    enter,
    configure(final: boolean, surfaces: BiomeSurfaceTextures, tint: number) {
      stone.map = surfaces.wall.albedo;
      paving.map = surfaces.floor.albedo;
      const light = new THREE.Color(final ? 0xc3e2ff : tint);
      if (!final) light.lerp(new THREE.Color(0xa79985), 0.28);
      atmosphere(light, final);
      shade(light, final);
      shadeFloor(light, final);
      mist.color.copy(light).multiplyScalar(final ? 3.8 : 0.027);
    },
    project(position: THREE.Vector3, gate: THREE.Group) {
      if (root.parent !== gate) return;
      gate.worldToLocal(eye.copy(position));
      root.visible = eye.z > -0.14 && Math.abs(eye.x) < 1.3 + eye.z * 1.2;
      if (!root.visible) return;
      // Keep the stair inside the recess in depth only. Each vertex remains on
      // its original sightline from this eye, including on oblique approaches.
      const k = 0.89 / (eye.z + 0.94);
      root.matrix.set(
        1,
        0,
        -eye.x * k,
        0,
        0,
        1,
        -eye.y * k,
        0,
        0,
        0,
        1 - eye.z * k,
        0,
        0,
        0,
        -k,
        1,
      );
      root.matrixWorldNeedsUpdate = true;
    },
  };
}
