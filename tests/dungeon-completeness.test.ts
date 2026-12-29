import { gridToWorld, moveWithCollision } from "../src/dungeon/gridCollision";
import { createVerticalMotionState, stepVerticalMotion } from "../src/player/VerticalMotion";
import { PACE } from "../src/game/PaceTuning";
import { planSupplies } from "../src/game/ItemRules";
import { createResidentDungeonPlan } from "../src/world/ResidentDungeonPlan";
import { WORLD_TILE_SIZE as tile } from "../src/world/WorldMetrics";
import { blockedAtHole } from "../src/world/LightOcclusion";
import { describe, expect, test } from "bun:test";

import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { floodFill, generateDungeon, isExitReachable } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import {
  hasValidKeyPlacementContract,
  hasValidGatePlacementContract,
  selectKeyPlacements,
} from "../src/world/KeyPlacement";

function checkObjectives(dungeon: DungeonData) {
  expect(isExitReachable(dungeon)).toBe(true);
  expect(dungeon.stats.reachableFloorCount).toBeGreaterThanOrEqual(6);
  expect(hasValidGatePlacementContract(dungeon)).toBe(true);
  const keys = selectKeyPlacements(dungeon);
  expect(hasValidKeyPlacementContract(dungeon, keys)).toBe(true);
  expect(keys).toHaveLength(4);
  return keys;
}

describe("dungeon play completeness", () => {
  test("campaign biomes always produce completable layouts", () => {
    for (const biomeId of listBiomeIds()) {
      const params = biomeCampaignParams(biomeId);
      for (let index = 0; index < 8; index += 1) {
        const dungeon = generateDungeon(`COMPLETE-${biomeId}-${index}`, {
          roomTarget: params.roomTarget,
          extraConnectionRate: params.loopRate / 100,
          width: params.mapWidth,
          height: params.mapHeight,
          minRoomSize: params.minRoomSize,
          maxRoomSize: params.maxRoomSize,
          corridorRadius: params.corridorRadius,
          roomPadding: params.roomPadding,
        });
        checkObjectives(dungeon);
        expect(dungeon.seed).toBe(`COMPLETE-${biomeId}-${index}`);
        const { dungeon: opening } = generateDungeonBuild({ seed: dungeon.seed, params });
        const keys = checkObjectives(opening);
        if (biomeId !== "ancient") {
          // Preserve the choice to cut through the map instead of taking four outer corners.
          const xs = opening.rooms.map((room) => room.center.x);
          const ys = opening.rooms.map((room) => room.center.y);
          const corners = keys.filter(
            ({ cell: { x, y } }) =>
              (x === Math.min(...xs) || x === Math.max(...xs)) &&
              (y === Math.min(...ys) || y === Math.max(...ys)),
          );
          expect(corners.length).toBeLessThan(4);
        }
        expect(opening.rooms.length).toBe(params.roomTarget);
        const { spawn, exit } = opening;
        const dx = Math.abs(exit.x - spawn.x);
        const dy = Math.abs(exit.y - spawn.y);
        expect(dx * dy).toBe(0);
        expect(opening.stats.exitDistance).toBe(dx + dy);
        expect(opening.stats.loopCount).toBeGreaterThan(0);
        const silhouettes = opening.rooms.map(({ x, y, width, height }) =>
          opening.grid
            .slice(y, y + height)
            .map((row) => row.slice(x, x + width).join(""))
            .join("/"),
        );
        const neighbors = opening.rooms.map(() => new Set<number>());
        for (const edge of opening.edges) {
          const a = opening.rooms[edge.left]!;
          const b = opening.rooms[edge.right]!;
          const span = Math.abs(a.center.x - b.center.x) + Math.abs(a.center.y - b.center.y);
          const size = a.center.y === b.center.y ? a.width + b.width : a.height + b.height;
          expect(span - size / 2).toBeGreaterThanOrEqual(3);
          if (biomeId !== "ancient") expect(silhouettes[a.id]).not.toBe(silhouettes[b.id]);
          neighbors[a.id]!.add(b.id);
          neighbors[b.id]!.add(a.id);
        }
        for (const adjacent of neighbors) expect(adjacent.size).toBeGreaterThanOrEqual(2);
      }
    }
  });

  for (const biome of listBiomeIds()) {
    test(`${biome} has one optional cache reachable in both directions across 200 seeds`, () => {
      const params = biomeCampaignParams(biome);
      const heights = new Set<number>();
      const motion = createVerticalMotionState(1.54, 0);
      const config = {
        eyeHeight: 1.54,
        ceilingHeight: 4.4,
        headClearance: 0.18,
        gravity: 17,
        jumpSpeed: 5.8,
        maxAirJumps: 0,
      };
      let apex = 0;
      for (let frame = 0; frame < 24; frame++) {
        stepVerticalMotion(motion, 1 / 30, frame === 0, config);
        apex = Math.max(apex, motion.y - 1.54);
      }
      for (let i = 0; i < 200; i++) {
        const seed = `HOLE-${i}`;
        const { dungeon: d } = generateDungeonBuild({ seed, params });
        const h = d.hiddenRoom!;
        heights.add(h.sill);
        expect(h.sill).toBeLessThanOrEqual(apex);
        const floor = createResidentDungeonPlan([d], seed, { moodId: biome }).floors[0]!;
        const { slots, freePickups } = floor.rewards;
        expect(slots.filter((s) => s.catalogKey.startsWith("reward/v2:cache:"))).toHaveLength(2);
        // Inferno starts with an unlimited reserve. The cache still holds both powers.
        expect(freePickups.filter((s) => s.source === "cache").map((s) => s.kind)).toEqual(
          biome === "inferno" ? [] : ["shell", "shell", "shell"],
        );
        expect(freePickups.filter((s) => s.source === "supply").map((s) => s.kind)).toEqual(
          biome === "inferno" ? [] : planSupplies(seed, biome === "ancient"),
        );
        const contents = [...h.chests, ...h.shells];
        const at = (c: { x: number; y: number }) => c.y * d.width + c.x;
        expect(new Set(contents.map(at)).size).toBe(5);
        const flood = floodFill(d.grid, d.spawn);
        expect(flood.visited).toBe(d.stats.floorCount);
        for (const c of contents) expect(flood.distances[at(c)]).toBeGreaterThan(0);
        const from = gridToWorld(d, h.approach, tile),
          to = gridToWorld(d, h.cells[0]!, tile);
        for (const [a, b] of [
          [from, to],
          [to, from],
        ]) {
          const cross = (feet: number, top: number) => {
            const r = moveWithCollision(
              d,
              a,
              { x: b.x - a.x, z: b.z - a.z },
              tile,
              0.32,
              undefined,
              [],
              { minY: feet, maxY: feet + top },
            );
            return !r.blockedX && !r.blockedZ;
          };
          expect(cross(0, 1.72)).toBe(false);
          expect(cross(h.sill ? apex : 0, 1.72 - PACE.slide.crouch)).toBe(true);
          expect(blockedAtHole(d, { ...a, y: h.sill + 0.6 }, { ...b, y: h.sill + 0.6 }, tile)).toBe(
            false,
          );
          expect(blockedAtHole(d, { ...a, y: h.sill + 1.7 }, { ...b, y: h.sill + 1.7 }, tile)).toBe(
            true,
          );
        }
        // Closing only the throat disconnects exactly the cache. The
        // four keys and gate stay reachable at their original distances.
        const neck = h.cells[0]!;
        d.grid[neck.y]![neck.x] = 0;
        const closed = floodFill(d.grid, d.spawn);
        expect(closed.visited).toBe(flood.visited - h.cells.length);
        for (const c of contents) expect(closed.distances[at(c)]).toBe(-1);
        for (const c of [d.exit, ...floor.objectives.map((o) => o.cell)])
          expect(closed.distances[at(c)]).toBe(flood.distances[at(c)]);
      }
      expect(heights.size).toBe(2);
    });
  }

  test("tight maps keep all objectives reachable", () => {
    for (let index = 0; index < 20; index += 1) {
      const dungeon = generateDungeon(`TIGHT-${index}`, {
        roomTarget: 8,
        minRoomSize: 3,
        maxRoomSize: 5,
        width: 41,
        height: 41,
        roomPadding: 1,
        corridorRadius: 0,
      });
      checkObjectives(dungeon);
    }
  });
});
