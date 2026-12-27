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
    blending: THREE.NoBlending,
    opacity: 0.12,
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
  for (let i = 0; i < 16; i++) {
    const h = Math.max(0, i - 3) * 0.115;
    const offset = 0.29 * Math.sin(4 * i);
    steps.push(
      box(1.21 + offset, 0.22, 0.499, -0.605 + offset / 2, h - 0.103, -0.25 - i * 0.5),
      box(1.21 - offset, 0.22, 0.499, 0.605 + offset / 2, h - 0.103, -0.25 - i * 0.5),
    );
  }
  for (let i = 0; i < 5; i++) walls.push(box(0.12, 2.8, 0.1, (i - 2) * 0.47, 2.81, -7.53));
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
          0.24 +
          Math.exp(-Math.pow(depth - 3.6, 2) * 0.44) * 1.7 +
          Math.pow(depth / 8, 3) * (final ? 12 : 4);
        col
          .copy(light)
          .multiplyScalar(direct * glow * (1 - 0.24 * Math.abs(x)))
          .addScalar(0.075);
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
  const eye = new THREE.Vector3();
  return {
    root,
    configure(final: boolean, surfaces: BiomeSurfaceTextures, tint: number) {
      stone.map = surfaces.wall.albedo;
      paving.map = surfaces.floor.albedo;
      const light = new THREE.Color(final ? 0xc3e2ff : tint);
      shade(light, final);
      shadeFloor(light, final);
      mist.color.copy(light).multiplyScalar(final ? 2 : 0.035);
    },
    project(position: THREE.Vector3, gate: THREE.Group) {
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
