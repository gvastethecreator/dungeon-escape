import { describe, expect, test } from "bun:test";
import { Vector3 } from "three";
import { canOccupy, gridToWorld } from "../src/dungeon/gridCollision";
import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import { listBiomeIds } from "../src/systems/BiomeIdentity";
import { gateApproach, gateMasonry } from "../src/world/GatePassage";
import { KeyRoute, keyField } from "../src/world/KeyRoute";
import { WORLD_TILE_SIZE as tile } from "../src/world/WorldMetrics";

import { FLOOR, generateDungeon } from "../src/dungeon/generateDungeon";
import {
  hasValidKeyPlacementContract,
  hasValidGatePlacementContract,
  keyClearanceCells,
  selectKeyPlacements,
} from "../src/world/KeyPlacement";

describe("key clearance", () => {
  test("flies through connected passages to the front of each campaign gate", () => {
    const route = new KeyRoute();
    const point = new Vector3();
    for (const mood of listBiomeIds()) {
      const params = biomeCampaignParams(mood);
      for (let seed = 0; seed < 8; seed++) {
        const { dungeon } = generateDungeonBuild({ seed: "key-route-" + seed, params });
        const gate = gridToWorld(dungeon, dungeon.exit, tile);
        const { yaw } = gateApproach(dungeon);
        const s = Math.sin(yaw),
          c = Math.cos(yaw);
        const front = new Vector3(gate.x + 1.6 * s, 1.28, gate.z + 1.6 * c);
        const masonry = gateMasonry(gate, yaw);
        const field = keyField(dungeon, tile, masonry, [], front);
        for (const [i, key] of selectKeyPlacements(dungeon).entries()) {
          const p = gridToWorld(dungeon, key.cell, tile);
          const start = new Vector3(p.x + key.offsetX, 1.52, p.z + key.offsetZ);
          const side = i % 2 ? 0.54 : -0.54;
          const lock = new Vector3(
            gate.x + 0.88 * s + c * side,
            i < 2 ? 2.02 : 1.1,
            gate.z + 0.88 * c - s * side,
          );
          expect(route.plan(field, start, front, lock, { x: c, y: 0, z: -s })).toBe(true);
          for (let distance = 0; distance < route.length; distance += 0.09) {
            route.at(distance, point);
            if (
              !canOccupy(dungeon, point, tile, 0.18, undefined, masonry) ||
              point.y < 1 ||
              point.y > 2.1
            )
              throw new Error(`${mood} ${dungeon.seed} ${key.keyId} at ${point.toArray()}`);
          }
          expect(route.at(route.length, point).distanceTo(lock)).toBeLessThan(0.001);
        }
      }
    }
  });
  test("selects four reachable objective cells across room sizes and seeds", () => {
    for (const roomTarget of [2, 4, 8, 16, 24, 32, 48]) {
      for (let index = 0; index < 12; index += 1) {
        const dungeon = generateDungeon(`STONE-CLEAR-${roomTarget}-${index}`, { roomTarget });
        const placements = selectKeyPlacements(dungeon);
        expect(placements).toHaveLength(4);
        expect(hasValidKeyPlacementContract(dungeon, placements)).toBe(true);
        expect(new Set(placements.map(({ cell }) => `${cell.x},${cell.y}`)).size).toBe(4);
        for (const placement of placements) {
          for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
            for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
              expect(dungeon.grid[placement.cell.y + offsetY]?.[placement.cell.x + offsetX]).toBe(
                FLOOR,
              );
            }
          }
        }
        const clearance = keyClearanceCells(dungeon, placements);
        // Prefer 3×3 pads (36 when disjoint); adjacent seats may share clearance cells.
        expect(clearance.length).toBeGreaterThanOrEqual(4);
        for (const placement of placements) {
          expect(
            clearance.some((cell) => cell.x === placement.cell.x && cell.y === placement.cell.y),
          ).toBe(true);
        }
      }
    }
  });

  test("always materializes four keys and a reachable gate on thin corridors", () => {
    // spawn + exit + four free seats is the minimum complete objective budget.
    const width = 20;
    const height = 5;
    const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => 0));
    for (let x = 1; x <= 6; x += 1) grid[2]![x] = 1;
    const spawn = { x: 1, y: 2 };
    const exit = { x: 6, y: 2 };
    const distances = new Int32Array(width * height).fill(-1);
    const queue = [spawn];
    distances[spawn.y * width + spawn.x] = 0;
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const next = { x: current.x + dx, y: current.y + dy };
        if (grid[next.y]?.[next.x] !== 1) continue;
        const index = next.y * width + next.x;
        if (distances[index]! >= 0) continue;
        distances[index] = distances[current.y * width + current.x]! + 1;
        queue.push(next);
      }
    }
    const dungeon = {
      seed: "thin-corridor",
      seedHash: 1,
      width,
      height,
      grid: grid.map((row) => Uint8Array.from(row)),
      rooms: [
        {
          id: 0,
          x: 1,
          y: 2,
          width: 6,
          height: 1,
          center: { x: 3, y: 2 },
          role: "room" as const,
        },
      ],
      edges: [],
      spawn,
      exit,
      entranceRoomId: 0,
      exitRoomId: 0,
      distances,
      beats: [],
      topologySignature: "thin",
      stats: {
        roomCount: 1,
        floorCount: 6,
        reachableFloorCount: 6,
        edgeCount: 0,
        loopCount: 0,
        exitDistance: 5,
      },
    };
    const placements = selectKeyPlacements(dungeon as never);
    expect(placements).toHaveLength(4);
    expect(hasValidKeyPlacementContract(dungeon as never, placements)).toBe(true);
    expect(hasValidGatePlacementContract(dungeon as never)).toBe(true);
  });
});
