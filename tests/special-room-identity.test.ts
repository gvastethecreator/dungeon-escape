import { describe, expect, test } from "bun:test";

import { resolveSpecialRoomIdentity } from "../src/world/SpecialRoomIdentity";

describe("special room identity", () => {
  test("prioritizes lake and grave traits over the generic room type", () => {
    expect(resolveSpecialRoomIdentity({ type: "elite", lake: true })).toBe("lake");
    expect(resolveSpecialRoomIdentity({ type: "combat", grave: true })).toBe("grave");
  });

  test("keeps authored treasure, shrine, elite and boss identities", () => {
    for (const kind of ["treasure", "shrine", "elite", "boss"] as const) {
      expect(resolveSpecialRoomIdentity({ type: kind })).toBe(kind);
    }
  });
});
