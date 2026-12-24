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
| ![First-person Frost dungeon run with the four-stone HUD](docs/assets/screenshots/gameplay.webp)  | ![Pause menu over an active Frost dungeon](docs/assets/screenshots/pause.webp)                                   |

The screenshots were captured from isolated local QA profiles with WebGL2 explicitly selected. They contain no personal save data or production credentials.

## Play

Start a seeded campaign in the browser. Choose a biome, collect four stones, find the portal, and leave a mark in the Hall of Escapes. Keyboard, mouse, and touch controls share the same run rules.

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
- First-person keyboard, mouse, and touch play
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
- [Third-party notices](THIRD_PARTY_NOTICES.md)

## Attribution

Campaigns and the Undercroft share the TypeScript layout generator in `mapgen/`. The retired Forge page adapts parts of [Majid Manzarpour's threejs-procedural-dungeon](https://github.com/majidmanzarpour/threejs-procedural-dungeon). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the upstream MIT notice.

## Support

If Dungeon Escape earns another run, you can support continued development through [GitHub Sponsors](https://github.com/sponsors/gvastethecreator) or [Ko-fi](https://ko-fi.com/gvaste).

## License

MIT. See [LICENSE](LICENSE). Upstream Forge decorations retain their own MIT notice in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
