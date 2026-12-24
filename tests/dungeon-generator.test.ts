import { expect, test } from "bun:test";
import { generateDungeonFloorSet } from "../src/dungeon/generateDungeonFloors";
import { selectMagicStonePlacements } from "../src/world/MagicStonePlacement";

for (const [index, size] of [41, 73, 127, 89].entries())
  test(`generated floors at ${size} connect every objective, door and aligned flight at a repeatable pace`, () => {
    for (let seed = index; seed < 64; seed += 4) {
      const options = {
        width: size,
        height: size,
        roomTarget: [8, 16, 48, 20][seed % 4]!,
        corridorRadius: seed % 3,
        extraConnectionRate: (seed % 6) / 10,
      };
      const stack = generateDungeonFloorSet(String(seed), options, 4);
      if (seed === 0) {
        expect(stack).toEqual(generateDungeonFloorSet(String(seed), options, 4));
        expect(stack.signature).not.toBe(generateDungeonFloorSet("another", options, 4).signature);
      }
      for (const d of stack.floors) {
        expect(d.rooms).toHaveLength(options.roomTarget);
        expect(d.stats.reachableFloorCount).toBe(d.stats.floorCount);
        expect(d.stats.exitDistance).toBeGreaterThan(0);
        const path = d.beats.filter((b) => b.onCriticalPath).sort((a, b) => a.depth - b.depth);
        expect(path[0]?.kind).toBe("safe");
        expect(path.at(-1)?.kind).toBe("exit");
        expect(
          path.every((beat, i) => {
            if (beat.depth !== i) return false;
            const previous = path[i - 1]?.kind;
            if (beat.kind === "safe" && i > 0)
              return (previous === "arena" || previous === "stone") && beat.intensity <= 0.2;
            return previous !== "arena" || ["stone", "treasure", "exit"].includes(beat.kind);
          }),
        ).toBe(true);
        const degree = new Uint8Array(d.rooms.length);
        for (const e of d.edges) {
          degree[e.left]++;
          degree[e.right]++;
        }
        expect(
          d.beats.every(({ roomId, kind }) =>
            kind === "stone"
              ? degree[roomId] > 1
              : degree[roomId] !== 1 || ["treasure", "exit", "safe"].includes(kind),
          ),
        ).toBe(true);
        expect(d.stats.loopCount).toBeGreaterThan(0);
        if (path.length >= 4)
          expect(path.some((b, i) => i > 1 && b.intensity < path[i - 1]!.intensity)).toBe(true);
        const stones = selectMagicStonePlacements(d);
        expect(new Set(stones.map((p) => p.room.id)).size).toBe(4);
        const reachable = (cell: { x: number; y: number }) =>
          d.distances[cell.y * d.width + cell.x]! > 0;
        expect(
          stones.every(({ room, cell }) => d.beats[room.id]!.kind === "stone" && reachable(cell)),
        ).toBe(true);
        expect(reachable(d.exit)).toBe(true);
        expect(d.topology!.doorways).toHaveLength(d.edges.length * 2);
        expect(
          new Set(d.topology!.doorways.map(({ outside }) => outside.y * d.width + outside.x)).size,
        ).toBe(d.edges.length * 2);
        expect(
          d.topology!.doorways.every((door) => {
            const i = door.cell.y * d.width + door.cell.x;
            return (
              d.topology!.roomIds[i] === door.roomId &&
              d.topology!.corridors[i + door.outDx + door.outDy * d.width] === 1
            );
          }),
        ).toBe(true);
        for (const stair of d.floor!.stairs) {
          const other = stack.floors[stair.targetFloor]!.floor!.stairs.find(
            (s) => s.shaftId === stair.shaftId,
          );
          expect(other?.footprint).toEqual(stair.footprint);
          expect(stair.footprint.every(reachable)).toBe(true);
        }
      }
    }
  });
