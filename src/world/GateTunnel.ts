import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";

function passageMaterial(params: THREE.MeshBasicMaterialParameters, aperture: THREE.Vector4) {
  if (getShaderProgramModeRegistry().mode === "tsl") {
    return requireTslBuilder<typeof import("./GateTunnel.tsl").passageMaterialTsl>("gate-passage")(
      params,
      aperture,
    );
  }
  const material = new THREE.MeshBasicMaterial(params);
  // Intersect the ray to each fragment with the gate plane, before compressing
  // depth. Homogeneous coordinates also work at the instant the eye crosses it.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.aperture = { value: aperture };
    const header = "uniform vec4 aperture; varying vec3 vGate;\n";
    shader.vertexShader =
      header +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `vGate = vec3(position.xy * aperture.z - aperture.xy * position.z, aperture.z - position.z);
      #include <project_vertex>`,
      );
    shader.fragmentShader =
      header +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
      vec2 arch = vec2(vGate.x, max(0.0, vGate.y - 2.0 * vGate.z));
      if(vGate.y < 0.0 || vGate.y > aperture.w * vGate.z ||
         dot(arch, arch) > 1.14 * 1.14 * vGate.z * vGate.z) discard;`,
      );
  };
  return material;
}

// An enclosed stair with its own spill and shadow baked into the vertices.
// Both renderers sample the map's ordinary wall and floor albedos.
export function createPassage() {
  const root = new THREE.Group();
  root.name = "Gate stair";
  root.matrixAutoUpdate = false;
  const light = new THREE.Color();
  const aperture = new THREE.Vector4(0, 0, 0, 0);
  const surfaceParams = { vertexColors: true, fog: false };
  const stone = passageMaterial(surfaceParams, aperture);
  const paving = passageMaterial(surfaceParams, aperture);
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
  // Beyond the last rise, a staggered pair of piers catches the light
  // through the smoke. Daylight in the final passage obscures this landing.
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      walls.push(
        box(
          0.65,
          0.48,
          0.77,
          side * (1.01 + 0.04 * Math.sin(j * 3)),
          1.6 + j * 0.48,
          -9.65 - side * 0.56,
        ),
      );
    }
    walls.push(box(0.32, 5.6, 4, side * 1.38, 3, -10));
  }
  steps.push(box(2.8, 0.25, 4, 0, 1.262, -10));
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
      // A 45-degree voussoir must use depth for just one UV axis.
      const side = Math.abs(normal.getX(i)) > Math.abs(normal.getY(i));
      uv.setXY(
        i,
        (side ? z : x) * 0.48,
        (!side && Math.abs(normal.getY(i)) > 0.5 ? z : y) * 0.48 +
          0.16 * Math.sin(z * 1.23) +
          x * 0.035,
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
          Math.pow(Math.min(1, depth / 8), 4) * (final ? 6.8 : 7.1);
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
  // The last arch opens onto a luminous volume. Offset the centre of the
  // spill above the stairs so the corners still have depth as we approach.
  const mist = passageMaterial(surfaceParams, aperture);
  const end = new THREE.PlaneGeometry(4.2, 4.8, 20, 16);
  const endPos = end.getAttribute("position");
  const radiance = new THREE.BufferAttribute(new Float32Array(endPos.count * 3), 3);
  end.setAttribute("color", radiance);
  const sky = new THREE.Mesh(end, mist);
  const skyGrid = endPos.clone();
  sky.frustumCulled = false;
  root.add(sky);
  const air = new THREE.BufferGeometry();
  const veil = passageMaterial(
    {
      transparent: true,
      vertexColors: true,
      fog: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    },
    aperture,
  );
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
      const depth = final ? 7.8 - layer * 0.91 : 11.4 - layer * 1.45;
      const opacity = (final ? 0.24 : 0.137) * (depth / 8) ** 2;
      for (const x of [-3, 3, 0]) vertex(x, x === 0 ? 10 : -2, -depth, opacity, final ? 1 : 1.4);
    }
    for (let i = 0; i < 108; i++) {
      const x = 1.06 * Math.sin(34 * i),
        y = 2 + 1.51 * Math.cos(21 * i),
        z = -0.48 - 7.4 * ((i * 0.618) % 1);
      const r = (final ? 1 : 1.48) * (0.0016 + 0.0019 * (i % 4));
      vertex(x - r, y, z, 0.27, 3);
      vertex(x + r, y, z, 0.52, 3);
      vertex(x, y + r * 1.65, z, 0.85, 5);
    }
    air.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    air.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  }
  atmosphere(new THREE.Color(0xffffff), false);
  function advance(clock: number, reduced: boolean) {
    if (reduced) return;
    const pulse = Math.sin(clock * 2.3) + 0.4 * Math.sin(clock * 6.7);
    mist.color.setScalar(1 + 0.085 * pulse);
    paving.color.setScalar(1 + 0.05 * pulse);
    const pos = air.getAttribute("position");
    for (let j = 21; j < pos.count; j += 3) {
      const y = 0.52 + ((j * 0.33 + clock * (0.23 + (j % 7) * 0.034)) % 3.32);
      const height = pos.getY(j + 2) - pos.getY(j);
      pos.setY(j, y);
      pos.setY(j + 1, y);
      pos.setY(j + 2, y + height);
    }
    pos.needsUpdate = true;
  }
  // The stair travels with the player while the old floor releases its resources.
  function enter(gate: THREE.Group) {
    const scene = new THREE.Scene();
    scene.position.copy(gate.position);
    scene.rotation.copy(gate.rotation);
    scene.add(root);
    root.matrix.identity();
    root.matrixWorldNeedsUpdate = true;
    root.visible = true;
    aperture.set(0, 0, 0, 3.19);
    return {
      scene,
      advance,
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
    light,
    enter,
    advance,
    configure(final: boolean, wall: THREE.Texture, floor: THREE.Texture, tint: number) {
      stone.map = wall;
      paving.map = floor;
      wall.wrapS = wall.wrapT = floor.wrapS = floor.wrapT = THREE.RepeatWrapping;
      light.setHex(final ? 0xc3e2ff : tint);
      atmosphere(light, final);
      shade(light, final);
      shadeFloor(light, final);
      for (let i = 0; i < endPos.count; i++) {
        const x = skyGrid.getX(i),
          y = skyGrid.getY(i);
        const scale = final ? 1 : 1.55;
        endPos.setXYZ(i, x * scale, 2.76 + y * scale, final ? -8.14 : -11.86);
        const d = (x + 0.13 * Math.sin(5 * y)) ** 2 * 1.24 + (y - 0.12) ** 2 * 0.46;
        const glow = final ? 3.8 : 0.28 + 2.4 * Math.exp(-1.8 * d);
        const core = final ? 0 : 1.12 * Math.exp(-7 * d);
        radiance.setXYZ(
          i,
          light.r * glow + core,
          light.g * glow + core * 0.72,
          light.b * glow + core * 0.42,
        );
      }
      endPos.needsUpdate = radiance.needsUpdate = true;
    },
    project(position: THREE.Vector3, gate: THREE.Group) {
      if (root.parent !== gate) return;
      gate.worldToLocal(eye.copy(position));
      aperture.set(eye.x, eye.y, eye.z, gate.userData.opening);
      root.visible = aperture.w > 0 && eye.z > -0.14;
      if (!root.visible) return;
      // Keep the stair inside the recess in depth only. Each vertex remains on
      // its original sightline from this eye, including on oblique approaches.
      const k = 1 / (eye.z + 0.94);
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
