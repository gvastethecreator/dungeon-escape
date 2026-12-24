import type { DungeonEdge, DungeonRoom, RoomBeat, ForgeRoomMetadata } from "./types";

// Derive the same route in the generator, after a spawn change and on Forge import.
// IDs in authored payloads may be sparse. Never trust submitted graph distances.
export function roomBeats(
  rooms: DungeonRoom[],
  edges: DungeonEdge[],
  entrance: number,
  exit: number,
  authored?: ForgeRoomMetadata[],
): RoomBeat[] {
  const neighbors = new Map(rooms.map((room) => [room.id, [] as number[]]));
  for (const edge of edges) {
    neighbors.get(edge.left)!.push(edge.right);
    neighbors.get(edge.right)!.push(edge.left);
  }
  const parents = new Map<number, number>();
  const queue = [entrance];
  const depth = new Map([[entrance, 0]]);
  for (const id of queue) {
    for (const next of neighbors.get(id)!) {
      if (depth.has(next)) continue;
      parents.set(next, id);
      depth.set(next, depth.get(id)! + 1);
      queue.push(next);
    }
  }
  const path = new Set<number>();
  for (let node: number | undefined = exit; node !== undefined; node = parents.get(node))
    path.add(node);
  const beats: RoomBeat[] = [];
  for (const { id } of rooms) {
    const d = depth.get(id) ?? 0;
    const room = authored?.find((r) => r.id === id);
    const kind =
      id === entrance
        ? "safe"
        : id === exit
          ? "exit"
          : room?.type === "shrine"
            ? "stone"
            : room?.type === "treasure" || neighbors.get(id)!.length === 1
              ? "treasure"
              : d % 3 === 2
                ? "arena"
                : "skirmish";
    beats[id] = {
      roomId: id,
      kind,
      depth: d,
      onCriticalPath: path.has(id),
      intensity:
        room?.difficulty ??
        (kind === "safe"
          ? 0
          : kind === "treasure"
            ? 0.15
            : d % 3 === 2
              ? 1
              : d % 3 === 0
                ? 0.2
                : 0.6),
    };
  }
  // Assign objectives by compass region. When a corner is the entrance or
  // exit, take the nearest through-room instead. Keep encounter peaks free.
  if (rooms.length >= 6 && beats.filter((b) => b.kind === "stone").length !== 4) {
    const candidates = rooms.filter((r) => r.id !== entrance && r.id !== exit);
    for (const r of candidates) if (beats[r.id]!.kind === "stone") beats[r.id]!.kind = "skirmish";
    const maxX = Math.max(...rooms.map((r) => r.center.x));
    const maxY = Math.max(...rooms.map((r) => r.center.y));
    for (const [x, y] of [
      [0, 0],
      [maxX, maxY],
      [maxX, 0],
      [0, maxY],
    ] as const) {
      if (!candidates.length) break;
      let best = Infinity,
        choice = 0;
      for (let i = 0; i < candidates.length; i++) {
        const { id, center } = candidates[i]!;
        const cost =
          ((center.x - x) / maxX) ** 2 +
          ((center.y - y) / maxY) ** 2 +
          (neighbors.get(id)!.length < 2 ? 10 : 0) +
          (beats[id]!.kind === "arena" ? 0.12 : 0);
        if (cost < best) {
          best = cost;
          choice = i;
        }
      }
      const chosen = candidates.splice(choice, 1)[0]!;
      beats[chosen.id]!.kind = "stone";
    }
  }
  // Reserve the low beat after each peak only once objectives are seated.
  // A shrine, reward or exit keeps its role even when it falls on a rest.
  for (const id of path) {
    const beat = beats[id]!;
    if (beat.kind === "skirmish" && beat.depth % 3 === 0) {
      beat.kind = "safe";
      beat.intensity = Math.min(beat.intensity, 0.2);
    }
  }
  return beats;
}
