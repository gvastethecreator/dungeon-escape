import { expect, test } from "bun:test";
import {
  editMap,
  exportMap,
  generateMap,
  importMap,
  openMap,
  redo,
  undo,
  type MapEdit,
} from "../src/dungeon/mapDocument";

test("map edits preserve locks, history and a playable file", () => {
  const { document, dungeon } = generateMap("edit", {
    width: 127,
    height: 127,
    roomTarget: 12,
    biome: "iron",
  });
  let state = openMap(document);
  expect(state.present.dungeon.topologySignature).toBe(dungeon.topologySignature);
  const apply = (edit: MapEdit) => {
    const result = editMap(state, edit);
    if (!result.ok) throw Error(result.reason);
    state = result.history;
  };
  const first = document.rooms[0]!;
  apply({ op: "lock", id: first.id, locked: true });
  expect(editMap(state, { op: "remove", id: first.id }).ok).toBe(false);
  const r = document.rooms[1]!;
  apply({ op: "reroll", district: r.district, seed: "changes" });
  expect(state.present.document.rooms[0]).toEqual({ ...first, locked: true });
  expect(state.present.document.rooms[1]!.shape).not.toBe(r.shape);
  apply({ op: "reroll", room: r.id, seed: "room" });
  apply({ op: "add", x: 2, y: 2, width: 4, height: 4 });
  const added = state.present.document.rooms.at(-1)!;
  apply({ op: "move", id: added.id, x: 3, y: 3 });
  apply({ op: "resize", id: added.id, width: 5, height: 6 });
  const from = state.present.document.links.at(-1)![0];
  const to = document.links
    .flatMap(([a, b]) => (a === from ? [b] : b === from ? [a] : []))
    .find((id) => id !== first.id)!;
  apply({ op: "connect", from: added.id, to });
  apply({ op: "disconnect", from: added.id, to });
  apply({ op: "connect", from: added.id, to });
  apply({ op: "retype", id: added.id, kind: "arena" });
  const stones = state.present.document.rooms.filter((room) => room.kind === "stone");
  const swap = stones
    .map(({ id }) => editMap(state, { op: "swap", from: added.id, to: id }))
    .find((result) => result.ok);
  if (!swap?.ok) throw Error("No stone could move");
  expect(swap.history.present.dungeon.beats[added.id]!.kind).toBe("stone");
  expect(swap.history.present.document.rooms.filter((room) => room.kind === "stone")).toHaveLength(
    4,
  );
  apply({ op: "dress", decorDensity: 0.4 });
  const serialized = exportMap(state.present.document);
  expect(importMap(serialized).present).toEqual(state.present);
  expect(editMap(state, { op: "move", id: added.id, x: first.x, y: first.y }).ok).toBe(false);
  apply({ op: "remove", id: added.id });
  const back = undo(state);
  if (!back.ok) throw Error(back.reason);
  expect(exportMap(back.history.present.document)).toBe(serialized);
  const forward = redo(back.history);
  if (!forward.ok) throw Error(forward.reason);
  expect(forward.history.present).toEqual(state.present);
  expect(document.rooms[0]!.locked).toBe(false);
  expect(() => importMap('{"grid":[]}')).toThrow("older map editor");
  for (const fields of [
    { version: 2 },
    { extra: true },
    { rooms: null },
    { links: [...document.links, ...document.links] },
    { entrance: "1" },
    { width: 128 },
  ]) {
    expect(() => importMap(JSON.stringify({ ...document, ...fields }))).toThrow();
  }
  expect(generateMap("large", { roomTarget: 80 }).document.rooms).toHaveLength(80);
});
