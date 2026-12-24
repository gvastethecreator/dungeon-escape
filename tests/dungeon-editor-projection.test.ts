import { describe, expect, test } from "bun:test";

import { FLOOR, WALL } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import {
  createDungeonEditorProjection,
  EDITOR_CELL_KIND,
} from "../src/editor/DungeonEditorProjection";

function makeDungeon(): DungeonData {
  const width = 7;
  const height = 5;
  const at = (x: number, y: number) => y * width + x;
  const grid = Array.from({ length: height }, () => new Uint8Array(width).fill(WALL));
  for (let x = 1; x <= 5; x += 1) grid[2]![x] = FLOOR;
  grid[1]![4] = FLOOR;
  const roomIds = new Int16Array(width * height).fill(-1);
  roomIds[at(1, 2)] = 0;
  roomIds[at(2, 2)] = 0;
  roomIds[at(4, 2)] = 1;
  roomIds[at(5, 2)] = 1;
  roomIds[at(4, 1)] = 1;
  const corridors = new Uint8Array(width * height);
  corridors[at(3, 2)] = 1;
  return {
    seed: "CREATION-42",
    seedHash: 42,
    options: {
      width,
      height,
      roomTarget: 2,
      minRoomSize: 1,
      maxRoomSize: 3,
      roomPadding: 1,
      corridorRadius: 0,
      extraConnectionRate: 0,
    },
    grid,
    width,
    height,
    rooms: [
      {
        id: 0,
        x: 1,
        y: 2,
        width: 2,
        height: 1,
        center: { x: 1, y: 2 },
        role: "entrance",
      },
      {
        id: 1,
        x: 4,
        y: 1,
        width: 2,
        height: 2,
        center: { x: 5, y: 2 },
        role: "exit",
      },
    ],
    edges: [{ left: 0, right: 1, distance: 16, kind: "tree" }],
    spawn: { x: 1, y: 2 },
    exit: { x: 5, y: 2 },
    entranceRoomId: 0,
    exitRoomId: 1,
    distances: new Int32Array(width * height),
    beats: [],
    topologySignature: "projection-test",
    stats: {
      roomCount: 2,
      floorCount: 6,
      reachableFloorCount: 6,
      edgeCount: 1,
      loopCount: 0,
      exitDistance: 4,
    },
    topology: {
      roomIds,
      corridors,
      doorways: [
        {
          edgeIndex: 0,
          roomId: 1,
          connectedRoomId: 0,
          cell: { x: 4, y: 2 },
          outside: { x: 3, y: 2 },
          outDx: -1,
          outDy: 0,
        },
      ],
    },
  };
}

describe("Dungeon editor projection", () => {
  test("draws corridors, doors and walls from the generator topology", () => {
    const dungeon = makeDungeon();
    const { cells } = createDungeonEditorProjection(dungeon);
    const at = (x: number, y: number) => y * dungeon.width + x;

    expect(cells[at(1, 2)]).toBe(EDITOR_CELL_KIND.floor);
    expect(cells[at(3, 2)]).toBe(EDITOR_CELL_KIND.corridor);
    expect(cells[at(4, 2)]).toBe(EDITOR_CELL_KIND.door);
    expect(cells[at(1, 1)]).toBe(EDITOR_CELL_KIND.wall);
    expect(cells[at(0, 0)]).toBe(EDITOR_CELL_KIND.empty);
  });
});
