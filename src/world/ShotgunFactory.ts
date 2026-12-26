import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { DungeonMaterials } from "./MaterialLibrary";
import { plumeMap } from "./ShotgunPlume";
import rustic from "./rustic.json";
import { forgedPiece, forgedMaterial, gauntlet, shadeHeldMetal } from "./ShotgunHands";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

export const SHOTGUN_PICKUP_LIGHT_INTENSITY = 2.6;
export const SHOTGUN_PICKUP_GLOW_OPACITY = 0.34;

const soot = 0x19181d,
  iron = 0x404149,
  brass = 0xab7d43,
  glint = 0xdab574;
const group = (name: string) => {
  const g = new THREE.Group();
  g.name = name;
  return g;
};

// The hand sockets follow the axes of the grip openings in the posed gauntlets.
export function createPumpShotgun(_materials?: DungeonMaterials, held = false) {
  const root = group("Pump-action shotgun");
  const material = forgedMaterial(rustic.texture);
  if (held) shadeHeldMetal(material);
  const stock = forgedPiece("Shotgun stock", rustic.stock, material);
  const barrel = forgedPiece("Receiver and barrel", rustic.barrel, material);
  const pump = group("Sliding wood fore-end");
  const slide = forgedPiece("Carved wood", rustic.pump, material);
  pump.add(slide);
  const trigger = forgedPiece("Shotgun trigger", rustic.trigger, material);
  const bolt = forgedPiece("Breech bolt", rustic.bolt, material);
  bolt.position.x = -0.001;
  const port = new THREE.Mesh(bolt.geometry.clone(), material.clone());
  port.material.color.setScalar(0.028);
  port.name = "Open chamber";
  port.position.x = 0.002;
  const muzzle = group("Shotgun muzzle socket");
  muzzle.position.set(0, 0, -0.649);
  const shellPort = group("Shotgun shell port socket");
  shellPort.position.set(-0.041, 0.004, -0.028);
  const pumpGrip = group("Shotgun pump socket");
  pumpGrip.position.set(0, -0.08, -0.305);
  const grip = group("Shotgun grip socket");
  grip.position.set(0, -0.062, 0.141);
  root.add(stock, barrel, pump, bolt, port, trigger, muzzle, shellPort, grip);
  pump.add(pumpGrip);
  const support = held ? gauntlet("Support hand") : undefined;
  if (support) {
    support.scale.set(-0.86, 0.86, 0.86);
    support.rotation.set(-0.78, 0.12, 0.25, "YXZ");
    pumpGrip.add(support);
    const hand = support.clone();
    hand.name = "Trigger hand";
    hand.scale.setScalar(0.84);
    hand.rotation.set(-1.58, 0.26, -0.36, "YXZ");
    grip.add(hand);
  }
  return {
    root,
    material,
    pump,
    bolt,
    trigger,
    muzzle,
    shellPort,
    pumpGrip,
    grip,
    support,
    stock,
    barrel,
  };
}

export type PumpShotgunAssembly = ReturnType<typeof createPumpShotgun>;

export function batchPumpShotgunForRuntime({ stock, barrel }: PumpShotgunAssembly) {
  const merged = mergeGeometries([barrel.geometry, stock.geometry]);
  stock.removeFromParent();
  stock.geometry.dispose();
  barrel.geometry.dispose();
  barrel.geometry = merged;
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
  function mount(geo: THREE.BufferGeometry, color: number, x: number, y: number, roll = 0) {
    const piece = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    piece.position.set(x, y, 0);
    piece.rotation.z = roll;
    stand.add(piece);
  }
  for (const [radius, h, y, c] of [
    [0.79, 0.13, -0.89, iron],
    [0.69, 0.07, -0.8, brass],
    [0.62, 0.7, -0.43, soot],
    [0.73, 0.1, -0.04, iron],
    [0.68, 0.05, 0.038, brass],
  ] as const)
    mount(new THREE.CylinderGeometry(radius, radius, h, 8), c, 0, y);
  for (const s of [-1, 1]) {
    mount(bevelBoxGeometry([0.045, 0.48, 0.053], 0.01), brass, s * 0.49, 0.25);
    mount(new THREE.BoxGeometry(0.112, 0.112, 0.07), glint, s * 0.49, 0.49, Math.PI / 4);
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
