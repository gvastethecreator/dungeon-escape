import {
  createVerticalMotionState,
  stepVerticalMotion,
  FOOT_CLEARANCE,
} from "../src/player/VerticalMotion";
import { DEFAULT_WALL_JUMP_CONFIG } from "../src/player/WallJump";
import { EnemyPathField } from "../src/world/EnemyPathField";
import { ENEMY_ROSTER } from "../src/world/EnemySpriteAtlas";
import { ENEMY_VISUAL_METRICS } from "../src/world/EnemyVisualSizes.generated";
import { enemyGroundY, enemyCeilingY } from "../src/world/EnemyArchetypes";
import { describe, expect, test } from "bun:test";
import { FLOOR, WALL, generateDungeon } from "../src/dungeon/generateDungeon";
import { canOccupy, gridToWorld } from "../src/dungeon/gridCollision";
import {
  enemyContactVerticalRange,
  enemyPhaseVisibility,
  enemyStrikesPlayerVertically,
  impFlightOffset,
  Neighbours,
  PLAYER_COMBAT_EYE_HEIGHT,
  playerHurtVerticalRange,
  spiderPounceHeight,
  tickEnemySim,
  type EnemySimBody,
} from "../src/world/EnemySim";
import {
  ENEMY_ARCHETYPES,
  enemyFootRadius,
  getEnemySpriteRenderMetrics,
  getEnemyVisualBodySize,
} from "../src/world/EnemyArchetypes";
import {
  HAND_TORCH_REPEL_RADIUS,
  HAND_TORCH_SLOW_MULTIPLIER,
  HAND_TORCH_SLOW_RADIUS,
} from "../src/game/HandTorch";

function body(kind: EnemySimBody["kind"], x: number, z: number): EnemySimBody {
  const arch = ENEMY_ARCHETYPES[kind];
  return {
    kind,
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

function openLane(dungeon: ReturnType<typeof generateDungeon>, cells = 5) {
  const cell = dungeon.spawn;
  const direction = cell.x + cells + 1 < dungeon.width ? 1 : -1;
  for (let step = 0; step <= cells + 1; step += 1) {
    dungeon.grid[cell.y]![cell.x + step * direction] = FLOOR;
  }
  return { origin: gridToWorld(dungeon, cell, 2.4), direction };
}

describe("EnemySim", () => {
  test("winds up before contact damage and cannot hit again during recovery", () => {
    const dungeon = generateDungeon("SIM-HIT", { roomTarget: 10 });
    const enemy = body("zombie-orc", 0, 0);
    const player = { x: 0.4, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0.2 };
    const context = {
      delta: 0.016,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    };
    const first = tickEnemySim([enemy], context);
    expect(first.damage).toBe(0);
    expect(first.knockHits).toBe(0);
    expect(enemy.attackPulse).toBe(1);
    expect(enemy.hitCooldown).toBeGreaterThan(0);
    expect(tickEnemySim([enemy], { ...context, delta: 0.1 }).damage).toBe(0);
    const strike = tickEnemySim([enemy], { ...context, delta: 0.1 });
    expect(strike.damage).toBeGreaterThan(0);
    expect(strike.knockHits).toBe(1);
    expect(strike.attacker).toBe(enemy);
    expect(enemy.attackPulse).toBeCloseTo(0.5);
    expect(tickEnemySim([enemy], { ...context, delta: 0.2 }).damage).toBe(0);
    expect(enemy.attackPulse).toBe(0);
  });

  test("large opening ticks still expose the windup before any strike", () => {
    const enemy = body("zombie-orc", 0, 0);
    const context = {
      delta: 1,
      elapsed: 1,
      player: { x: 0.2, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
      dungeon: null,
      solidColliders: [],
      tileSize: 2.4,
    };
    expect(tickEnemySim([enemy], context).damage).toBe(0);
    expect(enemy.attackPulse).toBe(1);
    expect(tickEnemySim([enemy], context).knockHits).toBe(1);
    expect(enemy.attackPulse).toBe(0);
  });

  test("stepping away or jumping during the windup makes the strike miss", () => {
    const context = {
      delta: 0.016,
      elapsed: 1,
      player: { x: 0.2, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
      dungeon: null,
      solidColliders: [],
      tileSize: 2.4,
    };
    const stepping = body("zombie-orc", 0, 0);
    const jumping = body("spider", 0, 0);
    tickEnemySim([stepping, jumping], context);
    expect(stepping.attackPulse).toBe(1);
    expect(jumping.attackPulse).toBe(1);
    const step = tickEnemySim([stepping], {
      ...context,
      delta: 0.2,
      player: { ...context.player, x: 3 },
    });
    const jump = tickEnemySim([jumping], {
      ...context,
      delta: 0.2,
      player: { ...context.player, y: PLAYER_COMBAT_EYE_HEIGHT + 0.9 },
    });
    expect(step.damage).toBe(0);
    expect(step.knockHits).toBe(0);
    expect(jump.damage).toBe(0);
    expect(jump.knockHits).toBe(0);
    expect(jump.nearMiss).toBe(jumping);
    expect(step.nearMiss).toBeUndefined();
    // Returning during recovery cannot revive a missed strike.
    expect(tickEnemySim([stepping, jumping], { ...context, delta: 0.1 }).damage).toBe(0);
  });

  test("rechecks solid walls at the strike and holds position during the attack", () => {
    const dungeon = generateDungeon("SIM-STRIKE-LOS", { roomTarget: 10 });
    const cell = dungeon.spawn;
    dungeon.grid[cell.y]![cell.x + 1] = FLOOR;
    dungeon.grid[cell.y]![cell.x + 2] = FLOOR;
    const origin = gridToWorld(dungeon, cell, 2.4);
    const target = gridToWorld(dungeon, { x: cell.x + 2, y: cell.y }, 2.4);
    const enemy = body("zombie-orc", origin.x, origin.z);
    const context = {
      delta: 0,
      elapsed: 1,
      player: { ...target, y: PLAYER_COMBAT_EYE_HEIGHT },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      archetypes: { "zombie-orc": { ...ENEMY_ARCHETYPES["zombie-orc"], attackRange: 6 } },
    };
    tickEnemySim([enemy], context);
    expect(enemy.attackPulse).toBe(1);
    dungeon.grid[cell.y]![cell.x + 1] = WALL;
    expect(tickEnemySim([enemy], { ...context, delta: 0.2 }).damage).toBe(0);
    expect(enemy.position.x).toBe(origin.x);
    expect(enemy.position.z).toBe(origin.z);
    expect(enemy.moving).toBe(false);
    dungeon.grid[cell.y]![cell.x + 1] = FLOOR;
    expect(tickEnemySim([enemy], { ...context, delta: 0.1 }).damage).toBe(0);
  });

  test("a mixed pair rounds a pillar in a doorway without clipping or stalling", () => {
    const dungeon = generateDungeon("SIM-BLOCKED-LANE", { roomTarget: 10 });
    const { origin, direction } = openLane(dungeon, 4);
    const x = origin.x + direction * 4.8;
    // The shorter side leaves 50 cm, too little for the orc.
    const pillar = { minX: x - 0.45, maxX: x + 0.45, minZ: origin.z - 0.28, maxZ: origin.z + 0.7 };
    for (const side of [-1, 1]) {
      dungeon.grid[dungeon.spawn.y + side]![dungeon.spawn.x + 2 * direction] = WALL;
    }
    const enemies = [
      body("ratling", origin.x + direction, origin.z),
      body("zombie-orc", origin.x, origin.z),
    ];
    const player = { ...origin, x: origin.x + direction * 9.6, y: PLAYER_COMBAT_EYE_HEIGHT };
    const path = new EnemyPathField(dungeon, 2.4, [pillar]);
    const context = {
      dungeon,
      player,
      path,
      solidColliders: [pillar],
      tileSize: 2.4,
      elapsed: 0,
      delta: 1 / 30,
    };
    const arrived = new Set<EnemySimBody>();
    for (let frame = 0; frame < 600 && arrived.size < enemies.length; frame++) {
      context.elapsed += context.delta;
      tickEnemySim(enemies, context);
      for (const enemy of enemies) {
        expect(
          canOccupy(
            dungeon,
            enemy.position,
            2.4,
            enemyFootRadius(enemy.kind),
            undefined,
            context.solidColliders,
          ),
        ).toBe(true);
        if (enemy.attackPulse) arrived.add(enemy);
      }
      const a = enemies[0]!.position,
        b = enemies[1]!.position;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(
        enemyFootRadius("ratling") + enemyFootRadius("zombie-orc") - 1e-6,
      );
    }
    expect(arrived.size).toBe(2);
  });

  test("contact cadence remains bounded by cooldown at different fixed steps", () => {
    const totals = [1 / 120, 1 / 30].map((delta) => {
      const enemy = body("zombie-orc", 0, 0);
      let hits = 0;
      for (let elapsed = 0; elapsed < 12; elapsed += delta) {
        hits += tickEnemySim([enemy], {
          delta,
          elapsed,
          player: { x: 0.2, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
          dungeon: null,
          solidColliders: [],
          tileSize: 2.4,
          archetypes: { "zombie-orc": { ...ENEMY_ARCHETYPES["zombie-orc"], attackCooldown: 1.2 } },
        }).knockHits;
      }
      return hits;
    });
    expect(totals).toEqual([10, 10]);
  });

  test("standing player still takes contact damage from low-profile enemies", () => {
    const dungeon = generateDungeon("SIM-HIT-GROUND", { roomTarget: 10 });
    const spider = body("spider", 0.2, 0);
    const context = {
      delta: 0.016,
      elapsed: 1,
      player: { x: 0, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    };
    tickEnemySim([spider], context);
    const result = tickEnemySim([spider], { ...context, delta: 0.2 });
    expect(result.damage).toBeGreaterThan(0);
    expect(result.attacker).toBe(spider);
  });

  test("jumping clears low-profile contact while tall enemies still hit", () => {
    const dungeon = generateDungeon("SIM-HIT-VAULT", { roomTarget: 10 });
    // Double-jump clearance over the tallest of these three bodies.
    const jumpHeight = 1.3;
    const playerY = PLAYER_COMBAT_EYE_HEIGHT + jumpHeight;
    const spider = body("spider", 0.15, 0);
    const carrion = body("carrion", 0.15, 0);
    const ratling = body("ratling", 0.15, 0);
    const orc = body("zombie-orc", 0.15, 0);

    const vaulted = tickEnemySim([spider, carrion, ratling], {
      delta: 0.016,
      elapsed: 1,
      player: { x: 0, y: playerY, z: 0 },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    });
    expect(vaulted.damage).toBe(0);
    expect(vaulted.knockHits).toBe(0);
    expect(spider.hitCooldown).toBe(0);
    expect(carrion.hitCooldown).toBe(0);
    expect(ratling.hitCooldown).toBe(0);

    const tallContext = {
      delta: 0.016,
      elapsed: 1,
      player: { x: 0, y: playerY, z: 0 },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    };
    tickEnemySim([orc], tallContext);
    const tallHit = tickEnemySim([orc], { ...tallContext, delta: 0.2 });
    expect(tallHit.damage).toBeGreaterThan(0);
    expect(tallHit.attacker).toBe(orc);
  });

  test("animated contact follows the visible top, including upward attacks and ceiling flight", () => {
    const spider = body("spider", 0, 0);
    const feet = enemyContactVerticalRange(spider).maxY;
    const playerY = PLAYER_COMBAT_EYE_HEIGHT + feet;
    expect(playerHurtVerticalRange(playerY).minY).toBeCloseTo(feet);
    expect(enemyStrikesPlayerVertically(playerY, spider)).toBe(false);
    spider.position.y += 0.1;
    expect(enemyStrikesPlayerVertically(playerY, spider)).toBe(true);
    const imp = body("imp", 0, 0);
    imp.position.y = 3.4;
    expect(enemyStrikesPlayerVertically(PLAYER_COMBAT_EYE_HEIGHT, imp)).toBe(false);
    imp.position.y += impFlightOffset(0.8, 0, 0);
    expect(enemyStrikesPlayerVertically(PLAYER_COMBAT_EYE_HEIGHT, imp)).toBe(true);
  });

  test("vault or stop at every biome silhouette, alone and in pairs, from each side", () => {
    const grid = new Neighbours();
    const eyeHeight = PLAYER_COMBAT_EYE_HEIGHT - FOOT_CLEARANCE;
    const config = {
      eyeHeight,
      gravity: 17,
      jumpSpeed: 5.8,
      ceilingHeight: 4.4,
      headClearance: 0.18,
      maxAirJumps: 1,
    };
    for (const fps of [30, 60, 144]) {
      const dt = 1 / fps;
      for (const jump of ["single", "double", "wall"]) {
        const state = createVerticalMotionState(eyeHeight);
        let apex = 0;
        for (let i = 0; i < fps; i++) {
          const boost = i === Math.round(fps * 0.33);
          if (boost && jump === "wall") state.velocity = DEFAULT_WALL_JUMP_CONFIG.upSpeed;
          stepVerticalMotion(state, dt, i === 0 || (boost && jump === "double"), config);
          apex = Math.max(apex, state.y);
        }
        for (const mood of Object.keys(ENEMY_VISUAL_METRICS))
          for (const kind of ENEMY_ROSTER) {
            const sprite = getEnemySpriteRenderMetrics(kind, mood);
            const y =
              kind === "imp" ? enemyCeilingY(kind, 4.4, 0.38, mood) : enemyGroundY(kind, mood);
            const top = y + sprite.planeHeight * (0.5 - sprite.topPaddingRatio);
            const bottom = y - sprite.planeHeight * (0.5 - sprite.bottomPaddingRatio);
            expect(top - bottom).toBeCloseTo(ENEMY_ARCHETYPES[kind].height, 5);
            const clear = apex - eyeHeight >= top - 0.05 || apex + 0.18 <= bottom;
            for (const [x, z] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const)
              for (const group of [false, true]) {
                const bodies = (group ? [-0.25, 0.25] : [0]).map((offset) => {
                  const b = body(kind, -z * offset, x * offset);
                  b.position.y = b.baseY = y;
                  b.scaleY = sprite.planeHeight;
                  b.topPaddingRatio = sprite.topPaddingRatio;
                  b.bottomPaddingRatio = sprite.bottomPaddingRatio;
                  return b;
                });
                grid.build(bodies);
                const p = { x: -x, y: apex, z: -z };
                const end = { x: x * 0.25, z: z * 0.25 };
                grid.constrain(p, end, false, dt, eyeHeight);
                expect(end.x * x + end.z * z > 0).toBe(clear);
                if (!clear) continue;
                for (const b of bodies)
                  expect(enemyStrikesPlayerVertically(apex, b, eyeHeight)).toBe(false);
                for (const push of ["dash", "slide"] as const) {
                  const start = { ...end, y: apex };
                  end.x += x * 0.1;
                  end.z += z * 0.1;
                  grid.constrain(start, end, push, dt, eyeHeight);
                  for (const b of bodies) expect(b.stagger).toBeUndefined();
                }
                if (kind === "imp") continue;
                for (let frame = 0; frame < fps; frame++) {
                  const start = { ...end, y: eyeHeight };
                  if (!grid.constrain(start, end, false, dt, eyeHeight)) break;
                }
                expect(
                  bodies.every(
                    (b) =>
                      b.pushSource === "run" ||
                      Math.hypot(b.position.x - end.x, b.position.z - end.z) >= 0.96,
                  ),
                ).toBe(true);
              }
          }
      }
    }
  });

  test("slide push throws an enemy without damage or contact while it flies", () => {
    const dungeon = generateDungeon("SIM-PUSH", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const direction = lane.direction;
    const player = { x: lane.origin.x, y: PLAYER_COMBAT_EYE_HEIGHT, z: lane.origin.z };
    for (const kind of ["ratling", "goblin", "zombie-orc"] as const) {
      const target = body(kind, lane.origin.x + 0.4 * direction, lane.origin.z);
      const nearby = new Neighbours();
      nearby.build([target]);
      const end = { x: player.x + direction, z: player.z };
      nearby.constrain(player, end, "run", 1 / 60);
      expect(!!target.flingX).toBe(kind === "ratling");
      if (kind !== "ratling") {
        expect(end.x).toBeCloseTo(player.x);
        end.x += direction;
        nearby.constrain(player, end, "slide", 1 / 60);
        expect(!!target.flingX).toBe(kind === "goblin");
        expect(target.stagger).toBeGreaterThan(0);
      }
    }
    const enemy = body("carrion-stalker", lane.origin.x + 0.4 * direction, lane.origin.z);
    enemy.attackPulse = 0.6;
    const grid = new Neighbours();
    grid.build([enemy]);
    grid.constrain(player, { x: player.x + 1.2 * direction, z: player.z }, "slide", 1 / 60);

    expect(enemy.stagger).toBeGreaterThan(0);
    expect((enemy.flingX ?? 0) * direction).toBeGreaterThan(0);
    expect(enemy.attackPulse).toBe(0);

    const result = tickEnemySim(
      [enemy],
      {
        delta: 0.04,
        elapsed: 1,
        player,
        dungeon,
        solidColliders: [],
        tileSize: 2.4,
      },
      grid,
    );
    expect(result.damage).toBe(0);
    expect(result.knockHits).toBe(0);
    expect((enemy.position.x - player.x) * direction).toBeLessThan(
      ENEMY_ARCHETYPES["carrion-stalker"].attackRange,
    );
    expect(enemy.hitCooldown).toBeGreaterThan(0);
  });

  test("a pushed enemy passes the push to the next enemy without damage", () => {
    const dungeon = generateDungeon("SIM-PUSH-CHAIN", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const direction = lane.direction;
    const player = { x: lane.origin.x, y: PLAYER_COMBAT_EYE_HEIGHT, z: lane.origin.z };
    const first = body("carrion-stalker", lane.origin.x + 0.4 * direction, lane.origin.z);
    const second = body("goblin", lane.origin.x + 1.25 * direction, lane.origin.z);
    const grid = new Neighbours();
    grid.build([first, second]);
    grid.constrain(player, { x: player.x + 1.2 * direction, z: player.z }, "slide", 1 / 60);

    const result = tickEnemySim(
      [first, second],
      {
        delta: 0.04,
        elapsed: 1,
        player,
        dungeon,
        solidColliders: [],
        tileSize: 2.4,
      },
      grid,
    );

    expect(result.damage).toBe(0);
    expect(second.stagger).toBeGreaterThan(0);
    expect(Math.abs(first.position.z - lane.origin.z)).toBeGreaterThan(0.05);
    expect((second.flingX ?? 0) * direction).toBeGreaterThan(0);
    expect(second.hitCooldown).toBeGreaterThan(0);
  });

  test("walking in sandals moves a medium body but cannot shove it through a neighbour or pin it", () => {
    const grid = new Neighbours();
    const player = { x: 0, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 };
    const victim = body("goblin", 0.98, 0);
    const guard = body("zombie-orc", 1.57, 0.44);
    guard.stagger = 1;
    const actors = [victim, guard];
    grid.build(actors);
    const walk = () => grid.constrain(player, { x: 0.25, z: 0 }, false, 0.05, player.y, true);
    walk();
    expect(victim.stagger).toBeGreaterThan(0);
    for (let i = 1; i <= 8; i++) {
      tickEnemySim(
        actors,
        {
          delta: 0.05,
          elapsed: i * 0.05,
          player,
          dungeon: null,
          solidColliders: [],
          tileSize: 2.4,
        },
        grid,
      );
      expect(
        Math.hypot(guard.position.x - victim.position.x, guard.position.z - victim.position.z),
      ).toBeGreaterThanOrEqual(enemyFootRadius(victim.kind) + enemyFootRadius(guard.kind) - 1e-6);
    }
    expect(victim.position.z).toBeGreaterThan(0);
    walk();
    expect(victim.stagger).toBe(0);
  });

  test("walls stop a pushed enemy without embedding it", () => {
    const dungeon = generateDungeon("SIM-PUSH-WALL", { roomTarget: 10 });
    const lane = openLane(dungeon, 6);
    const direction = lane.direction;
    const wallCell = {
      x: dungeon.spawn.x + 4 * direction,
      y: dungeon.spawn.y,
    };
    dungeon.grid[wallCell.y]![wallCell.x] = WALL;
    const wall = gridToWorld(dungeon, wallCell, 2.4);
    const enemy = body("carrion-stalker", wall.x - 2.55 * direction, lane.origin.z);
    const player = {
      x: enemy.position.x - 0.4 * direction,
      y: PLAYER_COMBAT_EYE_HEIGHT,
      z: lane.origin.z,
    };
    const grid = new Neighbours();
    grid.build([enemy]);
    grid.constrain(player, { x: player.x + 1.2 * direction, z: player.z }, "slide", 1 / 60);

    let farthest = (enemy.position.x - wall.x) * direction;
    for (let frame = 0; frame < 20; frame += 1) {
      tickEnemySim(
        [enemy],
        {
          delta: 0.05,
          elapsed: 1 + frame * 0.05,
          player,
          dungeon,
          solidColliders: [],
          tileSize: 2.4,
        },
        grid,
      );
      farthest = Math.max(farthest, (enemy.position.x - wall.x) * direction);
    }

    expect(farthest).toBeLessThan(-1.15);
    expect(canOccupy(dungeon, enemy.position, 2.4, 0.2)).toBe(true);
  });

  test("reports nearest threat distance", () => {
    const dungeon = generateDungeon("SIM-DIST", { roomTarget: 10 });
    const far = body("bone-slime", 10, 0);
    const near = body("ratling", 2, 0);
    const result = tickEnemySim([far, near], {
      delta: 0.016,
      elapsed: 0,
      player: { x: 0, y: 1.6, z: 0 },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    });
    expect(result.nearestThreat).toBeCloseTo(2, 5);
  });

  test("repulsion makes enemies retreat and blocks contact damage", () => {
    const dungeon = generateDungeon("SIM-WARD", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const player = { x: lane.origin.x, y: 1.6, z: lane.origin.z };
    const enemy = body("zombie-orc", lane.origin.x + 0.7 * lane.direction, lane.origin.z);
    const result = tickEnemySim([enemy], {
      delta: 0.016,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: 8.25,
    });
    expect(result.damage).toBe(0);
    expect((enemy.position.x - lane.origin.x) * lane.direction).toBeGreaterThan(0.7);
    expect(enemy.hitCooldown).toBe(0);

    const overlapping = body("ratling", lane.origin.x, lane.origin.z);
    tickEnemySim([overlapping], {
      delta: 0.016,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: 8.25,
    });
    expect(Math.hypot(overlapping.position.x, overlapping.position.z)).toBeGreaterThan(0);
  });

  test("annihilation pulse flee speed exceeds normal repulsion", () => {
    const dungeon = generateDungeon("SIM-WARD", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const normalEnemy = body("zombie-orc", lane.origin.x + 0.7 * lane.direction, lane.origin.z);
    const pulseEnemy = body("zombie-orc", lane.origin.x + 0.7 * lane.direction, lane.origin.z);
    const player = { x: lane.origin.x, y: 1.6, z: lane.origin.z };

    tickEnemySim([normalEnemy], {
      delta: 0.016,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: 8.25,
    });
    tickEnemySim([pulseEnemy], {
      delta: 0.016,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: 11.5,
      repelSpeedMultiplier: 1.85,
    });

    expect((pulseEnemy.position.x - lane.origin.x) * lane.direction).toBeGreaterThan(
      (normalEnemy.position.x - lane.origin.x) * lane.direction,
    );
  });

  test("held torch makes close enemies flee and blocks contact", () => {
    const dungeon = generateDungeon("SIM-WARD", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const enemy = body("zombie-orc", lane.origin.x + 0.7 * lane.direction, lane.origin.z);
    const result = tickEnemySim([enemy], {
      delta: 0.016,
      elapsed: 1,
      player: { x: lane.origin.x, y: 1.6, z: lane.origin.z },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: HAND_TORCH_REPEL_RADIUS,
    });
    expect(HAND_TORCH_REPEL_RADIUS).toBeLessThan(HAND_TORCH_SLOW_RADIUS);
    expect(result.damage).toBe(0);
    expect((enemy.position.x - lane.origin.x) * lane.direction).toBeGreaterThan(0.7);
    expect(enemy.hitCooldown).toBe(0);
  });

  test("held torch slows approaching enemies inside the slow ring", () => {
    const dungeon = generateDungeon("SIM-WARD", { roomTarget: 10 });
    const lane = openLane(dungeon);
    const player = { x: lane.origin.x, y: 1.6, z: lane.origin.z };
    const startOffset = 2.6;
    const startX = lane.origin.x + startOffset * lane.direction;
    const full = body("zombie-orc", startX, lane.origin.z);
    const slowed = body("zombie-orc", startX, lane.origin.z);
    const ctx = {
      delta: 0.05,
      elapsed: 1,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    };
    tickEnemySim([full], ctx);
    tickEnemySim([slowed], {
      ...ctx,
      slowRadius: HAND_TORCH_SLOW_RADIUS,
      slowSpeedMultiplier: HAND_TORCH_SLOW_MULTIPLIER,
    });
    const movedFull = (startX - full.position.x) * lane.direction;
    const movedSlowed = (startX - slowed.position.x) * lane.direction;
    expect(movedFull).toBeGreaterThan(0);
    expect(movedSlowed).toBeGreaterThan(0);
    expect(movedSlowed).toBeLessThan(movedFull * 0.7);
  });

  test("skips defeated instanced seats in later simulation ticks", () => {
    const dungeon = generateDungeon("SIM-PULSE-DEFEATED", { roomTarget: 10 });
    const enemy = body("goblin", 0, 0);
    enemy.defeated = true;
    enemy.scaleX = 0;
    enemy.scaleY = 0;
    const result = tickEnemySim([enemy], {
      delta: 0.016,
      elapsed: 1,
      player: { x: 0, y: 1.6, z: 0 },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
      repelRadius: 11.5,
      repelSpeedMultiplier: 1.85,
    });

    expect(result.damage).toBe(0);
    expect(enemy.moving).toBe(false);
  });

  test("uses the selected base body and idle bounds for billboard scale", () => {
    const ashGhost = getEnemySpriteRenderMetrics("ghost", "ash");
    const frostGhost = getEnemySpriteRenderMetrics("ghost", "frost");
    const ashGoblin = getEnemySpriteRenderMetrics("goblin", "ash");
    const verdantGoblin = getEnemySpriteRenderMetrics("goblin", "verdant");
    expect(frostGhost.planeHeight).toBeCloseTo(ashGhost.planeHeight);
    expect(verdantGoblin.planeWidth).toBeCloseTo(ashGoblin.planeWidth);
    expect(getEnemyVisualBodySize("goblin", "verdant").width).toBeLessThan(
      getEnemyVisualBodySize("goblin", "ash").width,
    );
    expect(getEnemyVisualBodySize("ghost", "unknown-biome")).toEqual({
      width: ENEMY_ARCHETYPES.ghost.width,
      height: ENEMY_ARCHETYPES.ghost.height,
    });
  });

  test("spectral enemies fade out, relocate sideways and return closer", () => {
    const dungeon = generateDungeon("SIM-PHASE", { roomTarget: 10 });
    const start = gridToWorld(dungeon, dungeon.spawn, 2.4);
    const enemy = body("ghost", start.x, start.z);
    const targetCell = dungeon.rooms.find((room) => room.role === "room")?.center ?? dungeon.exit;
    const playerPoint = gridToWorld(dungeon, targetCell, 2.4);
    const player = { x: playerPoint.x, y: 1.6, z: playerPoint.z };
    const startDistance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
    const startX = enemy.position.x;
    const startZ = enemy.position.z;

    tickEnemySim([enemy], {
      delta: 0,
      elapsed: 2.9,
      player,
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    });

    const endDistance = Math.hypot(enemy.position.x - player.x, enemy.position.z - player.z);
    expect(enemy.phaseVisibility).toBe(0);
    expect(enemy.scaleX).toBeGreaterThan(enemy.baseScale.x * 0.9);
    expect(enemy.scaleY).toBeGreaterThan(enemy.baseScale.y * 0.9);
    expect(enemy.phaseEpoch).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(enemy.position.x - startX, enemy.position.z - startZ)).toBeGreaterThan(0.2);
    expect(endDistance).toBeLessThan(startDistance);
    expect(enemyPhaseVisibility("ghost", 4.5, 0)).toBeGreaterThan(0.75);
  });

  test("phased-out enemies cannot damage the player", () => {
    const dungeon = generateDungeon("SIM-PHASE-HIT", { roomTarget: 10 });
    const point = gridToWorld(dungeon, dungeon.spawn, 2.4);
    const enemy = body("white-eyed-shadow", point.x, point.z);
    const result = tickEnemySim([enemy], {
      delta: 0.016,
      elapsed: 2.35,
      player: { x: point.x + 0.3, y: 1.6, z: point.z },
      dungeon,
      solidColliders: [],
      tileSize: 2.4,
    });
    expect(enemy.phaseVisibility).toBe(0);
    expect(result.damage).toBe(0);
  });

  test("spider pounce is brief, small and aimed during pursuit", () => {
    const samples = Array.from({ length: 120 }, (_, index) =>
      spiderPounceHeight(3.2, index * 0.025, 0.7),
    );
    expect(Math.max(...samples)).toBeGreaterThan(0.24);
    expect(Math.max(...samples)).toBeLessThanOrEqual(0.3);
    expect(samples.filter((value) => value > 0.08).length).toBeLessThan(samples.length * 0.35);
    expect(spiderPounceHeight(0.2, 1, 0)).toBe(0);
  });

  test("imp flight stays below its ceiling base and cycles through a descent", () => {
    const samples = Array.from({ length: 160 }, (_, index) =>
      impFlightOffset(4, index * 0.04, 0.3),
    );
    expect(Math.max(...samples)).toBeLessThan(0);
    expect(Math.min(...samples)).toBeLessThan(-0.8);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.65);

    const imp = body("imp", 0, 0);
    imp.authoredPose = true;
    imp.position.y = imp.baseY = enemyCeilingY("imp", 4.4, 0.38, "ancient");
    const player = { x: 0.6, y: PLAYER_COMBAT_EYE_HEIGHT, z: 0 };
    const grid = new Neighbours();
    tickEnemySim(
      [imp],
      { delta: 1 / 60, elapsed: 1, player, dungeon: null, solidColliders: [], tileSize: 2.4 },
      grid,
    );
    grid.constrain(player, { x: 0, z: 0.2 }, "dash", 1 / 60);
    expect(imp.pushSource).toBe("dash");
  });
});
