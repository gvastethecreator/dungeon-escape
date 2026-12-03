# Dependencies

Bun 1.4.5 is the committed contract (`packageManager` and CI `bun-version`). Tests use `bun:test`. Operational scripts use Bun APIs such as `Bun.spawn`. `@types/bun` 1.4.5 is part of the checked TypeScript graph.

Use the committed `bun.lock` and verify it with:

```bash
bun run install:check
bun run deps:outdated
bun run deps:audit
```

Current runtime and toolchain pins live in `package.json`. `three` is the only production dependency.

Development dependencies include security fixes for
[tinypool](https://github.com/advisories/GHSA-85c8-ppgw-ccpr),
[undici](https://github.com/advisories/GHSA-w293-vg96-wgc3),
and [sharp](https://github.com/advisories/GHSA-wq5f-xc86-pv6w).

PostCSS 8.5.34 depends on `source-map-js` `^1.2.4`. That range already includes the [patched release](https://github.com/advisories/GHSA-68fv-2mgg-jv7q), so the old `1.2.2` override is gone.
