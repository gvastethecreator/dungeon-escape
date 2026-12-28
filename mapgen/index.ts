import { digHiddenRoom } from "../src/dungeon/HiddenRoom";
import { insideRoom, openPassage } from "./architecture";
import { createSeededRandom, hashSeed, type SeededRandom } from "../src/core/random";
import type {
  DungeonData,
  DungeonRoom,
  DungeonEdge,
  DungeonDoorway,
  NormalizedDungeonOptions,
  GridCell,
} from "../src/dungeon/types";
import { roomBeats } from "../src/dungeon/roomBeats";
import { campaignPlan, dressCircuit } from "./campaign";
import { ecology, furnish } from "./ecology";

type Parcel = { x: number; y: number; w: number; h: number; district: number };

// Divide buildable land, not the rooms. Each cut reserves enough area on
// both sides before spending spare cells on setbacks and long galleries.
function districts(o: NormalizedDungeonOptions, rng: SeededRandom) {
  const { width, height, minRoomSize, maxRoomSize } = o;
  const style = ecology[o.biome ?? "ancient"];
  let pitch = Math.max(8, Math.min(minRoomSize + 4, 12));
  while (pitch > 7 && Math.floor(width / pitch) * Math.floor(height / pitch) < o.roomTarget)
    pitch--;
  const parcels: Parcel[] = [];
  let next = 0;
  function split(x: number, y: number, w: number, h: number, n: number, d = -1) {
    if (n <= style.cluster && d < 0) d = next++;
    if (n === 1) {
      parcels.push({ x, y, w, h, district: d });
      return;
    }
    const cols = Math.floor(w / pitch),
      rows = Math.floor(h / pitch);
    const vertical = rows === 1 || (cols > 1 && (w / h) * style.axis > 0.55 + rng.next());
    const length = vertical ? w : h,
      across = vertical ? rows : cols,
      along = vertical ? cols : rows;
    // A district may occupy a narrow end of a much larger gallery.
    const cut = Math.max(1, Math.min(along - 1, Math.round(along * (0.23 + 0.54 * rng.next()))));
    const m = Math.max(
      1,
      n - (along - cut) * across,
      Math.min(n - 1, cut * across, Math.round((n * cut) / along)),
    );
    const lo = Math.ceil(m / across) * pitch,
      hi = length - Math.ceil((n - m) / across) * pitch;
    const ideal = Math.round((length * m) / n);
    const k = Math.max(
      lo,
      Math.min(hi, ideal + rng.integer(-Math.ceil(length * 0.09), Math.ceil(length * 0.09))),
    );
    if (vertical) {
      split(x, y, k, h, m, d);
      split(x + k, y, w - k, h, n - m, d);
    } else {
      split(x, y, w, k, m, d);
      split(x, y + k, w, h - k, n - m, d);
    }
  }
  split(
    0,
    0,
    width,
    height,
    Math.min(o.roomTarget, Math.floor(width / pitch) * Math.floor(height / pitch)),
  );
  const halls = new Map<number, Parcel>();
  for (const p of parcels) {
    const hall = halls.get(p.district);
    if (!hall || p.w * p.h > hall.w * hall.h) halls.set(p.district, p);
  }
  const rooms = parcels.map((p, id): DungeonRoom => {
    const landmark = halls.get(p.district) === p;
    function span(start: number, len: number, wide: boolean) {
      const cap = Math.min(len - 4, maxRoomSize);
      const low = Math.min(
        cap,
        Math.max(3, minRoomSize - (landmark ? 0 : Math.floor(minRoomSize / 4))),
      );
      const size = landmark ? cap : rng.integer(low, wide ? cap : Math.round((low + cap) / 2));
      const slack = len - size - 4;
      const pad = Math.min(o.roomPadding - 1, slack >> 3);
      return [start + 2 + rng.integer(pad, slack - pad), size] as const;
    }
    const [x, w] = span(p.x, p.w, style.axis <= 1),
      [y, h] = span(p.y, p.h, style.axis >= 1);
    return {
      id,
      x,
      y,
      width: w,
      height: h,
      center: { x: x + (w >> 1), y: y + (h >> 1) },
      role: "room",
      district: p.district,
      shape: landmark ? style.hall : rng.integer(0, 4),
    };
  });
  const adjacent = rooms.map(() => [] as number[]);
  for (const [i, p] of parcels.entries())
    for (let j = i + 1; j < parcels.length; j++) {
      const q = parcels[j]!;
      if (
        ((p.x + p.w === q.x || q.x + q.w === p.x) && p.y < q.y + q.h && q.y < p.y + p.h) ||
        ((p.y + p.h === q.y || q.y + q.h === p.y) && p.x < q.x + q.w && q.x < p.x + p.w)
      ) {
        adjacent[i]!.push(j);
        adjacent[j]!.push(i);
      }
    }
  return { rooms, adjacent, style };
}

function trail(
  rooms: DungeonRoom[],
  adjacent: number[][],
  rng: SeededRandom,
  rate: number,
  axis: number,
) {
  const n = rooms.length,
    entrance = rng.pick([0, n - 1]);
  const degree = new Uint8Array(n),
    order = new Uint8Array(n),
    linked = new Uint8Array(n * n);
  const links: [number, number][] = [];
  function join(a: number, b: number) {
    links.push([a, b]);
    degree[a]++;
    degree[b]++;
    linked[a * n + b] = linked[b * n + a] = 1;
  }
  const stack = [entrance];
  while (stack.length) {
    const a = stack.at(-1)!,
      r = rooms[a]!;
    let best = Infinity,
      b = -1;
    for (const i of adjacent[a]!) {
      if (degree[i]) continue;
      const q = rooms[i]!;
      const score =
        (Math.abs(q.center.x - r.center.x) * axis + Math.abs(q.center.y - r.center.y) / axis) *
        (0.7 + 0.6 * rng.next()) *
        (r.district === q.district ? 0.63 : 1);
      if (score < best) {
        best = score;
        b = i;
      }
    }
    if (b < 0) {
      stack.pop();
      continue;
    }
    join(a, b);
    order[b] = links.length;
    stack.push(b);
  }
  // Prefer a short physical shortcut across a long section of the walk.
  const chords: { a: number; b: number; value: number }[] = [];
  for (let a = 0; a < n; a++)
    for (const b of adjacent[a]!)
      if (b > a && !linked[a * n + b]) {
        const r = rooms[a]!.center,
          q = rooms[b]!.center;
        chords.push({
          a,
          b,
          value:
            Math.abs(order[a]! - order[b]!) / (Math.abs(q.x - r.x) + Math.abs(q.y - r.y)) +
            rng.next() * 0.3,
        });
      }
  const target = n - 1 + Math.max(1, Math.round(n * rate));
  while (
    chords.length &&
    (links.length < target || degree.filter((d) => d > 1).length < 6 || degree[entrance] === 1)
  ) {
    let k = 0,
      best = -Infinity;
    for (let i = 0; i < chords.length; i++) {
      const { a, b, value } = chords[i]!;
      const score =
        value +
        (degree[a] === 1 ? 1 : 0) +
        (degree[b] === 1 ? 1 : 0) -
        (degree[a] >= 4 || degree[b] >= 4 ? 5 : 0);
      if (score > best) {
        best = score;
        k = i;
      }
    }
    const { a, b } = chords.splice(k, 1)[0]!;
    join(a, b);
  }
  return { entrance, links };
}
// Four corner shrines on a continuous lap. Either gallery can lead back to
// the gate, and the first edge makes it face the player at spawn.
function circuit(rng: SeededRandom, options: NormalizedDungeonOptions) {
  const rooms: DungeonRoom[] = [];
  const turns = rng.integer(0, 3);
  const near = rng.integer(8, 9);
  const far = -rng.integer(10, 13);
  function room(x: number, y: number, size: number, shape: number) {
    for (let i = 0; i < turns; i++) [x, y] = [-y, x];
    const center = { x: (options.width >> 1) + x, y: (options.height >> 1) + y };
    const id = rooms.length;
    rooms.push({
      id,
      center,
      x: center.x - (size >> 1),
      y: center.y - (size >> 1),
      width: size,
      height: size,
      shape,
      role: "room",
    });
    return id;
  }
  const start = room(0, near, 5, 2);
  const gate = room(0, 0, 5, 2);
  const links: [number, number][] = [[start, gate]];
  // Leave one side uninterrupted. A long run between two shrines contrasts
  // with the two shorter routes through the inner court.
  const longSide = rng.pick([-1, 0, 1]);
  const firstSide = rng.pick([-1, 1]);
  const ends: number[] = [];
  for (const side of [-1, 1]) {
    // Put the first shrine close by. Save the long, unbroken sprint
    // for the return to the entrance and the final turn toward the gate.
    const x = side * (side === firstSide ? 9 : rng.integer(14, 15));
    const first = room(x, near, 5, rng.integer(0, 2));
    // Bend the end of the long hall, or stagger the two rear shrines
    // when the uninterrupted crossing runs along the back wall.
    const endX = side === longSide ? side * rng.integer(10, 14) : x;
    const endY = longSide === 0 && side === firstSide ? far - rng.integer(1, 2) : far;
    const last = room(endX, endY, rng.pick([5, 7]), rng.pick([0, 2, 3]));
    links.push([start, first]);
    if (side === longSide) {
      links.push([first, last]);
    } else {
      const gallery = room(x, 0, near === 8 ? 5 : rng.pick([5, 7]), 3);
      links.push([first, gallery], [gallery, last], [gallery, gate]);
    }
    ends.push(last);
  }
  if (longSide === 0) links.push([ends[0]!, ends[1]!]);
  else {
    const gallery = room(0, far, 5, 2);
    links.push([ends[0]!, gallery], [gallery, ends[1]!], [gallery, gate]);
  }
  return { rooms, links, start, gate };
}

export function buildLayout(seed: string, options: NormalizedDungeonOptions): DungeonData {
  const rng = createSeededRandom(seed + "|" + (options.biome ?? "ancient"));
  if (options.circuit === "campaign") {
    const { rooms, links, keyRooms, entrance, exit, galleries } = campaignPlan(rng, options);
    const dungeon = assemble(seed, options, rooms, links, entrance, exit, keyRooms, galleries);
    dressCircuit(dungeon, keyRooms);
    digHiddenRoom(dungeon);
    return dungeon;
  }
  if (options.circuit) {
    const { rooms, links, start, gate } = circuit(rng, options);
    return assemble(seed, options, rooms, links, start, gate);
  }
  const { rooms, adjacent, style } = districts(options, rng);
  const { entrance, links } = trail(
    rooms,
    adjacent,
    rng,
    options.extraConnectionRate + style.loops,
    style.axis,
  );
  return assemble(seed, options, rooms, links, entrance);
}
function carveRoom(room: DungeonRoom, shape: number, ids: Int16Array, stride: number) {
  const { x, y, width: w, height: h, center, id } = room;
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const dx = i - center.x,
        dy = j - center.y;
      // Keep both firing axes and the 3x3 objective pad open.
      if (dx && dy && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        if (shape >= 5 && !insideRoom(shape, dx, dy, w >> 1, h >> 1)) continue;
        if (shape === 1 && dx >= 2 && dy >= 1) continue; // L
        if (shape === 2 && Math.abs(dx) >= 2 && Math.abs(dy) >= 2) continue; // alcoves
        if (shape === 3 && Math.abs(dx) === 2 && Math.abs(dy) === 2 && w >= 7 && h >= 7) continue; // pillars
        if (shape === 4 && dx === 2 && Math.abs(dy) < h / 2 - 1 && w >= 7) continue; // split arena
      }
      ids[j * stride + i] = id;
    }
}

// All rooms keep a one-cell buffer. Only the two selected door throats
// cross that buffer. An edit can route around any intervening rooms.
export function assemble(
  seed: string,
  options: NormalizedDungeonOptions,
  rooms: DungeonRoom[],
  links: [number, number][],
  entrance: number,
  exitId?: number,
  shrines?: number[],
  galleries?: ReadonlySet<number>,
): DungeonData {
  const { width, height } = options,
    area = width * height;
  const ids = new Int16Array(area).fill(-1),
    corridors = new Uint8Array(area);
  const doorways: DungeonDoorway[] = [],
    routes: GridCell[][] = [],
    edges: DungeonEdge[] = [];
  const blocked = new Uint8Array(area),
    prev = new Int32Array(area),
    seen = new Uint16Array(area),
    work = new Int32Array(area);
  const at = (x: number, y: number) => x + y * width;
  for (let i = 0; i < area; i += width) blocked[i] = blocked[i + width - 1] = 1;
  blocked.fill(1, 0, width);
  blocked.fill(1, area - width);
  const byId: DungeonRoom[] = [];
  const parent = new Uint16Array(256); // Editable room IDs are bytes.
  const ports: number[][] = [];
  for (const r of rooms) {
    byId[r.id] = r;
    parent[r.id] = r.id;
    carveRoom(r, r.shape ?? 0, ids, width);
    for (let y = r.y - 1; y <= r.y + r.height; y++)
      blocked.fill(1, at(r.x - 1, y), at(r.x + r.width + 1, y));
    const { x, y } = r.center;
    ports[r.id] = [
      at(r.x + r.width + 1, y),
      at(r.x - 2, y),
      at(x, r.y + r.height + 1),
      at(x, r.y - 2),
    ];
  }

  function root(a: number) {
    while (parent[a] !== a) a = parent[a]!;
    return a;
  }
  const offsets4 = [1, -1, width, -width];
  // Reserve individual openings, preferring the side facing the next district.
  // Offset a second door along its wall only where the room mask allows it.
  function port(room: DungeonRoom, other: GridCell) {
    const bases = ports[room.id]!;
    let best = Infinity,
      chosen = -1,
      step = 0;
    for (let offset = 0; offset <= 2; offset++) {
      for (let k = 0; k < 4; k++) {
        const dir = offsets4[k]!;
        const pos = bases[k]! + (offset === 0 ? 0 : offset === 1 ? -1 : 1) * (k < 2 ? width : 1);
        if (blocked[pos] || corridors[pos - dir] || ids[pos - 2 * dir] !== room.id) continue;
        if (offset && room.shape === 4 && dir === 1 && room.width >= 7) continue;
        const score =
          Math.abs((pos % width) - other.x) +
          Math.abs(Math.floor(pos / width) - other.y) +
          (offset ? 6 : 0);
        if (score < best) {
          best = score;
          chosen = pos;
          step = dir;
        }
      }
    }
    if (chosen < 0) throw Error("No free doorway. Remove a link first.");
    return { pos: chosen, step };
  }
  // Try two elbows before searching around obstacles. In a generated
  // district most neighbors can be joined without visiting the whole parcel.
  function elbow(start: number, end: number, horizontal: boolean, line: number[]) {
    let pos = start;
    line.length = 0;
    line.push(pos);
    for (let j = 0; j < 2; j++) {
      const xFirst = horizontal === (j === 0);
      const delta = xFirst
        ? (end % width) - (pos % width)
        : Math.floor(end / width) - Math.floor(pos / width);
      const step = Math.sign(delta) * (xFirst ? 1 : width);
      for (let k = 0; k < Math.abs(delta); k++) {
        pos += step;
        if (blocked[pos]) return false;
        line.push(pos);
      }
    }
    return true;
  }

  const style = ecology[options.biome ?? "ancient"];
  for (let edgeIndex = 0; edgeIndex < links.length; edgeIndex++) {
    const [left, right] = links[edgeIndex]!;
    const a = byId[left]!,
      b = byId[right]!;
    const tree = root(left) !== root(right);
    if (tree) parent[root(left)] = root(right);
    edges.push({
      left,
      right,
      kind: tree ? "tree" : "loop",
      distance: (a.center.x - b.center.x) ** 2 + (a.center.y - b.center.y) ** 2,
    });
    const src = port(a, b.center),
      dst = port(b, a.center);
    const end = dst.pos,
      line: number[] = [];
    if (!elbow(src.pos, end, true, line) && !elbow(src.pos, end, false, line)) {
      const stamp = edgeIndex + 1;
      let size = 1;
      prev[src.pos] = -1;
      seen[src.pos] = stamp;
      work[0] = src.pos;
      for (let j = 0; j < size && seen[end] !== stamp; j++) {
        const i = work[j]!;
        for (let k = 0; k < 4; k++) {
          const t = i + offsets4[k]!;
          if (blocked[t] || seen[t] === stamp) continue;
          seen[t] = stamp;
          prev[t] = i;
          work[size++] = t;
        }
      }
      if (seen[end] !== stamp) throw Error("No clear passage between rooms");
      line.length = 0;
      for (let i = end; i >= 0; i = prev[i]!) line.push(i);
      line.reverse();
    }
    const cell = (i: number) => ({ x: i % width, y: Math.floor(i / width) });
    function door(
      r: DungeonRoom,
      { pos: i, step }: { pos: number; step: number },
      connectedRoomId: number,
    ) {
      const dx = step === 1 || step === -1 ? step : 0,
        dy = dx ? 0 : step < 0 ? -1 : 1;
      doorways.push({
        edgeIndex,
        roomId: r.id,
        connectedRoomId,
        cell: cell(i - 2 * step),
        outside: cell(i - step),
        outDx: dx,
        outDy: dy,
      });
      corridors[i - step] = 1;
      const stub: number[] = [];
      const center = at(r.center.x, r.center.y);
      let p = dx ? at(r.center.x, Math.floor(i / width)) : at(i % width, r.center.y);
      if (p !== center) stub.push(center);
      for (; p !== i; p += step) stub.push(p);
      return stub;
    }
    const start = door(a, src, right),
      finish = door(b, dst, left);
    const radius =
      tree && edgeIndex % style.interval === 0 ? Math.max(1, options.corridorRadius) : 0;
    const shaped = options.circuit === "campaign" && options.biome !== "ancient";
    if (!shaped)
      for (const pos of line) {
        corridors[pos] = 1;
        for (let i = 1; i <= radius; i++)
          for (let k = 0; k < 4; k++) {
            const step = offsets4[k]!;
            const q = pos + i * step;
            if (
              q > 0 &&
              q < area &&
              !blocked[q] &&
              !blocked[q - step] &&
              Math.abs((q % width) - (pos % width)) <= i
            )
              corridors[q] = 1;
          }
      }
    const route = start.map(cell);
    for (const pos of line) route.push(cell(pos));
    for (let i = finish.length - 1; i >= 0; i--) route.push(cell(finish[i]!));
    // Keep both gateposts visible. Widen the nave and the two-way bridge
    // so a pursuer cannot block a mandatory return trip.
    if (shaped) {
      openPassage(
        route,
        width,
        corridors,
        ids,
        options.biome!,
        edgeIndex,
        galleries!.has(edgeIndex),
      );
    } else if (galleries?.has(edgeIndex)) {
      const tangent = src.step === 1 || src.step === -1 ? width : 1;
      for (const c of route)
        for (const dir of [-1, 1]) {
          const pos = at(c.x, c.y) + dir * tangent;
          if (ids[pos] < 0) corridors[pos] = 1;
        }
    }
    routes.push(route);
  }
  if (rooms.some((r) => root(r.id) !== root(entrance))) throw Error("All rooms must be connected");
  const flat = blocked.fill(0);
  let floorCount = 0;
  for (let i = 0; i < area; i++)
    if (ids[i] >= 0 || corridors[i]) {
      flat[i] = 1;
      floorCount++;
    }
  // Reuse the passage search buffers once the last route is fixed.
  const distances = prev.fill(-1),
    queue = work;
  const index = ({ x, y }: GridCell) => y * width + x;
  const spawn = { ...byId[entrance]!.center };
  queue[0] = index(spawn);
  distances[queue[0]] = 0;
  let tail = 1;
  const offsets = [1, -1, width, -width];
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!;
    for (let k = 0; k < 4; k++) {
      const next = i + offsets[k]!;
      if (!flat[next] || distances[next] >= 0) continue;
      distances[next] = distances[i] + 1;
      queue[tail++] = next;
    }
  }
  if (tail !== floorCount) throw new Error("Disconnected floor " + seed);
  const goal =
    exitId === undefined
      ? rooms.reduce((a, b) => (distances[index(a.center)] >= distances[index(b.center)] ? a : b))
      : byId[exitId]!;
  const exit = { ...goal.center };
  byId[entrance]!.role = "entrance";
  goal.role = "exit";
  const beats = roomBeats(rooms, edges, entrance, goal.id, shrines);
  const grid = Array.from({ length: height }, (_, y) => flat.subarray(y * width, (y + 1) * width));
  let signature = 0;
  for (let i = 0; i < area; i++) signature = Math.imul(signature ^ flat[i], 16777619);
  return {
    seed,
    decoration: furnish(
      rooms,
      beats,
      ids,
      width,
      options.biome ?? "ancient",
      seed,
      doorways,
      options.decorDensity,
    ),
    seedHash: hashSeed(seed),
    options,
    width,
    height,
    rooms,
    edges,
    spawn,
    exit,
    grid,
    distances,
    beats,
    entranceRoomId: entrance,
    exitRoomId: goal.id,
    topologySignature: entrance + ">" + goal.id + ":" + (signature >>> 0).toString(16),
    topology: { roomIds: ids, corridors, doorways, routes },
    stats: {
      roomCount: rooms.length,
      floorCount,
      reachableFloorCount: tail,
      edgeCount: edges.length,
      loopCount: edges.length - rooms.length + 1,
      exitDistance: distances[index(exit)],
    },
  };
}
