import type { SeededRandom } from "../src/core/random";
import type {
  DungeonRoom,
  NormalizedDungeonOptions,
  DungeonData,
  Decoration,
} from "../src/dungeon/types";
import type { BiomeId } from "../src/systems/BiomeIdentity";

// Counts are spans, not cells. The first two spans establish the entrance,
// the nearest shrine and the gate. Each other span can grow independently.
const spans: Record<BiomeId, [number, number, number]> = {
  ancient: [2, 2, 10],
  molten: [2, 3, 10],
  frost: [3, 2, 10],
  grim: [3, 3, 9],
  verdant: [3, 3, 11],
  ash: [4, 3, 10],
  iron: [3, 4, 11],
  obsidian: [4, 4, 11],
  sunken: [4, 4, 12],
  fungal: [5, 4, 12],
  backrooms: [7, 6, 11],
};

export function campaignPlan(rng: SeededRandom, options: NormalizedDungeonOptions) {
  const biome = options.biome!;
  const [cols, rows, pitch] = spans[biome];
  const turns = rng.integer(0, 3),
    mirror = rng.pick([-1, 1]);
  function axis(count: number, first: number, extra: number) {
    const line = [0, first];
    while (line.length <= count)
      line.push(line.at(-1)! + rng.integer(pitch - 1, pitch + 1) + extra);
    return line;
  }
  const xs = axis(cols, 9, 0);
  if (cols === 2) xs[2] = xs[1]! + rng.integer(14, 15);
  const ys = axis(rows, 8, biome === "ancient" ? 1 : 0);
  const rooms: DungeonRoom[] = [],
    links: [number, number][] = [];
  const sites = new Map<number, number>();
  function room(i: number, j: number) {
    const site = j * (cols + 1) + i;
    const existing = sites.get(site);
    if (existing !== undefined) return existing;
    let x = mirror * (xs[i]! - Math.floor(xs.at(-1)! / 2)),
      y = ys[j]! - Math.floor(ys.at(-1)! / 2);
    for (let turn = 0; turn < turns; turn++) [x, y] = [-y, x];
    const center = { x: (options.width >> 1) + x, y: (options.height >> 1) + y };
    const id = rooms.length;
    const size = id === 0 ? 3 : j <= 1 || pitch <= 10 ? 5 : rng.pick([5, 5, 7]);
    const shape = id < 2 ? 0 : rng.pick([0, 1, 2, 3]);
    rooms.push({
      id,
      center,
      shape,
      x: center.x - (size >> 1),
      y: center.y - (size >> 1),
      width: size,
      height: size,
      role: "room",
    });
    sites.set(site, id);
    return id;
  }
  type Point = [number, number];
  function lane(...points: Point[]) {
    const ids = points.map(([i, j]) => room(i, j));
    for (let k = 1; k < ids.length; k++) links.push([ids[k - 1]!, ids[k]!]);
  }
  const s: Point = [1, 0],
    g: Point = [1, 1];
  lane(s, g); // the portcullis faces the first connection
  const corners = [room(0, 0), room(0, rows), room(cols, rows), room(cols, 0)];
  const side = rng.chance(0.5) ? 0 : cols;
  // A missing intermediate room leaves one long passage between the shrines.
  const straight = biome === "ancient" ? rng.pick([0, 1, 2]) : -1;
  const perimeter: Point[] = [];
  for (let i = 0; i < cols; i++) perimeter.push([i, 0]);
  for (let j = 0; j < rows; j++) if (j !== 1 || straight !== 2) perimeter.push([cols, j]);
  for (let i = cols; i > 0; i--) if (i !== 1 || straight !== 1) perimeter.push([i, rows]);
  for (let j = rows; j > 0; j--) if (j !== 1 || straight !== 0) perimeter.push([0, j]);
  lane(...perimeter, [0, 0]);
  // Crossings share the same floor and collision graph as the perimeter.
  switch (biome) {
    case "ancient":
      if (straight !== 0) lane(g, [0, 1]);
      if (straight !== 1) lane(g, [1, 2]);
      if (straight !== 2) lane(g, [2, 1]);
      break;
    case "molten":
      lane([0, 1], g, [cols, 1]);
      lane(g, [1, rows]);
      break;
    case "frost":
      lane([0, 1], g, [2, 1], [cols, 1]);
      lane([2, 0], [2, 1], [2, rows]);
      break;
    case "grim":
      lane([side, 1], g, [1, rows]);
      break;
    case "verdant":
      lane([0, 1], g, [2, 1], [cols, 1]);
      lane(g, [1, rows]);
      lane([2, 1], [2, rows]);
      break;
    case "ash":
      lane(g, [cols, 1]);
      lane([0, 2], [cols, 2]);
      break;
    case "iron":
      lane(g, [1, 3], [1, rows]);
      lane([0, 3], [1, 3], [cols, 3]);
      break;
    case "obsidian":
      lane([0, 1], g, [3, 1], [3, rows]);
      lane([3, 1], [cols, 1]);
      break;
    case "sunken":
      lane([0, 1], g, [3, 1], [cols, 1]);
      lane(g, [1, 3], [3, 3], [3, 1]);
      lane([1, 3], [1, rows]);
      lane([3, 3], [3, rows]);
      break;
    case "fungal":
      lane(g, [1, 2], [3, 2], [4, 2], [cols, 2]);
      lane([0, 2], [1, 2]);
      lane([3, 0], [3, 2], [3, rows]);
      lane([4, 2], [4, rows]);
      break;
    case "backrooms":
      for (const y of [1, 4]) lane([0, y], [1, y], [3, y], [4, y], [6, y], [cols, y]);
      for (const x of [1, 3, 4, 6]) {
        if (x !== 1) lane([x, 0], [x, 1]);
        lane([x, 1], [x, 4], [x, rows]);
      }
  }
  // Port carving needs three free tiles between rooms. Two large rooms on
  // the short span would otherwise force the doors around a blind corner.
  for (const [a, b] of links) {
    const left = rooms[a]!;
    const right = rooms[b]!;
    if (left.width !== 7 || right.width !== 7) continue;
    const span =
      Math.abs(left.center.x - right.center.x) + Math.abs(left.center.y - right.center.y);
    if (span >= 10) continue;
    const gallery = corners.includes(a) ? right : left;
    gallery.width = gallery.height = 5;
    gallery.x++;
    gallery.y++;
  }
  return { rooms, links, corners };
}

// The arrangements sit on either side of the line of travel. Their silhouettes
// remain identifiable when approached from the other door.
export function dressCircuit(d: DungeonData, corners: number[]) {
  const props: Decoration[] = [];
  const biome = d.options.biome!;
  const landmarks = ["banner", "ossuary-cabinet", "campfire", "bookshelf"];
  // Local materials replace one station while preserving a different silhouette at each.
  switch (biome) {
    case "molten":
      landmarks[1] = "weapon-rack";
      break;
    case "frost":
      landmarks[0] = "shardIce";
      break;
    case "grim":
      landmarks[3] = "grave";
      break;
    case "verdant":
      landmarks[0] = "roots";
      break;
    case "ash":
      landmarks[1] = "sarco";
      break;
    case "iron":
      landmarks[3] = "weapon-rack";
      break;
    case "obsidian":
      landmarks[1] = "bossCrystal";
      break;
    case "sunken":
      landmarks[3] = "barrels";
      break;
    case "fungal":
      landmarks[2] = "roots";
      break;
    case "backrooms":
      landmarks[2] = "high-chair";
      break;
  }
  const add = (r: DungeonRoom, x: number, y: number, kind: string, rot = 0) => {
    if (d.grid[y]?.[x] === 1) props.push({ x, y, kind, rot, roomId: r.id });
  };
  for (const r of d.rooms) {
    const { x, y } = r.center;
    const corner = corners.indexOf(r.id);
    if (corner >= 0) {
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          const kind = landmarks[corner]!;
          const rot = Math.atan2(-dx, -dy);
          add(r, x + dx, y + dy, kind === "campfire" && dx !== dy ? "urns" : kind, rot);
          if (kind === "banner") add(r, x + 2 * dx, y + dy, "pillar", rot);
        }
    } else if (r.role === "exit") {
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) add(r, x + dx, y + dy, "shrineCrystal", Math.atan2(-dx, -dy));
    } else if (r.role === "room") {
      for (const p of d.decoration ?? []) if (p.roomId === r.id) props.push(p);
    }
  }
  const entry = d.spawn,
    gate = d.exit;

  // A low trestle across a gallery. Either side stays open at ground level.
  if (biome === "ancient") {
    const galleries = d.rooms.filter((r) => r.role === "room" && !corners.includes(r.id));
    const middle = galleries[0]!;
    const { x, y } = middle.center;
    const horizontal = d.grid[y]?.[middle.x - 1] && d.grid[y]?.[middle.x + middle.width];
    add(middle, x, y, "bench", horizontal ? Math.PI / 2 : 0);

    // The other gallery has an unoccupied back wall opposite the gate.
    // Its rack faces the court, one step behind the weapon and off the fast line.
    const armory = galleries[1]!;
    const dx = Math.sign(armory.center.x - gate.x);
    const dy = Math.sign(armory.center.y - gate.y);
    const seat = { x: armory.center.x + dx, y: armory.center.y + dy };
    d.shotgunSeat = seat;
    add(armory, seat.x + dx, seat.y + dy, "weapon-rack", Math.atan2(-dx, -dy));
  }
  if (biome === "molten" || biome === "sunken") {
    const nx = Math.sign(entry.x - gate.x),
      ny = Math.sign(entry.y - gate.y);
    const length = Math.hypot(entry.x - gate.x, entry.y - gate.y);
    for (let t = 3; t < length - 2; t++)
      add(d.rooms[1]!, gate.x + nx * t, gate.y + ny * t, biome === "molten" ? "pool" : "lake");
  }
  d.decoration = props;
}
