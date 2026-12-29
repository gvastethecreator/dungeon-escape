import { profiles } from "./architecture";
import type { SeededRandom } from "../src/core/random";
import type {
  DungeonRoom,
  NormalizedDungeonOptions,
  DungeonData,
  Decoration,
} from "../src/dungeon/types";
import type { BiomeId } from "../src/systems/BiomeIdentity";

// Each row of the plan uses one character per room and dots for gaps.
// A path joins successive rooms (SG is implicit), and each group
// of shrine sites contributes one key. S faces G, even after a reflection.
const districts: Record<
  Exclude<BiomeId, "ancient">,
  {
    plan: string;
    paths: string;
    shrines: string;
    shortcut: string;
    pitch: number;
    wide?: string;
  }
> = {
  molten: {
    plan: "ABG.. DCSEF ..HIJ",
    paths: "ABG SCDA SEFJIHS BC",
    shrines: "B CD E I",
    shortcut: "EI",
    pitch: 8,
  },
  frost: {
    plan: "ABCD EFSH IJGK",
    paths: "ABCD AEIJF HKGJ FS SH CS BF DH",
    shrines: "AI F BC HK",
    shortcut: "EF",
    pitch: 11,
  },
  grim: {
    plan: "ABC.DE FHSIJK .LG...",
    paths: "ABCSHFA HLG SIJDEKJ",
    shrines: "BC H I JK",
    wide: "SI",
    shortcut: "BH",
    pitch: 8,
  },
  verdant: {
    plan: ".AB.. CDSEF HIGJK ..LM.",
    paths: "ABSD CD IHC AD SEJGI EFKJ JMLG",
    shrines: "B CI EF JM",
    shortcut: "DI",
    pitch: 10,
  },
  ash: {
    plan: "ABC... GSDE.. ..FHI. ...JKL ....MN",
    paths: "GABCDS DEHFD HIK HJK KMNLK",
    shrines: "AB EF IJ MN",
    shortcut: "BS",
    pitch: 10,
  },
  iron: {
    plan: "AB.CDO ESHIJK FG.LMN",
    paths: "AESHIJK BA BS EF FG CI CD DJ ILMN NK DOK",
    shrines: "AB F CL KN",
    wide: "ESHIJK",
    shortcut: "JM",
    pitch: 10,
  },
  obsidian: {
    plan: "ABCD. EFGHI JKS.L MNOPQ",
    paths: "ABCDHILQPONMJEA FGH KFE KSO JK",
    shrines: "AB I NO F",
    shortcut: "BF",
    pitch: 10,
  },
  sunken: {
    plan: "ABCDE F.H.I JKSLM N.G.O P.RUT",
    paths: "ABCDEIMOTURPNJFA CHS GR JKSLM",
    shrines: "H JK LM R",
    shortcut: "BK",
    pitch: 10,
  },
  fungal: {
    plan: "..AB.. ..CD.. EFSGHI JKLMNO .UPQV. ..RT..",
    paths: "ABDCA CS DG EFSL JKLMNO EJ FK GHI IO HN LPRTQM KUP NVQ",
    shrines: "C EF HI PQ",
    shortcut: "GM",
    pitch: 10,
  },
  // Two concentric circuits. Four spokes let the player cut back to the
  // gate from either side of each shrine without reversing down a dead end.
  inferno: {
    plan: "ABCDE FHSIJ KLGMN OPQRT",
    paths: "ABCDEJNTRQPOKFA HSIMGLH BH DI LP MR",
    wide: "ABCDEJNTRQPOKFA HSIMGLH",
    shrines: "AFB DEJ NTR KOP",
    shortcut: "GQ",
    pitch: 12,
  },
  backrooms: {
    plan: "ABCD... HIJKLMN O.PQ.RT UVWXYZ0 123GS45 ...6789",
    paths:
      "ABCD AH HIJKLMN DK HOU UVWXYZ0 NT0 123G S45 6789 59 JPW KQX MRZ U1 W3 G6 S7 48 05 V2 PQ YS XG Z4",
    shrines: "I PQ MR 78",
    shortcut: "BI",
    pitch: 9,
  },
};

function district(
  rng: SeededRandom,
  options: NormalizedDungeonOptions,
  biome: Exclude<BiomeId, "ancient">,
) {
  const { plan, paths, shrines, shortcut, pitch, wide } = districts[biome];
  const rows = plan.split(" ");
  const turns = rng.integer(0, 3);
  const flip = rng.pick([-1, 1]);
  const axis = (count: number, limit: number) => {
    const line = [0];
    const cap = Math.floor((limit - 9) / (count - 1));
    while (line.length < count)
      line.push(line.at(-1)! + rng.integer(Math.max(8, pitch - 2), Math.min(pitch + 2, cap)));
    return line.map((p) => p - (line.at(-1)! >> 1));
  };
  const xs = axis(rows[0]!.length, turns % 2 ? options.height : options.width);
  const ys = axis(rows.length, turns % 2 ? options.width : options.height);
  const rooms: DungeonRoom[] = [],
    links: [number, number][] = [];
  const ids = new Map<string, number>();
  const palette = profiles[biome];
  const tight = biome === "iron" || biome === "sunken" || biome === "ash";
  for (const [j, row] of rows.entries())
    for (const [i, c] of [...row].entries()) {
      if (c === ".") continue;
      let x = xs[i]! * flip,
        y = ys[j]!;
      for (let turn = 0; turn < turns; turn++) [x, y] = [-y, x];
      const center = { x: (options.width >> 1) + x, y: (options.height >> 1) + y };
      const id = rooms.length;
      ids.set(c, id);

      const width = rng.pick(tight ? [5, 7, 7] : [7, 7, 9]),
        height = rng.pick(tight ? [5, 7, 7] : [7, 9, 9]);
      const offset = c === "S" || c === "G" ? 0 : rng.integer(0, 2);
      const shape = palette[(i + j + offset) % 3]!;
      rooms.push({
        id,
        center,
        x: center.x - (width >> 1),
        y: center.y - (height >> 1),
        width,
        height,
        shape,
        role: "room",
      });
    }
  const at = (c: string) => ids.get(c)!;
  const galleries = new Set([0]);
  const lanes = ["SG", ...paths.split(" ")];
  if (rng.chance(0.5)) lanes.push(shortcut);
  for (const lane of lanes) {
    for (let i = 1; i < lane.length; i++) {
      if (wide?.includes(lane.slice(i - 1, i + 1))) galleries.add(links.length);
      links.push([at(lane[i - 1]!), at(lane[i]!)]);
    }
  }
  const keyRooms = shrines.split(" ").map((group) => at(rng.pick([...group])));
  // Leave a cut through the southern spoke on an all-corner Inferno roll.
  // Moving O to P keeps the same quadrant and consumes no extra random draw.
  if (biome === "inferno" && [..."AETO"].every((c, i) => keyRooms[i] === at(c))) {
    keyRooms[3] = at("P");
  }
  assignKeyDistances(rooms, links, keyRooms, at("S"));
  if (biome === "backrooms" || biome === "ash") {
    for (const axis of ["x", "y"] as const) {
      const positions = [...new Set(rooms.map((room) => room.center[axis]))].sort((a, b) => a - b);
      const middle = axis === "x" ? options.width >> 1 : options.height >> 1;
      const spacing = biome === "ash" ? 9 : 8;
      for (const room of rooms)
        room.center[axis] =
          middle +
          Math.round((positions.indexOf(room.center[axis]) - (positions.length - 1) / 2) * spacing);
    }
  }
  fitRooms(rooms, links, palette, options);
  return { rooms, links, galleries, keyRooms, entrance: at("S"), exit: at("G") };
}

function assignKeyDistances(
  rooms: DungeonRoom[],
  links: [number, number][],
  keyRooms: number[],
  entrance: number,
) {
  // Assign key identities by the uncompressed graph distances. A bend or
  // shorter office corridor must not swap two keys on an existing seed.
  const cost = rooms.map(() => Infinity);
  cost[entrance] = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (const [a, b] of links) {
      const l = rooms[a]!.center,
        r = rooms[b]!.center;
      const length = Math.abs(l.x - r.x) + Math.abs(l.y - r.y);
      if (cost[a]! + length < cost[b]!) {
        cost[b] = cost[a]! + length;
        changed = true;
      }
      if (cost[b]! + length < cost[a]!) {
        cost[a] = cost[b]! + length;
        changed = true;
      }
    }
  }
  for (const id of keyRooms) rooms[id]!.keyDistance = cost[id]!;
}

function fitRooms(
  rooms: DungeonRoom[],
  links: [number, number][],
  palette: readonly number[],
  options: NormalizedDungeonOptions,
) {
  // Nonadjacent rooms must not gain an opening when they expand.
  for (const r of rooms) {
    for (const axis of ["x", "y"] as const) {
      const key = axis === "x" ? "width" : "height";
      const limit = axis === "x" ? options.width : options.height;
      const center = r.center[axis];
      let radius = Math.min(r[key] >> 1, center - 1, limit - center - 2);
      for (const other of rooms) {
        const span = Math.abs(center - other.center[axis]);
        if (span) radius = Math.min(radius, (span - 2) >> 1);
      }
      r[key] = 2 * radius + 1;
      r[axis] = center - radius;
    }
  }
  // Keep three empty tiles between facing doors, even across a short span.
  for (const [a, b] of links) {
    const l = rooms[a]!,
      r = rooms[b]!;
    const distance = Math.abs(l.center.x - r.center.x) + Math.abs(l.center.y - r.center.y);
    const horizontal = l.center.y === r.center.y;
    const size = horizontal ? "width" : "height";
    const start = horizontal ? "x" : "y";
    for (const room of [r, l]) {
      if ((l[size] + r[size]) / 2 <= distance - 3) break;
      if (room[size] > 5) {
        room[size] -= 2;
        room[start]++;
      }
    }
  }
  // Row-major IDs put at most two neighbours (above and left) before
  // each room. A palette of three always has an unused silhouette.
  for (const room of rooms) {
    const used = new Set<number>();
    for (const [a, b] of links) {
      if (a !== room.id && b !== room.id) continue;
      const other = rooms[a === room.id ? b : a]!;
      if (other.id < room.id && other.width === room.width && other.height === room.height)
        used.add(other.shape!);
    }
    if (used.has(room.shape!)) room.shape = palette.find((shape) => !used.has(shape))!;
  }
}

export function campaignPlan(rng: SeededRandom, options: NormalizedDungeonOptions) {
  const biome = options.biome!;
  if (biome !== "ancient") return district(rng, options, biome);
  const cols = 2,
    rows = 2;
  const turns = rng.integer(0, 3),
    mirror = rng.pick([-1, 1]);
  // Preserve the two unused random draws of the original Ancient layout.
  rng.integer(9, 11);
  const xs = [0, 9, 9 + rng.integer(14, 15)];
  const ys = [0, 8, 9 + rng.integer(9, 11)];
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
    const size = id === 0 ? 3 : 5;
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
  const keyRooms = [room(0, 0), room(0, rows), room(cols, rows), room(cols, 0)];
  rng.chance(0.5); // Keep the approved Ancient seed sequence.
  // A missing intermediate room leaves one long passage between the shrines.
  const straight = rng.pick([0, 1, 2]);
  const perimeter: Point[] = [];
  for (let i = 0; i < cols; i++) perimeter.push([i, 0]);
  for (let j = 0; j < rows; j++) if (j !== 1 || straight !== 2) perimeter.push([cols, j]);
  for (let i = cols; i > 0; i--) if (i !== 1 || straight !== 1) perimeter.push([i, rows]);
  for (let j = rows; j > 0; j--) if (j !== 1 || straight !== 0) perimeter.push([0, j]);
  lane(...perimeter, [0, 0]);
  if (straight !== 0) lane(g, [0, 1]);
  if (straight !== 1) lane(g, [1, 2]);
  if (straight !== 2) lane(g, [2, 1]);
  return { rooms, links, galleries: new Set([0]), keyRooms, entrance: 0, exit: 1 };
}

// The arrangements sit on either side of the line of travel. Their silhouettes
// remain identifiable when approached from the other door.
export function dressCircuit(d: DungeonData, keyRooms: number[]) {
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
    case "inferno":
      landmarks[3] = "roots";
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
    const station = keyRooms.indexOf(r.id);
    if (station >= 0) {
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          const kind = landmarks[station]!;
          const rot = Math.atan2(-dx, -dy);
          add(r, x + dx, y + dy, kind === "campfire" && dx !== dy ? "urns" : kind, rot);
          if (kind === "banner") add(r, x + 2 * dx, y + dy, "pillar", rot);
        }
    } else if (r.role === "exit") {
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) add(r, x + dx, y + dy, "pillar", Math.atan2(-dx, -dy));
    } else if (r.role === "room") {
      for (const p of d.decoration ?? []) if (p.roomId === r.id) props.push(p);
    }
  }
  const entry = d.spawn,
    gate = d.exit;

  // A low trestle across a gallery. Either side stays open at ground level.
  if (biome === "ancient") {
    const galleries = d.rooms.filter((r) => r.role === "room" && !keyRooms.includes(r.id));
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
      add(
        d.rooms[d.exitRoomId]!,
        gate.x + nx * t,
        gate.y + ny * t,
        biome === "molten" ? "pool" : "lake",
      );
  }
  d.decoration = props;
}
