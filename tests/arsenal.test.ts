import { describe, expect, test } from "bun:test";
import { FLOOR, WALL, generateDungeon } from "../src/dungeon/generateDungeon";
import { gridToWorld } from "../src/dungeon/gridCollision";
import {
  createArsenal,
  dropEmptyWeapon,
  grantWeapon,
  nextChestWeapon,
  restoreArsenal,
  revokeWeapon,
  snapshotArsenal,
  STRIKES,
  tickArsenal,
  tryAttack,
  tryKick,
} from "../src/game/Arsenal";
import { ENEMY_ARCHETYPES } from "../src/world/EnemyArchetypes";
import { PLAYER_COMBAT_EYE_HEIGHT, tickEnemySim, type EnemySimBody } from "../src/world/EnemySim";

function body(x: number, z: number): EnemySimBody {
  const arch = ENEMY_ARCHETYPES.goblin;
  return {
    kind: "goblin",
    position: { x, y: arch.height / 2, z },
    hitCooldown: 0,
    attackPulse: 0,
    baseY: arch.height / 2,
    baseScale: { x: arch.width, y: arch.height },
    phase: 0,
    scaleX: arch.width,
    scaleY: arch.height,
    roll: 0,
    phaseEpoch: -1,
    phaseVisibility: 1,
    moving: false,
  };
}

describe("Arsenal", () => {
  test("strikes land after their windup and respect the cooldown", () => {
    const arsenal = createArsenal();
    expect(tryAttack(arsenal)).toBe("fists");
    expect(tryAttack(arsenal)).toBeNull();
    expect(tickArsenal(arsenal, STRIKES.fists.windup / 2)).toEqual([]);
    expect(tickArsenal(arsenal, STRIKES.fists.windup)).toEqual(["fists"]);
    // The kick runs beside the held weapon on its own clock.
    expect(tryKick(arsenal)).toBe(true);
    expect(tryKick(arsenal)).toBe(false);
    expect(tickArsenal(arsenal, STRIKES.kick.windup)).toEqual(["kick"]);
    tickArsenal(arsenal, STRIKES.fists.cooldown);
    expect(tryAttack(arsenal)).toBe("fists");
    expect(arsenal.swing?.hand).not.toBe(undefined);
  });

  test("an empty gun falls back to fists, or to the best owned blade", () => {
    const arsenal = createArsenal();
    grantWeapon(arsenal, "hand-cannon");
    arsenal.ammo["hand-cannon"] = 1;
    tickArsenal(arsenal, 1);
    expect(tryAttack(arsenal)).toBe("hand-cannon");
    expect(arsenal.ammo["hand-cannon"]).toBe(0);
    tickArsenal(arsenal, STRIKES["hand-cannon"].cooldown + 0.3);
    dropEmptyWeapon(arsenal);
    expect(arsenal.current).toBe("fists");

    grantWeapon(arsenal, "cleaver");
    grantWeapon(arsenal, "mace");
    grantWeapon(arsenal, "shotgun");
    revokeWeapon(arsenal, "shotgun");
    expect(arsenal.current).toBe("mace");
  });

  test("chests hand out every weapon once, then refill the emptiest gun", () => {
    const arsenal = createArsenal();
    const handed = [];
    for (let chest = 0; chest < 5; chest += 1) {
      const weapon = nextChestWeapon(arsenal);
      handed.push(weapon);
      grantWeapon(arsenal, weapon);
    }
    expect(new Set(handed).size).toBe(5);
    arsenal.ammo.crossbow = 1;
    expect(nextChestWeapon(arsenal)).toBe("crossbow");
  });
});

describe("Arsenal save", () => {
  test("a resume brings back chest weapons, rounds, and the held slot", () => {
    const live = createArsenal();
    grantWeapon(live, "mace");
    grantWeapon(live, "crossbow");
    live.ammo.crossbow = 5;
    grantWeapon(live, "shotgun");
    const saved = snapshotArsenal(live);
    expect(saved.owned).toEqual(["mace", "crossbow"]);

    const restored = createArsenal();
    restoreArsenal(restored, saved, true);
    expect(restored.owned).toEqual(["fists", "mace", "crossbow", "shotgun"]);
    expect(restored.ammo.crossbow).toBe(5);
    expect(restored.current).toBe("shotgun");

    // An empty tube drops the shotgun slot; the held weapon falls back to fists.
    restoreArsenal(restored, saved, false);
    expect(restored.owned).toEqual(["fists", "mace", "crossbow"]);
    expect(restored.current).toBe("fists");
  });

  test("saves written before the arsenal keep fists and an equipped shotgun", () => {
    const restored = createArsenal();
    restoreArsenal(restored, undefined, true);
    expect(restored.owned).toEqual(["fists", "shotgun"]);
    expect(restored.current).toBe("shotgun");
  });
});

describe("Enemy fling", () => {
  test("a hit body tumbles away without striking, then lands", () => {
    const enemy = body(0, 0);
    enemy.health = 1;
    enemy.flingX = 6;
    enemy.airVelocity = 3;
    enemy.air = 0.01;
    enemy.stagger = 0.4;
    const context = {
      delta: 0.05,
      elapsed: 1,
      player: { x: -0.5, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
      dungeon: null,
      solidColliders: [],
      tileSize: 2.4,
    };
    let peak = 0;
    for (let tick = 0; tick < 30; tick += 1) {
      expect(tickEnemySim([enemy], context).damage).toBe(0);
      peak = Math.max(peak, enemy.air ?? 0);
    }
    expect(enemy.position.x).toBeGreaterThan(1);
    expect(peak).toBeGreaterThan(0.15);
    expect(enemy.air).toBe(0);
    expect(enemy.stagger).toBe(0);
  });

  test("a fast fling into a wall slams for extra damage", () => {
    const dungeon = generateDungeon("FLING-SLAM", { roomTarget: 10 });
    const cell = dungeon.spawn;
    dungeon.grid[cell.y]![cell.x + 1] = WALL;
    dungeon.grid[cell.y]![cell.x - 1] = FLOOR;
    const origin = gridToWorld(dungeon, cell, 2.4);
    const enemy = body(origin.x, origin.z);
    enemy.health = 2;
    enemy.flingX = 12;
    enemy.stagger = 0.5;
    const context = {
      delta: 0.05,
      elapsed: 1,
      player: { x: origin.x - 2.4, y: PLAYER_COMBAT_EYE_HEIGHT, z: origin.z },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    };
    let slams = 0;
    for (let tick = 0; tick < 10; tick += 1) slams += tickEnemySim([enemy], context).wallSlams;
    expect(slams).toBe(1);
    expect(enemy.health).toBe(1);
    expect(enemy.position.x).toBeLessThan(origin.x + 1.2);
  });
});
