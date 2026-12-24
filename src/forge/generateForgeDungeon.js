import { computeFloorDistances } from "../dungeon/forgeIntake";
import { generateForgeLayout } from "../dungeon/generateDungeon";
import { exportPlayDungeonToForgePresentation } from "../dungeon/exportPlayDungeonToForge";
import { FORGE_THEME_PROFILES } from "./ForgeThemeProfiles";
import { FLOOR, POOL, TYPE, WALL, makeRng } from "./ForgeProceduralPrimitives";
/* ---------------- name generator ---------------- */
function dungeonName(rng, th) {
  const C = ["Mal", "Vor", "Ash", "Ker", "Ul", "Dra", "Noth", "Zar", "Bel", "Mor", "Gol", "Ith"];
  const D = ["goth", "ath", "ruk", "esh", "mir", "gul", "dan", "oth", "ek", "ash", "uzek", "arim"];
  return (
    "The " +
    rng.pick(th.nameA) +
    " " +
    rng.pick(th.nameB) +
    " of " +
    rng.pick(C) +
    "\u2019" +
    rng.pick(D)
  );
}

/* ---------------- generator ---------------- */
function normalizeForgeGenerationParams(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new TypeError("Forge generation params must be an object.");
  if (!Number.isSafeInteger(input.seed) || input.seed < 0 || input.seed > 0xffffffff)
    throw new RangeError("Forge generation seed must be an unsigned 32-bit integer.");
  if (!Number.isSafeInteger(input.roomCount) || input.roomCount < 2 || input.roomCount > 80)
    throw new RangeError("Forge generation roomCount must be an integer from 2 to 80.");
  if (
    typeof input.loopChance !== "number" ||
    !Number.isFinite(input.loopChance) ||
    input.loopChance < 0 ||
    input.loopChance > 1
  )
    throw new RangeError("Forge generation loopChance must be a number from 0 to 1.");
  if (
    typeof input.decorDensity !== "number" ||
    !Number.isFinite(input.decorDensity) ||
    input.decorDensity < 0 ||
    input.decorDensity > 1
  )
    throw new RangeError("Forge generation decorDensity must be a number from 0 to 1.");
  if (typeof input.themeKey !== "string" || !Object.hasOwn(FORGE_THEME_PROFILES, input.themeKey))
    throw new RangeError("Forge generation themeKey is unsupported.");
  return {
    seed: input.seed,
    roomCount: input.roomCount,
    loopChance: input.loopChance,
    decorDensity: input.decorDensity,
    themeKey: input.themeKey,
  };
}

export function generateForgeDungeon(input) {
  const params = normalizeForgeGenerationParams(input);
  const { seed, themeKey } = params;
  const rng = makeRng(seed);
  const TH = FORGE_THEME_PROFILES[themeKey];
  const dungeon = generateForgeLayout(params);
  const layout = exportPlayDungeonToForgePresentation(dungeon, themeKey);
  const { W, H, grid, roomId, corridor, doorway, rooms, lakeMask } = layout;
  const idx = (x, y) => y * W + x;
  const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const arches = dungeon.topology.doorways.map(({ outside, outDx, outDy }) => ({
    ...outside,
    px: -outDy,
    py: outDx,
    len: 1,
    roomDx: -outDx,
    roomDy: -outDy,
  }));
  // Surface effects use existing floor cells. Preserve the kernel's distances and portals.
  const pools = [];
  for (const room of rooms) {
    if (room.type !== TYPE.COMBAT && room.type !== TYPE.ELITE) continue;
    room.lake = !!TH.lakes && (room.type === TYPE.ELITE || rng.chance(0.25));
    room.grave = !!TH.graveyards && !room.lake && rng.chance(0.4);
    if (!TH.pools || room.lake || room.grave) continue;
    const count = Math.max(1, TH.pools.pits ?? 0);
    for (let i = 0; i < count; i++) {
      const x = room.cx + (i % 2 ? 1 : -1) * Math.max(1, Math.floor(room.w / 4));
      const y = room.cy + (rng.chance(0.5) ? 1 : -1) * Math.max(1, Math.floor(room.h / 4));
      if (roomId[idx(x, y)] !== room.id || grid[idx(x, y)] !== FLOOR) continue;
      grid[idx(x, y)] = POOL;
      pools.push({ x, y });
    }
  }
  if (pools.length) {
    layout.bfs.set(computeFloorDistances(grid, W, H, dungeon.spawn.x, dungeon.spawn.y));
    layout.maxBfs = layout.bfs.reduce((max, d) => Math.max(max, d), 0);
  }
  const lakeCells = [];
  for (const r of rooms) {
    if (!r.lake) continue;
    for (let y = Math.floor(r.cy - r.h / 2) + 2; y <= Math.ceil(r.cy + r.h / 2) - 2; y++)
      for (let x = Math.floor(r.cx - r.w / 2) + 2; x <= Math.ceil(r.cx + r.w / 2) - 2; x++) {
        if (!inB(x, y)) continue;
        const c = idx(x, y);
        if (roomId[c] !== r.id || grid[c] !== FLOOR || doorway[c]) continue;
        let solid = false;
        for (let oy = -1; oy <= 1 && !solid; oy++)
          for (let ox = -1; ox <= 1; ox++)
            if (grid[idx(x + ox, y + oy)] !== FLOOR) {
              solid = true;
              break;
            }
        if (!solid) {
          lakeMask[c] = 1;
          lakeCells.push({ x, y });
        }
      }
  }

  /* -- 7. decoration (pure data) -- */
  const props = [],
    spawns = [];
  const occ = new Uint8Array(W * H);
  const nearDoor = (x, y, d) => {
    for (let oy = -d; oy <= d; oy++)
      for (let ox = -d; ox <= d; ox++)
        if (inB(x + ox, y + oy) && doorway[idx(x + ox, y + oy)]) return true;
    return false;
  };
  const interior = (x, y) => {
    for (let oy = -1; oy <= 1; oy++)
      for (let ox = -1; ox <= 1; ox++)
        if (!inB(x + ox, y + oy) || grid[idx(x + ox, y + oy)] !== FLOOR) return false;
    return true;
  };
  const put = (kind, x, y, rot, scale, rid) => {
    props.push({ kind, x, y, rot: rot || 0, scale: scale || 1, roomId: rid });
    occ[idx(x, y)] = 1;
  };

  for (const r of rooms) {
    const cix = idx(r.cx, r.cy);
    if (r.type === TYPE.ENTRANCE) put("ring", r.cx, r.cy, 0, 1, r.id);
    if (r.type === TYPE.BOSS) {
      put("bossCrystal", r.cx, r.cy, rng.f(0, 6.28), 1, r.id);
      const rr = Math.max(2.5, Math.min(r.w, r.h) / 2 - 2),
        a0 = rng.f(0, 1);
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k * Math.PI) / 3;
        const bx = Math.round(r.cx + Math.cos(a) * rr),
          by = Math.round(r.cy + Math.sin(a) * rr);
        if (inB(bx, by) && grid[idx(bx, by)] === FLOOR && !occ[idx(bx, by)] && !nearDoor(bx, by, 1))
          put("brazier", bx, by, 0, 1, r.id);
      }
    }
    if (r.type === TYPE.TREASURE && grid[cix] === FLOOR)
      put("chest", r.cx, r.cy, (rng.i(0, 3) * Math.PI) / 2, 1, r.id);

    if (
      (r.type === TYPE.COMBAT || r.type === TYPE.ELITE) &&
      Math.min(r.w, r.h) >= 10 &&
      !r.grave &&
      !r.lake
    ) {
      const step = Math.min(r.w, r.h) >= 14 ? 4 : 3;
      for (let y = Math.ceil(r.cy - r.h / 2) + 2; y <= r.cy + r.h / 2 - 2; y++)
        for (let x = Math.ceil(r.cx - r.w / 2) + 2; x <= r.cx + r.w / 2 - 2; x++) {
          if ((x - r.cx) % step !== 0 || (y - r.cy) % step !== 0) continue;
          if (x === r.cx && y === r.cy) continue;
          if (interior(x, y) && !occ[idx(x, y)] && !nearDoor(x, y, 2))
            put("pillar", x, y, 0, rng.f(0.94, 1.06), r.id);
        }
    }
    if (r.grave) {
      for (let y = Math.ceil(r.cy - r.h / 2) + 2; y <= r.cy + r.h / 2 - 2; y += 2)
        for (let x = Math.ceil(r.cx - r.w / 2) + 2; x <= r.cx + r.w / 2 - 2; x += 2) {
          if (Math.abs(x - r.cx) <= 1 && Math.abs(y - r.cy) <= 1) continue;
          if (interior(x, y) && !occ[idx(x, y)] && !nearDoor(x, y, 2) && rng.chance(0.8))
            put("grave", x, y, rng.f(-0.3, 0.3), rng.f(0.85, 1.15), r.id);
        }
      if (Math.min(r.w, r.h) >= 10 && grid[cix] === FLOOR && !occ[cix])
        put("sarco", r.cx, r.cy, rng.chance(0.5) ? 0 : Math.PI / 2, 1, r.id);
      let cd = 4;
      while (cd-- > 0) {
        const x = rng.i(Math.floor(r.cx - r.w / 2) + 1, Math.ceil(r.cx + r.w / 2) - 1);
        const y = rng.i(Math.floor(r.cy - r.h / 2) + 1, Math.ceil(r.cy + r.h / 2) - 1);
        if (inB(x, y) && roomId[idx(x, y)] === r.id && grid[idx(x, y)] === FLOOR && !occ[idx(x, y)])
          put("campfire", x, y, 0, rng.f(0.9, 1.15), r.id);
      }
    }
    if (r.type === TYPE.COMBAT || r.type === TYPE.ELITE || r.type === TYPE.BOSS) {
      let area = 0;
      for (let y = Math.floor(r.cy - r.h / 2); y <= Math.ceil(r.cy + r.h / 2); y++)
        for (let x = Math.floor(r.cx - r.w / 2); x <= Math.ceil(r.cx + r.w / 2); x++)
          if (inB(x, y) && roomId[idx(x, y)] === r.id) area++;
      let count = Math.round((area / 18) * (0.5 + r.difficulty));
      if (r.type === TYPE.ELITE) count = Math.max(2, Math.round(count * 0.6));
      if (r.type === TYPE.BOSS) count = rng.i(2, 3);
      const tier = r.type === TYPE.ELITE ? 3 : Math.max(1, Math.ceil(r.difficulty * 3));
      let guard = 0;
      while (count > 0 && guard++ < 220) {
        const x = rng.i(Math.floor(r.cx - r.w / 2) + 1, Math.ceil(r.cx + r.w / 2) - 1);
        const y = rng.i(Math.floor(r.cy - r.h / 2) + 1, Math.ceil(r.cy + r.h / 2) - 1);
        if (!inB(x, y)) continue;
        const c = idx(x, y);
        if (roomId[c] === r.id && grid[c] === FLOOR && !occ[c] && !doorway[c] && !lakeMask[c]) {
          spawns.push({ x, y, tier, roomId: r.id });
          occ[c] = 1;
          count--;
        }
      }
    }
  }
  const torchCand = [];
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const c = row + x;
      if (grid[c] !== WALL) continue;
      if (x < W - 1 && grid[c + 1] === FLOOR) torchCand.push({ x, y, dx: 1, dy: 0 });
      else if (x > 0 && grid[c - 1] === FLOOR) torchCand.push({ x, y, dx: -1, dy: 0 });
      else if (y < H - 1 && grid[c + W] === FLOOR) torchCand.push({ x, y, dx: 0, dy: 1 });
      else if (y > 0 && grid[c - W] === FLOOR) torchCand.push({ x, y, dx: 0, dy: -1 });
    }
  }
  for (let i = torchCand.length - 1; i > 0; i--) {
    const j = rng.i(0, i);
    const t = torchCand[i];
    torchCand[i] = torchCand[j];
    torchCand[j] = t;
  }
  // Even map coverage: shuffle candidates, then keep only those past a uniform
  // Chebyshev spacing so no room (including the entrance) steals the budget.
  const MAP_TORCH_SPACING = 4;
  const torches = [];
  for (const candidate of torchCand) {
    let ok = true;
    for (const placed of torches) {
      if (
        Math.max(Math.abs(placed.x - candidate.x), Math.abs(placed.y - candidate.y)) <
        MAP_TORCH_SPACING
      ) {
        ok = false;
        break;
      }
    }
    if (ok) torches.push(candidate);
  }
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const c = row + x;
      if (grid[c] !== FLOOR || occ[c] || doorway[c] || lakeMask[c]) continue;
      const rid = roomId[c];
      const diff = rid >= 0 ? rooms[rid].difficulty : 0.5;
      let p = params.decorDensity * 0.045 * (1.25 - 0.6 * diff);
      if (corridor[c]) p *= 0.45;
      if (rng.chance(p))
        props.push({
          kind: "debris",
          x,
          y,
          rot: rng.f(0, 6.28),
          scale: rng.f(0.6, 1.35),
          roomId: rid,
          v: rng.i(0, 2),
        });
    }
  }

  /* -- 7.5 theme prop sweeps -- */
  const floorDir = (x, y) => {
    const c = idx(x, y);
    if (x < W - 1 && grid[c + 1] === FLOOR) return [1, 0];
    if (x > 0 && grid[c - 1] === FLOOR) return [-1, 0];
    if (y < H - 1 && grid[c + W] === FLOOR) return [0, 1];
    if (y > 0 && grid[c - W] === FLOOR) return [0, -1];
    return null;
  };
  if (TH.icicles) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (grid[idx(x, y)] !== WALL) continue;
        const d = floorDir(x, y);
        if (d && rng.chance(0.06 + 0.08 * params.decorDensity))
          props.push({
            kind: "icicle",
            x,
            y,
            dx: d[0],
            dy: d[1],
            rot: rng.f(0, 6.28),
            scale: rng.f(0.7, 1.3),
          });
      }
    for (const lc of lakeCells)
      if (rng.chance(0.05))
        props.push({
          kind: "shardIce",
          x: lc.x,
          y: lc.y,
          rot: rng.f(0, 6.28),
          scale: rng.f(0.6, 1.2),
        });
  }
  if (TH.roots) {
    const sites = [];
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        if (grid[idx(x, y)] !== WALL) continue;
        const d = floorDir(x, y);
        if (d && roomId[idx(x + d[0], y + d[1])] >= 0) sites.push({ x, y, dx: d[0], dy: d[1] });
      }
    for (let i = sites.length - 1; i > 0; i--) {
      const j = rng.i(0, i);
      const t = sites[i];
      sites[i] = sites[j];
      sites[j] = t;
    }
    const breaches = [];
    for (const s of sites) {
      if (breaches.length >= 5) break;
      let close = false;
      for (const b of breaches)
        if (Math.max(Math.abs(b.x - s.x), Math.abs(b.y - s.y)) < 7) {
          close = true;
          break;
        }
      if (!close) breaches.push(s);
    }
    const mossMask = new Uint8Array(W * H);
    for (const b of breaches) {
      props.push({
        kind: "roots",
        x: b.x,
        y: b.y,
        dx: b.dx,
        dy: b.dy,
        rot: 0,
        scale: rng.f(0.9, 1.2),
      });
      for (let oy = -2; oy <= 2; oy++)
        for (let ox = -2; ox <= 2; ox++) {
          const nx = b.x + ox,
            ny = b.y + oy;
          if (!inB(nx, ny)) continue;
          const c = idx(nx, ny);
          if (grid[c] === FLOOR && !mossMask[c] && rng.chance(0.75)) {
            mossMask[c] = 1;
            props.push({ kind: "moss", x: nx, y: ny, rot: rng.f(0, 6.28), scale: rng.f(0.7, 1.4) });
          }
        }
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const c = idx(x, y);
        if (grid[c] !== FLOOR || mossMask[c] || lakeMask[c]) continue;
        let nw = 0;
        if (x < W - 1 && grid[c + 1] === WALL) nw++;
        if (x > 0 && grid[c - 1] === WALL) nw++;
        if (y < H - 1 && grid[c + W] === WALL) nw++;
        if (y > 0 && grid[c - W] === WALL) nw++;
        if (nw > 0 && rng.chance(0.12 * params.decorDensity)) {
          mossMask[c] = 1;
          props.push({ kind: "moss", x, y, rot: rng.f(0, 6.28), scale: rng.f(0.6, 1.3) });
        }
      }
  }
  if (TH.bones) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const c = idx(x, y);
        if (grid[c] !== FLOOR || occ[c] || doorway[c] || corridor[c]) continue;
        const rid = roomId[c];
        if (rid >= 0 && rooms[rid].depth > 1 && rng.chance(0.018 + 0.02 * params.decorDensity))
          props.push({
            kind: "bones",
            x,
            y,
            rot: rng.f(0, 6.28),
            scale: rng.f(0.8, 1.2),
            roomId: rid,
          });
      }
  }
  /* liquid veins: crack decals anchored to pool edges so they read as heat/
     rot radiating FROM the liquid into the surrounding stone, never floating
     mid-room. Frost gets pale fracture lines around lake shores. */
  {
    const DIRS = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    if (TH.pools && (TH.pools.mode === 0 || TH.pools.mode === 3)) {
      const pv = TH.pools.mode === 0 ? 0.8 : 0.45;
      for (const p of pools)
        for (const [dx, dy] of DIRS) {
          const nx = p.x + dx,
            ny = p.y + dy;
          if (!inB(nx, ny) || grid[idx(nx, ny)] !== FLOOR) continue;
          if (rng.chance(pv))
            props.push({
              kind: "crack",
              x: nx,
              y: ny,
              dx,
              dy,
              rot: rng.f(0, 6.28),
              scale: rng.f(0.9, 1.5),
            });
        }
    }
    if (TH.lakes) {
      for (const lc of lakeCells)
        for (const [dx, dy] of DIRS) {
          const nx = lc.x + dx,
            ny = lc.y + dy;
          if (!inB(nx, ny)) continue;
          const c2 = idx(nx, ny);
          if (grid[c2] !== FLOOR || lakeMask[c2]) continue;
          if (rng.chance(0.3))
            props.push({
              kind: "crack",
              x: nx,
              y: ny,
              dx,
              dy,
              rot: rng.f(0, 6.28),
              scale: rng.f(0.7, 1.2),
              ice: 1,
            });
        }
    }
  }
  for (const r of rooms) {
    if (r.type !== TYPE.ELITE && r.type !== TYPE.BOSS) continue;
    const cand = [];
    for (let y = Math.floor(r.cy - r.h / 2) - 1; y <= Math.ceil(r.cy + r.h / 2) + 1; y++)
      for (let x = Math.floor(r.cx - r.w / 2) - 1; x <= Math.ceil(r.cx + r.w / 2) + 1; x++) {
        if (!inB(x, y) || grid[idx(x, y)] !== WALL) continue;
        const d = floorDir(x, y);
        if (d && roomId[idx(x + d[0], y + d[1])] === r.id) cand.push({ x, y, dx: d[0], dy: d[1] });
      }
    for (let i = cand.length - 1; i > 0; i--) {
      const j = rng.i(0, i);
      const t = cand[i];
      cand[i] = cand[j];
      cand[j] = t;
    }
    const placed = [];
    for (const s of cand) {
      if (placed.length >= (r.type === TYPE.BOSS ? 4 : 2)) break;
      let close = false;
      for (const p of placed)
        if (Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)) < 4) {
          close = true;
          break;
        }
      if (!close) {
        placed.push(s);
        props.push({ kind: "banner", x: s.x, y: s.y, dx: s.dx, dy: s.dy, rot: 0, scale: 1 });
      }
    }
  }

  const reserved = new Set();
  for (const room of rooms) {
    if (room.type !== TYPE.SHRINE) continue;
    for (let y = room.cy - 1; y <= room.cy + 1; y++)
      for (let x = room.cx - 1; x <= room.cx + 1; x++) reserved.add(idx(x, y));
  }
  return {
    ...layout,
    params,
    seed,
    name: dungeonName(rng, TH),
    props: props.filter((prop) => !reserved.has(idx(prop.x, prop.y))),
    spawns,
    torches,
    pools,
    lakeCells,
    arches,
    edges: layout.edges.map((edge) => ({
      ...edge,
      isCritical: dungeon.beats[edge.a].onCriticalPath && dungeon.beats[edge.b].onCriticalPath,
    })),
    stats: { ...layout.stats, reach: layout.stats.floorTiles },
  };
}
