import type { BiomeId } from "../systems/BiomeIdentity";
import type { EnemyRosterKind } from "./EnemySpriteAtlas";

// All three layers (art, voice and combat) follow the same home biome.
export const INFERNO_ROSTER = {
  carrion: "molten",
  goblin: "obsidian",
  ghost: "sunken",
  ratling: "verdant",
  husk: "grim",
  imp: "ash",
  "zombie-orc": "iron",
  spider: "frost",
  "bone-slime": "fungal",
  "white-eyed-shadow": "backrooms",
  "carrion-stalker": "ancient",
} as const satisfies Record<EnemyRosterKind, Exclude<BiomeId, "inferno">>;
