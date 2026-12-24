import { generateForgeLayout } from "../dungeon/generateDungeon";
import { exportPlayDungeonToForgePresentation } from "../dungeon/exportPlayDungeonToForge";
import { listBiomeIds } from "../systems/BiomeIdentity";
import { computeFloorDistances } from "../dungeon/forgeIntake";

// Temporary projection for the embedded viewer. No map files use this shape.
export function generateForgeDungeon(input) {
  if (!input || typeof input !== "object")
    throw new TypeError("Forge generation params must be an object.");
  const { seed, roomCount, themeKey, loopChance, decorDensity } = input;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError("Forge generation seed must be an unsigned 32-bit integer.");
  if (!Number.isInteger(roomCount) || roomCount < 2 || roomCount > 80)
    throw new RangeError("Forge generation roomCount must be an integer from 2 to 80.");
  for (const [key, v] of Object.entries({ loopChance, decorDensity }))
    if (!Number.isFinite(v) || v < 0 || v > 1)
      throw new RangeError("Forge generation " + key + " must be a number from 0 to 1.");
  if (!listBiomeIds().includes(themeKey))
    throw new RangeError("Forge generation themeKey is unsupported.");
  const map = generateForgeLayout(input);
  const view = exportPlayDungeonToForgePresentation(map, themeKey);
  const doors = new Map();
  for (const d of map.topology.doorways) {
    const { x, y } = d.outside;
    doors.set(y * map.width + x, {
      x,
      y,
      px: -d.outDy,
      py: d.outDx,
      len: 1,
      roomDx: -d.outDx,
      roomDy: -d.outDy,
    });
  }
  const torches = [],
    spawns = [];
  for (const room of map.rooms) {
    const { id, center } = room;
    const beat = map.beats[id];
    if (beat.kind === "skirmish" || beat.kind === "treasure")
      spawns.push({ ...center, roomId: id, tier: 1 + Math.floor(beat.intensity * 2) });
    const x = center.x - 1,
      y = room.y - 1;
    if (view.grid[y * map.width + x] === 2 && view.grid[(y + 1) * map.width + x] === 1)
      torches.push({ x, y, dx: 0, dy: 1 });
  }
  for (const { kind, x, y } of map.decoration) {
    if (kind === "lake") {
      view.lakeCells.push({ x, y });
      view.lakeMask[y * map.width + x] = 1;
    }
    if (kind === "pool") {
      view.pools.push({ x, y });
      view.grid[y * map.width + x] = 3;
    }
  }
  if (view.pools.length) {
    view.bfs = Int16Array.from(
      computeFloorDistances(view.grid, map.width, map.height, map.spawn.x, map.spawn.y),
    );
    view.maxBfs = view.bfs.reduce((a, b) => Math.max(a, b), 0);
  }
  const props = map.decoration
    .filter((p) => p.kind !== "pool" && p.kind !== "lake")
    .map((p) => ({ ...p, v: p.roomId % 3, scale: 1 }));
  props.push({ ...map.exit, kind: "ring", scale: 1, rot: 0, v: 0 });
  return {
    ...view,
    seed,
    name: themeKey + " / " + seed,
    params: { seed, themeKey, loopChance, roomCount, decorDensity },
    torches,
    spawns,
    props,
    arches: [...doors.values()],
    edges: view.edges.map((e) => ({
      ...e,
      isCritical: map.beats[e.a].onCriticalPath && map.beats[e.b].onCriticalPath,
    })),
    stats: { ...view.stats, reach: map.stats.reachableFloorCount },
  };
}
