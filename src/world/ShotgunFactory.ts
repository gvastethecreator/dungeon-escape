import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { DungeonMaterials } from "./MaterialLibrary";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

export const SHOTGUN_PICKUP_LIGHT_INTENSITY = 2.6;
export const SHOTGUN_PICKUP_GLOW_OPACITY = 0.72;

const soot = 0x221d20,
  iron = 0x494852,
  edge = 0x989391,
  brass = 0xc58c45,
  glint = 0xf8cc7a;
const walnut = 0x853e24,
  grain = 0x492523,
  leather = 0x57382c,
  hide = 0x995836,
  skin = 0xca8256;
const group = (name: string) => {
  const g = new THREE.Group();
  g.name = name;
  return g;
};

// Local coordinates in metres. -Z is down the bore, the breech is the pivot.
// Bake the high edges and underside into the paint so the silhouette survives gloom.
function workshop() {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const u = i % 64,
      v = Math.floor(i / 64);
    const n = Math.sin(u * 23 + v * 97) * 4945;
    const grain = Math.sin(v * 2.6 + Math.sin(u * 0.18 + v) * 0.47);
    const shade = Math.round(195 + 31 * grain + 53 * (n - Math.floor(n) - 0.5));
    pixels.set([shade, shade, shade, 255], i * 4);
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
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
    for (let i = 0; i < n.count; i++) {
      const shade = 0.86 + n.getY(i) * 0.6 - n.getX(i) * 0.16 + n.getZ(i) * 0.1;
      colors[i * 3] = tint.r * shade;
      colors[i * 3 + 1] = tint.g * shade;
      colors[i * 3 + 2] = tint.b * shade;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (!g.hasAttribute("uv"))
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    const uv = g.getAttribute("uv");
    const wood = color === walnut || color === grain;
    const flesh = color === skin || color === 0xe7ab77;

    for (let i = 0; i < p.count; i++) {
      const up = Math.abs(n.getY(i)) > 0.65;
      uv.setXY(
        i,
        (Math.abs(n.getZ(i)) > 0.7 ? p.getX(i) : p.getZ(i)) * (wood ? 4 : 8),
        (up ? p.getX(i) : p.getY(i)) * (flesh ? 1.6 : 5),
      );
    }
    parent.add(new THREE.Mesh(g, material));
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

export function createPumpShotgun(_materials?: DungeonMaterials, held = false) {
  const root = group("Pump-action shotgun"),
    stock = group("Shotgun stock"),
    action = group("Receiver and barrel"),
    pump = group("Sliding walnut fore-end"),
    bolt = group("Breech bolt"),
    muzzle = group("Shotgun muzzle socket");
  const { box, tube, part, material } = workshop();
  root.add(stock, action, pump, bolt, muzzle);
  muzzle.position.z = -0.638;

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
  box(stock, brass, 0, -0.097, 0.44, 0.064, 0.13, 0.006, 0, -0.14);
  for (let i = 0; i < 5; i++)
    box(
      stock,
      i === 2 ? brass : leather,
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
        i % 3 ? grain : 0xb86833,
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
  box(action, brass, 0, -0.019, 0.1, 0.08, 0.09, 0.014, 0.005);
  box(action, grain, 0, -0.018, 0.111, 0.074, 0.078, 0.012, 0.004);
  for (let i = 0; i < 11; i++) {
    const z = 0.077 * Math.sin(i * 9.23);
    box(
      action,
      i % 3 ? edge : brass,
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
  for (const z of [-0.093, 0.075]) box(action, brass, 0, -0.01, z, 0.082, 0.087, 0.008, 0.003);
  for (const side of [-1, 1]) {
    box(action, edge, side * 0.029, 0.019, 0, 0.004, 0.005, 0.189);
    box(action, brass, side * 0.04, -0.042, 0.008, 0.003, 0.004, 0.181);
    for (const z of [-0.078, 0.055])
      part(
        action,
        new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8),
        brass,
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
  box(action, brass, 0, -0.083, 0.084, 0.012, 0.036, 0.01, 0.003, -0.25);

  // Six brass notches lead to the keeper's eye, repeated on the stock and cuffs.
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
  tube(action, iron, 0, -0.375, 0.022, 0.525);
  tube(action, soot, -0.046, -0.349, 0.018, 0.482);
  tube(action, brass, -0.046, -0.59, 0.02, 0.022);
  tube(action, iron, -0.046, -0.605, 0.016, 0.013);
  for (const z of [-0.133, -0.548, -0.621]) {
    tube(action, soot, 0, z, 0.025, 0.022);
    tube(action, brass, 0, z - 0.006, 0.026, 0.006);
  }
  box(action, iron, 0, -0.027, -0.548, 0.046, 0.081, 0.022, 0.006);
  box(action, edge, -0.008, 0.021, -0.35, 0.005, 0.002, 0.394);
  box(action, soot, 0, 0.025, -0.603, 0.012, 0.017, 0.036, 0.003);
  box(action, glint, 0, 0.036, -0.6, 0.006, 0.009, 0.012);
  part(action, new THREE.RingGeometry(0.014, 0.022, 12), edge, 0, 0, -0.638, 0, Math.PI);
  tube(action, 0x110e12, 0, -0.638, 0.014, 0.002);
  for (let i = 0; i < 37; i++) {
    const z = -0.14 - 0.38 * Math.abs(Math.sin(i * 7.11));
    box(action, i % 3 ? edge : soot, -0.016, 0.014, z, 0.003, 0.003, 0.003 + (i % 5) * 0.002);
  }
  for (const s of [-1, 1]) box(pump, edge, s * 0.021, -0.044, -0.189, 0.006, 0.015, 0.19);
  box(pump, grain, 0, -0.047, -0.358, 0.078, 0.066, 0.211, 0.013);
  for (let i = 0; i < 13; i++) {
    const z = -0.451 + i * 0.0155;
    const band = i === 0 || i === 12;
    box(
      pump,
      band ? brass : i % 3 === 0 ? 0xa3552c : walnut,
      0,
      -0.047,
      z,
      0.085,
      0.073,
      band ? 0.015 : 0.012,
      0.004,
    );
    for (const s of [-1, 1])
      box(pump, band ? glint : 0xc57944, 0.036 * s, -0.016, z, 0.006, 0.004, 0.01);
  }
  if (held) {
    // Leather fingerless gloves. The support hand and cuff travel with the pump.
    const hand = group("Support hand"),
      grip = group("Trigger hand");
    pump.add(hand);
    stock.add(grip);
    hand.position.set(0, -0.048, -0.335);
    grip.position.set(0, -0.055, 0.131);
    // The right thumb hooks over the wrist of the stock from the palm.
    box(grip, leather, 0.051, 0.018, 0.036, 0.06, 0.073, 0.078, 0.013, 0.16, 0.14, -0.28);
    box(grip, hide, 0.034, 0.044, 0.037, 0.051, 0.036, 0.045, 0.008, 0.13, 0.35, -0.34);
    box(grip, grain, 0.016, 0.051, 0.032, 0.014, 0.032, 0.038, 0.004, 0.1, 0.33, -0.29);
    box(grip, skin, -0.003, 0.053, 0.021, 0.037, 0.026, 0.031, 0.006, -0.08, -0.36, 0.29);
    box(grip, skin, -0.028, 0.041, 0.009, 0.031, 0.029, 0.033, 0.007, -0.16, -0.35, 0.59);
    box(grip, 0xe3a47b, -0.036, 0.048, 0.007, 0.016, 0.012, 0.018, 0.003, 0, -0.19, 0.61);
    for (const [parent, s] of [
      [hand, -1],
      [grip, 1],
    ] as const) {
      const front = s < 0;
      box(parent, leather, 0.046 * s, -0.024, 0, 0.066, 0.087, 0.115, 0.017, front ? 0.15 : -0.22);
      if (front) {
        for (let i = 0; i < 3; i++)
          box(
            parent,
            i === 1 ? brass : leather,
            -0.075,
            -0.022 + i * 0.016,
            0.012,
            0.01,
            0.011,
            0.063,
            0.003,
            0,
            0.17,
          );
      }
      box(parent, hide, 0.061 * s, -0.021, 0.005, 0.041, 0.072, 0.094, 0.013, 0, 0.21 * s);
      box(parent, leather, 0.008 * s, -0.052, 0, 0.098, 0.046, 0.105, 0.011);
      // Four fingers curl around the far edge, with the index on the trigger.
      for (let i = 0; i < 4; i++) {
        const z = front ? -0.041 + i * 0.026 : -0.046;
        const y = front ? -0.043 : -0.046 + i * 0.021;
        const x = front ? 0.044 : 0.017;
        box(parent, leather, x, y, z, 0.034, 0.034, 0.024, 0.006, front ? 0 : -0.11);
        box(
          parent,
          skin,
          front ? 0.049 : -0.015,
          front ? -0.016 : y,
          z,
          front ? 0.027 : 0.045,
          front ? 0.035 : 0.019,
          0.021,
          0.005,
          front ? 0.12 : 0,
        );
        box(
          parent,
          front ? 0xe7ab77 : hide,
          front ? 0.04 : -0.033,
          front ? 0.006 : y,
          z + 0.006,
          0.022,
          0.021,
          0.019,
          0.005,
        );
      }
      if (front) {
        box(parent, skin, 0.051 * s, 0.02, -0.038, 0.036, 0.038, 0.076, 0.009, 0.48, s * 0.24);
        box(parent, 0xe7ab77, 0.041 * s, 0.041, -0.071, 0.031, 0.028, 0.034, 0.007, 0.24);
        box(parent, 0xf4be87, 0.05 * s, 0.051, -0.076, 0.017, 0.009, 0.017, 0.002);
      }
      // Wrapped wrist, brass buckle and tapered sleeve.
      const end = new THREE.Vector3(
        s * (front ? 0.544 : 0.19),
        front ? -0.286 : -0.145,
        front ? 0.505 : 0.24,
      );
      const wrist = new THREE.Vector3(0.052 * s, -0.05, 0.04);
      const axis = end.clone().sub(wrist),
        len = axis.length();
      const cuff = group("Bracer");
      cuff.position.copy(wrist);
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
      parent.add(cuff);
      for (const [color, y, r, h] of [
        [0x382931, len * 0.5, 0.069, len],
        [leather, 0.069, 0.072, 0.119],
        [brass, 0.017, 0.075, 0.014],
        [hide, 0.05, 0.074, 0.025],
        [grain, 0.089, 0.075, 0.036],
        [brass, 0.119, 0.077, 0.009],
        [0x523d35, 0.151, 0.075, 0.023],
        [0x48342d, 0.196, 0.078, 0.017],
      ] as const)
        part(
          cuff,
          new THREE.CylinderGeometry(r * (y === len * 0.5 ? 1.34 : 1), r, h, 10),
          color,
          0,
          y,
          0,
        );
    }
  }
  return { root, pump, bolt, muzzle, material };
}

export type PumpShotgunAssembly = ReturnType<typeof createPumpShotgun>;

// Only three draws, one per rigid motion. Preserve painted vertex colours.
export function batchPumpShotgunForRuntime({ root, pump, bolt, material }: PumpShotgunAssembly) {
  root.updateMatrixWorld(true);
  for (const parent of [pump, bolt, root]) {
    const pieces: THREE.Mesh[] = [];
    parent.traverse((o) => {
      if (o instanceof THREE.Mesh && !(parent === root && (o.parent === pump || o.parent === bolt)))
        pieces.push(o);
    });
    if (pieces.length < 2) continue;
    const inverse = parent.matrixWorld.clone().invert();
    const merged = mergeGeometries(
      pieces.map((m) =>
        m.geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld)),
      ),
    );
    for (const m of pieces) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    parent.add(new THREE.Mesh(merged, material));
  }
}

export function createShotgunPickup(materials: DungeonMaterials) {
  const pickup = group("Shotgun shrine");
  const gun = createPumpShotgun(materials);
  batchPumpShotgunForRuntime(gun);
  gun.root.rotation.set(0.16, -Math.PI / 2, 0, "YXZ");
  gun.root.scale.setScalar(2.28);
  gun.root.position.set(-0.2, 0.85, 0);
  const { box, part } = workshop();
  for (const [radius, h, y, c] of [
    [0.79, 0.13, -0.89, iron],
    [0.69, 0.07, -0.8, brass],
    [0.62, 0.7, -0.43, soot],
    [0.73, 0.1, -0.04, iron],
    [0.68, 0.05, 0.038, brass],
  ] as const)
    part(pickup, new THREE.CylinderGeometry(radius, radius, h, 8), c, 0, y, 0);
  for (const s of [-1, 1]) {
    box(pickup, brass, s * 0.49, 0.25, 0, 0.045, 0.48, 0.053, 0.01);
    box(pickup, glint, s * 0.49, 0.49, 0, 0.112, 0.112, 0.07, 0, 0, 0, Math.PI / 4);
  }
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.012, 4, 32),
    new THREE.MeshBasicMaterial({
      color: glint,
      transparent: true,
      opacity: SHOTGUN_PICKUP_GLOW_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.name = "Shotgun pickup halo";
  halo.position.set(0, 0.84, -0.23);
  const light = new THREE.PointLight(0xffa744, SHOTGUN_PICKUP_LIGHT_INTENSITY, 4, 2);
  light.name = "Shotgun pickup light";
  light.position.set(0, 1.1, 0.3);
  pickup.add(gun.root, halo, light);
  pickup.userData.pickupKind = "shotgun";
  return pickup;
}
