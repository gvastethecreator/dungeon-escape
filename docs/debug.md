# F1 play tools

Press F1 on the title screen or during a run. Type to filter without accents, press Enter for the closest match (exact names first, including Pause and Resume), use Tab or Shift+Tab to move, and press F1 or Escape to close. During play both gamepad triggers together toggle the tools. Use the D-pad, A and B. Opening releases the pointer. Closing by keyboard or mouse requests it back only if it was captured before opening. Click the scene to resume if the browser declines.

Open Measure and choose Copy load log to share slow loads from the current tab. After eight seconds in the foreground, the game shows the pending stage or file. A stalled load can reload the page once automatically. The log survives a reload if session storage is available. If clipboard access is denied, copy the selected text manually.

The simulation continues unless you choose Pause. Step advances one 1/60 s tick. Free camera leaves the body in place. Fly moves the body. Use movement and look controls, jump to climb, slide to descend and run to accelerate. Switch off to walk again.

Run `bun run build:play` for a local playable build with F1 in `.scratch/build/play`. Serve that directory on localhost. The public `bun run build` always excludes the tools from `dist`. Development and code-verification builds include them unless `DUNGEON_DEBUG=0`. A session using tools remains unranked until reload and stops writing local run saves.

## Automation

Load `/?tools=open` or [a map](#links). Wait for `window.__dungeon`, then for `state().ready` on direct map links. The [TypeScript API](../src/debug/PlayTools.ts) returns JSON-compatible snapshots. Await map changes and spawns. Open the panel to run without pointer capture.

```js
const d = window.__dungeon;
await d.go("frost", "ASH-15VX3LN");
d.panel(true);
d.flag("invincible");
d.jump("chest", 0);
d.save();
d.give("shotgun");
await d.spawn("goblin", 3, 4);
console.log(d.state(), d.link());
await d.back();
```

| Area      | Commands                                                                                                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Travel    | `go(map, seed?, floor?)`, `restart()`, `next()`, `jump("gate" / "chest" / "key" / "heart" / "room", index?)`, `pose({x,y,z,yaw,pitch})`, `save()`, `back()`, `link()`, `flight("free" / "fly" / "walk")`                                                                                                                                   |
| Player    | `health(1..100)`, `hearts(1..5)` at 20 HP each, `speed(0.1..10)`, `keys()`, `torch("on" / "off" / "fresh")`, `give(item)`, `shells(total)` fills the tube before the reserve, `flag("invincible", on)`                                                                                                                                     |
| Creatures | `spawn(species, count?, distance?)` returns the number placed. Up to 60 per call, spreading to clear ground. If the prepared pool is too small the floor is regenerated with extra seats. This resets encounters and chests. `kill()`, `flag("freeze" / "ignore", on)`, `look("routes" / "view", on)`                                      |
| View      | `renderer("webgl2" / "webgpu")` reloads the viewpoint. `look(name, on)` accepts the keys of `state().look`. `pause(on)`, `slow(0.01..1)`, `step()`, `effect(id)`, `sound(id)`. Audio needs a user gesture.                                                                                                                                 |
| Inspect   | `state().maps`, `catalog.items`, `catalog.species`, `catalog.effects`, `catalog.sounds`, `measure()`, `reset()`. Export JSON includes the last 180 frame intervals, worst since reset, up to 80 gaps over 34 ms and renderer counters. Causes are estimates from load state, program count and CPU timings. Unavailable counters are null. |

## Links

`/?tools=ancient&seed=sundial&floor=0&panel=1&invincible=1&jump=chest&index=0&give=shotgun&spawn=imp&count=2&distance=4`

Indices start at zero. Copy link preserves generation parameters, renderer and `pose=x,y,z,yaw,pitch` in world units and radians. In free camera, links and bookmarks also store the player’s `body` in the same format. Return to walking to resume there. Encounter history and inventory are excluded. Optional parameters include `flight`, `speed`, `hp`, `keys`, `torch`, `shells`, `freeze`, `ignore`, `pause`, `slow`, `effect` and any view switch. Use 1 or 0 for switches.
