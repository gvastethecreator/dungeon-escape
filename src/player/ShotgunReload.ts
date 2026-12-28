import {
  Euler,
  MathUtils,
  Quaternion,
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
import { ITEM_RULES } from "../game/ItemRules";

const ease = MathUtils.smoothstep;

// Feed the shell along -Z. The throat is a real open tube, deep enough
// to conceal the primer as it passes the lip, even from the side.
const feedX = -0.057,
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
  const bed = new BoxGeometry(0.012, 0.054, 0.113).translate(0.021, 0, 0.052);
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
  const wrist = new Quaternion();
  const angle = new Euler();
  round.scale.setScalar(1.06);
  const gate = loadingGate();
  gun.root.add(round, gate);
  const hand = gun.support!;
  let cant = 0;
  return {
    round,
    gate,
    reset() {
      cant = 0;
      gate.visible = round.visible = false;
    },
    // The left wrist leaves the slide, dips below the frame, lifts a fresh
    // round to the open receiver, then drives it home with the thumb.
    pose(dt: number, remaining: number, reduced: boolean, interrupted: boolean) {
      cant = interrupted ? 0 : MathUtils.clamp(cant + dt * (remaining ? 7 : -6), 0, 1);
      const hold = ease(cant, 0, 1);
      gate.visible = round.visible = false;
      if (!hold) return 0;
      const t = remaining ? 1 - remaining / ITEM_RULES.loadSeconds : 1;
      const dip = ease(t, 0, 0.2) - ease(t, 0.21, 0.46);
      const push = ease(t, 0.55, 0.96);
      const weight = reduced ? 0.32 : 1;
      const pull = dip * weight;
      const enter = ease(t, 0.24, 0.46);
      const z = lipZ + 0.041 + 0.07 * (1 - enter) - 0.121 * push;
      const x = feedX - 0.071 * (1 - enter);
      const y = feedY - 0.46 * pull;
      // Thumb stays on the brass head while the paper hull slides under the rim.
      const release = ease(t, 0.96, 1);
      hand.position.set(
        (x + 0.012) * hold,
        (y + 0.038) * hold,
        (z + 0.433 + 0.055 * release) * hold,
      );
      // Counter the receiver roll so the elbow stays below the sight line.
      hand.quaternion.premultiply(
        wrist.setFromEuler(
          angle.set(-0.105 * hold * weight, -0.63 * hold * weight, 0.67 * hold * weight, "ZXY"),
        ),
      );
      gun.bolt.position.z += 0.109 * hold;
      gate.visible = hold > 0.32;
      round.visible = t > 0.2 && t < 0.98;
      round.rotation.set(-Math.PI / 2, 0, 0.23 * (1 - enter), "ZXY");
      round.position.set(x, y, z);
      return hold * weight;
    },
  };
}
