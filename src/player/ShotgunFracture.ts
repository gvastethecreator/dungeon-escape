import { Group, MathUtils, Quaternion, Euler } from "three";
import type { PumpShotgunAssembly } from "../world/ShotgunFactory";

const ease = MathUtils.smoothstep;

// The assembled draw stays batched until the tang shears. Each hand travels
// with the half it was holding. Both rotations pivot at the neck of the stock.
export function createShotgunFracture(gun: PumpShotgunAssembly, detach: (on: boolean) => void) {
  const front = new Group();
  const back = new Group();
  front.add(gun.barrel, gun.pump, gun.trigger, gun.port, gun.bolt);
  back.add(gun.stock, gun.grip);
  gun.root.add(front, back);
  const triggerHand = gun.grip.children[0]!;
  const grip = triggerHand.quaternion.clone();
  const wrist = new Quaternion();
  const elbows = new Quaternion();
  const angle = new Euler();
  const pose = { angle, turn: 0 };
  const hands = gun.support!.material;
  gun.material.emissiveMap = gun.material.map;
  hands.emissiveMap = hands.map;
  let active = false;
  return (age: number, reduced: boolean) => {
    if (!active && !age) return;
    active = age > 0;
    detach(active);
    if (!active) {
      for (const half of [front, back]) {
        half.position.set(0, 0, 0);
        half.rotation.set(0, 0, 0);
      }
      triggerHand.quaternion.copy(grip);
      hands.emissive.setScalar(0);
      gun.material.emissive.setScalar(0);
      return;
    }
    const split = ease(age, 0.036, 0.173);
    const drift = ease(age, 0.13, 0.445);
    const fall = Math.max(0, age - 0.14) ** 2;
    const motion = reduced ? 0.46 : 1;
    const flare = reduced ? 0 : ease(age, 0.026, 0.057) * (1 - ease(age, 0.072, 0.18));
    // Light the wood grain and the steel directly from their own atlas.
    gun.material.emissive.setRGB(2.3 + flare * 3.2, 1.54 + flare * 1.35, 0.85 + flare * 0.4);
    hands.emissive.setRGB(0.78 + flare, 0.43 + flare * 0.37, 0.21);
    front.rotation.set(0.25 * split - 1.1 * drift * motion, 0.23 * split, -0.55 * drift * motion);
    back.rotation.set(-0.71 * split + 1.04 * drift * motion, 0.55 * split, 0.34 * split);
    front.position.set(-0.123 * split, 0.065 * split - 7.1 * fall, -0.09 * split);
    back.position.set(0.135 * split, -0.015 * split - 5.4 * fall, 0.025 * split);
    // The forearms still lead to the shoulders when the wood turns broadside.
    const turn = ease(age, 0, 0.105);
    pose.turn = turn;
    wrist.setFromEuler(angle.set(0.13 * turn, 0.89 * turn, -0.09 * turn, "YXZ"));
    const tilt = -0.33 * turn;
    wrist.premultiply(elbows.set(Math.sin(tilt), 0, 0, Math.cos(tilt)));
    triggerHand.quaternion.copy(wrist).multiply(back.quaternion).invert().multiply(grip);
    gun.support!.quaternion.premultiply(wrist.multiply(front.quaternion).invert());
    front.position.y += Math.sin(front.rotation.x) * 0.1;
    back.position.y += Math.sin(back.rotation.x) * 0.1;
    return pose;
  };
}
