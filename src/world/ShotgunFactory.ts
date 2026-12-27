import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { DungeonMaterials } from "./MaterialLibrary";
import { plumeMap } from "./ShotgunPlume";
import { makeShotgunHands } from "./ShotgunHands";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

export const SHOTGUN_PICKUP_LIGHT_INTENSITY = 2.6;
export const SHOTGUN_PICKUP_GLOW_OPACITY = 0.34;

const soot = 0x19181d,
  iron = 0x404149,
  edge = 0x908b84,
  brass = 0xab7d43,
  glint = 0xdab574;
const walnut = 0x633d2a,
  grain = 0x33211e,
  leather = 0x433231;
const group = (name: string) => {
  const g = new THREE.Group();
  g.name = name;
  return g;
};

// Local coordinates in metres. -Z is down the bore, the breech is the pivot.
// Bake the high edges and underside into the paint so the silhouette survives gloom.
export type ShotgunWorkshop = ReturnType<typeof workshop>;
function workshop() {
  // Four strips of pixel paint. All pieces share one sampler and one draw per joint.
  const pixels = new Uint8Array(128 * 256 * 4);
  for (let i = 0; i < 128 * 256; i++) {
    const u = i % 128,
      v = (i >> 7) % 64,
      strip = i >> 13;
    const hash = Math.sin(u * 23 + v * 97) * 4945;
    const noise = hash - Math.floor(hash) - 0.5;
    const wave = v + Math.sin(u * 0.049 + v * 0.24) * 1.3 + Math.sin(u * 0.098 - v * 0.31) * 0.47;
    const strand = Math.sin(wave * 2.6 + 0.45 * Math.sin(wave * 5));
    const fleck =
      strip === 0
        ? 54 * strand + 32 * Math.sin(wave * 0.57) + noise * 67
        : strip === 1
          ? noise * 78 + 18 * Math.sin(v * 13) + (strand > 0.91 ? 27 : 0)
          : strip === 2
            ? noise * 95 + 20 * Math.sin(u * 0.5 + v * 0.76)
            : noise * 42;
    const value = Math.min(255, Math.round(198 + fleck));
    pixels.set([value, value, value, 255], i * 4);
  }
  const map = new THREE.DataTexture(pixels, 128, 256);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, map });
  tagOwnedMaterialTextures(material, [map]);
  function part(
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const n = g.getAttribute("normal"),
      p = g.getAttribute("position"),
      colors = new Float32Array(n.count * 3);
    const tint = new THREE.Color(color);
    const wood = color === walnut || color === grain || color === 0x75503a;
    const metal =
      color === iron || color === edge || color === soot || color === brass || color === glint;
    const strip = wood ? 0 : metal ? 1 : color === 0xbb805e || color === 0xd49a78 ? 3 : 2;
    if (!g.hasAttribute("uv"))
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    const uv = g.getAttribute("uv");
    for (let i = 0; i < n.count; i++) {
      const nx = n.getX(i),
        ny = n.getY(i),
        nz = n.getZ(i);
      const key = ny * 0.78 - nx * 0.43 + nz * 0.27;
      const shade = 0.37 + 1.02 * Math.max(0, key + 0.28);
      // Cold edge light catches bevels. A much softer lobe polishes the walnut.
      const highlight =
        Math.pow(Math.max(0, key), metal ? 12 : 6) * (metal ? 0.42 : wood ? 0.105 : 0.072);
      colors[i * 3] = tint.r * shade + highlight;
      colors[i * 3 + 1] = tint.g * shade + highlight * (wood ? 0.72 : 0.94);
      colors[i * 3 + 2] = tint.b * shade + highlight * (wood ? 0.44 : 1);
      const along = Math.abs(nz) > 0.7 ? p.getX(i) : p.getZ(i);
      const across = Math.abs(ny) > 0.65 ? p.getX(i) : p.getY(i);
      uv.setXY(
        i,
        along * (wood ? 2.6 : 4.8),
        0.25 * (strip + THREE.MathUtils.clamp(0.5 + across * 2.7, 0.01, 0.99)),
      );
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parent.add(new THREE.Mesh(g, material));
    return g;
  }
  function box(
    parent: THREE.Group,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    b = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    part(
      parent,
      b ? bevelBoxGeometry([w, h, l], b) : new THREE.BoxGeometry(w, h, l),
      color,
      x,
      y,
      z,
      rx,
      ry,
      rz,
    );
  }
  function tube(parent: THREE.Group, color: number, y: number, z: number, r: number, l: number) {
    part(
      parent,
      new THREE.CylinderGeometry(r, r, l, 12, 1, false, Math.PI / 12),
      color,
      0,
      y,
      z,
      Math.PI / 2,
    );
  }
  return { box, tube, part, material };
}

// Model-local sockets. Only the forward hand follows the moving fore-end.
function shotgunSockets(root: THREE.Group, pump: THREE.Group) {
  const muzzle = group("Shotgun muzzle socket");
  const shellPort = group("Shotgun shell port socket");
  const pumpGrip = group("Shotgun pump socket");
  const grip = group("Shotgun grip socket");
  muzzle.position.set(0, 0, -0.638);
  shellPort.position.set(-0.046, -0.01, -0.036);
  pumpGrip.position.set(0, -0.048, -0.347);
  grip.position.set(0, -0.055, 0.131);
  root.add(muzzle, shellPort, grip);
  pump.add(pumpGrip);
  return { muzzle, shellPort, pumpGrip, grip };
}

export function createPumpShotgun(_materials?: DungeonMaterials, held = false) {
  const root = group("Pump-action shotgun"),
    stock = group("Shotgun stock"),
    action = group("Receiver and barrel"),
    pump = group("Sliding walnut fore-end"),
    bolt = group("Breech bolt");
  const tools = workshop();
  const { box, tube, part, material } = tools;
  root.add(stock, action, pump, bolt);
  const barrel = held ? group("Breakaway barrel") : action;
  const bands = held ? group("Barrel bands") : action;
  if (held) root.add(barrel, bands);
  const sockets = shotgunSockets(root, pump);

  // Shoulder stock cut from a single plank with a flared heel and a curved wrist.
  const profile = new THREE.Shape();
  profile.moveTo(0.085, 0.002);
  for (const [z, y] of [
    [0.14, -0.01],
    [0.19, -0.046],
    [0.24, -0.04],
    [0.27, -0.023],
    [0.433, -0.039],
    [0.45, -0.155],
    [0.29, -0.13],
    [0.21, -0.106],
    [0.172, -0.13],
    [0.134, -0.119],
    [0.141, -0.078],
    [0.093, -0.057],
  ] as const)
    profile.lineTo(z, y);
  profile.closePath();
  part(
    stock,
    new THREE.ExtrudeGeometry(profile, {
      depth: 0.045,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 2,
    }).translate(0, 0, -0.0225),
    walnut,
    0,
    0,
    0,
    0,
    -Math.PI / 2,
  );
  box(stock, soot, 0, -0.097, 0.453, 0.064, 0.134, 0.024, 0.006, -0.14);
  box(stock, iron, 0, -0.097, 0.44, 0.064, 0.13, 0.006, 0, -0.14);
  for (let i = 0; i < 5; i++)
    box(
      stock,
      i === 2 ? grain : leather,
      0,
      -0.074,
      0.255 + i * 0.014,
      0.065,
      0.098,
      0.013,
      0.004,
      0.14,
    );
  for (const side of [-1, 1]) {
    for (let i = 0; i < 15; i++)
      box(
        stock,
        i % 3 ? grain : 0x75503a,
        side * 0.0296,
        -0.045 - i * 0.0051,
        0.352 + 0.024 * Math.sin(i * 3),
        0.001,
        0.002,
        0.042 + 0.04 * Math.abs(Math.cos(i)),
        0,
        0.14,
      );
    box(stock, brass, side * 0.031, -0.078, 0.36, 0.004, 0.037, 0.037, 0, Math.PI / 4);
    box(stock, grain, side * 0.034, -0.078, 0.36, 0.002, 0.024, 0.024, 0, Math.PI / 4);
  }

  // Forged receiver, cut-out ejection port, sliding polished bolt and trigger bow.
  box(action, iron, 0, -0.022, 0, 0.077, 0.089, 0.222, 0.012);
  box(action, soot, 0, -0.059, 0, 0.072, 0.023, 0.202, 0.006);
  box(action, iron, 0, -0.019, 0.1, 0.08, 0.09, 0.014, 0.005);
  box(action, grain, 0, -0.018, 0.111, 0.074, 0.078, 0.012, 0.004);
  for (let i = 0; i < 11; i++) {
    const z = 0.077 * Math.sin(i * 9.23);
    box(
      action,
      i % 3 ? edge : soot,
      -0.036,
      0.013,
      z,
      0.002,
      0.003,
      0.004 + 0.003 * (i % 4),
      0,
      0.09,
      0.7,
    );
  }
  box(action, soot, -0.039, -0.009, -0.035, 0.004, 0.047, 0.115, 0.002);
  box(bolt, edge, -0.042, -0.01, -0.036, 0.006, 0.034, 0.095, 0.002);
  box(bolt, iron, -0.046, -0.011, -0.043, 0.004, 0.008, 0.07);
  for (const z of [-0.093, 0.075]) box(action, soot, 0, -0.01, z, 0.082, 0.087, 0.008, 0.003);
  for (const side of [-1, 1]) {
    box(action, edge, side * 0.029, 0.019, 0, 0.004, 0.005, 0.189);
    box(action, iron, side * 0.04, -0.042, 0.008, 0.003, 0.004, 0.181);
    for (const z of [-0.078, 0.055])
      part(
        action,
        new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8),
        edge,
        side * 0.04,
        -0.046,
        z,
        0,
        0,
        Math.PI / 2,
      );
  }
  box(action, soot, 0, -0.109, 0.077, 0.019, 0.01, 0.086, 0.004);
  box(action, iron, 0, -0.085, 0.035, 0.018, 0.05, 0.01, 0.003, -0.19);
  box(action, iron, 0, -0.083, 0.084, 0.012, 0.036, 0.01, 0.003, -0.25);

  // Six inlaid marks lead to the keeper's eye.
  box(action, soot, 0, 0.021, 0.006, 0.048, 0.006, 0.178, 0.002);
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1])
      box(
        action,
        i % 2 ? brass : glint,
        s * 0.012,
        0.025,
        -0.071 + i * 0.012,
        0.014,
        0.003,
        0.003,
        0,
        0,
        s * 0.39,
      );
  for (const [c, y, size] of [
    [brass, 0.026, 0.031],
    [soot, 0.028, 0.023],
    [0xff732d, 0.03, 0.012],
    [glint, 0.032, 0.006],
  ] as const)
    box(action, c, 0, y, 0.036, size, 0.003, size, 0, 0, Math.PI / 4);
  for (const s of [-1, 1]) box(action, iron, s * 0.022, 0.036, 0.081, 0.014, 0.026, 0.019, 0.003);
  tube(barrel, iron, 0, -0.375, 0.022, 0.525);
  tube(action, soot, -0.046, -0.349, 0.018, 0.482);
  tube(action, iron, -0.046, -0.59, 0.02, 0.022);
  tube(action, iron, -0.046, -0.605, 0.016, 0.013);
  for (const z of [-0.133, -0.548, -0.621]) {
    tube(bands, soot, 0, z, 0.025, 0.022);
    tube(bands, z === -0.621 ? 0x2a2525 : iron, 0, z - 0.006, 0.026, 0.006);
  }
  box(bands, iron, 0, -0.027, -0.548, 0.046, 0.081, 0.022, 0.006);
  // Broken strips of rubbed metal, fading to soot behind the front sight.
  for (let i = 0; i < 8; i++)
    box(
      barrel,
      i % 3 === 0 ? iron : edge,
      -0.009,
      0.0205,
      -0.153 - 0.046 * i,
      0.002,
      0.001,
      0.012 + 0.024 * Math.abs(Math.sin(i * 11)),
    );
  for (let i = 0; i < 9; i++)
    tube(barrel, i % 3 === 0 ? soot : 0x28262a, 0, -0.574 - i * 0.006, 0.0224, 0.0061);
  for (let i = 0; i < 14; i++) {
    const z = 0.028 + 0.043 * Math.sin(41 * i);
    box(
      barrel,
      i % 4 ? 0x716c65 : soot,
      -0.0391,
      -0.033 + 0.006 * (i % 5),
      z,
      0.001,
      0.0013,
      0.004 + 0.009 * (i % 3),
      0.82 + 0.14 * (i % 4),
    );
  }
  box(barrel, soot, 0, 0.025, -0.603, 0.012, 0.017, 0.036, 0.003);
  box(barrel, glint, 0, 0.036, -0.6, 0.006, 0.009, 0.012);
  part(barrel, new THREE.RingGeometry(0.014, 0.022, 12), edge, 0, 0, -0.638, 0, Math.PI);
  tube(barrel, 0x110e12, 0, -0.638, 0.014, 0.002);
  for (let i = 0; i < 37; i++) {
    const z = -0.14 - 0.38 * Math.abs(Math.sin(i * 7.11));
    box(barrel, i % 3 ? edge : soot, -0.016, 0.014, z, 0.003, 0.003, 0.003 + (i % 5) * 0.002);
  }
  for (const s of [-1, 1]) box(pump, edge, s * 0.021, -0.044, -0.189, 0.006, 0.015, 0.19);
  box(pump, grain, 0, -0.047, -0.358, 0.078, 0.066, 0.211, 0.013);
  for (let i = 0; i < 13; i++) {
    const z = -0.451 + i * 0.0155;
    const band = i === 0 || i === 12;
    box(
      pump,
      band ? iron : i % 3 === 0 ? 0x75503a : walnut,
      0,
      -0.047,
      z,
      0.085,
      0.073,
      band ? 0.015 : 0.012,
      0.004,
    );
    for (const s of [-1, 1])
      box(pump, band ? edge : 0x90674b, 0.036 * s, -0.016, z, 0.006, 0.004, 0.01);
  }
  const forearm = held ? makeShotgunHands(tools, sockets.pumpGrip, sockets.grip) : undefined;
  return {
    root,
    pump,
    bolt,
    barrel: held ? barrel : undefined,
    bands: held ? bands : undefined,
    ...sockets,
    material,
    forearm,
  };
}

export type PumpShotgunAssembly = ReturnType<typeof createPumpShotgun>;

// Batch each rigid motion separately so the wrist can flex during the pump.
export function batchPumpShotgunForRuntime({
  root,
  pump,
  bolt,
  material,
  forearm,
  barrel,
  bands,
}: PumpShotgunAssembly) {
  root.updateMatrixWorld(true);
  const detachable: THREE.BufferGeometry[] = [];
  for (const parent of [forearm, pump, bolt, barrel, bands, root]) {
    if (!parent) continue;
    const pieces: THREE.Mesh[] = [];
    parent.traverse((o) => {
      if (
        o instanceof THREE.Mesh &&
        (o.parent === parent ||
          (o.parent !== pump &&
            o.parent !== bolt &&
            o.parent !== forearm &&
            o.parent !== barrel &&
            o.parent !== bands))
      )
        pieces.push(o);
    });
    if (pieces.length < 2) continue;
    const inverse = parent.matrixWorld.clone().invert();
    const parts = pieces.map((m) =>
      m.geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld)),
    );
    // Both detachable groups are direct, identity children of the held gun.
    // Keep their vertices at the end of the rigid batch until the jam.
    const body = parent === root && barrel && bands;
    const merged = mergeGeometries(body ? parts.concat(detachable) : parts);
    if (parent === barrel || parent === bands) detachable.push(merged);
    for (const m of pieces) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    parent.add(new THREE.Mesh(merged, material));
    if (body && barrel && bands) {
      const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
      barrel.visible = bands.visible = false;
      return (broken: boolean) => {
        if (barrel.visible === broken) return;
        barrel.visible = bands.visible = broken;
        merged.setDrawRange(0, broken ? count : Infinity);
      };
    }
  }
}

export function createShotgunPickup(materials: DungeonMaterials) {
  const pickup = group("Shotgun shrine");
  const gun = createPumpShotgun(materials);
  batchPumpShotgunForRuntime(gun);
  // Warm reflected light on the underside of the display gun. Keep this
  // out of the first-person material, which responds to the room instead.
  gun.root.traverse((piece) => {
    if (!(piece instanceof THREE.Mesh)) return;
    const { position, normal, color } = piece.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const edge = Math.max(0, -normal.getY(i) * 0.8 - normal.getX(i) * 0.55);
      const rake = (0.09 + 0.84 * edge * edge) / (1 + 8 * position.getZ(i) ** 2);
      color.setXYZ(
        i,
        color.getX(i) * (1 + rake) + 0.16 * rake,
        color.getY(i) * (1 + 0.43 * rake) + 0.064 * rake,
        color.getZ(i) + 0.024 * rake,
      );
    }
  });
  gun.root.rotation.set(0.16, Math.PI / 2, 0, "YXZ");
  gun.root.scale.setScalar(2.28);
  gun.root.position.set(0.2, 0.85, 0);
  const stand = group("Shotgun floor stand");
  pickup.add(stand);
  const { box, part } = workshop();
  for (const [radius, h, y, c] of [
    [0.79, 0.13, -0.89, iron],
    [0.69, 0.07, -0.8, brass],
    [0.62, 0.7, -0.43, soot],
    [0.73, 0.1, -0.04, iron],
    [0.68, 0.05, 0.038, brass],
  ] as const)
    part(stand, new THREE.CylinderGeometry(radius, radius, h, 8), c, 0, y, 0);
  for (const s of [-1, 1]) {
    box(stand, brass, s * 0.49, 0.25, 0, 0.045, 0.48, 0.053, 0.01);
    box(stand, glint, s * 0.49, 0.49, 0, 0.112, 0.112, 0.07, 0, 0, 0, Math.PI / 4);
  }
  const haloMap = plumeMap("glow");
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 0.76),
    new THREE.MeshBasicMaterial({
      map: haloMap,
      color: 0xffa042,
      transparent: true,
      opacity: SHOTGUN_PICKUP_GLOW_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  tagOwnedMaterialTextures(halo.material, [haloMap]);
  halo.name = "Shotgun pickup halo";
  halo.position.set(0, 0.84, -0.23);
  const light = new THREE.PointLight(0xffa744, SHOTGUN_PICKUP_LIGHT_INTENSITY, 4, 2);
  light.name = "Shotgun pickup light";
  light.position.set(0, 1.1, 0.3);
  const map = plumeMap("glow");
  const glow = new THREE.MeshBasicMaterial({
    map,
    color: 0xff8828,
    transparent: true,
    opacity: 0.66,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  tagOwnedMaterialTextures(glow, [map]);
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.25), glow);
  spill.position.set(0, 0.52, -0.16);
  spill.name = "Shotgun amber spill";
  const lift = group("Shotgun handoff");
  lift.add(gun.root);
  pickup.add(lift, halo, light, spill);
  pickup.userData.pickupKind = "shotgun";
  return pickup;
}
