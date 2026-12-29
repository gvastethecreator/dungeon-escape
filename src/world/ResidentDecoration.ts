import * as THREE from "three";
import type { DungeonData, GridCell } from "../dungeon/types";
import { WALL } from "../dungeon/generateDungeon";
import type { DungeonMood } from "../systems/DungeonMood";
import { BIOME_CORRIDOR_HANGER_MAX_TURN } from "./BiomeSpriteDecorKit";
import {
  biomeSpriteDecorAtlasFrame,
  BIOME_SPRITE_DECOR_ATLAS_SIZE,
} from "./BiomeSpriteDecorContract";
import { CARDINAL_NEIGHBORS } from "./ResidentShell";
import { facingRotation } from "./PropPlacement";

/**
 * Aim a corridor ceiling hanger along the open hall axis and clamp yaw so the
 * animated card cannot spin into the flanking walls.
 */
export function corridorHangerFacing(
  dungeon: DungeonData,
  cell: GridCell,
): { baseYaw: number; maxWallTurn: number } | null {
  const open: Array<readonly [number, number]> = [];
  for (const [dx, dy] of CARDINAL_NEIGHBORS) {
    if (dungeon.grid[cell.y + dy]?.[cell.x + dx] !== WALL) open.push([dx, dy]);
  }
  if (open.length === 0) return null;
  const primary = open[0]!;
  const opposite = open.find(([dx, dy]) => dx === -primary[0] && dy === -primary[1]);
  // Straight corridor: face down the hall. Junctions still prefer an open axis.
  const along = opposite ?? primary;
  return {
    baseYaw: facingRotation(along[0], along[1]),
    maxWallTurn: BIOME_CORRIDOR_HANGER_MAX_TURN,
  };
}

/** Remap a plane's local UVs into one slot of the shared v2 biome atlas. */
export function applyBiomeDecorAtlasUv(geometry: THREE.BufferGeometry, slot: number): void {
  const uv = geometry.getAttribute("uv");
  if (!(uv instanceof THREE.BufferAttribute)) return;
  const frame = biomeSpriteDecorAtlasFrame(slot);
  const atlasWidth = BIOME_SPRITE_DECOR_ATLAS_SIZE[0];
  const atlasHeight = BIOME_SPRITE_DECOR_ATLAS_SIZE[1];
  // Inset past bilinear/trilinear tap width inside the 24px cell padding so
  // mip filtering never bleeds into an adjacent atlas slot.
  const inset = 1.5;
  const offsetX = (frame.x + inset) / atlasWidth;
  const offsetY = 1 - (frame.y + frame.h - inset) / atlasHeight;
  const repeatX = (frame.w - inset * 2) / atlasWidth;
  const repeatY = (frame.h - inset * 2) / atlasHeight;
  for (let index = 0; index < uv.count; index += 1) {
    uv.setXY(index, offsetX + uv.getX(index) * repeatX, offsetY + uv.getY(index) * repeatY);
  }
  uv.needsUpdate = true;
}

/** Distinct, restrained hanging motion for every biome without per-frame allocation. */
export function biomeDecorMotion(
  mood: DungeonMood,
  slot: number,
  cell: GridCell,
): { phase: number; speed: number; amplitude: number } {
  let biomeHash = 0;
  for (let index = 0; index < mood.id.length; index += 1) {
    biomeHash = (biomeHash * 31 + mood.id.charCodeAt(index)) >>> 0;
  }
  return {
    phase: (slot * 2.399963 + cell.x * 0.37 + cell.y * 0.61) % (Math.PI * 2),
    speed: 0.42 + (biomeHash % 7) * 0.055,
    amplitude: 0.006 + (biomeHash % 4) * 0.002,
  };
}
