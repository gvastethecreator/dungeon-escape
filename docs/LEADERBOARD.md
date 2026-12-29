# Leaderboard storage

## Runtime contract

- Browser API: `GET /api/leaderboard?limit=8` and `POST /api/leaderboard`.
- Local development: Vite middleware writes `.data/dungeon-escape.sqlite` through the native SQLite adapter for the active Bun or Node runtime.
- Cloudflare: the Worker uses `LEADERBOARD_DB`, a D1 binding with the same SQLite migration.
- Score version: `1`. Server code validates the run and calculates the score. `runId` prevents duplicate submissions.
- Only completed four-key **campaign** escapes enter the ranking (Start game and leaderboard seed replays).
- The API sends the collected key count as `stonesFound`. SQLite and D1 keep the existing `stones_found` column.
- Map size must be 8–80 rooms. Ancient targets eight.
- **Editor runs** (Undercroft maps, Map Tools) stay available in development and still show a local score on victory, but never open the leaderboard submit form. The API rejects `runSource: "custom"`.
- Biome stars: each saved escape awards one star for that biome under the player name. `GET /api/leaderboard` returns `playerBiomeStars` aggregated from all rows (not only the ranked page).

## Names and score recovery

- New players can start without a profile step. The first campaign gate they cross alive opens a focused name field in the results. Each intermediate map ranks its own time and distance. The final gate keeps the campaign totals.
- Enter a name of up to 20 characters or leave the field blank for the displayed guest name. Confirm with **Save** or Enter in the field. Between maps, **Next map** also confirms the name. Leaving the final results for the menu or a new run discards an unconfirmed name without submitting a score. With a gamepad, use the directional pad to choose letters, A to select, and OK to save. B closes the keyboard.
- The menu lets players change the name used for future escapes. Unlocks stay with the browser profile. Older profile names and leaderboard entries still work. Portrait art remains in the asset pack.
- A saved name signs subsequent escapes automatically. The final crossing queues that score locally before the checkpoint retires. Submission still starts at results. If the walk is interrupted, use the menu retry. Results show the server rank, including positions beyond the main menu’s top eight.
- A failed score can be retried in results or from the main menu. The browser keeps pending scores when local storage is available. The checkpoint and retries share the same run ID, so crossing the same gate after a reload cannot duplicate its score.

## Local use

```powershell
bun run dev
```

The DB is created on the first request. Override its path with `DUNGEON_LEADERBOARD_DB` when a test or packaged build needs another data directory.

## Cloudflare local proof

```powershell
bun run build
bun run db:migrate:local
bun run cloudflare:dev
```

Wrangler serves `dist/`, runs `/api/*` through the Worker and keeps its local D1 state under `.wrangler/`.

## First remote deployment

1. Authenticate Wrangler: `bunx wrangler login`.
2. Create the DB: `bunx wrangler d1 create dungeon-escape-leaderboard`.
3. Copy the returned `database_id` into the `LEADERBOARD_DB` entry in `wrangler.jsonc`.
4. Apply schema: `bun run db:migrate:remote`.
5. Deploy: `bun run cloudflare:deploy`. Push to `main` also runs this command in GitHub Actions and publishes `https://dungeon.gvaste.dev`. The previous hostname `https://dungeon.gvaste.ar` stays attached.

Remote migration and deployment require Cloudflare account access. Keep `wrangler.jsonc` as the binding source of truth.

## Public launch checks

- Add Turnstile or an API rate-limit rule before opening anonymous writes.
- Add a server-issued run ticket if the ranking must resist modified clients. The current server owns validation and the score formula, but run metrics still originate in the game client.
- Back up D1 before score-schema migrations and keep prior `score_version` rows readable.
