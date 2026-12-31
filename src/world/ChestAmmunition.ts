import { createSeededRandom } from "../core/random";
import type { StaticChestActor, StaticPickupActor } from "./StaticDungeonActorTypes";
import { preparePickupOpacity, setPickupDormant } from "./ItemFactory";

// Keep the regular prize and its timing. The box follows it out of the chest
// with a separate save ID so a full pouch leaves the box behind.
export function stockChests(
  seed: string,
  chests: readonly StaticChestActor[],
  ids: readonly string[],
  model: () => StaticPickupActor["object"],
  register: (box: StaticPickupActor) => void,
) {
  const rng = createSeededRandom(seed + ":ammunition");
  const seats = chests.filter((c) => !c.reward.kind.endsWith("-curse"));
  for (const id of ids) {
    if (!seats.length) break;
    const chest = seats.splice(rng.integer(0, seats.length - 1), 1)[0]!;
    const { floorIndex, collectOriginX: x, collectOriginZ: z, baseY } = chest.reward;
    const object = model();
    // Leave the pickup anchor and reach intact. The open box needs more headroom
    // under the compass than the primary prize while it rises out of the bowl.
    for (const part of object.children) part.position.y -= 0.4;
    object.name = "Shell box in chest";
    object.userData.floorIndex = floorIndex;
    object.userData.catalogKey = id;
    preparePickupOpacity(object);
    object.position.set(x, baseY, z);
    const baseScale = object.scale.clone();
    setPickupDormant(object, true);
    chest.ammunition = {
      floorIndex,
      id,
      object,
      kind: "shell-box",
      baseScale,
      baseY,
      collectOriginX: x,
      collectOriginY: baseY,
      collectOriginZ: z,
      collected: false,
      collectTime: 0,
      revealTime: 0,
      available: false,
      autoCollect: true,
    };
    register(chest.ammunition);
  }
}

export function raiseBox(box: StaticPickupActor, delta: number) {
  if (box.collected || box.available) return;
  if (!box.revealTime) setPickupDormant(box.object, false);
  box.revealTime = Math.min(1, box.revealTime + delta * 4);
  box.object.position.y = box.baseY - 0.52 * (1 - box.revealTime) ** 2;
  box.object.scale.copy(box.baseScale).multiplyScalar(0.2 + 0.8 * box.revealTime);
  box.available = box.revealTime === 1;
}
