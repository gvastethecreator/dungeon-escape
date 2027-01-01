/**
 * Adapter probe for WebGPU without constructing a renderer or device.
 * Failures are reported, never thrown — boot must stay resilient.
 */

export type WebGpuFailureReason =
  | "no-navigator-gpu"
  | "no-adapter"
  | "request-failed"
  | "not-requested"
  | null;

export interface WebGpuAvailability {
  readonly hasNavigatorGpu: boolean;
  readonly hasAdapter: boolean;
  readonly failureReason: WebGpuFailureReason;
}

export interface WebGpuProbeEnvironment {
  readonly hasNavigatorGpu: boolean;
  requestAdapter(): Promise<unknown | null>;
}

function defaultEnvironment(): WebGpuProbeEnvironment | null {
  if (typeof navigator === "undefined") return null;
  const gpu = (
    navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown | null> } }
  ).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") {
    return { hasNavigatorGpu: false, requestAdapter: async () => null };
  }
  return {
    hasNavigatorGpu: true,
    requestAdapter: () => gpu.requestAdapter!(),
  };
}

export function skippedWebGpuAvailability(): WebGpuAvailability {
  const hasNavigatorGpu =
    typeof navigator !== "undefined" &&
    Boolean((navigator as Navigator & { gpu?: { requestAdapter?: unknown } }).gpu?.requestAdapter);
  return {
    hasNavigatorGpu,
    hasAdapter: false,
    failureReason: "not-requested",
  };
}

/**
 * A busy GPU can take seconds to answer. Keep waiting: LoadRecovery owns
 * stalled loads, and only a rejection or a missing adapter is a failure.
 */
export async function detectWebGpuAvailability(
  environment: WebGpuProbeEnvironment | null = defaultEnvironment(),
): Promise<WebGpuAvailability> {
  if (!environment || !environment.hasNavigatorGpu) {
    return {
      hasNavigatorGpu: false,
      hasAdapter: false,
      failureReason: "no-navigator-gpu",
    };
  }

  try {
    const adapter = await environment.requestAdapter();
    if (!adapter) {
      return {
        hasNavigatorGpu: true,
        hasAdapter: false,
        failureReason: "no-adapter",
      };
    }
    return {
      hasNavigatorGpu: true,
      hasAdapter: true,
      failureReason: null,
    };
  } catch {
    return {
      hasNavigatorGpu: true,
      hasAdapter: false,
      failureReason: "request-failed",
    };
  }
}
