import type { DungeonData, GridCell } from "../dungeon/types";
import { floodFill } from "../dungeon/generateDungeon";
import { wallTorchDuration, type RunPowerRuntimeState } from "../game/RunPowerRuntime";
import type { Vector3 } from "three";
import { hasGridLineOfSight } from "./LightOcclusion";
import { WORLD_TILE_SIZE } from "./WorldMetrics";
import type { StaticFireEffect } from "./StaticDungeonScene";
import { INTERACTION_VERTICAL_BAND } from "./InteractionReach";

/** Pass within reach of the grip, about half a metre out from its plate. */
export const WALL_TORCH_INTERACTION_DISTANCE = 1.8;

export function canTakeWallTorch(
  distance: number,
  effect: Pick<StaticFireEffect, "takeable" | "taken">,
  verticalDelta?: number,
): boolean {
  if (!effect.takeable || effect.taken) return false;
  if (!Number.isFinite(distance) || distance > WALL_TORCH_INTERACTION_DISTANCE) return false;
  if (
    verticalDelta !== undefined &&
    Number.isFinite(verticalDelta) &&
    Math.abs(verticalDelta) > INTERACTION_VERTICAL_BAND
  ) {
    return false;
  }
  return true;
}

/** Kill flame, glow, and point light; leave the empty sconce mesh in place. */
export function extinguishTakenWallTorch(effect: StaticFireEffect): void {
  effect.taken = true;
  effect.audio = false;
  effect.runtimeFixture?.setVisible(effect.root.visible, true);
  effect.flame.visible = false;
  for (const detail of effect.flameDetails) detail.visible = false;
  for (const halo of effect.halos) halo.visible = false;
  effect.currentLightFactor = 0;
  effect.baseIntensity = 0;
  if (effect.light) {
    // Keep the light in the graph. Toggling `visible` rebakes every PBR
    // program (light count is compiled into shaders) and freezes the frame.
    effect.light.intensity = 0;
  }
  const glow = effect.root.getObjectByName("Torch wall glow card");
  if (glow) glow.visible = false;
  effect.root.userData.wallTorchTaken = true;
}

// A wall seat is stable across graphics settings and independent of fire batching.
export function torchId(fire: StaticFireEffect) {
  const { x, z } = fire.root.position;
  return "torch:" + Math.round(x * 10) + ":" + Math.round(z * 10);
}

export function takeNearbyTorch(
  powers: RunPowerRuntimeState,
  fires: readonly StaticFireEffect[],
  dungeon: DungeonData,
  player: Vector3,
) {
  const gun = powers.shotgun;
  if (
    !powers.handTorchDuration ||
    powers.handTorchSeconds > powers.handTorchDuration / 4 ||
    gun.load ||
    gun.pumpSeconds
  )
    return;
  let best: StaticFireEffect | undefined;
  let reach = WALL_TORCH_INTERACTION_DISTANCE;
  for (const fire of fires) {
    if (!fire.takeable || fire.taken) continue;
    const { position: p, rotation } = fire.root;
    const dx = player.x - p.x,
      dz = player.z - p.z;
    const distance = Math.hypot(dx, dz);
    if (distance > reach || !canTakeWallTorch(distance, fire, player.y - p.y)) continue;
    // Reject the back of the mount and diagonals around a solid corner.
    if (
      dx * Math.sin(rotation.y) + dz * Math.cos(rotation.y) <= 0 ||
      !hasGridLineOfSight(dungeon, player, p, WORLD_TILE_SIZE)
    )
      continue;
    best = fire;
    reach = distance;
  }
  if (!best) return;
  extinguishTakenWallTorch(best);
  powers.handTorchDuration = wallTorchDuration(powers);
  powers.handTorchSeconds = powers.handTorchDuration;
  return best;
}

type WallSeat = { wall: GridCell; floor: GridCell };

// Prefer reachable walls near the objectives. The remaining seats hold caged lamps.
// The candidate list already excludes blocked cells and is shuffled by floor seed.
export function selectTorchSeats(
  dungeon: DungeonData,
  candidates: WallSeat[],
  keys: readonly { cell: GridCell }[],
  target: number,
  takeable: number,
) {
  const seats: WallSeat[] = [];
  const clear = (wall: GridCell, gap: number) => {
    for (const placed of seats) {
      if (Math.max(Math.abs(placed.wall.x - wall.x), Math.abs(placed.wall.y - wall.y)) < gap)
        return false;
    }
    return true;
  };
  const index = (cell: GridCell) => cell.y * dungeon.width + cell.x;
  const gate = floodFill(dungeon.grid, dungeon.exit).distances;
  const approaches = keys.map(({ cell }) => cell);
  if (takeable < keys.length + 1) {
    // Backrooms has only two key approaches. Space them out along the return route.
    approaches.sort((a, b) => gate[index(b)]! - gate[index(a)]!);
    approaches.splice(1, 1);
  }
  for (const cell of [dungeon.exit, ...approaches]) {
    if (seats.length >= takeable) break;
    const distances = cell === dungeon.exit ? gate : floodFill(dungeon.grid, cell).distances;
    let best = Infinity;
    let seat;
    for (const candidate of candidates) {
      const d = distances[index(candidate.floor)]!;
      if (d >= 0 && d < best && clear(candidate.wall, 5)) {
        best = d;
        seat = candidate;
      }
    }
    if (seat) seats.push(seat);
  }
  for (const candidate of candidates) {
    if (seats.length >= target) break;
    if (clear(candidate.wall, 3)) seats.push(candidate);
  }
  return seats;
}
