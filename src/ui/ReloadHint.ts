import { SHOTGUN_SHELLS } from "../game/Shotgun";
import { mapLanguage } from "../systems/BiomeIdentity";
import type { DungeonWorld } from "../world/DungeonWorld";
import { controls } from "./Controls";
import "./ReloadHint.css";

export function createReloadHint(chip: HTMLElement) {
  const hint = document.createElement("span");
  const key = document.createElement("kbd");
  hint.className = "reload-hint";
  hint.hidden = true;
  hint.append(key, mapLanguage === "es" ? "Recargar" : "Reload");
  chip.append(hint);
  let shown = false,
    empty = false,
    left = 0;
  return (delta: number, world: DungeonWorld, playing: boolean) => {
    const canChamberFire = world.fireSpareShells > 0 && world.shotgunFireShells < SHOTGUN_SHELLS;
    if (
      !playing ||
      !world.isShotgunEquipped ||
      world.shotgunLoadRemaining > 0 ||
      (!world.spareShells && !world.fireSpareShells) ||
      (world.shotgunShells >= SHOTGUN_SHELLS && !canChamberFire)
    ) {
      if (!hint.hidden) hint.hidden = true;
      left = 0;
      return;
    }
    if (!shown || (!empty && world.shotgunShells === 0)) {
      shown = true;
      empty = world.shotgunShells === 0;
      left = 4;
    }
    if (!left) return;
    left = Math.max(0, left - delta);
    const label = controls.actionLabel("reload");
    const hide = !left || !label;
    if (hint.hidden !== hide) hint.hidden = hide;
    if (label && key.textContent !== label) key.textContent = label;
  };
}
