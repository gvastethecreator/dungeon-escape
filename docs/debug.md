# Play tools

Press F1 in the menu or during play. Tab moves between controls, / searches and Enter runs the first matching action. F1 or Escape closes the panel. Pause is optional. A session that uses tools is unranked until reload and stops writing local run saves.

Development and code-verification builds include tools. Set DUNGEON_DEBUG=1 for a local production build or DUNGEON_DEBUG=0 to exclude them. Release builds exclude them by default.

Open `/?tools=open` or `/?tools=ancient&seed=sundial&floor=0&pose=x,y,z,yaw,pitch` (world units and radians, omit pose for spawn). Wait for `window.__dungeon` and, for map URLs, `state().ready`. See the typed commands in [PlayTools](../src/debug/PlayTools.ts).

```js
const d = window.__dungeon;
await d.go("frost", "ASH-15VX3LN");
d.jump("chest", 0);
d.save();
d.keys();
d.health(40);
console.log(d.state(), d.link());
await d.back();
d.panel(false);
```

Use `state().maps`, `await restart()`, `await next()`, `pause(boolean)`, `pose({x,y,z,yaw,pitch})` and `jump(target, index)`. Targets are gate, chest, key, heart and room. Indices start at zero. Bookmarks and links restore a viewpoint, not inventory or simulation history.
