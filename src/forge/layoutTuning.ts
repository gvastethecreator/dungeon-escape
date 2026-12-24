export type ForgeMagicStoneId = "ember" | "ash" | "crypt" | "verdant";

export interface ForgeMagicStonePlacement {
  stoneId: ForgeMagicStoneId;
  roomId: number;
  x: number;
  y: number;
}

export interface ForgeMagicStoneInput {
  width: number;
  height: number;
  grid: ArrayLike<number>;
  roomIds: ArrayLike<number>;
  corridors: ArrayLike<number>;
  doorways: ArrayLike<number>;
  pools: ArrayLike<number>;
  lakeMask: ArrayLike<number>;
  bfs: ArrayLike<number>;
  rooms: readonly { id: number; type?: string; cx: number; cy: number; w: number; h: number }[];
  excludedRoomIds: ReadonlySet<number>;
  blockedCells?: readonly { x: number; y: number }[];
  /** Chebyshev radius kept clear around each objective. Defaults to one cell. */
  clearanceRadius?: number;
  floorValue?: number;
}

const FORGE_STONE_ORDER = Object.freeze([
  "ember",
  "ash",
  "crypt",
  "verdant",
] as const satisfies readonly ForgeMagicStoneId[]);

/** Shared cell selection for Creation and Play so all four 3D stones agree. */
export function selectForgeMagicStonePlacements(
  input: ForgeMagicStoneInput,
): ForgeMagicStonePlacement[] {
  const floorValue = input.floorValue ?? 1;
  const clearanceRadius = Math.max(0, Math.trunc(input.clearanceRadius ?? 1));
  const blocked = new Set(
    (input.blockedCells ?? []).map((cell) => `${Math.round(cell.x)},${Math.round(cell.y)}`),
  );
  const hasClearance = (x: number, y: number, roomId: number): boolean => {
    for (let offsetY = -clearanceRadius; offsetY <= clearanceRadius; offsetY += 1) {
      for (let offsetX = -clearanceRadius; offsetX <= clearanceRadius; offsetX += 1) {
        const sampleX = x + offsetX;
        const sampleY = y + offsetY;
        if (sampleX < 0 || sampleY < 0 || sampleX >= input.width || sampleY >= input.height)
          return false;
        const index = sampleY * input.width + sampleX;
        if (
          input.grid[index] !== floorValue ||
          input.roomIds[index] !== roomId ||
          input.corridors[index] ||
          input.doorways[index] ||
          input.pools[index] ||
          input.lakeMask[index] ||
          blocked.has(`${sampleX},${sampleY}`)
        )
          return false;
      }
    }
    return true;
  };
  const distanceAt = (x: number, y: number): number =>
    Number(input.bfs[Math.round(y) * input.width + Math.round(x)] ?? -1);
  const rankedRooms = input.rooms
    .filter((room) => !input.excludedRoomIds.has(room.id))
    .sort((left, right) => distanceAt(left.cx, left.cy) - distanceAt(right.cx, right.cy));
  if (rankedRooms.length === 0) return [];

  const selected = rankedRooms.filter((room) => room.type === "shrine").slice(0, 4);
  for (const percentile of [0.28, 0.48, 0.68, 0.88]) {
    if (selected.length === 4) break;
    const index = Math.min(
      rankedRooms.length - 1,
      Math.max(0, Math.floor(rankedRooms.length * percentile)),
    );
    const room = rankedRooms[index];
    if (room && !selected.includes(room)) selected.push(room);
  }
  for (const room of rankedRooms) {
    if (!selected.includes(room)) selected.push(room);
    if (selected.length >= FORGE_STONE_ORDER.length) break;
  }

  return FORGE_STONE_ORDER.map((stoneId, stoneIndex) => {
    const room = selected[stoneIndex] ?? rankedRooms[stoneIndex % rankedRooms.length]!;
    const candidates: Array<{ x: number; y: number }> = [];
    const fallbackCandidates: Array<{ x: number; y: number }> = [];
    const minX = Math.max(0, Math.floor(room.cx - room.w / 2) + 1);
    const maxX = Math.min(input.width - 1, Math.ceil(room.cx + room.w / 2) - 1);
    const minY = Math.max(0, Math.floor(room.cy - room.h / 2) + 1);
    const maxY = Math.min(input.height - 1, Math.ceil(room.cy + room.h / 2) - 1);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const index = y * input.width + x;
        if (
          input.grid[index] !== floorValue ||
          input.roomIds[index] !== room.id ||
          input.corridors[index] ||
          input.doorways[index] ||
          input.pools[index] ||
          input.lakeMask[index] ||
          blocked.has(`${x},${y}`)
        ) {
          continue;
        }
        fallbackCandidates.push({ x, y });
        if (hasClearance(x, y, room.id)) candidates.push({ x, y });
      }
    }
    const sortCandidates = (left: { x: number; y: number }, right: { x: number; y: number }) => {
      const leftDistance = Math.abs(left.x - room.cx) + Math.abs(left.y - room.cy);
      const rightDistance = Math.abs(right.x - room.cx) + Math.abs(right.y - room.cy);
      const leftRank = (left.x * 31 + left.y * 17 + room.id * 13 + stoneIndex * 47) % 997;
      const rightRank = (right.x * 31 + right.y * 17 + room.id * 13 + stoneIndex * 47) % 997;
      return leftDistance - rightDistance || leftRank - rightRank;
    };
    candidates.sort(sortCandidates);
    fallbackCandidates.sort(sortCandidates);
    const cell = candidates[0] ??
      fallbackCandidates[0] ?? { x: Math.round(room.cx), y: Math.round(room.cy) };
    for (let offsetY = -clearanceRadius; offsetY <= clearanceRadius; offsetY += 1)
      for (let offsetX = -clearanceRadius; offsetX <= clearanceRadius; offsetX += 1)
        blocked.add(`${cell.x + offsetX},${cell.y + offsetY}`);
    return { stoneId, roomId: room.id, x: cell.x, y: cell.y };
  });
}
