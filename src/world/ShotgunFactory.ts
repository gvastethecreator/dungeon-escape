import { preserveItemExposure } from "./PickupMaterial";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tagOwnedMaterialTextures } from "./ThreeResourceDisposer";
import type { DungeonMaterials } from "./MaterialLibrary";
import { plumeMap } from "./ShotgunPlume";
import rustic from "./rustic.json";
import { forgedPiece, forgedMaterial, gauntlet } from "./ShotgunHands";
import { bevelBoxGeometry } from "./ObjectGeometryKit";

export const SHOTGUN_PICKUP_LIGHT_INTENSITY = 2.6;
export const SHOTGUN_PICKUP_GLOW_OPACITY = 0.12;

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
  const root = group("Shotgun");
  const material = forgedMaterial(rustic.texture, held ? "held" : "pickup");
  preserveItemExposure(material);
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
  muzzle.position.set(0, 0.019, -0.706);
  const lowerMuzzle = group("Lower muzzle socket");
  lowerMuzzle.position.set(0, -0.045, -0.706);
  const shellPort = group("Shotgun shell port socket");
  shellPort.position.set(-0.045, 0.004, -0.028);
  const pumpGrip = group("Shotgun pump socket");
  pumpGrip.position.set(0, -0.113, -0.361);
  const grip = group("Shotgun grip socket");
  grip.position.set(0, -0.051, 0.127);
  root.add(stock, barrel, pump, bolt, port, trigger, muzzle, lowerMuzzle, shellPort, grip);
  pump.add(pumpGrip);
  const support = held ? gauntlet("Support hand", 0.33) : undefined;
  if (support) {
    support.scale.set(-0.86, 0.86, 0.86);
    support.rotation.set(-1.07, -0.16, 0.095, "YXZ");
    pumpGrip.add(support);
    const hand = support.clone();
    hand.name = "Trigger hand";
    hand.scale.setScalar(0.84);
    hand.position.set(0, -0.008, -0.018);
    hand.rotation.set(-1.54, 0.09, -0.21, "YXZ");
    grip.add(hand);
  }
  return {
    root,
    material,
    pump,
    slide,
    bolt,
    port,
    trigger,
    muzzle,
    lowerMuzzle,
    shellPort,
    pumpGrip,
    grip,
    support,
    stock,
    barrel,
  };
}

export type PumpShotgunAssembly = ReturnType<typeof createPumpShotgun>;

export function batchPumpShotgunForRuntime({ stock, barrel, support }: PumpShotgunAssembly) {
  if (support) {
    // Keep the original barrel available for the split without a second draw while intact.
    const stockCount = stock.geometry.index!.count;
    const combined = mergeGeometries([stock.geometry, barrel.geometry]);
    stock.geometry.dispose();
    stock.geometry = combined;
    barrel.visible = false;
    return (broken: boolean) => {
      if (broken === barrel.visible) return;
      barrel.visible = broken;
      combined.setDrawRange(0, broken ? stockCount : Infinity);
    };
  }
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
  const haloMap = plumeMap("glow", true);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 0.76),
    new THREE.MeshBasicMaterial({
      map: haloMap,
      color: 0xffc674,
      transparent: true,
      opacity: SHOTGUN_PICKUP_GLOW_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  tagOwnedMaterialTextures(halo.material, [haloMap]);
  halo.name = "Shotgun pickup halo";
  halo.position.set(0, 0.84, -0.23);
  const light = new THREE.PointLight(0xffce8b, SHOTGUN_PICKUP_LIGHT_INTENSITY, 4, 2);
  light.name = "Shotgun pickup light";
  light.position.set(0, 1.1, 0.3);
  const map = plumeMap("glow", true);
  const glow = new THREE.MeshBasicMaterial({
    map,
    color: 0xffba70,
    transparent: true,
    opacity: 0.22,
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
