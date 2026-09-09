# Standalone architecture

Dungeon Escape is a self-contained Bun and Vite app. The game runtime, assets, tests, and development scripts live in this repository.

## Repository layout

| Area                        | Local owner                  | Purpose                                      |
| --------------------------- | ---------------------------- | -------------------------------------------- |
| `src/domain/core.ts`        | Parameter and base contracts | Generation validation and defaults           |
| `src/domain/runtime.ts`     | Dungeon command state        | Local state, projection, and synchronization |
| `src/authority/client.ts`   | Optional HTTP client         | Remote authority integration on demand       |
| `src/world/`, `src/player/` | Three.js presentation        | Scene construction and controls              |
| `public/assets/`            | Runtime assets               | Visual, audio, and sprite resources          |

## Runtime boundary

The game starts with local state. Map Tools and Server Runs are local developer chrome only (`vite` dev or localhost). See `src/game/LocalDevTools.ts`. Public deploys hide that panel and ignore `?authority=` so players cannot rewrite seeds into the leaderboard path.

When local tools are on, the optional `authority` URL parameter enables a compatible HTTP service. The client boundary stays in `src/authority/client.ts`. Three.js presentation code does not own game-state rules.

`RunPowerRuntime` owns pickup timers and run-local flags. It calls `TimedSeconds` directly for shared countdown and activity rules. Individual power modules define activation durations and effects; freeze, ward, and held-torch clocks retain their distinct limits.

## Generated and local directories

Git ignores `node_modules`, `dist`, `assets-source`, `docs/codemap`, `.scratch`, `.proof-*` capture trees, `.venv-pbr`, coverage output, and local environment files. Development plans and local issue records live under `.scratch/`. Broader private notes and reports live under `.local/`.
