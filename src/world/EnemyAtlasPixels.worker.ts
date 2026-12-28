// Decode and turn the rows here. Uploading a 4096px WebP directly makes WebGL
// unpack the image on the render thread, even after HTMLImageElement.decode().
async function unpack(url: string) {
  const response = await fetch(url, { cache: import.meta.env.PROD ? "force-cache" : "default" });
  if (!response.ok) throw new Error(`Enemy sheet ${response.status} ${url}`);
  const image = await createImageBitmap(await response.blob(), { imageOrientation: "flipY" });
  const { width, height } = image;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  const { data } = ctx.getImageData(0, 0, width, height);
  return { data: new Uint8Array(data.buffer), width, height };
}

self.onmessage = async ({ data }: MessageEvent<string[]>) => {
  try {
    const pixels = await Promise.all(data.map(unpack));
    self.postMessage(pixels, { transfer: pixels.map((image) => image.data.buffer) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};

export {};
