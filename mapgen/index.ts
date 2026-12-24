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

// Each district has an inset room and an empty border. Neighboring borders
// form private lanes, so bends never have to tunnel through another room.
function districts(o: NormalizedDungeonOptions, rng: SeededRandom) {
  const { width, height, roomTarget, minRoomSize, maxRoomSize } = o;
  const margin = 2;
  const pitch = Math.min(minRoomSize + 2 * margin, Math.floor(Math.min(width, height) / 3));
  const maxCols = Math.floor(width / pitch),
    maxRows = Math.floor(height / pitch);
  const count = Math.min(roomTarget, maxCols * maxRows);
  let cols = 1,
    best = Infinity;
  for (let c = Math.ceil(count / maxRows); c <= Math.min(count, maxCols); c++) {
    const rows = Math.ceil(count / c);
    const score =
      Math.abs(width / c - height / rows) +
      (c * rows - count) * 1.2 +
      (count % c === 1 && count > 3 ? 9 : 0);
    if (score < best) {
      best = score;
      cols = c;
    }
  }
  const rows = Math.ceil(count / cols);
  const rooms: DungeonRoom[] = [];
  // The outer pair has fixed landings across sibling floors. The rest
  // can shift independently inside their district.
  function span(i: number, length: number, parts: number, landing: boolean) {
    const origin = Math.floor((length * i) / parts);
    const extent = Math.floor((length * (i + 1)) / parts) - origin;
    const inset = Math.max(
      margin,
      Math.min(o.roomPadding + 1, Math.floor((extent - minRoomSize) / 2)),
    );
    const space = extent - 2 * inset;
    const cap = Math.min(maxRoomSize, space);
    const size = landing ? cap : rng.integer(Math.min(minRoomSize, space), cap);
    const shift = landing ? (space - size) >> 1 : rng.integer(0, space - size);
    return [origin + inset + shift, size] as const;
  }
  for (let id = 0; id < count; id++) {
    const landing = id === 0 || id === count - 1;
    const [x, w] = span(id % cols, width, cols, landing);
    const [y, h] = span(Math.floor(id / cols), height, rows, landing);
    rooms.push({
      id,
      x,
      y,
      width: w,
      height: h,
      center: { x: x + (w >> 1), y: y + (h >> 1) },
      role: "room",
    });
  }
  return { rooms, cols };
}

// Wind a depth-first trail through the districts, then reconnect selected
// neighbors. A leaf never has to carry a stone on a campaign-sized floor.
function trail(rooms: DungeonRoom[], cols: number, rng: SeededRandom, rate: number) {
  const n = rooms.length,
    degree = new Uint8Array(n),
    linked = new Uint8Array(n * n);
  const edges: DungeonEdge[] = [];
  const neighbors = (id: number) =>
    [id - cols, id + cols, id % cols ? id - 1 : -1, (id + 1) % cols ? id + 1 : -1].filter(
      (i) => i >= 0 && i < n,
    );
  function join(a: number, b: number, kind: DungeonEdge["kind"]) {
    const left = Math.min(a, b),
      right = Math.max(a, b);
    const p = rooms[left]!.center,
      q = rooms[right]!.center;
    edges.push({ left, right, kind, distance: (q.x - p.x) ** 2 + (q.y - p.y) ** 2 });
    degree[a]++;
    degree[b]++;
    linked[a * n + b] = linked[b * n + a] = 1;
  }
  const entrance = rng.pick(
    [0, cols - 1, n - 1, Math.floor((n - 1) / cols) * cols].map((id) => id % n),
  );
  const stack = [entrance];
  while (stack.length) {
    const id = stack[stack.length - 1]!;
    const choices = neighbors(id).filter((i) => !degree[i]);
    if (!choices.length) {
      stack.pop();
      continue;
    }
    const next = rng.pick(choices);
    join(id, next, "tree");
    stack.push(next);
  }
  const chords: number[] = [];
  for (let i = 0; i < n; i++)
    for (const j of neighbors(i)) if (j > i && !linked[i * n + j]) chords.push(i * n + j);
  let needed = Math.max(1, Math.round(n * rate));
  let through = degree.reduce((sum, d) => sum + Number(d > 1), 0);
  while (chords.length && (needed > 0 || through < 6 || degree[entrance] === 1)) {
    let best = -1,
      choice = 0;
    for (let k = 0; k < chords.length; k++) {
      const a = Math.floor(chords[k]! / n),
        b = chords[k]! % n;
      const score =
        rng.next() +
        (degree[a] === 1 ? 0.6 : 0) +
        (degree[b] === 1 ? 0.6 : 0) +
        (degree[entrance] === 1 && (a === entrance || b === entrance) ? 2 : 0);
      if (score > best) {
        best = score;
        choice = k;
      }
    }
    const key = chords.splice(choice, 1)[0]!,
      a = Math.floor(key / n),
      b = key % n;
    through += Number(degree[a] === 1) + Number(degree[b] === 1);
    join(a, b, "loop");
    needed--;
  }
  return { entrance, edges };
}

function carveRoom(room: DungeonRoom, shape: number, ids: Int16Array, stride: number) {
  const { x, y, width: w, height: h, center, id } = room;
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const dx = i - center.x,
        dy = j - center.y;
      // Keep both firing axes and the 3x3 objective pad open.
      if (dx && dy && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        if (shape === 1 && dx >= 2 && dy >= 1) continue; // L
        if (shape === 2 && Math.abs(dx) >= 2 && Math.abs(dy) >= 2) continue; // alcoves
        if (shape === 3 && Math.abs(dx) === 2 && Math.abs(dy) === 2 && w >= 7 && h >= 7) continue; // pillars
        if (shape === 4 && dx === 2 && Math.abs(dy) < h / 2 - 1 && w >= 7) continue; // split arena
      }
      ids[j * stride + i] = id;
    }
}

export function buildLayout(seed: string, options: NormalizedDungeonOptions): DungeonData {
  const { width, height, corridorRadius } = options,
    area = width * height;
  const rng = createSeededRandom(seed);
  const { rooms, cols } = districts(options, rng);
  const { edges, entrance } = trail(rooms, cols, rng, options.extraConnectionRate);
  const ids = new Int16Array(area).fill(-1),
    corridors = new Uint8Array(area);
  const doorways: DungeonDoorway[] = [],
    routes: GridCell[][] = [];
  for (const room of rooms)
    carveRoom(
      room,
      room.id === 0 || room.id === rooms.length - 1 ? 0 : rng.integer(0, 4),
      ids,
      width,
    );
  // A single-width throat at each door opens into a wider dogleg. Bend
  // only inside the gap between the two bounding boxes.
  for (const [edgeIndex, { left, right }] of edges.entries()) {
    const a = rooms[left]!,
      b = rooms[right]!,
      horizontal = Math.floor(left / cols) === Math.floor(right / cols);
    const dx = horizontal ? 1 : 0,
      dy = horizontal ? 0 : 1;
    const first = horizontal ? a.x + a.width - 1 : a.y + a.height - 1;
    const last = horizontal ? b.x : b.y;
    const project = (u: number, v: number) => (horizontal ? { x: u, y: v } : { x: v, y: u });
    const v0 = horizontal ? a.center.y : a.center.x,
      v1 = horizontal ? b.center.y : b.center.x;
    const bend = rng.integer(first + 2, last - 2);
    doorways.push(
      {
        edgeIndex,
        roomId: left,
        connectedRoomId: right,
        cell: project(first, v0),
        outside: project(first + 1, v0),
        outDx: dx,
        outDy: dy,
      },
      {
        edgeIndex,
        roomId: right,
        connectedRoomId: left,
        cell: project(last, v1),
        outside: project(last - 1, v1),
        outDx: dx ? -1 : 0,
        outDy: dy ? -1 : 0,
      },
    );
    const route: GridCell[] = [];
    const mark = (u: number, v: number) => {
      const p = project(u, v);
      route.push(p);
      if (u <= first || u >= last) return;
      const radius = Math.min(
        corridorRadius,
        u - first - 1,
        last - u - 1,
        Math.floor(Math.min(a.width, a.height, b.width, b.height) / 2),
      );
      for (let d = -radius; d <= radius; d++)
        corridors[p.y * width + p.x + d * (horizontal ? width : 1)] = 1;
    };
    for (let u = horizontal ? a.center.x : a.center.y; u <= bend; u++) mark(u, v0);
    for (let v = v0; v !== v1;) {
      v += Math.sign(v1 - v0);
      mark(bend, v);
    }
    for (let u = bend + 1; u <= (horizontal ? b.center.x : b.center.y); u++) mark(u, v1);
    routes.push(route);
  }

  const flat = new Uint8Array(area);
  let floorCount = 0;
  for (let i = 0; i < area; i++)
    if (ids[i] >= 0 || corridors[i]) {
      flat[i] = 1;
      floorCount++;
    }
  const distances = new Int32Array(area).fill(-1),
    queue = new Int32Array(area);
  const index = ({ x, y }: GridCell) => y * width + x;
  const spawn = { ...rooms[entrance]!.center };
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
  const goal = rooms.reduce((a, b) =>
    distances[index(a.center)] >= distances[index(b.center)] ? a : b,
  );
  const exit = { ...goal.center };
  rooms[entrance]!.role = "entrance";
  goal.role = "exit";
  const beats = roomBeats(rooms, edges, entrance, goal.id);
  const grid = Array.from({ length: height }, (_, y) => flat.subarray(y * width, (y + 1) * width));
  let signature = 0;
  for (let i = 0; i < area; i++) signature = Math.imul(signature ^ flat[i], 16777619);
  return {
    seed,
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
