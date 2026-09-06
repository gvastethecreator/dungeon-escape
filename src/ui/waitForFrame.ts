/** Yield to a frame, a stalled-frame deadline, or cancellation; release every callback. */
export function waitForFrame(timeoutMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = (): void => {
      if (settled) return;
      settled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const frame = window.requestAnimationFrame(done);
    const timer = window.setTimeout(done, timeoutMs);
    signal?.addEventListener("abort", done, { once: true });
  });
}
