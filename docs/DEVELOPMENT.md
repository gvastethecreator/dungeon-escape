# Development

## Requirements

- Bun 1.3.14 (the version used by CI)
- TypeScript 7 (installed through the project manifest)
- A current Chrome, Edge, or Firefox browser (Safari untested). The default renderer is WebGL2; WebGPU is opt-in with `?renderer=webgpu`. Firefox uses a safer render path and a legacy Web Audio listener pose. See `RenderCapabilities` and `GameAudio.applyAudioListenerPose`.

## Run locally

```bash
bun install --frozen-lockfile
bun run dev
```

Open `http://127.0.0.1:24211/`.

Available entries:

- `/` — editor, debug tools, and play mode.
- `/forge.html` — procedural map Forge.
- `/reliquary.html` — reliquary preview.
- `/model-lab.html` — deterministic model QA captures (`?model=` and `?view=`).
- `/model-playground.html` — interactive orbit viewer for the same runtime models.
- `/sprite-playground.html` — interactive viewer for sprites and animated enemies.

## Checks

```bash
bun run check
```

The combined check runs lint, formatting, tests, the runtime asset audit, and the code-only build. The build checks browser, server, and worker types once. Run `bun run install:check` when you need to verify dependency installation against the lockfile.

CI runs the same checks with the full production build in place of the code-only build, so it checks types and bundles each entry once.

Tests use `bun:test`. There is no Vitest config in this repository.

Tests use temporary files for local profiler inputs. They do not require the personal audio libraries on F: or G:; `scripts/build-audio-pack.ps1` checks source files when rebuilding that pack. The runtime asset audit checks the published audio package.

```bash
bun run test
bun run typecheck:all
bun run build:code
bun run lint
bun run fmt:check
bun run audit:runtime-assets
bun run smoke:mobile
bun run smoke:multi-floor
```

`bun run clean` removes only `dist/`, `coverage/`, `playwright-report/`, `test-results/`, `.scratch/build/`, `.code-review-graph/`, and `.wrangler/tmp/`. It preserves other scratch files, logs, PID files, capture trees, and local notes.

`build:code` checks browser, server, and worker types and builds every HTML entry into
`.scratch/build/code` without copying the large runtime asset catalog. Use it for normal code
iteration. `bun run build` remains the production check and copies all files under `public/` into
`dist/`; deployments always use that full build.

When measuring startup, use a production build and record renderer warmup separately from
map generation. `PovPostFx.compileAsync` compiles for the live scene render target; compiling
for the canvas creates different color-space and tone-mapping variants and can stall the
first draw or camera movement. Keep the compile target aligned with the post-processing path.

Room materials start without maps. `StaticDungeonScene` binds the selected biome before
building the scene, and `AssetLibrary` owns those textures through disposal. Do not preload
replacement surface packs in the world constructor.
Atlas crops keep separate texture transforms but share the decoded source and GPU storage
when their sampling settings match. Keep source readiness and disposal in `AssetLibrary`.

## Runtime assets

`public/` is deploy-only. Raw generations, source sheets, provenance, and production manifests live under `assets-source/`. That tree is local and is not in git.

```bash
bun run optimize:runtime-assets
bun run audit:runtime-assets
```

The optimizer converts runtime rasters to WebP and writes each image at `floor(source / 2)` on both axes. Pixel-art families use nearest-neighbor sampling; continuous art uses Lanczos. Published animation atlases and generated pickup or stone icons keep their authored runtime dimensions. The generated manifest is `assets-source/runtime-optimization-manifest.json`. Re-running the command is idempotent when the published files match that manifest. `bun run optimize:runtime-assets` needs that local tree. `bun run audit:runtime-assets` always audits the tracked runtime package and adds manifest hash and dimension verification when the local manifest is available.

The audit rejects source-only folders, orphan enemy atlases, PNG/JPEG runtime files, broken concrete URLs, and any output whose dimensions, byte size, or SHA-256 differ from the manifest. `cloudflare:deploy` runs this audit before the production build. A push to `main` runs the same command and serves the game at `https://dungeon.gvaste.dev`.

GitHub Actions authenticates with repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Create the token from the Edit Cloudflare Workers template and scope it to this account.

## Optional authority service

Dungeon Escape starts with local state. To connect a compatible service, add its origin to the URL:

```text
http://127.0.0.1:24211/?authority=https://example.invalid
```

The service must expose `/health` and the `/v0` routes used by `src/authority/client.ts`. Public deployments ignore `?authority=`; this option is available only with local developer tools.
