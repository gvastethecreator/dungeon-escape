import type { KeyId } from "./copy";

/** Grid cell (x,y) for minimap rendering. */
export interface MinimapCell {
  x: number;
  y: number;
}

/** Enemy marker on the minimap: position + threat tier (0-3). */
export interface MinimapEnemy {
  cell: MinimapCell;
  tier: number;
  height?: number;
}

/** Gate-key quest pickup marker. */
export interface MinimapKey {
  cell: MinimapCell;
  /** When true, the key is already collected; renderer fades it. */
  collected: boolean;
  id: KeyId;
}

/**
 * Read-only snapshot of world entities the minimap should render.
 * Reused by `DungeonWorld.getMinimapFeatures()` until visible world state changes.
 */
export interface MinimapFeatures {
  /** Closed/open doorways — drawn as crossed bars. */
  doors: MinimapCell[];
  /** Wall torches, campfires, braziers — any active fire source. */
  fires: MinimapCell[];
  /** Floor-local traps and damaging surfaces. */
  hazards?: MinimapCell[];
  /** Live enemies (already-collected/defeated ones are filtered upstream). */
  enemies: MinimapEnemy[];
  /** The four gate-key quest objectives. */
  keys: MinimapKey[];
  /** Resolve flasks that have not yet been picked up. */
  pickups: MinimapCell[];
  /** Time-freeze relic that has not yet been picked up. */
  timeFreeze?: MinimapCell;
  /** Luminous ward stone that has not yet been picked up. */
  luminousWard?: MinimapCell;
  /** Annihilation pulse relic that has not yet been picked up. */
  annihilationPulse?: MinimapCell;
  /** Cull brand relic that has not yet been picked up. */
  cullBrand?: MinimapCell;
  /** Pump shotgun that has not yet been picked up. */
  shotgun?: MinimapCell;
  /** Phoenix egg that has not yet been picked up. */
  phoenixEgg?: MinimapCell;
  /** Full-map scroll pickup. */
  map?: MinimapCell;
  /** Speed and trap immunity draught. */
  mobility?: MinimapCell;
  /** Temporary fog-clear clarity phial. */
  clarity?: MinimapCell;
  /** Rare cursed power chests (uncollected). */
  swarmCurse?: MinimapCell;
  slowCurse?: MinimapCell;
  frenzyCurse?: MinimapCell;
  gloomCurse?: MinimapCell;
  mirrorCurse?: MinimapCell;
  spinCurse?: MinimapCell;
  /** Entrance / spawn marker (dungeon.spawn). */
  spawn: MinimapCell;
}
