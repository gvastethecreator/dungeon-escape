<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/document.svg?title=Dungeon+Escape&subtitle=Forge+the+maze.+Survive+the+descent.&logo=gamepad2&theme=orange&align=center&mode=dark" />
    <img alt="Dungeon Escape — forge the maze, survive the descent" src="https://shieldcn.dev/header/document.svg?title=Dungeon+Escape&subtitle=Forge+the+maze.+Survive+the+descent.&logo=gamepad2&theme=orange&align=center&mode=light" />
  </picture>
</p>

> A first-person generated dungeon with seeded campaigns, eleven biomes, the Undercroft map editor, spatial audio, and local run saves.

<p align="center">
  <a href="https://github.com/gvastethecreator/dungeon-escape/actions/workflows/ci.yml"><img alt="CI status" src="https://shieldcn.dev/github/ci/gvastethecreator/dungeon-escape.svg?workflow=ci&branch=main&variant=secondary&size=xs" /></a>
  <a href="https://dungeon.gvaste.dev"><img alt="Play live" src="https://shieldcn.dev/badge/play-live-b76b32.svg?logo=googlechrome&variant=branded&size=xs" /></a>
  <a href="https://gvastethecreator.github.io/dungeon-escape/"><img alt="Project site" src="https://shieldcn.dev/badge/site-pages-8f6b37.svg?logo=githubpages&variant=secondary&size=xs" /></a>
  <a href="#renderer-boundary"><img alt="WebGL2 default" src="https://shieldcn.dev/badge/renderer-WebGL2-2c6d85.svg?variant=secondary&size=xs" /></a>
  <a href="https://github.com/gvastethecreator/dungeon-escape/stargazers"><img alt="GitHub stars" src="https://shieldcn.dev/github/stars/gvastethecreator/dungeon-escape.svg?variant=secondary&size=xs" /></a>
  <a href="LICENSE"><img alt="MIT license" src="https://shieldcn.dev/github/license/gvastethecreator/dungeon-escape.svg?variant=secondary&size=xs" /></a>
</p>

[Play now](https://dungeon.gvaste.dev) · [Project site](https://gvastethecreator.github.io/dungeon-escape/) · [Development](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md)

## Tour

| Welcome and Hall of Escapes                                                                       | The Undercroft map editor                                                                                        |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| ![Player profile and Hall of Escapes on the welcome screen](docs/assets/screenshots/welcome.webp) | ![Ink map of a Frost dungeon with its danger profile in the Undercroft](docs/assets/screenshots/undercroft.webp) |
| **Frost run · WebGL2**                                                                            | **Pause and run ledger**                                                                                         |
| ![First-person Frost dungeon run with the run timer](docs/assets/screenshots/gameplay.webp)       | ![Pause menu over an active Frost dungeon](docs/assets/screenshots/pause.webp)                                   |

The screenshots were captured from isolated local QA profiles with WebGL2 explicitly selected. They contain no personal save data or production credentials.

## Play

Choose a biome and find the **bone, iron, eye and crown keys**. The fourth key opens the gate. Face it and walk straight through to enter the next map with a fresh set of keys to find. Each gate is one-way. After seeing a crossing once, press Jump or Interact to skip it. Your first escape lets you sign the Hall of Escapes. Leave the name blank to play on under a guest name. Change it from the main menu at any time after that.

Dash to dodge a creature or push it into another one. A dash deals no damage and needs a short cooldown. Jump between different walls to gain height.

The four control profiles are **keyboard and mouse**, **trackpad**, **keyboard only** and **gamepad**. Hold C to crouch at walking speed, tap C while moving to dash, or press C while running (Shift) to slide. Keep holding to stay low. Both bursts use the same charge. Use B on a gamepad. Press E to interact.

Use **Custom Run** to open the Undercroft. Draw a map, move and link its rooms, save it to a file, and play it.

## Quick start

Use Bun 1.4.5 to match CI, and a current Chrome, Edge, or Firefox browser.

```bash
bun install --frozen-lockfile
bun run dev
```

Open `http://127.0.0.1:24211/`. Use **New Game** for a campaign run or **Custom Run** for the Undercroft.

## What is included

- Seeded dungeon layouts with local replayable saves
- Eleven biome identities with enemies, props, hazards, and spatial audio
- Four control profiles and touch controls
- The Undercroft map editor and an in-game minimap
- Local-first player state plus an optional authority-service boundary
- A Cloudflare Worker and D1 path for the Hall of Escapes

## Renderer boundary

WebGL2 is the default renderer. To try the experimental WebGPU renderer, add `?renderer=webgpu` to the URL. Visual parity and human acceptance checks are still pending.

## Documentation

- [Development](docs/DEVELOPMENT.md)
- [Standalone architecture](docs/STANDALONE.md)
- [Audio runtime](docs/AUDIO.md)
- [Game music](docs/BIOME-MUSIC.md)
- [Hall of Escapes](docs/LEADERBOARD.md)
- [Dependencies](docs/DEPENDENCIES.md)
- [Security policy](SECURITY.md)

## Support

If Dungeon Escape earns another run, you can support continued development through [GitHub Sponsors](https://github.com/sponsors/gvastethecreator) or [Ko-fi](https://ko-fi.com/gvaste).

## License

MIT. See [LICENSE](LICENSE).
