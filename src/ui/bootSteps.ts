/** Resolve after painted frames, or at once when the load is cancelled. */
export function waitAnimationFrames(count: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let left = Math.max(1, count);
    let frameId = 0;
    const done = (): void => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", done);
      if (frameId) window.cancelAnimationFrame(frameId);
      resolve();
    };
    const step = (): void => {
      left -= 1;
      if (left <= 0) done();
      else frameId = window.requestAnimationFrame(step);
    };
    signal?.addEventListener("abort", done, { once: true });
    frameId = window.requestAnimationFrame(step);
  });
}

/** Resolve when the image is ready or failed: art never blocks the boot. */
export function preloadImage(src: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = src;
    if (image.complete) resolve();
  });
}
