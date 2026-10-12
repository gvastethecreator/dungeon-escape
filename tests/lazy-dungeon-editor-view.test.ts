import { describe, expect, test } from "bun:test";

import type { DungeonData, GridCell } from "../src/dungeon/types";
import { EMPTY_EDITOR_CANVAS_DIAGNOSTICS } from "../src/editor/EditorRuntimePolicy";
import {
  LazyDungeonEditorView,
  type DungeonEditorViewConstructor,
} from "../src/editor/LazyDungeonEditorView";
import { getDungeonMood } from "../src/systems/DungeonMood";

describe("LazyDungeonEditorView", () => {
  test("stores editor state without loading editor code on the Play path", async () => {
    const calls: string[] = [];
    let loads = 0;
    let failInitialization = true;
    class FakeEditorView {
      constructor(_canvas: HTMLCanvasElement, _options: { onSelectSpawn(cell: GridCell): void }) {
        calls.push("construct");
      }
      setDungeon(dungeon: DungeonData): void {
        calls.push(`dungeon:${dungeon.seed}`);
      }
      setSpawn(cell: GridCell): void {
        calls.push(`spawn:${cell.x},${cell.y}`);
      }
      setDebug(debug: boolean): void {
        calls.push(`debug:${debug}`);
        if (failInitialization) throw new Error("renderer setup failed");
      }
      redraw(): void {
        calls.push("redraw");
      }
      getDiagnostics() {
        return EMPTY_EDITOR_CANVAS_DIAGNOSTICS;
      }
      dispose(): void {
        calls.push("dispose");
      }
    }
    const dungeon = {
      seed: "LAZY-EDITOR",
      spawn: { x: 2, y: 3 },
    } as DungeonData;
    const view = new LazyDungeonEditorView(
      {} as HTMLCanvasElement,
      { onSelectSpawn: () => {} },
      async () => {
        loads += 1;
        return { DungeonEditorView: FakeEditorView as DungeonEditorViewConstructor };
      },
    );

    view.setDungeon(dungeon, getDungeonMood("ash"));
    view.setSpawn({ x: 4, y: 5 });
    view.setDebug(true);
    view.redraw();
    expect(view.getDiagnostics()).toEqual(EMPTY_EDITOR_CANVAS_DIAGNOSTICS);
    expect(loads).toBe(0);
    expect(calls).toEqual([]);

    await expect(view.ensureLoaded()).rejects.toThrow("renderer setup failed");
    expect(loads).toBe(1);
    expect(view.isLoaded).toBe(false);
    expect(calls.at(-1)).toBe("dispose");
    failInitialization = false;
    calls.length = 0;
    await Promise.all([view.ensureLoaded(), view.ensureLoaded()]);
    expect(loads).toBe(2);
    expect(view.isLoaded).toBe(true);
    expect(calls).toEqual(["construct", "dungeon:LAZY-EDITOR", "spawn:4,5", "debug:true"]);

    view.dispose();
    expect(calls.at(-1)).toBe("dispose");
  });
});
