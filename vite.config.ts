import { randomUUID } from "node:crypto";
import { cp, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

function localLeaderboardApi(): Plugin {
  return {
    name: "dungeon-local-leaderboard-api",
    async configureServer(server) {
      const { createLeaderboardMiddleware } = await import("./server/leaderboard/middleware.ts");
      const api = await createLeaderboardMiddleware();
      server.middlewares.use(api.handle);
      server.httpServer?.once("close", () => api.close());
    },
    async configurePreviewServer(server) {
      const { createLeaderboardMiddleware } = await import("./server/leaderboard/middleware.ts");
      const api = await createLeaderboardMiddleware();
      server.middlewares.use(api.handle);
      server.httpServer?.once("close", () => api.close());
    },
  };
}

export default defineConfig(({ mode }) => {
  const codeVerification = mode === "code-verification";
  // A tab can keep yesterday's atlas coordinates in memory after a deploy.
  // Use a real directory, since static hosts ignore query strings for file lookup.
  const release = "runtime-" + randomUUID();
  const runtimeUrl = (path: string) => `/${release}${path}`;
  const runtimeAssets: Plugin = {
    name: "dungeon-runtime-assets",
    apply: "build",
    transform(code, id) {
      // Includes generated catalogs and paths assembled from a biome or sound id.
      if (!id.includes("/src/") || !id.endsWith(".ts") || !code.includes("/assets/")) return;
      return code.replaceAll("/assets/", runtimeUrl("/assets/"));
    },
    async writeBundle({ dir }) {
      if (codeVerification || !dir) return;
      const root = resolve(import.meta.dirname, "public");
      for (const entry of await readdir(root)) {
        // Keep the public sharing image at its canonical URL.
        const target = entry === "assets" ? resolve(dir, release, entry) : resolve(dir, entry);
        await cp(resolve(root, entry), target, { recursive: true });
      }
    },
  };
  return {
    define: {
      "import.meta.env.DUNGEON_DEBUG": JSON.stringify(
        process.env.DUNGEON_DEBUG === undefined
          ? mode === "development" || codeVerification
          : process.env.DUNGEON_DEBUG === "1",
      ),
    },
    plugins: [localLeaderboardApi(), runtimeAssets],
    worker: {
      format: "es",
      plugins: () => [
        { name: "corridor-runtime-assets", apply: "build", transform: runtimeAssets.transform },
      ],
    },
    experimental: {
      renderBuiltUrl(file, { type }) {
        if (type === "public" && file.startsWith("assets/")) return runtimeUrl("/" + file);
      },
    },
    server: {
      watch: {
        // QA renders and source masters can contain thousands of large files.
        // Watching them made fresh dev servers exhaust Windows file handles and
        // stop answering while a model matrix was being written.
        ignored: ["**/.scratch/**", "**/assets-source/**"],
      },
    },
    build: {
      // The production build still copies the complete runtime asset catalog.
      // Code-only verification writes to scratch so iteration does not delete
      // and recopy that catalog before checking the Rolldown graph.
      outDir: codeVerification ? ".scratch/build/code" : "dist",
      copyPublicDir: false,
      rolldownOptions: {
        input: {
          engine: resolve(import.meta.dirname, "index.html"),
          reliquary: resolve(import.meta.dirname, "reliquary.html"),
          modelLab: resolve(import.meta.dirname, "model-lab.html"),
          modelPlayground: resolve(import.meta.dirname, "model-playground.html"),
          spritePlayground: resolve(import.meta.dirname, "sprite-playground.html"),
        },
      },
    },
  };
});
