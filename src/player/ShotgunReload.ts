import { Euler, MathUtils, Quaternion } from "three";
import type { PumpShotgunAssembly } from "../world/ShotgunFactory";
import { cartridge } from "../world/Cartridge";
import { ITEM_RULES } from "../game/ItemRules";

const ease = MathUtils.smoothstep;

export function createReload(gun: PumpShotgunAssembly) {
  const round = cartridge(false);
  const wrist = new Quaternion();
  const angle = new Euler();
  gun.root.add(round);
  const hand = gun.support!;
  let cant = 0;
  return {
    round,
    reset() {
      cant = 0;
      round.visible = false;
    },
    // The left wrist leaves the slide, dips below the frame, lifts a fresh
    // round to the open receiver, then drives it home with the thumb.
    pose(dt: number, remaining: number, reduced: boolean, interrupted: boolean) {
      cant = interrupted ? 0 : MathUtils.clamp(cant + dt * (remaining ? 7 : -6), 0, 1);
      const hold = ease(cant, 0, 1);
      round.visible = false;
      if (!hold) return 0;
      const t = remaining ? 1 - remaining / ITEM_RULES.loadSeconds : 1;
      const dip = ease(t, 0, 0.28) - ease(t, 0.29, 0.7);
      const push = ease(t, 0.68, 0.97) + (1 - ease(t, 0, 0.18));
      const weight = reduced ? 0.32 : 1;
      const pull = dip * weight;
      const x = -0.146 + 0.057 * pull + 0.067 * push;
      const y = -0.063 - 0.51 * pull;
      const z = 0.016 - 0.055 * pull - 0.043 * push;
      hand.position.set((x + 0.013) * hold, (y + 0.09) * hold, (z + 0.37) * hold);
      // Counter the receiver roll so the elbow stays below the sight line.
      hand.quaternion.premultiply(
        wrist.setFromEuler(
          angle.set(-0.105 * hold * weight, -0.63 * hold * weight, 0.67 * hold * weight, "ZXY"),
        ),
      );
      gun.bolt.position.z += 0.072 * hold * (1 - 0.38 * push);
      round.visible = t > 0.28 && t < 0.97;
      round.rotation.set(-1.57, 0.14 * pull, 0.29 * (1 - push), "ZXY");
      round.position.set(
        x - 0.014 + 0.076 * push,
        y + 0.051 + 0.016 * push,
        z + 0.009 - 0.013 * push,
      );
      round.scale.setScalar(1.06 * (1 - ease(t, 0.88, 0.97)));
      return hold * weight;
    },
  };
}
