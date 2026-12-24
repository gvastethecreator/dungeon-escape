import { listBiomeIds } from "../systems/BiomeIdentity";
import { getDungeonMood } from "../systems/DungeonMood";

// Temporary colour bindings for the presentation iframe. The game's mood
// library is the single source for light, fog and material colours.
function lighting(id) {
  const m = getDungeonMood(id);
  return {
    label: m.label,
    accent: "#" + m.lanternColor.toString(16).padStart(6, "0"),
    bg: m.background,
    fog: m.fog,
    fogD: m.fogDensity,
    hemi: [m.hemiSky, m.hemiGround, m.hemiIntensity],
    dir: [m.keyColor, m.keyIntensity],
    floor: m.surfaceTint,
    corridor: m.hemiGround,
    wall: m.surfaceTint,
    cap: m.mistColor,
    pillar: m.dustColor,
    debris: [m.hemiGround, m.dustColor],
    flame: m.lanternColor,
    flameCore: m.keyColor,
    torchLight: [m.lanternColor, 1.8, 5],
    cloth: m.rimColor,
    pools: ["sunken", "molten", "obsidian", "frost", "fungal"].includes(id)
      ? {
          mode: id === "frost" ? 1 : id === "sunken" ? 2 : id === "fungal" ? 3 : 0,
          colA: m.lanternColor,
          colB: m.hemiGround,
          glow: m.hemiIntensity * 0.3,
        }
      : null,
    particles: { kind: 0, color: m.dustFineColor, n: 60 },
    shafts: id === "verdant" || id === "ancient",
    fluorescent: id === "backrooms",
  };
}
export const FORGE_THEME_PROFILES = Object.freeze(
  Object.fromEntries(listBiomeIds().map((id) => [id, lighting(id)])),
);
