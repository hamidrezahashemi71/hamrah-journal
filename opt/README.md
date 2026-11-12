# opt/ — the OPT track's measuring tools (OPT-0)

Dev-only. Nothing here is imported by the app, and nothing here is run by the gate except `opt/harness.test.ts`
(the unit project picks up `**/*.test.ts`). Every output goes to **`opt/out/`, which is git-ignored** — so the gate's
tree hash and a commit's tree stay equal (DEPLOY-1). The findings themselves are in `docs/history/OPT-0_AUDIT.md`.

## Safety, built in — read before changing anything here

- **Every journal server an OPT run starts is its own**: a fixture copy under `opt/out/runs/`, a port that is none of
  his (8787, 18813, 8790, 18823) and none of a test run's shard ranges, the connector at `127.0.0.1:9` (nothing), and
  `APPDATA`, `HAMRAH_EXEC_FOLDER`, `HAMRAH_PREP_FOLDER`, `HAMRAH_SIM_ROOT` inside the run — his MetaTrader Common folder is
  never reachable (`lib/harness.ts`, pinned by `opt/harness.test.ts`). The answering server is asked which journal it
  opened before anything is sent to it.
- **`lib/frozen-clock.ts`** pins `Date.now()`/`new Date()` for goldens and screenshots; it refuses to load for any journal
  outside `opt/out/runs/`, on his ports, or in the simulator.
- **The client is built into `opt/out/bundle/`, never `dist/`** (`vite.opt.config.ts` replaces `build` whole and refuses
  any other output folder). Until the DEPLOY-1 cut-over his journal serves this tree's `dist/`: never `pnpm build` here.
- **A fixture copy is migrated in-process** (`copyFixtureInto`): `pnpm db:migrate` refuses while 8787 is held — and his
  journal always holds it. Only the copy's own database is ever opened.
- Audit tools run through `pnpm dlx` at exact versions; nothing is added to `node_modules` (see the audit, §9, for the
  devDependency lines to add after the cut-over).

## Commands (from the repository root)

| what | command | output |
|---|---|---|
| build the page | `node node_modules/vite/bin/vite.js build --config opt/vite.opt.config.ts` | `opt/out/bundle/` |
| fixture journal | `node opt/fixture/seed.ts` | `opt/out/fixture/` |
| goldens (baseline / check) | `node opt/golden/run.ts` / `node opt/golden/run.ts --check` | `opt/out/golden/`, `golden-check/` |
| visual (baseline / compare) | `node node_modules/@playwright/test/cli.js test --config opt/visual/playwright.opt.config.ts [--update-snapshots]` | `opt/out/visual/` |
| runtime baselines | `node opt/baseline/run.ts` | `opt/out/baseline/<commit>-<stamp>.json` |
| memory, 30 min | `node opt/baseline/memory.ts [--minutes 30] [--every 2]` | `opt/out/baseline/memory-*.json` |
| inventory | `node opt/audit/inventory.ts` | `opt/out/audit/inventory.{json,md}` |
| CSS-module classes | `node opt/audit/css-modules.ts` | `opt/out/audit/css-modules.{json,md}` |
| locale keys | `node opt/audit/locale-keys.ts` | `opt/out/audit/locale-keys.{json,md}` |
| dead code | `pnpm dlx knip@6.43.0 --config opt/knip.json --reporter json --no-exit-code` (add `--production` for test-only code) | stdout |
| duplication | `pnpm dlx jscpd@5.4.2 --config opt/jscpd.json --output opt/out/audit/jscpd-src client server shared` (renamed clones: add `--ignore-identifiers=consistent --ignore-literals`) | `opt/out/audit/jscpd-*/` |
| import graph | `pnpm --package=dependency-cruiser@18.7.0 --package=typescript@5.9.3 dlx depcruise --config opt/depcruise.json --output-type json client server shared > opt/out/audit/depcruise.json`, then `node opt/audit/graph.ts` | `opt/out/audit/graph.md` |
| bundle | `pnpm dlx source-map-explorer@2.5.3 opt/out/bundle/assets/index-*.js --json opt/out/audit/sme.json --no-border-checks`, then `node opt/audit/bundle.ts` | `opt/out/audit/bundle.md` |

## The protocol for every OPT slice ("no change in appearance or behaviour")

1. **At the slice's base commit**, before any edit: build the page, `seed.ts` (only if the fixture is missing or its
   schema moved), `golden/run.ts`, visual `--update-snapshots` **then a compare run** (the very first capture can catch a
   cold-font render — re-take a shot that differs consistently, OPT-0 found one), `baseline/run.ts`.
2. Make the change.
3. Rebuild the page; `golden/run.ts --check` must print "byte-identical"; the visual compare must pass 37/37; run
   `baseline/run.ts` again **back to back** with step 1's, nothing else measuring; `inventory.ts` for the line count.
4. Report before/after: source lines, bundle (initial and total, gz), the baselines. Then the full `pnpm verify`.
5. A slice that shows neither a measured gain nor a line reduction is reverted, not kept for style.
