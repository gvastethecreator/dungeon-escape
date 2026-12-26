import { describe, expect, test } from "bun:test";

import { generateDungeonFloorSet, MAX_DUNGEON_FLOORS } from "../src/dungeon/generateDungeonFloors";

describe("campaign map generation", () => {
  test("builds deterministic sibling floors with independent reachable layouts", () => {
    const first = generateDungeonFloorSet("DEEP-CAMPAIGN", { roomTarget: 12 }, 4);
    const repeat = generateDungeonFloorSet("DEEP-CAMPAIGN", { roomTarget: 12 }, 4);

    expect(first.floors).toHaveLength(4);
    expect(first.signature).toBe(repeat.signature);
    expect(new Set(first.floors.map((floor) => floor.seed)).size).toBe(4);

    first.floors.forEach((floor, index) => {
      expect(floor.floor).toMatchObject({
        index,
        number: index + 1,
        count: 4,
        rootSeed: "DEEP-CAMPAIGN",
      });
      const actualFloorCells = floor.grid.reduce(
        (total, row) => total + row.reduce((count, cell) => count + Number(cell === 1), 0),
        0,
      );
      expect(floor.stats.floorCount).toBe(actualFloorCells);
      expect(floor.stats.reachableFloorCount).toBe(actualFloorCells);
    });
  });

  test("clamps the floor count to the supported campaign range", () => {
    expect(generateDungeonFloorSet("ONE", {}, 0).floors).toHaveLength(1);
    expect(generateDungeonFloorSet("MANY", {}, 99).floors).toHaveLength(MAX_DUNGEON_FLOORS);
    expect(MAX_DUNGEON_FLOORS).toBe(4);
  });
});
