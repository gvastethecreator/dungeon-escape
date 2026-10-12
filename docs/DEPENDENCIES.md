# Dependencies

Bun 1.3.14 is the committed contract (`packageManager` and CI `bun-version`). Tests use `bun:test`. Operational scripts use Bun APIs such as `Bun.spawn`. `@types/bun` 1.3.14 is part of the checked TypeScript graph.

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

The source-map-js override selects the [patched 1.2.2 release](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)
within PostCSS's existing range. Remove the override when the locked PostCSS requires that patched version.
