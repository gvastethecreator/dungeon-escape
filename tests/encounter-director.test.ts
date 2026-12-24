import { describe, expect, test } from "bun:test";

import type { RoomBeat, RoomBeatKind } from "../src/dungeon/types";
import {
  EncounterDirector,
  type EncounterEvent,
  type EncounterInput,
} from "../src/game/EncounterDirector";
import { PACE } from "../src/game/PaceTuning";

const beat = (roomId: number, kind: RoomBeatKind, intensity = 0.5): RoomBeat => ({
  roomId,
  kind,
  intensity,
  depth: roomId,
  onCriticalPath: true,
});

const BEATS = [
  beat(0, "safe", 0),
  beat(1, "skirmish"),
  beat(2, "arena", 1),
  beat(3, "stone"),
  beat(4, "exit"),
];

function drive(director: EncounterDirector, seconds: number, input: Partial<EncounterInput>) {
  const events: EncounterEvent[] = [];
  const delta = 0.1;
  for (let step = 0; step < Math.round(seconds / delta); step += 1) {
    const event = director.tick({
      delta,
      roomId: null,
      insideRoom: true,
      countedAlive: 0,
      hunters: 0,
      fighting: false,
      difficulty: 0.5,
      stonesFound: 0,
      arenasCleared: 0,
      stoneRoomId: null,
      escape: null,
      ...input,
    });
    if (event) events.push(event);
  }
  return events;
}

describe("encounter director", () => {
  test("an arena runs its waves, pays once and then rests", () => {
    const director = new EncounterDirector(BEATS);
    const late = { roomId: 2, stonesFound: 4 };
    expect(drive(director, 0.1, { ...late, insideRoom: false })).toEqual([]);
    expect(drive(director, 0.1, late)).toEqual([{ kind: "arena-start", waves: 3 }]);
    expect(director.spawnOrders[0]).toMatchObject({ placement: "room", roomId: 2, counted: true });
    expect(director.holdsRefill).toBe(true);

    // The next wave waits while the first one is still strong.
    const strong = PACE.arena.maxAliveForWave + 1;
    expect(
      drive(director, PACE.arena.maxWaveSeconds * 2, { ...late, countedAlive: strong }),
    ).toEqual([]);
    expect(drive(director, 0.1, { roomId: 2, countedAlive: 1 })[0]).toMatchObject({ wave: 2 });
    expect(director.spawnOrders[0]!.roles).toContain("ranged");
    const rest = drive(director, 10, { roomId: 2 });
    expect(rest.map((event) => event.kind)).toEqual(["wave", "arena-clear"]);
    expect(drive(director, PACE.restSeconds - 1, { roomId: 2 })).toEqual([]);
    // A cleared arena never pays again.
    const later = drive(director, 60, { roomId: 2 }).map((event) => event.kind);
    expect(later).not.toContain("arena-start");
    // The save restores that into a new director.
    const resumed = new EncounterDirector(BEATS);
    resumed.restoreClearedArenas(director.clearedArenas);
    expect(drive(resumed, 1, late)).toEqual([]);
  });

  test("an early arena teaches with light written waves", () => {
    const director = new EncounterDirector(BEATS);
    const [lesson] = PACE.lessons;
    expect(drive(director, 0.1, { roomId: 2 })).toEqual([
      { kind: "arena-start", waves: lesson.waves.length },
    ]);
    expect(director.spawnOrders[0]).toMatchObject({ roles: lesson.waves[0], tier: lesson.tier });
  });

  test("leaving an arena cancels it without a reward", () => {
    const director = new EncounterDirector(BEATS);
    drive(director, 0.1, { roomId: 2 });
    const events = drive(director, PACE.arena.abandonSeconds + 0.2, { countedAlive: 5 });
    expect(events).toEqual([]);
    expect(director.status.active).toBe(false);
    expect(drive(director, 0.1, { roomId: 2 })[0]!.kind).toBe("arena-start");
  });

  test("a bound stone springs an ambush and refills the way back", () => {
    const director = new EncounterDirector(BEATS);
    drive(director, 0.2, { roomId: 1, fighting: true });
    const event = drive(director, 0.1, { roomId: 3, stonesFound: 1, stoneRoomId: 3 })[0];
    expect(event).toEqual({ kind: "ambush" });
    const rooms = director.spawnOrders.map((order) => [order.roomId, order.counted]);
    expect(rooms).toEqual([
      [1, false],
      [3, true],
    ]);
  });

  test("hunters end a long quiet walk; a safe room and a full pack hold them back", () => {
    const quiet = PACE.lull.seconds + 0.2;
    expect(drive(new EncounterDirector(BEATS), quiet, {})).toEqual([{ kind: "hunters" }]);
    expect(drive(new EncounterDirector(BEATS), quiet, { fighting: true })).toEqual([]);
    expect(drive(new EncounterDirector(BEATS), quiet, { roomId: 0 })).toEqual([]);
    const hunters = PACE.lull.maxHunters;
    expect(drive(new EncounterDirector(BEATS), quiet, { hunters })).toEqual([]);
  });

  test("the escape guards the portal once and sends packs faster near the end", () => {
    const director = new EncounterDirector(BEATS);
    drive(director, 0.1, { escape: 0 });
    expect(director.spawnOrders.map((order) => order.placement)).toEqual(["room", "ahead"]);
    expect(director.spawnOrders[0]!.roomId).toBe(4);
    const early = drive(director, 20, { escape: 0 }).length;
    const late = drive(director, 20, { escape: 1 }).length;
    expect(late).toBeGreaterThan(early);
    expect(drive(director, 20, { escape: 1, hunters: PACE.escape.maxHunters })).toEqual([]);
  });
});
