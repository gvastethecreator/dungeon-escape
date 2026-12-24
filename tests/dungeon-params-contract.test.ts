import { describe, expect, test } from "bun:test";
import { executeSim, type FullRunSnapshot } from "../src/domain/runtime";
import { DEFAULT_DUNGEON_PARAMS } from "../src/domain/core";
import type { AuthorityClient } from "../src/authority/client";
import { createDomainBridge } from "../src/domain/bridge";
import { generateDungeon } from "../src/dungeon/generateDungeon";
import { DUNGEON_PRESETS } from "../src/dungeon/presets";

describe("Dungeon parameter contract seams", () => {
  test("every editor preset is accepted by the bridge and generator", () => {
    for (const [id, preset] of Object.entries(DUNGEON_PRESETS)) {
      const bridge = createDomainBridge(`preset-${id}`);
      const result = bridge.setParams(preset);
      expect(result.ok, id).toBe(true);
      expect(bridge.getDungeon()).toMatchObject(preset);

      const hydrated = executeSim(bridge.getRun(), {
        type: "dungeons/hydrate",
        payload: { seed: `hydrated-${id}`, ...preset },
      });
      expect(hydrated.ok, `${id} hydrate`).toBe(true);
      if (hydrated.ok) {
        expect((hydrated.run as FullRunSnapshot).domains.dungeons).toMatchObject(preset);
      }

      const dungeon = generateDungeon(`preset-${id}`, {
        roomTarget: preset.roomTarget,
        extraConnectionRate: preset.loopRate / 100,
        width: preset.mapWidth,
        height: preset.mapHeight,
        minRoomSize: preset.minRoomSize,
        maxRoomSize: preset.maxRoomSize,
        corridorRadius: preset.corridorRadius,
        roomPadding: preset.roomPadding,
      });
      expect(dungeon.options).toMatchObject({
        width: preset.mapWidth,
        height: preset.mapHeight,
        roomTarget: preset.roomTarget,
        minRoomSize: preset.minRoomSize,
        maxRoomSize: preset.maxRoomSize,
        corridorRadius: preset.corridorRadius,
        roomPadding: preset.roomPadding,
        extraConnectionRate: preset.loopRate / 100,
      });
    }
  });

  test("accepts observed build bounds and the prior domain baseline", () => {
    const bridge = createDomainBridge("OBSERVED");
    const params = {
      ...DEFAULT_DUNGEON_PARAMS,
      roomTarget: 80,
      mapWidth: 101,
      mapHeight: 101,
      minRoomSize: 15,
      maxRoomSize: 18,
      corridorRadius: 3,
      profile: "observed",
    };

    expect(bridge.setParams(params).ok).toBe(true);
    expect(bridge.getDungeon()).toMatchObject(params);

    const hydrated = executeSim(bridge.getRun(), {
      type: "dungeons/hydrate",
      payload: { seed: "hydrated-observed", ...params },
    });
    expect(hydrated.ok).toBe(true);
    if (hydrated.ok) {
      expect((hydrated.run as FullRunSnapshot).domains.dungeons).toMatchObject(params);
    }
  });

  test("a rejected parameter patch leaves the host snapshot unchanged", () => {
    const bridge = createDomainBridge("REJECT");
    const before = { ...bridge.getDungeon() };
    const result = bridge.setParams({ corridorRadius: 4 });

    expect(result.ok).toBe(false);
    expect(bridge.getDungeon()).toEqual(before);
  });

  test("captureBuild keeps the full run intact and schedules no push when params fail", () => {
    let pushes = 0;
    const authority = {
      postCommand: async () => {
        pushes += 1;
        throw new Error("invalid capture must not reach authority");
      },
    } as unknown as AuthorityClient;
    const bridge = createDomainBridge({ initialSeed: "PARTIAL", authority });
    const beforeRun = bridge.getRun();
    const beforeDungeon = { ...bridge.getDungeon() };

    const result = bridge.captureBuild({
      seed: "PARTIAL-MUTATION",
      topologySignature: "partial-mutation",
      ...DUNGEON_PRESETS.balanced,
      mapWidth: 2,
    });

    expect(result.ok).toBe(false);
    expect(bridge.getRun()).toBe(beforeRun);
    expect(bridge.getDungeon()).toEqual(beforeDungeon);
    expect(pushes).toBe(0);
  });

  test("captureBuild keeps the full run intact and schedules no push when topology is empty", () => {
    let pushes = 0;
    const authority = {
      postCommand: async () => {
        pushes += 1;
        throw new Error("invalid capture must not reach authority");
      },
    } as unknown as AuthorityClient;
    const bridge = createDomainBridge({ initialSeed: "TOPOLOGY", authority });
    const beforeRun = bridge.getRun();
    const beforeDungeon = { ...bridge.getDungeon() };

    const result = bridge.captureBuild({
      seed: "AFTER",
      topologySignature: "",
      ...DUNGEON_PRESETS.balanced,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("empty topology capture should fail");
    expect(result.error).toMatchObject({
      code: "invalid_payload",
      message: "topologySignature must be non-empty",
    });
    expect(bridge.getRun()).toBe(beforeRun);
    expect(bridge.getDungeon()).toEqual(beforeDungeon);
    expect(pushes).toBe(0);
  });
});
