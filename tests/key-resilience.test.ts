import { describe, expect, test } from "bun:test";

import { generateDungeon } from "../src/dungeon/generateDungeon";
import { KEY_ORDER } from "../src/ui/copy";
import { hasValidKeyPlacementContract, selectKeyPlacements } from "../src/world/KeyPlacement";

describe("key placement resilience", () => {
  test("chooses the same four distinct key rooms on repeated placement", () => {
    const dungeon = generateDungeon("STONE-PLACEMENT");
    const first = selectKeyPlacements(dungeon);
    expect(selectKeyPlacements(dungeon)).toEqual(first);
    expect(first.map(({ keyId }) => keyId)).toEqual([...KEY_ORDER]);
    expect(new Set(first.map(({ room }) => room.id)).size).toBe(4);
  });

  test("repairs a map with missing distances and one stale room reference", () => {
    const dungeon = generateDungeon("STONE-REPAIR", { roomTarget: 9 });
    const original = selectKeyPlacements(dungeon);
    const staleRoomId = original[1]!.room.id;

    dungeon.rooms = dungeon.rooms.filter((room) => room.id !== staleRoomId);
    dungeon.distances = new Int32Array(0);

    const repaired = selectKeyPlacements(dungeon);
    expect(repaired.map(({ keyId }) => keyId)).toEqual([...KEY_ORDER]);
    expect(repaired).toHaveLength(4);
    expect(new Set(repaired.map(({ cell }) => `${cell.x},${cell.y}`)).size).toBe(4);
    expect(repaired.some(({ room }) => room.id === staleRoomId)).toBe(false);
    expect(hasValidKeyPlacementContract(dungeon, repaired)).toBe(true);
  });
});
