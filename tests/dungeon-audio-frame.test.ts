import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { AcousticMap } from "../src/audio/AcousticMap";
import { generateDungeonBuild } from "../src/dungeon/DungeonGenerationEngine";
import { gridToWorld } from "../src/dungeon/gridCollision";
import { biomeCampaignParams } from "../src/systems/BiomeCampaign";
import {
  createEmptyDungeonAudioFrame,
  creatureVoiceForEnemy,
  projectDungeonAudioFrame,
} from "../src/world/DungeonAudioFrame";

describe("DungeonAudioFrame", () => {
  test("measures the room, mirrors the near wall and routes an obscured voice through the door", () => {
    const map = generateDungeonBuild({
      seed: "ECHO-0",
      params: biomeCampaignParams("ancient"),
    }).dungeon;
    const at = (x: number, y: number) => ({ ...gridToWorld(map, { x, y }, 2.4), y: 1.55 });
    const door = { center: at(9, 15.5), acrossX: false, leaf: { openness: 1 } };
    const space = new AcousticMap(map, 2.4, [door], undefined, 0);
    const { field } = space;
    const corridor = at(9, 14);
    field.measure(corridor, "ancient");
    const short = field.decay;
    field.measure(at(18, 10), "ancient");
    const middle = field.decay;
    const wall = at(7, 18);
    field.measure(wall, "ancient");
    expect(short).toBeLessThan(middle);
    expect(middle).toBeLessThan(field.decay);
    expect(field.reflect(wall, wall, { x: 0, z: -1 })).toBeGreaterThan(0);
    expect(field.echoes[0]!.delay).toBeCloseTo(2.4 / 343, 6);
    expect(field.echoes[0]!.pan).toBeCloseTo(-1);

    const listener = at(7, 17);
    const open = space.obstruction(listener, corridor);
    expect(open).toBeGreaterThan(0);
    // The last visible cell is (9, 16), two tiles east and one north.
    expect((space.arrival.x - listener.x) / (listener.z - space.arrival.z)).toBeCloseTo(2);
    door.leaf.openness = 0.5;
    const ajar = space.obstruction(listener, corridor);
    door.leaf.openness = 0;
    expect(ajar).toBeGreaterThan(open);
    expect(space.obstruction(listener, corridor)).toBeGreaterThan(ajar);
  });

  test("maps creature voice 1:1 with kind", () => {
    expect(creatureVoiceForEnemy("spider")).toBe("spider");
  });

  test("projects fires, keys, enemies, and gate into a pooled frame", () => {
    const frame = createEmptyDungeonAudioFrame();
    projectDungeonAudioFrame(frame, {
      fires: [
        {
          root: { position: { x: 1, y: 0, z: 2 } },
          baseY: 0.4,
        },
      ],
      pickups: [
        {
          kind: "key",
          collected: false,
          keyId: "bone",
          object: { position: { x: 3, y: 1, z: 4 } },
        },
        {
          kind: "resolve",
          available: false,
          collected: false,
          object: { position: { x: 9, y: 1, z: 9 } },
        },
      ],
      enemies: [
        {
          kind: "spider",
          instanceIndex: 2,
          scaleX: 1,
          scaleY: 1,
          position: { x: 5, y: 0.3, z: 6 },
        },
        {
          kind: "goblin",
          instanceIndex: 0,
          scaleX: 0,
          scaleY: 0,
          position: { x: 0, y: 0, z: 0 },
        },
      ],
      gate: { position: { x: 7, y: 0, z: 8 } },
      moodId: "ash",
    });
    expect(frame.fires).toHaveLength(1);
    expect(frame.fires[0]!.y).toBeCloseTo(0.4, 5);
    expect(frame.keys).toHaveLength(1);
    expect(frame.keys[0]!.id).toBe("key-bone");
    expect(frame.pickupKinds).toEqual(["key", "resolve"]);
    expect(frame.enemies).toHaveLength(1);
    expect(frame.enemies[0]!.voice).toBe("spider");
    expect(frame.gate?.id).toBe("exit-gate");
    expect(frame.moodId).toBe("ash");

    // An actor that vanishes can surrender its slot to a moving enemy.
    const first = frame.enemies[0];
    projectDungeonAudioFrame(frame, {
      fires: [],
      pickups: [],
      gate: null,
      moodId: "ash",
      enemies: [
        {
          kind: "goblin",
          instanceIndex: 0,
          scaleX: 1,
          scaleY: 1,
          moving: true,
          position: { x: 4, y: 0, z: -2 },
        },
      ],
    });
    expect(frame.enemies[0]).toBe(first);
    expect(first).toMatchObject({ id: "enemy-goblin-0", moving: true, x: 4, z: -2 });
  });

  test("uses resident-root world coordinates for translated fires and keys", () => {
    const residentRoot = new THREE.Group();
    residentRoot.position.y = 8.8;
    const fireRoot = new THREE.Group();
    fireRoot.position.set(1, 1.42, 2);
    const key = new THREE.Group();
    key.position.set(3, 0, 4);
    residentRoot.add(fireRoot, key);
    residentRoot.updateMatrixWorld(true);

    const frame = createEmptyDungeonAudioFrame();
    projectDungeonAudioFrame(frame, {
      fires: [{ root: fireRoot, baseY: 0.4 }],
      pickups: [{ kind: "key", collected: false, keyId: "bone", object: key }],
      enemies: [],
      gate: null,
      moodId: "ash",
    });

    expect(frame.fires[0]!.x).toBeCloseTo(1, 5);
    expect(frame.fires[0]!.y).toBeCloseTo(10.62, 5);
    expect(frame.fires[0]!.z).toBeCloseTo(2, 5);
    expect(frame.keys[0]!.x).toBeCloseTo(3, 5);
    expect(frame.keys[0]!.y).toBeCloseTo(8.8, 5);
    expect(frame.keys[0]!.z).toBeCloseTo(4, 5);
  });
});
