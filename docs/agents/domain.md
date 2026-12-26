# Domain docs

How engineering skills consume this repo's domain language.

## Before exploring, read these

- Root `CONTEXT.md` when it exists.
- `CONTEXT-MAP.md` only if it exists. This repo is single-context, so that map should not appear.
- `docs/adr/` only for a published decision that touches the area. The current tree has no ADR directory. Do not treat history-only ADR paths as the live log.

If a file is absent, proceed. Do not flag the absence or create a placeholder. `/grill-with-docs` creates `CONTEXT.md` when a term or decision resolves.

## Public vs local

Tickets and in-flight architecture notes stay out of tracked `docs/`. Local tickets: `.scratch/dungeon-escape/issues/`. Operator architecture: `.scratch/architecture/`.

Published player and contributor docs stay where they are: `README.md`, `CONTRIBUTING.md`, and `docs/DEVELOPMENT.md`, `docs/STANDALONE.md`, `docs/AUDIO.md`, `docs/BIOME-MUSIC.md`, `docs/LEADERBOARD.md`, `docs/DEPENDENCIES.md`.

## Vocabulary

When an issue title, refactor, hypothesis, or test names a domain concept, use the term in `CONTEXT.md`. Do not invent a synonym for a term the glossary already has.

If the glossary has no term for the concept, either reuse the word the code already uses or note the gap for `/grill-with-docs`.

## Escape terms

- A **map** is one playable layout in the Undercroft or a campaign. A campaign **floor** is the position of a map in its biome.
- A **key** is one of four distinct objectives on each map. The IDs are `bone`, `iron`, `eye` and `crown`. A Ward Stone is a power pickup.
- The **gate** opens at four keys. It takes the player forward once. The final gate ends the run.
- A **dash** is a short movement on cooldown that can push creatures without damaging them.
- A **control profile** is one of four ways to play. Players can use keyboard and mouse, trackpad, keyboard only or gamepad.

## ADR conflicts

If output contradicts a published ADR, say so. Do not override it silently.
