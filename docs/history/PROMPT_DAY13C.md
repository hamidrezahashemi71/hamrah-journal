# Day 13c — an app he clicks, and the end of phase 4

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**, phase 4. 13b-2 is committed: Radix Select with D-120 asserted
against the control that ships, and the native-feel items. 1082 unit · 264 integration · 169 e2e,
both directions, both themes.

**This is the last session of phase 4.** Its purpose is the thing the owner actually asked for:

> *تا با یک کلیک اجرا شه و نخواد هر دفعه از ترمینال اپ رو ران کنم*

---

## Read

1. **`PHASE4_SHELL_AND_POLISH_SPEC.md`** §6 and §8 — today's specification, and §6 says why the PWA
   is only half the answer.
2. `CLAUDE.md`, `ARCHITECTURE.md` (through D-193, both banners, §7 and its rules)
3. `server/main.ts`, `server/db/paths.ts`, `playwright.config.ts`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

And a corollary that belongs to today: **if adding motion requires changing a test's waits, the
motion is too slow.** Treat that as the signal it is, not as a test to adjust.

---

## 0. Verify the premise this whole session rests on

**Does `server/main.ts` serve the built client in production?**

If it does not, that is the first piece of work, and everything else — the startup script, the PWA,
the one-click launch — waits on it. Check before planning, not after.

## 1. The server must already be running — spec §6.1

A PWA does not start a server. The app needs Hono running; it holds the database and the media files.

- `pnpm build`, and the server serves the built client.
- A small **documented script in the repo**, and a Windows shortcut for `shell:startup` so it is up
  at logon. Not instructions in a chat message — a file, so it survives.

**Record the side benefit as a decision:** daily use stops running `node --watch`, which is what made
*saving a `.sql` file migrate the real journal* in 11b. That hazard stays in development and leaves
normal use.

## 2. The PWA — spec §6.2

- **Manifest**: `display: "standalone"`, `theme_color` and `background_color` from the tokens, `lang`,
  `dir`, and the icons already in `brand/` — `icon-192.png`, `icon-512.png`,
  `icon-maskable-512.png`. `favicon.svg` into `index.html`.
- **The service worker must not cache.** The app is served from localhost with no network latency to
  hide; a cache buys nothing and risks the worst outcome — **him looking at a stale build of his own
  journal after an update.** Write that reasoning in the file, or the next person improves it into a
  cache.

**Verify Chrome's actual installability requirement rather than assuming it.** It has changed across
versions: a fetch handler may or may not be required, and a pass-through `respondWith` can break
range requests for images. Start with the most minimal worker that gets the install prompt, and if
Chrome demands an offline response, give it **a navigation-only fallback and nothing else**. Never
app assets.

Also: **a registered service worker is sticky.** Document how to unregister it, in the same file.

## 3. The data root becomes configurable — small now, expensive later

`server/db/paths.ts` already resolves a data root, and `/api/health` already returns it (D-070). Make
it read an environment variable, **defaulting to exactly today's behaviour**.

Why now: it is the one change that is cheap today and costly to retrofit, because the root is used in
three places — the database, the media tree, and the backups — and retrofitting means moving existing
users' data as well as changing code. It keeps a packaged distribution possible without committing to
one.

**The default must not change.** His journal is at `data/` and stays there. Prove it: with no
variable set, `/api/health` returns exactly what it returns today.

## 4. Skeletons instead of spinners — spec §8

Replace loading text and spinners with **skeletons shaped like the content that is coming** — a day
list of card-shaped blocks, a balance skeleton the width of a balance. It removes the layout jump
when content lands, which is most of what "smooth" means.

**And the detail that decides whether this helps or hurts on a local app:** most loads here are under
50 ms. A skeleton shown immediately *flickers*, which is worse than nothing. **Delay it — show
nothing for the first ~150–200 ms, then the skeleton if the load is still running.**

Keep every existing loading **state** — `common.loading`, `delete.counting`, `cards.form.saving`,
`images.strip.adding`. Their words stay where a word is right; their presentation changes.

## 5. Motion, from the tokens 13b landed

Dialog open and close, tab change, a card arriving after save. 120–200 ms, one easing curve,
`prefers-reduced-motion` honoured with the tokens at zero.

Restraint is the point. See the corollary at the top.

## 6. Two pieces of test hygiene, both earned

**`data-e2e/` must reset at the start of a run, not accumulate.** You saw it grow 6.5 MB → 10 MB and
the suite go 2.6 min → 5.9 min. A memory note is not a fix; make it mechanical.

**Retain traces on failure.** The 502 has now appeared three times — 12b, 12b-3, and 13b-2 — and is
still unexplained, because each time the evidence was gone. In `playwright.config.ts`:

```ts
use: { trace: 'retain-on-failure', video: 'retain-on-failure', screenshot: 'only-on-failure' }
```

Do not hunt the 502. **Make sure the next one leaves evidence.** Same shape as the paste race: remove
the possibility of losing the proof rather than chasing an intermittent.

While you are in that file — D-193 was an unanchored ignore pattern that silently excluded a spec.
**Check the rest of the config for the same shape**, since that is the ninth time a pattern in this
project has matched more than its author meant.

---

## Scope and the cut order

Roughly 12.5 hours, which is over a day. Give `scope-warden` this order:

1. **Never cut:** §0, §1, §2, §3 — the launch chain and the data root. They are why this session
   exists.
2. **Never cut:** §6. Both items are minutes and both protect what comes after.
3. **First cut:** §5, then §4. Motion and skeletons are polish; a journal he has to start from a
   terminal is not.

## Closing phase 4

- `SPEC.md` — what phase 4 delivered and what it deliberately did not.
- `ARCHITECTURE.md` §7 — the phase report, same format as phase 3's.
- Say plainly whether anything in `PHASE4_SHELL_AND_POLISH_SPEC.md` was left undone and where it went.

## The sequence

1. Read. **Verify §0 before planning.**
2. Plan in plan mode, hours per item, arithmetic checked.
3. Run **`scope-warden`** with the cut order above. Binding.
4. Show the plan and wait.
5. Build: §0 → §1 → §3 → §2 → §6 → §4 → §5.
6. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, no existing test file
   modified.
7. Append decisions, close phase 4, commit.
8. Hand him a browser list — **and the install**: how to install it from Chrome, and how to set the
   startup shortcut, in two or three plain steps he can follow once.

## Done means

He double-clicks an icon and his journal opens, with no terminal, on a server that was already
running. The app does not cache itself. His data is where it has always been, and the root that finds
it can now be pointed elsewhere without touching code. And the next intermittent failure leaves a
trace behind it.

---

## On premises

Verified: your 13b-2 report, and that `brand/` holds the three PNG icons and `favicon.svg`. **Not
verified: whether `server/main.ts` serves static files in production** — §0 exists because of that —
nor how `data-e2e/` is currently pointed at, nor what `playwright.config.ts` retains today.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
