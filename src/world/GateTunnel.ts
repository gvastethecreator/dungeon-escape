import { buildFloorStair } from "./FloorStair";
import { gateCurrent } from "./GateCurrent";
import { cliffPath, valleySky } from "./Daybreak";
import { biomeScreenArtSrc } from "../systems/BiomeScreenArt";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BiomeId } from "../systems/BiomeIdentity";
import type { DungeonMaterials } from "./MaterialLibrary";
import { createLiquidBed } from "./LiquidBed";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import { furnishings, runoff } from "./GateFurnishings";
import { gateLanding } from "./GateLanding";
import { stairElevation } from "../player/GateWalk";
import { getShaderProgramModeRegistry } from "../systems/ShaderProgramMode";
import { requireTslBuilder } from "../systems/TslMaterialModules";
import { DUNGEON_SURFACE_WORLD_UV_SCALE, FLOOR_UV_SCALE } from "./TextureTreatment";
import { WORLD_TILE_SIZE } from "./WorldMetrics";

function passageMaterial(
  params: THREE.MeshBasicMaterialParameters,
  aperture: THREE.Vector4,
  projection: THREE.Matrix4,
  weathered?: THREE.MeshStandardMaterial,
) {
  if (getShaderProgramModeRegistry().mode === "tsl") {
    return requireTslBuilder<typeof import("./GateTunnel.tsl").passageMaterialTsl>("gate-passage")(
      params,
      aperture,
      projection,
      weathered,
    );
  }
  const material = weathered ? weathered.clone() : new THREE.MeshBasicMaterial(params);
  if (weathered) {
    material.setValues(params);
    delete material.userData.sharedDungeonMaterial;
  }
  // Intersect the ray to each fragment with the gate plane, before compressing
  // depth. Homogeneous coordinates also work at the instant the eye crosses it.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.aperture = { value: aperture };
    const header = "uniform vec4 aperture; varying vec3 vGate;\n";
    shader.uniforms.stairProjection = { value: projection };
    shader.vertexShader =
      "uniform mat4 stairProjection;\n" +
      header +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      vGate = vec3(position.xy * aperture.z - aperture.xy * position.z, aperture.z - position.z);
      gl_Position = projectionMatrix * modelViewMatrix * stairProjection * vec4(position, 1.0);`,
      );
    shader.fragmentShader =
      header +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
      vec2 arch = vec2(vGate.x, max(0.0, vGate.y - 2.0 * vGate.z));
      if(aperture.w <= 0.0 || vGate.y < 0.0 || vGate.y > aperture.w * vGate.z ||
         dot(arch, arch) > 1.14 * 1.14 * vGate.z * vGate.z) discard;`,
      );
    if (weathered) {
      // Light the scanned relief in eye space. The detached stair has no
      // world lights, and the room's lights must not leak through the portal.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float key = max(0.0, dot(normal, vec3(-0.32,0.54,0.78)));
         float sheen = pow(max(0.0,normal.z),12.0) * (1.0-roughnessFactor);
         outgoingLight = diffuseColor.rgb * (0.48 + 2.4*key + sheen);
         #ifdef USE_AOMAP
           outgoingLight *= ambientOcclusion;
         #endif
         #include <opaque_fragment>`,
      );
    }
  };
  return material;
}

// The inter-floor gate looks through the same arch onto the actual first
// flight. Only the preview fits into a wall recess. The player walks on the
// full-sized geometry in the next room, with the shutter directly ahead.
export function createFloorPassage() {
  const projection = new THREE.Matrix4();
  const aperture = new THREE.Vector4();
  const light = new THREE.Color();
  const eye = new THREE.Vector3();
  const localBody = new THREE.Vector3();
  const make = () => passageMaterial({ vertexColors: true, fog: false }, aperture, projection);
  const stone = make(),
    paving = make();
  const { root } = buildFloorStair(stone, paving, true);
  for (const mesh of root.children) mesh.frustumCulled = false;
  return {
    root,
    light,
    configure(
      _id: BiomeId,
      _final: boolean,
      wall: THREE.Texture,
      floor: THREE.Texture,
      tint: number,
    ) {
      light.setHex(tint);
      stone.map = wall;
      paving.map = floor;
    },
    project(position: THREE.Vector3, gate: THREE.Group, body?: THREE.Vector3) {
      gate.worldToLocal(eye.copy(position));
      const gap = gate.userData.opening;
      // The lens can lead the body through the arch. Keep the flight in view
      // until the step crosses. Clip at the sill but project from the real eye.
      aperture.set(eye.x, eye.y, Math.max(0, eye.z), gate.userData.keyCharge > 0 ? 3.19 : gap);
      root.visible =
        aperture.w > 0 && (eye.z > 0 || (!!body && gate.worldToLocal(localBody.copy(body)).z > 0));
      if (!root.visible) return;
      stone.color.setScalar(0.03 + 0.97 * THREE.MathUtils.smoothstep(gap, 0, 2.7));
      paving.color.copy(stone.color);
      projectIntoGate(eye, projection);
    },
  };
}

function projectIntoGate(eye: THREE.Vector3, projection: THREE.Matrix4) {
  // Compress depth without changing any sightline through the arch.
  const k = 1 / (eye.z + 0.94);
  projection.set(1, 0, -eye.x * k, 0, 0, 1, -eye.y * k, 0, 0, 0, 1 - eye.z * k, 0, 0, 0, -k, 1);
}

// An enclosed stair with its own spill and shadow baked into the vertices.
// Both renderers sample the map's ordinary wall and floor albedos.
export function createPassage(materials: DungeonMaterials) {
  const root = new THREE.Group();
  root.name = "Gate stair";
  // Object matrices must stay affine. When a translated gate contains a
  // projective matrix, the renderer can reverse winding and cull the entire
  // landing. Apply the compression only in the vertex shader.
  const projection = new THREE.Matrix4();
  const light = new THREE.Color();
  const aperture = new THREE.Vector4(0, 0, 0, 0);
  // The composite uses alpha to correct nearby walls for torch falloff.
  // These surfaces have their own lighting and their depth is compressed
  // until entry. Write solid RGB and depth, with zero exposure weight.
  const surfaceParams: THREE.MeshBasicMaterialParameters = {
    vertexColors: true,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.ZeroFactor,
  };
  const stone = passageMaterial(surfaceParams, aperture, projection);
  const paving = passageMaterial(surfaceParams, aperture, projection);
  const walls: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  // A continuous shell. The old metre-long boxes overlapped by 1 cm on the
  // same plane, with different light and UV interpolation on either side.
  for (const side of [-1, 1]) {
    walls.push(
      new THREE.PlaneGeometry(26, 4.2, 52, 4)
        .rotateY((-side * Math.PI) / 2)
        .translate(side * 1.18, 1.59, -13),
    );
  }
  walls.push(new THREE.PlaneGeometry(2.4, 26, 4, 52).rotateX(Math.PI / 2).translate(0, 3.65, -13));
  for (const part of walls) {
    const pos = part.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, pos.getY(i) + stairElevation(-pos.getZ(i)));
    }
  }
  // Radial joints, with a narrow reveal between neighbouring stones.
  const angle = Math.PI / 11;
  const lastArch = 7.36;
  for (const depth of [0.54, 2.65, 4.76, lastArch, 11.2, 15, 19.6, 24]) {
    const spring = stairElevation(depth) + 2.2;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        walls.push(box(0.32, 0.393, 0.42, side * 1.13, spring - 0.2 - 0.4 * j, -depth));
      }
    }
    for (let j = -5; j <= 5; j++) {
      const a = j * angle;
      const brick = new THREE.BoxGeometry(1, 0.32, 0.42);
      const pos = brick.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const halfWidth = (1.13 + pos.getY(i)) * Math.tan(angle / 2) - 0.004;
        pos.setX(i, Math.sign(pos.getX(i)) * halfWidth);
      }
      walls.push(
        brick
          .rotateZ(-a)
          .translate(
            1.13 * Math.sin(a),
            spring + 1.13 * Math.cos(a),
            -depth + 0.019 * Math.sin(j * 5),
          ),
      );
    }
  }
  // Close the two spandrels above the last arch. Otherwise the rectangular
  // daylight plane shows through between the crown and the sloping ceiling.
  const infill = new THREE.PlaneGeometry(2.4, 1, 32);
  const vertices = infill.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i) > 0 ? 3.7 : 2.2 + Math.sqrt(Math.max(0, 1.1 ** 2 - x * x));
    vertices.setXYZ(i, x, stairElevation(lastArch) + y, -lastArch);
  }
  walls.push(infill);
  // The passage continues beyond the last drop. Keep its vanishing point
  // in shadow beyond the visible arches, with no wall across the landing.
  walls.push(box(2.4, 4.1, 0.1, 0, stairElevation(26) + 1.6, -26));
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      walls.push(
        box(
          0.65,
          0.472,
          0.77,
          side * (1.01 + 0.04 * Math.sin(j * 3)),
          stairElevation(10) + 0.24 + j * 0.48,
          -9.65 - side * 0.56,
        ),
      );
    }
  }
  // Unwrap the paving along the entire stair, including each vertical drop.
  // Shared edges and continuous V replace split boxes and open back faces.
  const profile: [number, number, number][] = [
    [0, 0, 0.94],
    [0.065, 0.024, 1.43],
    [0.19, 0.023, 1.24],
    [0.23, 0, 0.7],
    [0.43, 0, 1],
  ];
  for (let i = 2; i < 16; i++) {
    const depth = i * 0.5;
    const top = stairElevation(depth - 0.25);
    profile.push(
      [depth - 0.09, top, 0.84],
      [depth - 0.027, top, 1.8],
      [depth, top, 1.42],
      [depth, stairElevation(depth + 0.25), 0.54],
    );
  }
  for (let d = 8; d <= 26; d++) profile.push([d, stairElevation(d), 1]);
  const columns = 13;
  const stair = new THREE.PlaneGeometry(2.4, 1, columns - 1, profile.length - 1);
  const coords = stair.getAttribute("position");
  for (let i = 0; i < coords.count; i++) {
    const [depth, height] = profile[Math.floor(i / columns)]!;
    // Keep a narrow, winding spine in the existing paving mesh.
    const side = (i % columns) - 6;
    const offset = 0.137 * Math.sin(depth * 4.1) + 0.047 * Math.sin(depth * 13.3);
    const spine = offset - side * (0.067 + 0.018 * Math.sin(depth * 6));
    coords.setXYZ(i, Math.abs(side) <= 1 ? spine : -coords.getX(i), height, -depth);
  }
  stair.computeVertexNormals();
  // Match the room shader and the narrower horizontal courses in ResidentShell.
  const repeats = DUNGEON_SURFACE_WORLD_UV_SCALE / WORLD_TILE_SIZE;
  const pavingRepeats = FLOOR_UV_SCALE / WORLD_TILE_SIZE;
  function surface(geometry: THREE.BufferGeometry, mat: typeof stone) {
    const pos = geometry.getAttribute("position"),
      uv = geometry.getAttribute("uv"),
      normal = geometry.getAttribute("normal");
    const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geometry.setAttribute("color", colors);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      if (mat === paving) {
        uv.setXY(i, x * pavingRepeats + 0.5, (-z - y) * pavingRepeats);
      } else {
        const side = Math.abs(normal.getX(i)) > Math.abs(normal.getY(i));
        const cap = !side && Math.abs(normal.getY(i)) > 0.5;
        uv.setXY(i, (side ? z : x) * repeats * 0.62, (cap ? z : y) * repeats * 0.74);
      }
    }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = mat === paving ? "Stair treads" : "Passage masonry";
    mesh.frustumCulled = false;
    root.add(mesh);
    // Keep the destination albedo readable. Only the ambient wash carries
    // colour. Relief and edge shadows are neutral and bounded.
    for (let i = 0; i < pos.count; i++) {
      const depth = -pos.getZ(i);
      const edge = mat === paving ? profile[Math.floor(i / columns)]![2] : 1;
      const direct = mat === paving ? 0.92 : 0.88 + 0.25 * Math.max(0, normal.getZ(i));
      const glow =
        0.38 +
        0.36 * Math.exp(-depth * depth) +
        0.69 * Math.exp(-((depth - 2.7) ** 2) * 0.65) +
        0.48 * THREE.MathUtils.smoothstep(depth, 3.8, 8.4) +
        0.8 * Math.exp(-((depth - 12.6) ** 2) * 0.6);
      // Boots polish the centre of each tread. Leave debris against the jambs.
      const x = pos.getX(i);
      const wear =
        mat === paving
          ? 1.26 -
            0.84 *
              THREE.MathUtils.smoothstep(Math.abs(x + 0.095 * Math.sin(depth * 3.1)), 0.29, 1.17)
          : 1;
      const value =
        edge *
        direct *
        glow *
        wear *
        (1 - 0.23 * Math.abs(x)) *
        (1 - 0.994 * THREE.MathUtils.smoothstep(depth, 12, 23));
      // Carry a little of the warm spill across the bevel into the cooler stair.
      const spill = mat === paving ? (1 - THREE.MathUtils.smoothstep(depth, 0, 1.9)) * wear : 0;
      colors.setXYZ(i, value * (1 + 1.83 * spill), value * (1 + 0.59 * spill), value);
    }
    return mesh;
  }
  const masonry = surface(mergeGeometries(walls), stone);
  for (const part of walls) part.dispose();
  const treads = surface(stair, paving);
  // The projected passage is a separate space. Carry the same pulse over
  // its real tread edges, including the risers, instead of drawing through it.
  const steps = stair.getAttribute("color");
  const unlit = steps.clone();
  let entryFlow = 0;
  function lightSteps(flow: number, power: number) {
    for (let row = 0; row < profile.length; row++) {
      const depth = profile[row]![0];
      if (depth > 9) break;
      const front =
        power *
        (1.95 + 10.5 * gateCurrent(-depth, flow)) *
        (1 - THREE.MathUtils.smoothstep(depth, 5, 9));

      for (let col = 4; col <= 8; col++) {
        const i = row * columns + col;
        const gain = 1 + front * (col === 6 ? 1 : Math.abs(col - 6) === 1 ? 0.17 : 0.04);
        steps.setXYZ(i, unlit.getX(i) * gain, unlit.getY(i) * gain, unlit.getZ(i) * gain);
      }
    }
    steps.needsUpdate = true;
  }
  const detail = passageMaterial(surfaceParams, aperture, projection);
  const landing = new THREE.Mesh(gateLanding("ancient", light, true), detail);
  landing.name = "Destination";
  landing.frustumCulled = false;
  root.add(landing);
  const fittings: {
    mesh: THREE.Mesh<THREE.BufferGeometry, typeof stone>;
    tint: THREE.Color;
    hot: boolean;
  }[] = [];
  let ripples: THREE.DataTexture | undefined;
  let daylight: THREE.Texture | undefined;
  let detailGain = 1;
  let configured: BiomeId | undefined;
  let escape = false;
  let falling = false;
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
    projection,
  );
  veil.forceSinglePass = true;
  const dust = new THREE.Mesh(air, veil);
  dust.frustumCulled = false;
  root.add(dust);
  const eye = new THREE.Vector3();
  const centers = new Float32Array(108);
  function atmosphere(light: THREE.Color, final: boolean) {
    const points: number[] = [],
      colors: number[] = [];
    function vertex(x: number, y: number, z: number, alpha: number, value = 1) {
      points.push(x, y, z);
      colors.push(light.r * value, light.g * value, light.b * value, alpha);
    }
    for (let i = 0; i < 108; i++) {
      const x = 1.06 * Math.sin(34 * i),
        z = -0.48 - 7.4 * ((i * 0.618) % 1),
        y = stairElevation(-z) + 1.7 + 1.41 * Math.cos(21 * i);
      const r = (final ? 1 : 1.87) * (0.0016 + 0.0019 * (i % 4));
      centers[i] = x;
      vertex(x - r, y, z, 0.27, 3);
      vertex(x + r, y, z, 0.52, 3);
      vertex(x, y + r * 1.65, z, 0.85, 5);
    }
    air.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    air.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  }
  atmosphere(light, false);
  const finish = new THREE.Color();
  let strength = 1;
  function illuminate(value: number) {
    if (strength === value) return;
    strength = value;
    stone.color.copy(finish).multiplyScalar(value);
    paving.color.copy(stone.color);
    veil.color.setScalar(value);
    detail.color.setScalar(value * detailGain);
    for (const { mesh, tint } of fittings) mesh.material.color.copy(tint).multiplyScalar(value);
  }
  function advance(clock: number, reduced: boolean) {
    if (daylight) return;
    if (root.visible) {
      const rhythm = root.parent?.userData.rhythm;
      const flow = rhythm ? rhythm.flow : entryFlow + clock * 1.14;
      lightSteps(reduced ? 0 : flow, reduced ? 0.5 : 0.84 + 0.43 * (rhythm?.strength ?? 0));
    }
    if (reduced) return;
    const pulse = Math.sin(clock * 2.3) + 0.4 * Math.sin(clock * 6.7);
    for (const { mesh, tint, hot } of fittings) {
      if (hot) mesh.material.color.copy(tint).multiplyScalar(strength * (1 + 0.085 * pulse));
    }
    if (ripples) ripples.offset.set(clock * 0.034, clock * 0.013);
    const pos = air.getAttribute("position");
    const color = air.getAttribute("color");
    for (let j = 0; j < pos.count; j += 3) {
      const phase = j * 2.399 + clock * (0.43 + (j % 7) * 0.095);
      const drift = (j * 0.381966 + clock * (0.025 + (j % 11) * 0.005)) % 1;
      const x = centers[j / 3]! + 0.08 * Math.sin(phase) + 0.03 * Math.cos(phase * 1.7);
      const y =
        stairElevation(-pos.getZ(j)) +
        0.18 +
        (falling ? 1 - drift : drift) * 2.87 +
        0.08 * Math.cos(phase);
      const fade = Math.sin(drift * Math.PI) * (0.64 + 0.29 * Math.sin(phase * 1.31));
      const r = (pos.getX(j + 1) - pos.getX(j)) * 0.5;
      pos.setXY(j, x - r, y);
      pos.setXY(j + 1, x + r, y);
      pos.setXY(j + 2, x, y + r * 1.65);
      color.setW(j, fade * 0.27);
      color.setW(j + 1, fade * 0.52);
      color.setW(j + 2, fade * 0.85);
    }
    pos.needsUpdate = color.needsUpdate = true;
  }
  // The stair travels with the player while the old floor releases its resources.
  function enter(gate: THREE.Group) {
    entryFlow = gate.userData.rhythm.flow;
    illuminate(1);
    const scene = new THREE.Scene();
    scene.position.copy(gate.position);
    scene.rotation.copy(gate.rotation);
    scene.add(root);
    // The stair is gate-local. Equipment poses still use world coordinates.
    const worldSpace = new THREE.Group();
    scene.attach(worldSpace);
    projection.identity();
    root.visible = true;
    aperture.set(0, 0, 0, 3.19);
    return {
      scene,
      worldSpace,
      advance,
      dispose() {
        for (const mesh of root.children as THREE.Mesh[]) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        ripples?.dispose();
        daylight?.dispose();
        root.removeFromParent();
      },
    };
  }
  return {
    root,
    light,
    enter,
    advance,
    configure(
      id: BiomeId,
      final: boolean,
      wall: THREE.Texture,
      floor: THREE.Texture,
      tint: number,
    ) {
      if (configured === id && escape === final && stone.map === wall && paving.map === floor)
        return;
      configured = id;
      escape = final;
      stone.map = wall;
      detail.map = final ? null : id === "verdant" ? materials.root.map : wall;
      detailGain = id === "verdant" ? 4.2 : id === "backrooms" ? 1.9 : 1;
      paving.map = floor;
      wall.wrapS = wall.wrapT = floor.wrapS = floor.wrapT = THREE.RepeatWrapping;
      for (const { mesh } of fittings) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      fittings.length = 0;
      ripples?.dispose();
      ripples = undefined;
      daylight?.dispose();
      daylight = undefined;
      // Backrooms also points at Inferno, but still leads down the stairs.
      const outside = final && id === "inferno";
      masonry.visible = treads.visible = dust.visible = !outside;
      if (outside) {
        daylight = new THREE.TextureLoader().load(biomeScreenArtSrc(id, "ending"));
        daylight.colorSpace = THREE.SRGBColorSpace;
        const material = passageMaterial(
          { ...surfaceParams, vertexColors: false, map: daylight },
          aperture,
          projection,
        );
        tagOwnedMaterialTextures(material, [daylight]);
        const mesh = new THREE.Mesh(valleySky(), material);
        mesh.frustumCulled = false;
        fittings.push({ mesh, tint: new THREE.Color(1, 1, 1), hot: false });
        root.add(mesh);
      }
      if (!final) {
        for (const { geometry, source, gain, hot } of furnishings(id, materials)) {
          const material = passageMaterial(surfaceParams, aperture, projection, source);
          const mesh = new THREE.Mesh(geometry, material);
          mesh.frustumCulled = false;
          const tint = source.color.clone().multiplyScalar(gain);
          if (source === materials.wood && "normalScale" in material) {
            material.normalScale = source.normalScale.clone().multiplyScalar(1.9);
            if (id === "sunken") material.roughness = 0.44;
          }
          fittings.push({ mesh, tint, hot });
          root.add(mesh);
        }
        if (id === "sunken") {
          ripples = createLiquidBed(id);
          // The liquid shader stores depth in blue. Restore tangent Z for
          // standard lighting without changing the shared liquid bed.
          const pixels = ripples.image.data!.slice();
          for (let i = 2; i < pixels.length; i += 4) pixels[i] = 255;
          ripples.image = { ...ripples.image, data: pixels };
          const water = new THREE.MeshStandardMaterial({
            map: floor,
            normalMap: ripples,
            normalScale: new THREE.Vector2(0.62, 0.62),
            roughness: 0.16,
          });
          const material = passageMaterial(surfaceParams, aperture, projection, water);
          tagOwnedMaterialTextures(material, [ripples]);
          const mesh = new THREE.Mesh(runoff(), material);
          mesh.frustumCulled = false;
          fittings.push({ mesh, tint: new THREE.Color(0.19, 0.92, 1.17), hot: false });
          root.add(mesh);
        }
      }
      light.setHex(outside ? 0xffcc82 : final ? 0xc3e2ff : tint);
      atmosphere(light, final);
      const furnace = id === "molten" || id === "iron";
      finish
        .copy(light)
        .multiplyScalar(furnace ? 0.43 : 0.64)
        .addScalar(furnace ? 0.19 : 0.27);
      strength = -1;
      illuminate(1);
      falling = !final && (id === "frost" || id === "ash" || id === "sunken");
      landing.geometry.dispose();
      landing.geometry = outside ? cliffPath() : gateLanding(id, light, final);
      landing.visible = landing.geometry.getAttribute("position").count > 0;
    },
    project(position: THREE.Vector3, gate: THREE.Group) {
      if (root.parent !== gate) return;
      gate.worldToLocal(eye.copy(position));
      // The bars occlude the dim stair between pickups. Only the rising
      // grille exposes the full destination light and its beam on the floor.
      const charge = gate.userData.keyCharge;
      const gap = gate.userData.opening;
      aperture.set(eye.x, eye.y, eye.z, !daylight && charge > 0 ? 3.19 : gap);
      root.visible = aperture.w > 0 && eye.z > 0;
      if (!root.visible) return;
      const dim = charge * (0.018 + 0.013 * charge);
      const arrival = gate.userData.completionLight ?? 0;
      illuminate(
        daylight
          ? 1
          : THREE.MathUtils.lerp(dim, 1 + 2.4 * arrival, THREE.MathUtils.smoothstep(gap, 0, 2.7)),
      );
      projectIntoGate(eye, projection);
    },
  };
}
