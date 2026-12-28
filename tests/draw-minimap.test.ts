import { gateBearing, GateCompass } from "../src/ui/GateCompass";
import { describe, expect, test } from "bun:test";

import { FLOOR, WALL } from "../src/dungeon/generateDungeon";
import type { DungeonData } from "../src/dungeon/types";
import {
  cellKey,
  collectExploredAround,
  drawMinimap,
  MINIMAP_COLORS,
  MINIMAP_REVEAL_RADIUS,
} from "../src/ui/drawMinimap";
import type { MinimapFeatures } from "../src/ui/minimapFeatures";

/** Minimal canvas stub: records fillStyle transitions and primitive counts. */
function makeCanvasStub(width = 200, height = 120) {
  const calls: { op: string; fill?: string; stroke?: string; x?: number; y?: number }[] = [];
  const ctx = {
    setTransform: () => {},
    clearRect: () => {},
    fillRect: () => calls.push({ op: "fillRect" }),
    drawImage: () => calls.push({ op: "drawImage" }),
    beginPath: () => calls.push({ op: "beginPath" }),
    rect: () => calls.push({ op: "rect" }),
    arc: () => calls.push({ op: "arc" }),
    moveTo: (x: number, y: number) => calls.push({ op: "moveTo", x, y }),
    lineTo: (x: number, y: number) => calls.push({ op: "lineTo", x, y }),
    closePath: () => calls.push({ op: "closePath" }),
    fill: () => calls.push({ op: "fill", fill: String((ctx as { fillStyle: unknown }).fillStyle) }),
    stroke: () =>
      calls.push({ op: "stroke", stroke: String((ctx as { strokeStyle: unknown }).strokeStyle) }),
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
  };
  const canvas = {
    style: {},
    width: 0,
    height: 0,
    getBoundingClientRect: () => ({
      width,
      height,
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
    }),
    getContext: () => ctx,
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, calls, ctx };
}

function makeDungeon(): DungeonData {
  const grid = [
    Uint8Array.from([WALL, WALL, WALL, WALL, WALL, WALL, WALL]),
    Uint8Array.from([WALL, FLOOR, FLOOR, FLOOR, FLOOR, FLOOR, WALL]),
    Uint8Array.from([WALL, FLOOR, FLOOR, FLOOR, FLOOR, FLOOR, WALL]),
    Uint8Array.from([WALL, FLOOR, FLOOR, FLOOR, FLOOR, FLOOR, WALL]),
    Uint8Array.from([WALL, WALL, WALL, WALL, WALL, WALL, WALL]),
  ];
  return {
    seed: "test",
    seedHash: 1,
    options: { presetId: "ash" } as unknown as DungeonData["options"],
    grid,
    width: 7,
    height: 5,
    rooms: [{ id: 0, x: 1, y: 1, width: 5, height: 3, center: { x: 3, y: 2 }, role: "room" }],
    edges: [],
    spawn: { x: 1, y: 2 },
    exit: { x: 5, y: 2 },
    entranceRoomId: 0,
    exitRoomId: 0,
    distances: new Int32Array(),
    beats: [],
    topologySignature: "",
    stats: { roomCount: 1, loopCount: 0, deadEnds: 0, corridorRatio: 0, floorCount: 15 },
  } as unknown as DungeonData;
}

describe("minimap marker layer", () => {
  test("slate keeps navigation distinct from ordinary markers", () => {
    expect(MINIMAP_COLORS.field).toBe("#000000");

    expect(MINIMAP_COLORS.enemy).not.toBe(MINIMAP_COLORS.fire);
    expect(MINIMAP_COLORS.key).not.toBe(MINIMAP_COLORS.pickup);
    expect(MINIMAP_COLORS.keyCollected).not.toBe(MINIMAP_COLORS.key);
  });

  test("an open room draws its perimeter without internal seams", () => {
    const { canvas, calls } = makeCanvasStub();
    drawMinimap(canvas, makeDungeon(), { x: 2, y: 2 });
    const perimeter = calls.findIndex((c) => c.op === "stroke");
    expect(calls.slice(0, perimeter).filter((c) => c.op === "lineTo")).toHaveLength(16);
    expect(calls[perimeter]?.stroke).toBe("#f7f6f1");
  });

  test("the expanded plan centers a corner room even in a pocket-sized viewport", () => {
    const { canvas, calls } = makeCanvasStub();
    const dungeon = makeDungeon();
    drawMinimap(canvas, dungeon, dungeon.spawn, {
      explored: new Set([cellKey(1, 1)]),
      viewport: { width: 220, height: 132, pixelRatio: 1, expanded: true },
    });
    // The only visible tile has two walls, north and west.
    const walls = calls.slice(
      0,
      calls.findIndex((c) => c.op === "stroke"),
    );
    const xs = walls.flatMap((c) => c.x ?? []);
    const ys = walls.flatMap((c) => c.y ?? []);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBe(110);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBe(66);
  });

  test("enemy marker paints with the enemy hue", () => {
    const { canvas, ctx, calls } = makeCanvasStub();
    const features: MinimapFeatures = {
      doors: [],
      fires: [],
      enemies: [{ cell: { x: 3, y: 2 }, tier: 2 }],
      keys: [],
      pickups: [],
      spawn: { x: 1, y: 2 },
    };
    drawMinimap(canvas, makeDungeon(), { x: 2, y: 2 }, features);
    const fills = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.enemy);
    expect(fills.length).toBeGreaterThanOrEqual(1);
    expect(ctx).toBeDefined();
  });

  test("collected key uses the faded hue, uncollected uses the live hue", () => {
    const { canvas, calls } = makeCanvasStub();
    const features: MinimapFeatures = {
      doors: [],
      fires: [],
      enemies: [],
      keys: [
        { cell: { x: 2, y: 2 }, collected: false, id: "bone" },
        { cell: { x: 4, y: 2 }, collected: true, id: "iron" },
      ],
      pickups: [],
      spawn: { x: 1, y: 2 },
    };
    drawMinimap(canvas, makeDungeon(), { x: 3, y: 2 }, features);
    const live = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.key);
    const faded = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.keyCollected);
    expect(live.length).toBe(1);
    expect(faded.length).toBe(1);
  });

  test("fires, pickups and doors all render without raising", () => {
    const { canvas, calls } = makeCanvasStub();
    const features: MinimapFeatures = {
      doors: [{ x: 3, y: 2 }],
      fires: [{ x: 2, y: 2 }],
      enemies: [],
      keys: [],
      pickups: [{ x: 4, y: 2 }],
      luminousWard: { x: 3, y: 1 },
      spawn: { x: 1, y: 2 },
    };
    expect(() => drawMinimap(canvas, makeDungeon(), { x: 2, y: 2 }, features)).not.toThrow();
    const strokes = calls.filter((c) => c.op === "stroke");
    expect(calls.some((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.door)).toBe(true);
    // Wall contours and the luminous ward both use strokes.
    expect(strokes.length).toBeGreaterThanOrEqual(2);
    const wardSignals = calls.filter(
      (c) => c.op === "stroke" && c.stroke === MINIMAP_COLORS.luminousWard,
    );
    expect(wardSignals.length).toBe(1);
  });

  test("fog of war hides unexplored floors and distant markers", () => {
    const { canvas, calls } = makeCanvasStub();
    const dungeon = makeDungeon();
    const explored = new Set([cellKey(2, 2)]);
    const features: MinimapFeatures = {
      doors: [{ x: 4, y: 2 }],
      fires: [{ x: 2, y: 2 }],
      enemies: [{ cell: { x: 5, y: 2 }, tier: 1 }],
      keys: [{ cell: { x: 4, y: 2 }, collected: false, id: "bone" }],
      pickups: [],
      spawn: { x: 1, y: 2 },
    };
    drawMinimap(
      canvas,
      dungeon,
      { x: 2, y: 2 },
      {
        features,
        explored,
        playerYaw: 0,
      },
    );

    // Only the explored floor dot is filled. No opaque field behind the pocket map.
    // Distant enemy/key/exit/spawn must not paint their hues.
    const enemyFills = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.enemy);
    const keyFills = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.key);
    const floorRects = calls.filter((c) => c.op === "fillRect").length;
    expect(calls.some((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.door)).toBe(false);
    expect(enemyFills.length).toBe(0);
    expect(keyFills.length).toBe(0);
    // Local fire on the explored cell still shows.
    const fireFills = calls.filter((c) => c.op === "fill" && c.fill === MINIMAP_COLORS.fire);
    expect(fireFills.length).toBe(1);
    expect(floorRects).toBe(1);
    expect(calls.some((c) => c.fill === MINIMAP_COLORS.exit)).toBe(false);
  });

  test("player marker is a heading triangle, not a circle", () => {
    const { canvas, calls } = makeCanvasStub();
    drawMinimap(
      canvas,
      makeDungeon(),
      { x: 2, y: 2 },
      {
        playerYaw: Math.PI / 2,
      },
    );
    const arcs = calls.filter((c) => c.op === "arc");
    const playerFills = calls.filter(
      (c) =>
        c.op === "fill" &&
        (c.fill === MINIMAP_COLORS.player || c.fill === MINIMAP_COLORS.playerLight),
    );
    // Arrow uses path fills, not arcs.
    expect(playerFills.length).toBeGreaterThanOrEqual(2);
    expect(calls.some((c) => c.op === "moveTo")).toBe(true);
    expect(calls.some((c) => c.op === "lineTo")).toBe(true);
    // No player-dot arcs when only the player is drawn (no features).
    expect(arcs.length).toBe(0);
  });

  test("collectExploredAround reveals floor in Chebyshev radius", () => {
    const dungeon = makeDungeon();
    const explored = collectExploredAround(dungeon, { x: 3, y: 2 }, MINIMAP_REVEAL_RADIUS);
    expect(explored.has(cellKey(3, 2))).toBe(true);
    expect(explored.has(cellKey(1, 2))).toBe(true);
    expect(explored.has(cellKey(5, 2))).toBe(true);
    // Walls are never marked as explored floors.
    expect(explored.has(cellKey(0, 2))).toBe(false);
    expect(explored.size).toBe(15);
  });

  test("a blind corner turns the gate needle along the corridor and Mirror reverses the turn", () => {
    const dungeon = makeDungeon();
    dungeon.grid[1]![3] = WALL;
    dungeon.grid[2]![3] = WALL;
    expect(gateBearing(dungeon, 2.5, 2.5)).toBeCloseTo(Math.PI);
    expect(gateBearing(dungeon, 5.5, 3.1)).toBeCloseTo(0);
    let angle = 0;
    const dial = {
      hidden: true,
      point(radians: number) {
        angle = (radians * 180) / Math.PI;
      },
    };
    const compass = new GateCompass(dial);
    const position = { x: -2.4, z: 0 };
    compass.sync(dungeon, position, -Math.PI / 2, false, false);
    expect(dial.hidden).toBe(true);
    compass.sync(dungeon, position, -Math.PI / 2, true, false);
    expect(dial.hidden).toBe(false);
    expect(angle).toBeCloseTo(90, 10);
    compass.sync(dungeon, position, -Math.PI / 180, true, false);
    expect(angle).toBeCloseTo(179, 10);
    compass.sync(dungeon, position, -Math.PI / 720, true, false);
    expect(angle).toBeCloseTo(179.75, 10);
    compass.sync(dungeon, position, Math.PI / 180 - 2 * Math.PI, true, false);
    expect(angle).toBeCloseTo(181, 10);
    compass.sync(dungeon, position, -Math.PI / 2, true, true);
    expect(Math.sin((angle * Math.PI) / 180)).toBeCloseTo(-1);
  });

  test("reuses the static fog canvas when exploration grows", () => {
    let created = 0;
    const previous = globalThis.document;
    globalThis.document = {
      createElement(name: string) {
        if (name !== "canvas") return {};
        created += 1;
        const ctx = {
          setTransform() {},
          clearRect() {},
          beginPath() {},
          stroke() {},
          moveTo() {},
          lineTo() {},
          fillRect() {},
          fillStyle: "#000",
          drawImage() {},
        };
        return { width: 0, height: 0, getContext: () => ctx };
      },
    } as unknown as Document;
    try {
      const { canvas } = makeCanvasStub();
      const dungeon = makeDungeon();
      const explored = new Set([cellKey(2, 2)]);
      const viewport = { width: 200, height: 120, pixelRatio: 1 };
      drawMinimap(
        canvas,
        dungeon,
        { x: 2, y: 2 },
        {
          explored,
          staticLayerKey: 1,
          viewport,
        },
      );
      explored.add(cellKey(3, 2));
      drawMinimap(
        canvas,
        dungeon,
        { x: 3, y: 2 },
        {
          explored,
          staticLayerKey: 2,
          viewport,
        },
      );
      expect(created).toBe(1);
    } finally {
      globalThis.document = previous;
    }
  });
});
