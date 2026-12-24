import { assemble } from "../../mapgen";
import { furnish } from "../../mapgen/ecology";
import { hashSeed } from "../core/random";
import { listBiomeIds, type BiomeId } from "../systems/BiomeIdentity";
import { generateDungeon } from "./generateDungeon";
import type { DungeonData, DungeonOptions, DungeonRoom, RoomBeatKind, Decoration } from "./types";

export interface MapRoom {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  district: number;
  shape: number;
  kind: RoomBeatKind;
  locked: boolean;
}
export interface MapDocument {
  version: 1;
  decorDensity?: number;
  seed: string;
  biome: BiomeId;
  width: number;
  height: number;
  corridorRadius: number;
  entrance: number;
  rooms: MapRoom[];
  links: [number, number][];
}
export interface MapView {
  document: MapDocument;
  dungeon: DungeonData;
  decoration: Decoration[];
}
export type MapEdit =
  | { op: "move"; id: number; x: number; y: number }
  | { op: "resize"; id: number; width: number; height: number }
  | { op: "retype"; id: number; kind: RoomBeatKind }
  | { op: "lock"; id: number; locked: boolean }
  | { op: "add"; x: number; y: number; width: number; height: number }
  | { op: "remove"; id: number }
  | { op: "connect"; from: number; to: number }
  | { op: "disconnect"; from: number; to: number }
  | { op: "swap"; from: number; to: number }
  | { op: "dress"; decorDensity: number }
  | { op: "reroll"; room?: number; district?: number; seed: string };
export interface MapHistory {
  past: MapDocument[];
  present: MapView;
  future: MapDocument[];
}
export type MapResult =
  | { ok: true; history: MapHistory; event: "change" | "undo" | "redo" }
  | { ok: false; reason: string };

function requireMap(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function range(n: number, min: number, max: number) {
  return Number.isInteger(n) && n >= min && n <= max;
}
function exact(value: unknown, fields: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = fields.split(" ");
  return Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}
function checkSeed(seed: string) {
  requireMap(
    typeof seed === "string" &&
      seed.length <= 96 &&
      seed.trim() === seed &&
      seed.length > 0 &&
      !/\p{Cc}/u.test(seed),
    "Invalid map seed",
  );
}
function overlaps(a: MapRoom, b: MapRoom) {
  return (
    a.x < b.x + b.width + 4 &&
    b.x < a.x + a.width + 4 &&
    a.y < b.y + b.height + 4 &&
    b.y < a.y + a.height + 4
  );
}
const intensity: Record<RoomBeatKind, number> = {
  safe: 0,
  skirmish: 0.6,
  arena: 1,
  stone: 0.75,
  treasure: 0.15,
  exit: 0.2,
};
function validate(d: MapDocument) {
  if (d && typeof d === "object" && ("grid" in d || "dungeon" in d || "W" in d))
    throw Error("This file comes from an older map editor. Draw a new map.");
  const fields = "version seed biome width height corridorRadius entrance rooms links";
  requireMap(
    exact(d, d?.decorDensity === undefined ? fields : fields + " decorDensity") && d.version === 1,
    "Expected a Dungeon Escape map, version 1",
  );
  checkSeed(d.seed);
  requireMap(
    d.decorDensity === undefined ||
      (Number.isFinite(d.decorDensity) && d.decorDensity >= 0 && d.decorDensity <= 1),
    "Invalid decoration density",
  );
  requireMap(
    listBiomeIds().includes(d.biome) &&
      range(d.width, 41, 127) &&
      range(d.height, 41, 127) &&
      range(d.corridorRadius, 0, 2),
    "Invalid biome or dimensions",
  );
  requireMap(
    Array.isArray(d.rooms) &&
      range(d.rooms.length, 6, 80) &&
      Array.isArray(d.links) &&
      range(d.links.length, d.rooms.length, 240),
    "A map needs 6–80 rooms and at least one loop",
  );
  const degree = new Map<number, number>();
  for (const [i, r] of d.rooms.entries()) {
    requireMap(
      exact(r, "id x y width height district shape kind locked") &&
        range(r.id, 0, 255) &&
        !degree.has(r.id) &&
        range(r.shape, 0, 4) &&
        range(r.district, 0, 79) &&
        typeof r.locked === "boolean" &&
        typeof r.kind === "string" &&
        Object.hasOwn(intensity, r.kind),
      "Invalid room or duplicate ID",
    );
    requireMap(range(r.width, 3, 18) && range(r.height, 3, 18), "A room side needs 3 to 18 cells");
    requireMap(
      range(r.x, 2, d.width - r.width - 2) && range(r.y, 2, d.height - r.height - 2),
      "Leave two cells along the map boundary",
    );
    for (let j = 0; j < i; j++)
      requireMap(!overlaps(r, d.rooms[j]!), "Leave four cells between rooms");
    degree.set(r.id, 0);
  }
  const links = new Set<number>();
  for (const link of d.links) {
    requireMap(Array.isArray(link) && link.length === 2, "A link needs two rooms");
    const [a, b] = link;
    requireMap(range(a, 0, 255) && range(b, 0, 255), "A link needs two integer room IDs");
    const k = 256 * Math.min(a, b) + Math.max(a, b);
    requireMap(
      degree.has(a) && degree.has(b) && a !== b && !links.has(k),
      "Invalid or duplicate link",
    );
    links.add(k);
    degree.set(a, degree.get(a)! + 1);
    degree.set(b, degree.get(b)! + 1);
  }
  requireMap(
    d.rooms.find((r) => r.id === d.entrance)?.kind === "safe" &&
      d.rooms.filter((r) => r.kind === "exit").length === 1 &&
      d.rooms.filter((r) => r.kind === "stone").length === 4,
    "Keep a safe entrance, one exit and four stones",
  );
  for (const r of d.rooms)
    if (degree.get(r.id) === 1)
      requireMap(
        r.id === d.entrance || r.kind === "treasure" || r.kind === "exit",
        "A dead end needs a reward or an exit",
      );
}
function render(d: MapDocument): MapView {
  validate(d);
  const rooms = d.rooms.map(({ id, x, y, width, height, district, shape }): DungeonRoom => ({
    id,
    x,
    y,
    width,
    height,
    district,
    shape,
    center: { x: x + (width >> 1), y: y + (height >> 1) },
    role: "room",
  }));
  const dungeon = assemble(
    d.seed,
    {
      width: d.width,
      height: d.height,
      roomTarget: rooms.length,
      decorDensity: d.decorDensity,
      biome: d.biome,
      corridorRadius: d.corridorRadius,
      extraConnectionRate: (d.links.length - rooms.length + 1) / rooms.length,
      roomPadding: 1,
      minRoomSize: Math.min(...rooms.map((r) => Math.min(r.width, r.height))),
      maxRoomSize: Math.max(...rooms.map((r) => Math.max(r.width, r.height))),
    },
    rooms,
    d.links,
    d.entrance,
    d.rooms.find((r) => r.kind === "exit")!.id,
  );
  let retouched = false;
  for (const r of d.rooms) {
    const beat = dungeon.beats[r.id]!;
    if (beat.kind !== r.kind) {
      retouched = true;
      beat.kind = r.kind;
      beat.intensity = intensity[r.kind];
    }
  }
  const path = dungeon.beats.filter((b) => b.onCriticalPath).sort((a, b) => a.depth - b.depth);
  for (let i = 1; i < path.length; i++) {
    const prior = path[i - 1]!.kind,
      kind = path[i]!.kind;
    requireMap(
      prior !== "arena" || (kind !== "arena" && kind !== "skirmish"),
      "Leave a rest after an arena",
    );
    requireMap(
      kind !== "safe" || prior === "arena" || prior === "stone",
      "Place a rest after an arena or a stone",
    );
  }
  requireMap(
    path.length < 4 || path.some((b, i) => i > 1 && b.intensity < path[i - 1]!.intensity),
    "Leave a drop in intensity along the main route",
  );
  if (!retouched) return { document: d, dungeon, decoration: dungeon.decoration! };
  const decoration = furnish(
    rooms,
    dungeon.beats,
    dungeon.topology!.roomIds,
    d.width,
    d.biome,
    d.seed,
    dungeon.topology!.doorways,
    d.decorDensity,
  );
  dungeon.decoration = decoration;
  return { document: d, dungeon, decoration };
}

export function generateMap(seed: string, options: DungeonOptions = {}): MapView {
  checkSeed(seed);
  const dungeon = generateDungeon(seed, options);
  const document: MapDocument = {
    version: 1,
    seed,
    decorDensity: dungeon.options.decorDensity,
    biome: dungeon.options.biome!,
    width: dungeon.width,
    height: dungeon.height,
    corridorRadius: dungeon.options.corridorRadius,
    entrance: dungeon.entranceRoomId,
    rooms: dungeon.rooms.map(({ id, x, y, width, height, district, shape }) => ({
      id,
      x,
      y,
      width,
      height,
      district: district!,
      shape: shape!,
      kind: dungeon.beats[id]!.kind,
      locked: false,
    })),
    links: dungeon.edges.map((e) => [e.left, e.right]),
  };
  return { document, dungeon, decoration: dungeon.decoration! };
}
export function openMap(document: MapDocument): MapHistory {
  return { past: [], present: render(structuredClone(document)), future: [] };
}
export function exportMap(document: MapDocument): string {
  render(document);
  return JSON.stringify(document);
}
export function importMap(json: string): MapHistory {
  requireMap(typeof json === "string" && json.length <= 65536, "Map file too large");
  let d: MapDocument;
  try {
    d = JSON.parse(json);
  } catch {
    throw new Error("Invalid map JSON");
  }
  return { past: [], present: render(d), future: [] };
}

function modify(d: MapDocument, edit: MapEdit) {
  function find(id: number) {
    const room = d.rooms.find((r) => r.id === id);
    requireMap(room, "Unknown room");
    return room;
  }
  function unlocked(id: number) {
    const room = find(id);
    requireMap(!room.locked, "Unlock this room first");
    return room;
  }
  switch (edit.op) {
    case "lock":
      find(edit.id).locked = edit.locked;
      break;
    case "move":
      Object.assign(unlocked(edit.id), { x: edit.x, y: edit.y });
      break;
    case "resize":
      Object.assign(unlocked(edit.id), { width: edit.width, height: edit.height });
      break;
    case "retype":
      unlocked(edit.id).kind = edit.kind;
      break;
    case "connect":
      unlocked(edit.from);
      unlocked(edit.to);
      d.links.push([edit.from, edit.to]);
      break;
    case "disconnect": {
      unlocked(edit.from);
      unlocked(edit.to);
      const links = d.links.filter((e) => !(e.includes(edit.from) && e.includes(edit.to)));
      requireMap(links.length < d.links.length, "These rooms are not linked");
      d.links = links;
      break;
    }
    // The counts of stones and exits are fixed, so an objective moves by trading places.
    case "swap": {
      const from = unlocked(edit.from),
        to = unlocked(edit.to);
      requireMap(from.id !== d.entrance && to.id !== d.entrance, "The entrance stays safe");
      [from.kind, to.kind] = [to.kind, from.kind];
      break;
    }
    case "dress":
      d.decorDensity = edit.decorDensity;
      break;
    case "add": {
      let id = 0;
      while (d.rooms.some((r) => r.id === id)) id++;
      const { x, y, width, height } = edit;
      const distance = (r: MapRoom) => (r.x - x) ** 2 + (r.y - y) ** 2;
      const nearest = d.rooms.filter((r) => !r.locked).sort((a, b) => distance(a) - distance(b))[0];
      requireMap(nearest, "Unlock a room to connect to");
      d.rooms.push({
        id,
        x,
        y,
        width,
        height,
        district: nearest.district,
        shape: 0,
        kind: "treasure",
        locked: false,
      });
      d.links.push([nearest.id, id]);
      break;
    }
    case "remove": {
      const r = unlocked(edit.id);
      requireMap(
        r.id !== d.entrance && r.kind !== "stone" && r.kind !== "exit",
        "Cannot remove an objective",
      );
      const neighbors = d.links
        .filter((e) => e.includes(r.id))
        .map(([a, b]) => unlocked(a === r.id ? b : a).id);
      d.rooms = d.rooms.filter((q) => q !== r);
      d.links = d.links.filter((e) => !e.includes(r.id));
      // A bypass keeps the two sides of a removed passage connected.
      for (const b of neighbors.slice(1)) {
        const a = neighbors[0]!;
        if (!d.links.some((e) => e.includes(a) && e.includes(b))) d.links.push([a, b]);
      }
      break;
    }
    case "reroll": {
      checkSeed(edit.seed);
      requireMap(
        edit.room === undefined || edit.district === undefined,
        "Choose a room or a district",
      );
      const targets = d.rooms.filter(
        (r) =>
          !r.locked &&
          (edit.room === undefined || edit.room === r.id) &&
          (edit.district === undefined || edit.district === r.district),
      );
      requireMap(targets.length, "No unlocked rooms selected");
      for (const r of targets) {
        const hash = hashSeed(edit.seed + "/" + r.id);
        r.shape = (r.shape + 1 + (hash % 4)) % 5;
        for (let i = 0; i < 8; i++) {
          const step = 1 + ((hash >> 8) & 1);
          const [dx, dy] = [
            [step, 0],
            [0, -step],
            [-step, 0],
            [0, step],
          ][(i + hash) % 4]!;
          const trial = {
            ...r,
            x: r.x + dx!,
            y: r.y + dy!,
            width: r.width - Number(i >= 4 && r.width > 4),
          };
          if (
            trial.x >= 2 &&
            trial.y >= 2 &&
            trial.x + trial.width <= d.width - 2 &&
            trial.y + trial.height <= d.height - 2 &&
            !d.rooms.some((q) => q !== r && overlaps(q, trial))
          ) {
            Object.assign(r, trial);
            break;
          }
        }
      }
      break;
    }
    default:
      throw Error("Unknown edit");
  }
}
export function editMap(history: MapHistory, edit: MapEdit): MapResult {
  try {
    const d = structuredClone(history.present.document);
    modify(d, edit);
    return {
      ok: true,
      event: "change",
      history: {
        past: [...history.past.slice(-63), history.present.document],
        present: render(d),
        future: [],
      },
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Invalid edit" };
  }
}
function step(history: MapHistory, event: "undo" | "redo"): MapResult {
  const source = event === "undo" ? "past" : "future";
  const destination = event === "undo" ? "future" : "past";
  const d = history[source].at(-1);
  if (!d) return { ok: false, reason: "Nothing to " + event };
  return {
    ok: true,
    event,
    history: {
      ...history,
      present: render(d),
      [source]: history[source].slice(0, -1),
      [destination]: [...history[destination], history.present.document],
    },
  };
}
export function undo(history: MapHistory) {
  return step(history, "undo");
}
export function redo(history: MapHistory) {
  return step(history, "redo");
}
