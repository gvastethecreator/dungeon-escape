import {
  MathUtils,
  CylinderGeometry,
  RingGeometry,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  DoubleSide,
} from "three";
import type { PumpShotgunAssembly } from "../world/ShotgunFactory";
import { cartridge } from "../world/Cartridge";
import { preserveItemExposure } from "../world/PickupMaterial";
import { softenCloseLight } from "../world/CloseLight";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createReloadHand } from "./ReloadHand";
import { ITEM_RULES } from "../game/ItemRules";

const ease = MathUtils.smoothstep;

// Feed the shell along -Z. The throat is a real open tube, deep enough
// to conceal the primer as it passes the lip, even from the side.
const feedX = -0.068,
  feedY = 0.004,
  lipZ = -0.076;
function loadingGate() {
  const gate = new Group();
  const lining = new MeshStandardMaterial({ color: 0x100d0c, roughness: 0.98, side: DoubleSide });
  const band = new MeshStandardMaterial({
    color: 0x946638,
    metalness: 0.58,
    roughness: 0.57,
    emissive: 0x643617,
  });
  for (const material of [lining, band]) {
    preserveItemExposure(material);
    softenCloseLight(material);
  }
  const throat = new CylinderGeometry(0.022, 0.022, 0.13, 16, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, -0.065);
  const bed = new BoxGeometry(0.012, 0.054, 0.113).translate(0.028, 0, 0.052);
  const collar = new CylinderGeometry(0.028, 0.028, 0.019, 16, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, -0.0095);
  const lip = new RingGeometry(0.022, 0.028, 16);
  gate.position.set(feedX, feedY, lipZ);
  gate.add(
    new Mesh(mergeGeometries([bed, throat]), lining),
    new Mesh(mergeGeometries([collar, lip]), band),
  );
  gate.visible = false;
  return gate;
}

export function createReload(gun: PumpShotgunAssembly) {
  const round = cartridge(false);
  const fireRound = cartridge(false, "fire");
  const hand = gun.support!;
  const glove = createReloadHand(hand);
  round.scale.setScalar(1.06);
  fireRound.scale.setScalar(1.06);
  const gate = loadingGate();
  gun.root.add(round, fireRound, gate, glove);
  let cant = 0;
  let feeding = false;
  return {
    round,
    fireRound,
    gate,
    glove,
    reset() {
      cant = 0;
      feeding = false;
      hand.visible = true;
      glove.visible = gate.visible = round.visible = fireRound.visible = false;
    },
    pose(dt: number, remaining: number, reduced: boolean, interrupted: boolean, fire = false) {
      cant = interrupted ? 0 : MathUtils.clamp(cant + dt * (remaining ? 7 : -4.8), 0, 1);
      const hold = ease(cant, 0, 1);
      gate.visible = round.visible = fireRound.visible = glove.visible = false;
      hand.visible = true;
      if (!hold) {
        feeding = false;
        return 0;
      }
      const t = remaining ? 1 - remaining / ITEM_RULES.loadSeconds : 1;
      const weight = reduced ? 0.32 : 1;
      gun.bolt.position.z += 0.109 * hold;
      gate.visible = true;
      gate.position.x = feedX * hold;

      // Change grips below the frame. The same loaded glove carries every
      // subsequent round until it has released the last one.
      const pickup = 0.19;
      if (remaining && t >= pickup) feeding = true;
      if (!remaining && cant <= 0.55) feeding = false;
      hand.visible = !feeding;
      glove.visible = feeding;
      if (!feeding) {
        const pull = remaining ? ease(t, 0, pickup) : ease(cant, 0, 0.55);
        hand.position.set(-0.15 * pull, -0.56 * pull, 0.32 * pull);
      } else {
        const collecting = t < pickup;
        const dip = !remaining
          ? 1 - ease(cant, 0.55, 1)
          : collecting
            ? ease(t, 0, pickup)
            : (1 - ease(t, pickup, 0.54)) ** 1.6;
        const push = collecting ? 1 : ease(t, 0.54, 0.91);
        const clear = ease(dip, 0, 0.45);
        const lift = ease(dip, 0.05, 1);
        const tilt = 0.32 * clear * weight;
        const x = feedX - 0.076 * clear - 0.09 * lift;
        const y = feedY - 0.49 * dip;
        const z = lipZ + 0.041 + 0.059 * clear + 0.094 * lift;
        // The thumb extends 53 mm past the retreating fingers. The spring
        // takes the last few millimetres once the rim has cleared the lip.
        glove.position.set(x, y, z - 0.039 * push);
        glove.rotation.x = tilt;
        glove.morphTargetInfluences![0] = push * (1 - clear);
        const activeRound = fire ? fireRound : round;
        activeRound.visible = !collecting && t < 0.97;
        activeRound.rotation.x = -Math.PI / 2 + tilt;
        activeRound.position.set(x, y, z - 0.092 * push - 0.024 * ease(t, 0.91, 0.97));
      }
      const pressure = ease(t, 0.67, 0.89) - ease(t, 0.89, 1);
      return hold * weight * (1 - 0.055 * pressure * weight);
    },
  };
}
