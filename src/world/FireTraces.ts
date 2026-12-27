import { MathUtils } from "three";
import { gridToWorld } from "../dungeon/gridCollision";
import type { DungeonData } from "../dungeon/types";
import { gateApproach } from "./GatePassage";
import type { RoomMotes } from "./RoomMotes";

// The visible aperture and its contribution to the local light grid share a seat.
export class FireTraces {
  readonly sources: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    power: number;
    radius: number;
    tint: number;
    gain: number;
  }[] = [];

  constructor(dungeon: DungeonData, tile: number) {
    const gate = gridToWorld(dungeon, dungeon.exit, tile);
    const { yaw } = gateApproach(dungeon);
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    // On the two stone feet, outside the walkable opening.
    for (const side of [-1, 1]) {
      this.sources.push({
        x: gate.x + dx * 0.74 + dz * side * 1.49,
        y: 0.24,
        z: gate.z + dz * 0.74 - dx * side * 1.49,
        yaw,
        power: 6,
        radius: 3.6,
        tint: 0xff7530,
        gain: 0,
      });
    }
  }

  light(viewer: { x: number; z: number }, time: number) {
    for (const p of this.sources) {
      const d2 = (p.x - viewer.x) ** 2 + (p.z - viewer.z) ** 2;
      p.gain =
        (1 - MathUtils.smoothstep(d2, 100, 196)) * (0.91 + 0.09 * Math.sin(time * 2.4 + p.x + p.z));
    }
  }

  draw(motes: RoomMotes) {
    for (const p of this.sources) {
      if (!p.gain) continue;
      motes.add("vent", p.x, 0.015, p.z, 0.42, 0.21, p.yaw, 0, 0xff9c54, p.gain);
    }
  }
}
