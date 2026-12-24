import { describe, expect, test } from "bun:test";

import type { DungeonData } from "../src/dungeon/types";
import { CaveIn } from "../src/game/CaveIn";
import { PACE } from "../src/game/PaceTuning";
import { EnemyBolts } from "../src/world/EnemyBolts";
import { EnemyPathField } from "../src/world/EnemyPathField";
import { tickEnemySim, type EnemySimBody, type EnemySimContext } from "../src/world/EnemySim";

const TILE = 2.4;
const DT = 1 / 60;

/** Open hall with a wall at x = 8 that has one gap at y = 7. */
function hall(): DungeonData {
  const size = 9;
  const grid = Array.from({ length: size }, (_, y) =>
    Uint8Array.from({ length: size }, (_, x) =>
      x === 0 || y === 0 || x === size - 1 || y === size - 1 || (x === 4 && y !== 7) ? 0 : 1,
    ),
  );
  return { width: size, height: size, grid } as unknown as DungeonData;
}

const at = (x: number, y: number) => ({ x: (x - 4) * TILE, z: (y - 4) * TILE });

function body(kind: EnemySimBody["kind"], cell: { x: number; z: number }): EnemySimBody {
  return {
    kind,
    position: { x: cell.x, y: 1, z: cell.z },
    hitCooldown: 0,
    attackPulse: 0,
    baseY: 1,
    baseScale: { x: 1, y: 1 },
    phase: 0,
    scaleX: 1,
    scaleY: 1,
    roll: 0,
    phaseEpoch: -1,
    phaseVisibility: 1,
    moving: false,
  };
}

function context(dungeon: DungeonData, player: { x: number; z: number }): EnemySimContext {
  const path = new EnemyPathField(dungeon, TILE, new Uint8Array(81).fill(1));
  path.aimAt(player);
  return {
    delta: DT,
    elapsed: 0,
    player: { x: player.x, y: 1.62, z: player.z },
    dungeon,
    solidColliders: [],
    tileSize: TILE,
    path,
  };
}

function run(enemy: EnemySimBody, ctx: EnemySimContext, seconds: number) {
  let damage = 0;
  let slams = 0;
  for (let time = 0; time < seconds; time += DT) {
    ctx.elapsed += DT;
    const result = tickEnemySim([enemy], ctx);
    damage += result.damage;
    slams += result.wallSlams;
  }
  return { damage, slams };
}

describe("enemy hunting and special attacks", () => {
  test("objects around the player do not hide them from the path field", () => {
    const walkable = new Uint8Array(81).fill(1);
    for (const cell of [1 * 9 + 5, 1 * 9 + 7, 2 * 9 + 6]) walkable[cell] = 0;
    const path = new EnemyPathField(hall(), TILE, walkable);
    path.aimAt(at(6, 1));
    expect(path.stepsAt(6, 3)).toBe(2);
    // With one free side, the way still goes around the objects.
    walkable[1 * 9 + 5] = 1;
    path.aimAt(at(6, 5));
    path.aimAt(at(6, 1));
    expect(path.stepsAt(6, 3)).toBeGreaterThan(2);
  });

  test("an enemy waits out of sight, and a hunting one walks around the wall", () => {
    const dungeon = hall();
    const player = at(6, 1);
    const idle = body("goblin", at(2, 1));
    run(idle, context(dungeon, player), 3);
    expect(idle.position).toMatchObject(at(2, 1));

    const hunter = { ...body("goblin", at(2, 1)), hunting: true, hunter: true };
    run(hunter, context(dungeon, player), 20);
    expect(Math.hypot(hunter.position.x - player.x, hunter.position.z - player.z)).toBeLessThan(2);
  });

  test("an imp warns before it throws", () => {
    const imp = body("imp", at(1, 1));
    const ctx = context(hall(), at(1, 4));
    const throws: number[] = [];
    ctx.onBolt = () => throws.push(ctx.elapsed);
    run(imp, ctx, 2);
    expect(throws).toHaveLength(1);
    expect(throws[0]!).toBeGreaterThanOrEqual(PACE.bolt.windup);
  });

  test("a sidestep makes a charging orc stun itself on the wall", () => {
    const orc = body("zombie-orc", at(1, 5));
    const ctx = context(hall(), at(1, 6.5));
    const windup = run(orc, ctx, PACE.charge.windup);
    ctx.player.x += 2.4;
    const charge = run(orc, ctx, PACE.charge.seconds);
    expect(windup.damage + charge.damage).toBe(0);
    expect(charge.slams).toBe(1);
    expect(orc.special?.phase).toBe("stunned");
  });

  test("a bolt hits a still player, and a strike turns it on its shooter", () => {
    const dungeon = hall();
    const fly = (deflect: boolean) => {
      const bolts = new EnemyBolts();
      const shooter = { position: { x: at(2, 1).x, y: 1.3, z: at(2, 1).z } };
      const player = { x: at(2, 4).x, y: 1.62, z: at(2, 4).z };
      let playerHits = 0;
      let enemyHits = 0;
      bolts.launch(shooter.position, player, 9, "imp");
      for (let time = 0; time < 2; time += DT) {
        if (deflect) bolts.deflect(player, { x: 0, y: 0, z: -1 }, 2.5, 0.5);
        bolts.tick({
          delta: DT,
          dungeon,
          tileSize: TILE,
          collidersNear: () => [],
          player,
          eyeHeight: 1.62,
          shieldRadius: 0,
          targets: [shooter],
          onPlayerHit: () => (playerHits += 1),
          onEnemyHit: () => (enemyHits += 1),
          onBreak: () => {},
        });
      }
      return [playerHits, enemyHits];
    };
    expect(fly(false)).toEqual([1, 0]);
    expect(fly(true)).toEqual([0, 1]);
  });

  test("every rock warns first, and no rock falls before the escape", () => {
    const caveIn = new CaveIn(() => 0.5);
    const frame = { delta: DT, player: { x: 0, z: 0 }, canLand: () => true };
    for (let time = 0; time < 5; time += DT) caveIn.tick({ ...frame, spent: null });
    expect(caveIn.rocks).toHaveLength(0);
    let firstWarning = -1;
    let firstLanding = -1;
    for (let time = 0; firstLanding < 0 && time < 5; time += DT) {
      const landed = caveIn.tick({ ...frame, spent: 0 });
      if (firstWarning < 0 && caveIn.rocks.length > 0) firstWarning = time;
      if (landed.length > 0) firstLanding = time;
    }
    expect(firstLanding - firstWarning).toBeGreaterThan(PACE.caveIn.warnSeconds - DT * 2);
  });
});
