import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bracket as shelf } from "./FungalColony";
import { ridge } from "./FrozenMasonry";
import { flameStrength, tubeStrength } from "../systems/LivingLight";
import { type CorridorSkin, blendAt } from "./MenuCorridorSkin";
import { createNoiseFlame, noiseFlameHandles, tickNoiseFlame } from "./ProceduralFlameVfx";
import { torchModel, WALL_TORCH_MESH_SCALE } from "./TorchModel";
import { WORLD_TILE_SIZE, WORLD_WALL_HEIGHT } from "./WorldMetrics";

const half = WORLD_TILE_SIZE / 2;
const smooth = THREE.MathUtils.smoothstep;
const span = 5.6;

function archGeometry() {
  const pieces: THREE.BufferGeometry[] = [];
  const angle = Math.PI / 13;
  const radius = half - 0.07;
  for (const side of [-1, 1]) {
    const x = side * radius;
    for (let i = 0; i < 6; i++)
      pieces.push(new THREE.BoxGeometry(0.24, 0.376, 0.39).translate(x, i * 0.385 + 0.19, 0));
    for (const y of [0.11, 2.22])
      pieces.push(new THREE.BoxGeometry(0.35, 0.18, 0.52).translate(x, y, 0));
    for (const y of [0.24, 2.08, 2.34])
      pieces.push(new THREE.BoxGeometry(0.29, 0.065, 0.45).translate(x, y, 0));
  }
  for (let i = -6; i <= 6; i++) {
    const a = i * angle,
      brick = new THREE.BoxGeometry(1, i ? 0.32 : 0.43, i ? 0.4 : 0.51);
    const p = brick.getAttribute("position");
    for (let k = 0; k < p.count; k++)
      p.setX(k, Math.sign(p.getX(k)) * ((radius + p.getY(k)) * Math.tan(angle / 2) - 0.006));
    pieces.push(brick.rotateZ(-a).translate(radius * Math.sin(a), 2.31 + radius * Math.cos(a), 0));
  }
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const p = geometry.getAttribute("position"),
    uv = geometry.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const j = Math.floor(i / 24);
    uv.setXY(i, uv.getX(i) * 0.15 + j * 0.315, uv.getY(i) * 0.13 + j * 0.183);
  }
  return geometry;
}

// Recessed, barred votive niche opposite the sconce. One shared mesh,
// with stone lips, a dark back, bent iron links and riveted straps.
function nicheGeometry(chains: boolean) {
  const pieces: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  function add(g: THREE.BufferGeometry, hex: number) {
    const xyz = g.getAttribute("position");
    const n = xyz.count;
    const uv = g.getAttribute("uv");
    for (let i = 0; i < n; i++)
      uv.setXY(
        i,
        0.49 + 0.45 * xyz.getX(i) + 0.23 * xyz.getZ(i),
        0.45 + 0.44 * xyz.getY(i) + 0.3 * xyz.getZ(i),
      );
    const rgb = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    color.setHex(hex);
    for (let i = 0; i < n; i++) rgb.setXYZ(i, color.r, color.g, color.b);
    g.setAttribute("color", rgb);
    pieces.push(g);
  }
  const stone = 0x746358,
    iron = 0x49362a;
  add(new THREE.BoxGeometry(0.83, 1.21, 0.038), 0x110c0a);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++)
      add(
        new THREE.BoxGeometry(0.13, 0.298, 0.16).translate(0.47 * s, j * 0.305 - 0.454, 0.06),
        j % 2 ? stone : 0x60564d,
      );
    add(new THREE.BoxGeometry(1.18, 0.15, 0.25).translate(0, 0.68 * s, 0.09), stone);
    add(new THREE.BoxGeometry(1.08, 0.052, 0.2).translate(0, 0.58 * s, 0.085), 0x514437);
    add(new THREE.BoxGeometry(0.99, 0.077, 0.04).translate(0, s * 0.385, 0.13), iron);
  }
  for (let i = -2; i <= 2; i++) {
    add(new THREE.CylinderGeometry(0.022, 0.031, 1.12, 7).translate(i * 0.156, 0, 0.086), iron);
    for (const s of [-1, 1])
      add(new THREE.SphereGeometry(0.029, 5, 3).translate(i * 0.156, s * 0.385, 0.16), 0xa17c52);
  }
  if (chains) {
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      add(
        new THREE.TorusGeometry(0.044, 0.0115, 5, 10)
          .scale(1.52, 1, 1)
          .rotateX(i % 2 ? 1.19 : 0)
          .rotateZ(Math.atan(2.6 * (u - 0.5)))
          .translate(1.18 * (u - 0.5), 0.36 - 1.53 * u * (1 - u), 0.21),
        0x957353,
      );
    }
  }
  const result = mergeGeometries(pieces);
  for (const part of pieces) part.dispose();
  return result;
}

function prop() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshStandardMaterial({
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.94,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 4;
  return mesh;
}

function dress(
  mesh: ReturnType<typeof prop>,
  skin: CorridorSkin,
  slot: number,
  side: number,
  z: number,
) {
  const item = skin.catalog[slot];
  const floor = item.surface === "floor",
    top = item.surface === "ceiling";
  const w = Math.min(item.worldSize.width, floor ? 0.46 : 1.2);
  const h = (item.worldSize.height * w) / item.worldSize.width;
  mesh.scale.set(w, h, 1);
  mesh.position.set(
    side * (floor ? half - w / 2 : top ? 0.37 : half - 0.033),
    floor ? h * 0.47 : top ? WORLD_WALL_HEIGHT - h / 2 : 1.55,
    z,
  );
  mesh.rotation.y = floor || top ? 0 : (-side * Math.PI) / 2;
  mesh.material.map = skin.props;
  // The first ten atlas slots are wall fittings. The other two
  // meshes in this bay only ever carry floor or ceiling decorations.
  if (slot < 10) {
    mesh.geometry = skin.fittings[slot]!;
    return;
  }
  const uv = mesh.geometry.getAttribute("uv");
  for (let i = 0; i < 4; i++)
    uv.setXY(
      i,
      ((item.slot % 7) + (i % 2 ? 0.996 : 0.004)) / 7,
      1 - (Math.floor(item.slot / 7) + (i < 2 ? 0.004 : 0.996)) / 4,
    );
  uv.needsUpdate = true;
}

// Ring slots are reassigned only behind the eye. Leave the nearest light
// alive behind the camera until its pool has faded off the visible stones.
export function makeBays(scene: THREE.Scene, webgpu: boolean, first: CorridorSkin) {
  const arch = archGeometry();
  const shaft = new THREE.BoxGeometry(0.84, 0.095, 1.7);
  const bracket = mergeGeometries([
    new THREE.BoxGeometry(0.49, 0.036, 0.055).translate(0.24, 0, 0),
    new THREE.CylinderGeometry(0.105, 0.145, 0.037, 8).rotateZ(-Math.PI / 2),
    new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6)
      .rotateZ(-Math.PI / 2)
      .translate(0.03, 0.065, 0),
    new THREE.BoxGeometry(0.34, 0.028, 0.046).rotateZ(0.32).translate(0.16, -0.052, 0),
    new THREE.CylinderGeometry(0.082, 0.074, 0.062, 10).translate(0.46, 0, 0),
  ]);
  const iron = new THREE.MeshStandardMaterial({
    color: 0x776255,
    emissive: 0x1c120e,
    metalness: 0.42,
    roughness: 0.76,
    map: torchModel.material.map,
  });
  const niches = [nicheGeometry(false), nicheGeometry(true)];
  // Reuse the alcove draws for the outcrops that line the stair.
  const fans = mergeGeometries(
    [0, 1, 2, 3, 4].map((i) => {
      const scale = 0.31 + 0.17 * Math.cos(i * 5);
      return shelf()
        .scale(scale, scale, scale)
        .rotateZ(Math.sin(i) * 0.27)
        .translate(Math.sin(i * 3.7) * 0.28, i * 0.18 - 0.42, 0);
    }),
  );
  const glass = ridge(1.9, 29).scale(1.58, 1.85, 0.54);
  glass.setAttribute(
    "color",
    new THREE.BufferAttribute(
      new Float32Array(glass.getAttribute("position").count * 3).fill(1),
      3,
    ),
  );
  const count = 8;
  const bays = Array.from({ length: count }, (_, index) => {
    const light = new THREE.PointLight(0xffffff, 1, 7, 1.92);
    const flame = createNoiseFlame(
      {
        name: "Hall torch",
        torch: true,
        width: 0.65,
        height: 0.73,
        phase: 3.77 * index,
        opacity: 0.98,
        turbulence: 1.15,
        lean: 0.08,
        emberCount: 7,
      },
      webgpu ? "tsl" : "glsl",
    );
    const handles = noiseFlameHandles(flame.material)!;
    const torch = new THREE.Mesh(torchModel.geometry, torchModel.material);
    const arm = new THREE.Mesh(bracket, iron);
    const bulb = new THREE.Mesh(shaft, new THREE.MeshBasicMaterial({ transparent: true }));
    const ring = new THREE.Mesh(
      arch,
      new THREE.MeshStandardMaterial({ color: 0x736960, transparent: true }),
    );
    const niche = new THREE.Mesh(
      niches[index % 2],
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        metalness: 0.23,
        roughness: 0.78,
      }),
    );
    niche.material.map = first.stone;
    niche.renderOrder = 3;
    scene.add(niche);
    const props = Array.from({ length: 6 }, prop);
    ring.material.map = first.stone;
    const overlay = new THREE.Mesh(arch, ring.material.clone());
    ring.renderOrder = 2;
    overlay.renderOrder = 3;
    for (const mesh of props) {
      mesh.material.map = first.props;
      // Skip precompilation without an atlas. WebGPU would reuse the untextured shader.
      mesh.visible = first.props !== null;
    }
    scene.add(light, flame.flame, torch, arm, ring, overlay, bulb, ...props);
    torch.scale.setScalar(WALL_TORCH_MESH_SCALE);
    return {
      index,
      niche,
      overlay,
      torch,
      arm,
      ring,
      bulb,
      handles,
      flame,
      light,
      props,
      z: 0,
      side: 1,
      serial: Number.NaN,
    };
  });
  const tint = new THREE.Color(),
    white = new THREE.Color(0xffffff);
  return (
    a: CorridorSkin,
    b: CorridorSkin | undefined,
    edge: number,
    z: number,
    time: number,
    reduced: boolean,
  ) => {
    let archZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const bay = bays[i];
      const serial =
        bay.index +
        count * Math.floor((-z + span * (count - 1.55) - bay.index * span) / (span * count));
      const changed = serial !== bay.serial;
      if (changed) {
        bay.serial = serial;
        bay.z = -serial * span - 2.4 - 0.86 * Math.sin(serial * 42.789);
        bay.side = Math.sin(serial * 2.413 + 1) > 0 ? 1 : -1;
      }
      const { ring, bulb, torch, arm, light, handles, flame, props, side } = bay;
      const d = z - bay.z;
      const mix = b ? blendAt(Math.max(0, d), edge) : 0;
      const back = THREE.MathUtils.lerp(
        Number(a.id === "backrooms"),
        Number(b?.id === "backrooms"),
        mix,
      );
      const gain = smooth(d, -6, -2) * (1 - smooth(d, 24, 33));
      const flameGain = (1 - back) * gain;
      const skin = b && mix > 0.5 ? b : a;
      const fungus = skin.id === "fungal",
        obsidian = skin.id === "obsidian";
      bay.niche.material.map = skin.stone;
      bay.niche.geometry = fungus ? fans : obsidian ? glass : niches[i % 2];

      bay.niche.material.color.setScalar(fungus ? 4.8 : 1);
      if (obsidian) bay.niche.material.color.setHex(skin.mood.surfaceTint);
      bay.niche.visible = flameGain > 0.005;
      bay.niche.material.opacity = flameGain;
      bay.niche.position.set(
        -side * (half - 0.022),
        obsidian ? 0.18 : 1.49 + (fungus ? 0.64 * Math.sin(serial * 2.42) : 0),
        bay.z,
      );
      bay.niche.rotation.y = (side * Math.PI) / 2;
      const flutter = flameStrength(time, serial, reduced);
      const tube = tubeStrength(time, Math.abs(serial), reduced);
      const y = 1.91 + 0.18 * Math.sin(serial * 3.72);
      const x = side * (half - 0.61 * WALL_TORCH_MESH_SCALE * (1 - back));
      torch.visible = arm.visible = flame.flame.visible = flameGain > 0.005;
      torch.position.set(side * half, y - 0.86 * WALL_TORCH_MESH_SCALE, bay.z);
      torch.rotation.y = (-side * Math.PI) / 2;
      torch.scale.setScalar(WALL_TORCH_MESH_SCALE * (1 - back));
      arm.position.set(side * (half - 0.02), y - 0.48, bay.z);
      arm.rotation.y = side === 1 ? Math.PI : 0;
      arm.scale.x = 1 - back;
      flame.flame.position.set(x, y, bay.z);
      tickNoiseFlame(flame.material, time, flameGain);
      tint.copy(a.fire);
      if (b) tint.lerp(b.fire, mix);
      handles.uOuterColor.value.copy(tint).multiplyScalar(0.9);
      handles.uMidColor.value.copy(tint).lerp(white, 0.12);
      handles.uCoreColor.value.copy(tint).lerp(white, 0.79);
      handles.uGlowColor.value.copy(tint).multiplyScalar(0.6);
      light.position.set(x * (1 - back), THREE.MathUtils.lerp(y + 0.23, 3.8, back), bay.z);
      light.color.copy(tint);
      light.intensity = gain * THREE.MathUtils.lerp(27 * flutter, 51 * tube, back);
      bulb.visible = back > 0;
      bulb.material.color.copy(tint).multiplyScalar(0.03 + 2 * tube);
      bulb.material.opacity = back * gain;
      bulb.position.set(0, 4.32, bay.z);
      const archMix = b ? blendAt(d + 1.55, edge) : 0;
      const vaulted = Math.cos(serial * 2.34) > -0.52;
      const overlay = bay.overlay;
      ring.visible = vaulted && a.id !== "backrooms" && archMix < 1;
      overlay.visible = vaulted && !!b && b.id !== "backrooms" && archMix > 0;
      overlay.position.z = bay.z - 1.55;
      ring.position.z = bay.z - 1.55;
      if ((ring.visible || overlay.visible) && z - ring.position.z >= 3.3)
        archZ = Math.max(archZ, ring.position.z);
      ring.material.map = a.stone;
      ring.material.opacity = b?.id === "backrooms" ? gain * (1 - archMix) : gain;
      overlay.material.map = b?.stone ?? a.stone;
      overlay.material.opacity = gain * archMix;
      const variant = Math.abs(Math.imul(serial, 137) + 13);
      for (let j = 0; j < props.length; j++) {
        const mesh = props[j],
          incoming = j >= 3,
          k = j % 3;
        const owner = incoming ? b : a;
        const pos = bay.z + (k === 0 ? 1.36 : k === 1 ? 1.42 : -2.43);
        const alpha = b ? blendAt(z - pos, edge) : 0;
        const opacity = (incoming ? alpha : 1 - alpha) * gain;
        mesh.visible = !!owner?.props && opacity > 0.001;
        if (!owner || !mesh.visible) continue;
        if (changed || mesh.material.map !== owner.props || mesh.position.z !== pos) {
          const slot =
            k === 0
              ? variant % 10
              : k === 1
                ? 10 + ((variant >> 3) % 10)
                : 20 + ((variant >> 2) % 8);
          dress(mesh, owner, slot, k === 0 ? -side : side, pos);
        }
        mesh.material.opacity = opacity;
      }
    }
    return Number.isFinite(archZ) ? archZ : Number.NaN;
  };
}
