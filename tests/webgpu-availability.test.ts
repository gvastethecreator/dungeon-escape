import { describe, expect, jest, test } from "bun:test";

import {
  detectWebGpuAvailability,
  type WebGpuFailureReason,
} from "../src/systems/WebGpuAvailability";

describe("webgpu availability probe", () => {
  test("reports missing navigator.gpu without throwing", async () => {
    const result = await detectWebGpuAvailability({
      hasNavigatorGpu: false,
      requestAdapter: async () => {
        throw new Error("should not be called");
      },
    });
    expect(result).toEqual({
      hasNavigatorGpu: false,
      hasAdapter: false,
      failureReason: "no-navigator-gpu",
    });
  });

  test("reports adapter absence", async () => {
    const result = await detectWebGpuAvailability({
      hasNavigatorGpu: true,
      requestAdapter: async () => null,
    });
    expect(result).toEqual({
      hasNavigatorGpu: true,
      hasAdapter: false,
      failureReason: "no-adapter",
    });
  });

  test("reports adapter presence", async () => {
    const result = await detectWebGpuAvailability({
      hasNavigatorGpu: true,
      requestAdapter: async () => ({}),
    });
    expect(result).toEqual({
      hasNavigatorGpu: true,
      hasAdapter: true,
      failureReason: null,
    });
  });

  test("treats request failures as unavailable", async () => {
    const result = await detectWebGpuAvailability({
      hasNavigatorGpu: true,
      requestAdapter: async () => {
        throw new Error("adapter boom");
      },
    });
    expect(result.failureReason).toBe("request-failed");
    expect(result.hasAdapter).toBe(false);
  });

  test("waits for a slow answer and reports a late rejection", async () => {
    const gpu = Object.getOwnPropertyDescriptor(navigator, "gpu");
    const late: [() => Promise<unknown>, boolean, WebGpuFailureReason][] = [
      [async () => ({}), true, null],
      [async () => null, false, "no-adapter"],
      [() => Promise.reject(new Error("adapter boom")), false, "request-failed"],
    ];
    jest.useFakeTimers();
    try {
      for (const [answer, hasAdapter, failureReason] of late) {
        let reply!: () => void;
        const requestAdapter = jest.fn(() =>
          new Promise<void>((resolve) => {
            reply = resolve;
          }).then(answer),
        );
        Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter } });
        const result = detectWebGpuAvailability();
        jest.advanceTimersByTime(10_000);
        reply();
        expect(await result).toEqual({ hasNavigatorGpu: true, hasAdapter, failureReason });
        expect(requestAdapter).toHaveBeenCalledTimes(1);
      }
    } finally {
      jest.useRealTimers();
      if (gpu) Object.defineProperty(navigator, "gpu", gpu);
      else Reflect.deleteProperty(navigator, "gpu");
    }
  });
});
