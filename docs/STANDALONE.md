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

### Where powers appear

The runner supplies the final ankle poses. `HeroAura` shares one depth-tested mesh across powers and one entry in the local light pool. The depth pass in `PowerSurface` shades the visible stone. Only effects on sight use the curved edge of the view.

| Effect             | Anchor              | What the player sees                                                                                 |
| ------------------ | ------------------- | ---------------------------------------------------------------------------------------------------- |
| Speed sandals      | Boots and air       | Feathers follow each foot. Sand lifts on takeoff and streaks keep their heading as the runner turns. |
| Sun blessing       | Floor and target    | A circle lights up under the target. One shaft narrows to a scorch mark.                             |
| Annihilation pulse | Floor and creatures | The paving heats up between blasts. The wave leaves fractured stone.                                 |
| Cull brand         | Body and target     | A ring and hot filings mark the charge. Contact leaves a cut.                                        |
| Phoenix egg        | Body and room       | Coals rise until rescue. Wings open beside the runner and the floor ignites.                         |
| Slow curse         | Floor               | Tar pulls away from alternating soles.                                                               |
| Blood frenzy       | Body and creatures  | Red claw marks pulse near the legs. Hunters hunch and exhale.                                        |
| Swarm curse        | Floor               | Beetles gather and scatter around obstacles for the rest of the floor.                               |
| Spin curse         | Room                | Dust curls around a fixed vortex and nearby chains swing.                                            |
| Gloom curse        | Room                | Rolling soot and a distant watcher stay in the dungeon when the player turns.                        |
| Time freeze        | Eyes and room       | Frost closes in from the periphery. Ice coats stone and creatures, then thaws.                       |
| Mirror curse       | Eyes                | Silver pools at the rim of the reflected view and cracks before release.                             |
| Clarity            | Eyes and room       | Water refracts at the edges as distant detail comes into focus.                                      |
| Torch              | Hand and room       | The route sets 2–4 minutes of light per map. Enemies flee for the first 30 seconds.                  |
| Shotgun and shells | Hands and impact    | Reload with R or Y. Fire to interrupt or start loading an empty tube.                                |
| Resolve and map    | Floor               | Healing lights the stone. Ink traces the revealed route.                                             |

## Generated and local directories

Git ignores `node_modules`, `dist`, `assets-source`, `.scratch`, `.proof-*` capture trees, `.venv-pbr`, coverage output, and local environment files. Development plans and local issue records live under `.scratch/`. Broader private notes and reports live under `.local/`.
