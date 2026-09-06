import { expect, test } from "bun:test";
import { waitForFrame } from "../src/ui/waitForFrame";

test("frame, deadline and abort each release both pending callbacks", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    for (const winner of ["frame", "timer", "abort"] as const) {
      const frames = new Map<number, FrameRequestCallback>();
      const timers = new Map<number, () => void>();
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          requestAnimationFrame(callback: FrameRequestCallback) {
            frames.set(1, callback);
            return 1;
          },
          cancelAnimationFrame(id: number) {
            frames.delete(id);
          },
          setTimeout(callback: () => void) {
            timers.set(2, callback);
            return 2;
          },
          clearTimeout(id: number) {
            timers.delete(id);
          },
        },
      });
      const controller = new AbortController();
      const waiting = waitForFrame(32, controller.signal);
      expect(frames.size).toBe(1);
      expect(timers.size).toBe(1);
      if (winner === "frame") frames.get(1)!(0);
      else if (winner === "timer") timers.get(2)!();
      else controller.abort();
      await waiting;
      expect(frames.size).toBe(0);
      expect(timers.size).toBe(0);
    }
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
