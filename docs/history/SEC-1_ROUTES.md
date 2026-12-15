# SEC-1 — every request known to come from his own page (2026-11-21, on `d9895c5d`)

The record behind D-1059 … D-1061: the route table (the brief's "this table is the report"), what was reachable from
another site before the change, and what holds after it. Module (C12): **core**. Threat model
`specs\HAMRAH_THREAT_MODEL_v0.1.md` H1, H1a, H2, H5, H6, H15.

## 1. How the table was made

His journal composed in-process on a temporary root (`composeJournal`, as `server/start/routes.integration.test.ts`
does: the loop not armed, the connector at `:9`, every folder and picker the run's own), 207 distinct routes (the 209
registered, less the two `ALL` middlewares). Each route that is not a GET was sent what a page of another site can send
**without a preflight** — a `text/plain` body `{}`, no `Origin`, no `Sec-Fetch-Site` — with its parameters filled by a
fresh id. An answer from a body validator (a 400 naming the missing keys) means a cross-site page cannot get past it;
any other answer (200, 201, 204, 404 for the unknown id, a handler's own 400/409) means the handler ran. The simulator's
supervisor routes (`/api/sim-engine/*`) were not sent (a start would spawn the simulator); they are classified from
their code. The GETs that write were read in the code. The script stayed in the session's scratchpad.

Two facts of Hono 4.13.7 decide the body column: `zValidator('json')` given a body that is not `application/json`
validates `{}` instead (`node_modules/hono/dist/validator/validator.js`), and `c.req.json()` parses whatever type the
body was sent as.

## 2. What was reachable before SEC-1

- **No preflight — 39 routes**: a `<form>` (multipart or urlencoded), `fetch(…, { mode: 'no-cors' })` with `text/plain`,
  or a plain GET, from any page he had open. Among them:
  - **`POST /api/backups/restore`** — no id, no body: the probe's call restored the newest backup over the journal (200).
  - `POST /api/backups` (201, a backup written), `POST /api/telegram/test` (sends a message once a token is set).
  - **`POST /api/executor/plans/:id/send`** and **`…/orders/:id/replace`** — `SendConditionsSchema` accepts `{}`, so a
    `text/plain` POST reaches the send with "today's rule"; it needs the plan's UUID (or the order's 8 characters),
    which a page cannot guess but a rebound page can read. `POST /api/executor/orders/:id/cancel` takes no body.
  - `POST /api/cards/:id/images` — `multipart/form-data`, a plain cross-site form upload.
  - `POST /api/terminal/instruments/:symbol/confirm-fill` — reads its body with `c.req.json()`, whatever its type.
  - AI morning and evening (spend tokens), the plan closes (withdrawal, expiry, missed, trigger), archive/unarchive,
    reminders, wait tasks, price alerts, tips, plan-lapse holds, the day review's snapshot.
  - **5 GETs that write** (a cross-site GET fires them; their answer is not readable): the day sync, the missing sync,
    the reconciliation, the checklist, today's tips. Two more write behind the simulator's own check (status, days),
    and one in the simulator's journal (`GET /api/sim/clock`).
- **DNS rebinding — every route**, reads included: a page whose own domain is made to resolve to 127.0.0.1 is
  same-origin with itself, so `Sec-Fetch-Site` says `same-origin`; only the `Host` it sends betrays it, and nothing
  read the `Host` but the two secret reveals. The connector (18813) the same: positions, deals, the terminal log.
- PUT, PATCH, DELETE and the POSTs whose JSON body has required keys: rebinding only (a browser preflights them, and
  the journal answers no preflight).

## 3. What holds after it

- **One rule before every route** (`server/http/local-request.ts`, registered first in `createApp` — his journal, the
  simulator's journal and the supervisor mounted on it — and in the shell's early app): the `Host` is `127.0.0.1`,
  `localhost` or `[::1]` (any port, any case), for reads too; **every non-GET/HEAD and every `/api` request** comes from
  his page (`Sec-Fetch-Site` `same-origin` or `none`; without it `Origin` equal to `http://<Host>`; `null` refused).
  A request with neither header is a program of his (his ruling Q1) — the simulator's hand-over, the e2e runner, the
  release, his scripts — and the `Host` rule alone holds it. Pages, `/media` and links into the app stay open to a
  navigation from another site (a Telegram link): a read.
- The reveals (`reveal-guard.ts`) and the supervisor (`hisPageOnly`) call the same function at its widest (every method).
- `server/start/routes.integration.test.ts` holds the rule first, once, and fails on any GET outside `/api` that is not
  a page's file or a screenshot (C16).
- The connector refuses a `Host` that is not one of the three names, and a request with none (403).
- Every answer: `X-Content-Type-Options: nosniff`; a page `Content-Security-Policy` (below); `/media` a sandboxed image;
  anything else `default-src 'none'; frame-ancestors 'none'`.

## 4. The page's policy, and what it had to allow

`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; font-src 'self';
connect-src 'self'; frame-src http://127.0.0.1:*; worker-src 'self'; manifest-src 'self'; object-src 'none';
base-uri 'none'; form-action 'self'; frame-ancestors 'none'` — the simulator's page `frame-ancestors http://127.0.0.1:*`.

| allowed | why |
|---|---|
| `style-src 'unsafe-inline'` | Radix Select renders a `<style>` of its own; react-remove-scroll writes one at run time with computed values when a select or menu locks the page's scroll. No nonce reaches either. Scripts stay strict. |
| `img-src blob:` | a pasted or picked screenshot is shown from a `blob:` URL before it is saved (`useStagedImages.ts`). |
| `frame-src http://127.0.0.1:*`, the simulator's `frame-ancestors` | the simulator's page in his window (`SimShell.tsx`), a journal on another loopback port. |
| the picture-in-picture panel | nothing more: it clones the page's `<link>` and `<style>` into its own document (`adoptDocument.ts`), covered by `'self'` and `'unsafe-inline'`. |
| `worker-src 'self'` | `/sw.js` (§5). |
| not allowed: `'unsafe-eval'` | zod 4's JIT probe (`new Function('')`, caught) would be reported on every load; `client/app/zod-config.ts` sets `jitless` first. |

Under Vite (every e2e run) the same policy plus Vite's own: the React refresh preamble by its `sha256`, `ws://127.0.0.1:*`.

## 5. The service worker (H15)

`client/app/service-worker.ts` registers `/sw.js` with the default scope `/`, and only in a production build
(`import.meta.env.PROD`) — never under Vite, so never in an e2e run. `client/public/sw.js` has no `fetch` handler: it
sees no request and can answer none. Its `install` calls `skipWaiting()`; its `activate` deletes every Cache-API cache
(`caches.keys()` → `caches.delete`) and calls `clients.claim()`. It caches nothing, and `client/app/pwa.test.ts` fails
on `caches.open`, `.put` or `.addAll`. It exists so the app installs as a window; under the policy it needs only
`worker-src 'self'`.

## 6. The simulator's journal — the routes only it registers

| Method | Path | Body | Changes state | Before SEC-1 | After |
|---|---|---|---|---|---|
| GET | `/api/sim/clock` | — | **yes** — follows the replay's clock (`followClock`) | **no preflight** · rebinding | refused: another site · a rebound name |
| POST | `/api/sim/clock` | json | yes | rebinding only | refused: another site · a rebound name |
| POST | `/api/sim/trade` | json | yes | rebinding only | refused: another site · a rebound name |
| GET | `/api/sim/browser-clock.js` | — | no | rebinding | refused: another site · a rebound name |
| POST | `/api/sim/work-instruments` | json | yes (his hand-over, no header: a program) | rebinding only | refused: another site · a rebound name |
| GET | `/api/sim/player` | query | no | rebinding | refused: another site · a rebound name |
| POST | `/api/sim/player` | json | yes | rebinding only | refused: another site · a rebound name |
| GET | `/`, `/index.html` (with `--client`) | — | no | rebinding | refused: a rebound name; the page's policy, framed only by a loopback page |

## 7. His journal — every route

Bold: reachable from another site with no preflight before SEC-1. "json" in the body column: a JSON body with required
keys, which a page of another site cannot send without a preflight.

| # | Method | Path | Body | Changes state | Reachable from another site before SEC-1 | After SEC-1 |
|---|---|---|---|---|---|---|
| 1 | GET | `/api/accounts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 2 | POST | `/api/accounts` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 3 | GET | `/api/accounts/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 4 | PATCH | `/api/accounts/:id` | json, `{}` accepted | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 5 | DELETE | `/api/accounts/:id` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 6 | POST | `/api/accounts/:id/archive` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 7 | GET | `/api/accounts/:id/clock-notice` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 8 | GET | `/api/accounts/:id/counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 9 | GET | `/api/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 10 | DELETE | `/api/accounts/:id/days/:day/cards` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 11 | GET | `/api/accounts/:id/days/:day/delete-counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 12 | GET | `/api/accounts/:id/days/:day/deleted` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 13 | GET | `/api/accounts/:id/instruments` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 14 | GET | `/api/accounts/:id/months/:month` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 15 | GET | `/api/accounts/:id/open-plans` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 16 | GET | `/api/accounts/:id/plan-proposals` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 17 | GET | `/api/accounts/:id/scenarios` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 18 | GET | `/api/accounts/:id/tags` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 19 | POST | `/api/accounts/:id/tags` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 20 | POST | `/api/accounts/:id/unarchive` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 21 | GET | `/api/after-result/accounts/:id/pending` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 22 | GET | `/api/ai-sources` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 23 | POST | `/api/ai-sources` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 24 | PATCH | `/api/ai-sources/:id` | json, `{}` accepted | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 25 | DELETE | `/api/ai-sources/:id` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 26 | POST | `/api/ai/accounts/:id/evening` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 27 | POST | `/api/ai/accounts/:id/messages` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 28 | POST | `/api/ai/accounts/:id/morning` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 29 | GET | `/api/ai/accounts/:id/today` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 30 | GET | `/api/ai/key` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 31 | PUT | `/api/ai/key` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 32 | POST | `/api/ai/messages/:id/save-analysis` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 33 | POST | `/api/ai/plan-build` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 34 | GET | `/api/backups` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 35 | POST | `/api/backups` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 36 | GET | `/api/backups/list` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 37 | POST | `/api/backups/restore` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 38 | GET | `/api/backups/storage` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 39 | POST | `/api/cards` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 40 | PATCH | `/api/cards/:id` | json, `{}` accepted | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 41 | DELETE | `/api/cards/:id` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 42 | POST | `/api/cards/:id/adherence` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 43 | PUT | `/api/cards/:id/attachment` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 44 | DELETE | `/api/cards/:id/attachment` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 45 | PUT | `/api/cards/:id/autosave` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 46 | POST | `/api/cards/:id/context` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 47 | POST | `/api/cards/:id/copy` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 48 | GET | `/api/cards/:id/counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 49 | POST | `/api/cards/:id/entry-trigger` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 50 | POST | `/api/cards/:id/expiry` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 51 | POST | `/api/cards/:id/images` | **multipart** | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 52 | PATCH | `/api/cards/:id/images/order` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 53 | PUT | `/api/cards/:id/marks` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 54 | POST | `/api/cards/:id/missed` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 55 | DELETE | `/api/cards/:id/missed` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 56 | DELETE | `/api/cards/:id/permanent` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 57 | GET | `/api/cards/:id/permanent-counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 58 | POST | `/api/cards/:id/plan-link` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 59 | POST | `/api/cards/:id/restore` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 60 | GET | `/api/cards/:id/revisions` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 61 | PUT | `/api/cards/:id/scenario` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 62 | PUT | `/api/cards/:id/show-on-chart` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 63 | PUT | `/api/cards/:id/starred` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 64 | PUT | `/api/cards/:id/tags` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 65 | POST | `/api/cards/:id/trigger` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 66 | DELETE | `/api/cards/:id/trigger` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 67 | POST | `/api/cards/:id/withdrawal` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 68 | DELETE | `/api/cards/:id/withdrawal` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 69 | GET | `/api/checklist` | — | **yes** — automatic instrument confirmations | **no preflight** (a GET fires it) · rebinding | refused: another site · a rebound name |
| 70 | POST | `/api/checklist/set-aside` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 71 | POST | `/api/clock-notice/dismiss` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 72 | POST | `/api/completion/accounts/:id/typed-risk` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 73 | DELETE | `/api/completion/accounts/:id/typed-risk/:cardId` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 74 | GET | `/api/day-context/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 75 | POST | `/api/day-context/accounts/:id/days/:day` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 76 | GET | `/api/day-context/accounts/:id/days/:day/recheck` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 77 | GET | `/api/day-context/accounts/:id/suggestion` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 78 | GET | `/api/day-context/accounts/:id/today` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 79 | PUT | `/api/day-mood/accounts/:id/day-end` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 80 | DELETE | `/api/day-mood/accounts/:id/day-end` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 81 | GET | `/api/day-mood/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 82 | POST | `/api/day-mood/accounts/:id/days/:day` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 83 | GET | `/api/day-mood/accounts/:id/today` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 84 | GET | `/api/day-review/accounts/:id/carry-over` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 85 | GET | `/api/day-review/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 86 | POST | `/api/day-review/accounts/:id/days/:day` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 87 | PUT | `/api/day-review/accounts/:id/days/:day/answers` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 88 | GET | `/api/day-review/accounts/:id/days/:day/preview` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 89 | GET | `/api/day-review/accounts/:id/days/:day/sim-result` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 90 | POST | `/api/day-review/accounts/:id/days/:day/snapshots` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 91 | POST | `/api/day-review/accounts/:id/export` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 92 | POST | `/api/day-review/accounts/:id/open-folder` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 93 | POST | `/api/day-review/reviews/:id/seen` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 94 | GET | `/api/edge-health/accounts/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 95 | GET | `/api/executor/accounts/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 96 | POST | `/api/executor/orders/:id/cancel` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 97 | GET | `/api/executor/orders/:id/replace` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 98 | POST | `/api/executor/orders/:id/replace` | **json, `{}` accepted** | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 99 | POST | `/api/executor/plan-gates` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 100 | GET | `/api/executor/plans/:id/orders` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 101 | GET | `/api/executor/plans/:id/preflight` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 102 | POST | `/api/executor/plans/:id/send` | **json, `{}` accepted** | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 103 | GET | `/api/executor/token` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 104 | PUT | `/api/executor/token` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 105 | GET | `/api/health` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 106 | DELETE | `/api/images/:id` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 107 | GET | `/api/lessons` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 108 | POST | `/api/lessons` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 109 | PATCH | `/api/lessons/:id` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 110 | PUT | `/api/lessons/:id/status` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 111 | POST | `/api/lessons/import` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 112 | PUT | `/api/live/accounts/:id/ai-rules` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 113 | GET | `/api/live/accounts/:id/alerts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 114 | PUT | `/api/live/accounts/:id/day-rules` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 115 | PUT | `/api/live/accounts/:id/exec-rules` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 116 | GET | `/api/live/accounts/:id/guard-settings` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 117 | PUT | `/api/live/accounts/:id/guard-settings` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 118 | PUT | `/api/live/accounts/:id/identity` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 119 | PUT | `/api/live/accounts/:id/news/:valueId/ignore` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 120 | DELETE | `/api/live/accounts/:id/news/:valueId/ignore` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 121 | PUT | `/api/live/accounts/:id/plan-build-rules` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 122 | PUT | `/api/live/accounts/:id/prop-rules` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 123 | PUT | `/api/live/alerts/:alertId/mute-today` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 124 | DELETE | `/api/live/alerts/:alertId/mute-today` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 125 | GET | `/api/news-days/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 126 | GET | `/api/plan-chart/settings` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 127 | PUT | `/api/plan-chart/settings` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 128 | POST | `/api/plan-lapse/:id/hand-hold` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 129 | DELETE | `/api/plan-lapse/:id/hand-hold` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 130 | POST | `/api/plan-lapse/:id/hold` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 131 | POST | `/api/plays/accounts/:id/tag` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 132 | GET | `/api/plays/accounts/:id/untagged-today` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 133 | POST | `/api/prep/runs/:id/confirm` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 134 | GET | `/api/price-alerts/accounts/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 135 | POST | `/api/price-alerts/accounts/:id` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 136 | DELETE | `/api/price-alerts/accounts/:id/:alertId` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 137 | POST | `/api/price-alerts/accounts/:id/:alertId/expire` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 138 | POST | `/api/price-alerts/accounts/:id/:alertId/rearm` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 139 | GET | `/api/reminders` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 140 | POST | `/api/reminders/:id/done` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 141 | POST | `/api/reminders/:id/snooze` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 142 | PUT | `/api/reminders/card/:cardId` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 143 | GET | `/api/routine/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 144 | POST | `/api/routine/accounts/:id/days/:day/finish` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 145 | POST | `/api/routine/accounts/:id/days/:day/no-trade` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 146 | GET | `/api/session-notes` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 147 | PUT | `/api/session-notes/:session` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 148 | GET | `/api/setups` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 149 | POST | `/api/setups` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 150 | PUT | `/api/setups/:id` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 151 | POST | `/api/setups/:id/retire` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 152 | GET | `/api/signals/accounts/:id/days/:day` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 153 | GET | `/api/sim-engine` | — | **yes** — the supervisor's state; hands his definitions to a running simulator | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 154 | POST | `/api/sim-engine/day` | json | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 155 | GET | `/api/sim-engine/days` | — | **yes** — spawns Python to list the bar file's days | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 156 | POST | `/api/sim-engine/heartbeat` | none | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 157 | GET | `/api/sim-engine/packs` | — | no | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 158 | PUT | `/api/sim-engine/packs` | json | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 159 | POST | `/api/sim-engine/pick-file` | none | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 160 | PUT | `/api/sim-engine/settings` | json | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 161 | POST | `/api/sim-engine/start` | none | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 162 | POST | `/api/sim-engine/stop` | none | yes | rebinding only (its `Sec-Fetch-Site` check, SIM-3a) | refused: another site · a rebound name |
| 163 | GET | `/api/stats/accounts/:id` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 164 | POST | `/api/stats/accounts/:id/ai-export` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 165 | GET | `/api/stats/accounts/:id/challenge` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 166 | GET | `/api/stats/accounts/:id/completion` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 167 | POST | `/api/stats/accounts/:id/csv` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 168 | PATCH | `/api/tags/:id` | json, `{}` accepted | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 169 | GET | `/api/telegram` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 170 | PUT | `/api/telegram` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 171 | DELETE | `/api/telegram` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 172 | PUT | `/api/telegram/app-language` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 173 | GET | `/api/telegram/prefs` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 174 | PUT | `/api/telegram/prefs` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 175 | POST | `/api/telegram/test` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 176 | GET | `/api/telegram/token` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 177 | GET | `/api/terminal` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 178 | GET | `/api/terminal/day-sync` | — | **yes** — the measured clock, instrument confirmations, order types, closed volumes and excursions | **no preflight** (a GET fires it) · rebinding | refused: another site · a rebound name |
| 179 | POST | `/api/terminal/day-sync` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 180 | GET | `/api/terminal/definitions/:symbol` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 181 | POST | `/api/terminal/definitions/:symbol` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 182 | GET | `/api/terminal/instruments` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 183 | POST | `/api/terminal/instruments/:symbol/confirm` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 184 | POST | `/api/terminal/instruments/:symbol/confirm-fill` | **json, read whatever its type** | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 185 | POST | `/api/terminal/missed-verdict/:id` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 186 | GET | `/api/terminal/missing-sync` | — | **yes** — the measured clock, order types, closed volumes | **no preflight** (a GET fires it) · rebinding | refused: another site · a rebound name |
| 187 | POST | `/api/terminal/missing-sync` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 188 | GET | `/api/terminal/position/:number` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 189 | GET | `/api/terminal/quote/:symbol` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 190 | GET | `/api/terminal/reconciliation` | — | **yes** — when the balances differ: the missing-sync writes | **no preflight** (a GET fires it) · rebinding | refused: another site · a rebound name |
| 191 | POST | `/api/tips/accounts/:id/days/:day/review-look` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 192 | POST | `/api/tips/accounts/:id/look` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 193 | GET | `/api/tips/accounts/:id/today` | — | **yes** — tip impressions (memory) | **no preflight** (a GET fires it) · rebinding | refused: another site · a rebound name |
| 194 | GET | `/api/tips/counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 195 | PUT | `/api/tips/impressions/:id/response` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 196 | GET | `/api/tips/settings` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 197 | PUT | `/api/tips/settings` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 198 | GET | `/api/wait-tasks` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 199 | POST | `/api/wait-tasks` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 200 | PUT | `/api/wait-tasks/:id` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 201 | DELETE | `/api/wait-tasks/:id` | none | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 202 | GET | `/api/wait-tasks/:id/delete-counts` | — | no | rebinding (reads the answer) | refused: another site · a rebound name |
| 203 | POST | `/api/wait-tasks/:id/done` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 204 | POST | `/api/wait-tasks/:id/skip` | none | yes | **no preflight** (a `<form>` or `text/plain`) · rebinding | refused: another site · a rebound name |
| 205 | POST | `/api/wait-tasks/:id/start` | json | yes | rebinding only (`{}` refused) | refused: another site · a rebound name |
| 206 | PUT | `/api/wait-tasks/order` | json | yes | rebinding only (always preflighted) | refused: another site · a rebound name |
| 207 | GET | `/media/*` | — | no | rebinding (reads the answer) | refused: a rebound name; a link from another site opens it |

## 8. Routes added since, each behind the same rule (`ALL /*` first — `routes.integration.test.ts`, C16)

A route a later session adds is listed here with the same columns, by the session that adds it. "Before SEC-1" does not
apply: each was born behind the rule.

| session | method | path | body | changes state | another site |
|---|---|---|---|---|---|
| SIG-HIST-1 (D-1076) | GET | `/api/signals/accounts/:id/history` | — | no | refused: another site · a rebound name |
| SIG-HIST-1 (D-1077) | GET | `/api/terminal/range/:symbol` | — | no (reads MetaTrader's M1 bars, writes nowhere) | refused: another site · a rebound name |
| SIG-HIST-1 (D-1078) | GET | `/api/signals/accounts/:id/table` | — | no | refused: another site · a rebound name |
| SIG-HIST-1 (D-1076) | POST | `/api/signals/accounts/:id/csv` | json (`{}` refused) | a file outside the journal, in a folder he picks | refused: another site · a rebound name |
| EXEC-SENT-1 (D-1105) | POST | `/api/executor/orders/:id/settle` | json (`{}` refused: `said` is required) | yes — the executor's ledger alone (an order's settlement and its decision); no file, no MetaTrader | refused: another site · a rebound name |
| PLAN-DUP-1 (D-1116; listed by DAY-PIN-1) | GET | `/api/cards/:id/duplicate` | — | no | refused: another site · a rebound name |
| PLAN-DUP-1 (D-1116; listed by DAY-PIN-1) | POST | `/api/cards/:id/duplicate` | json (`{}` refused: `language` is required) | yes — a new plan, its pictures copied; nothing sent | refused: another site · a rebound name |
| DAY-PIN-1 (D-1117) | PUT | `/api/cards/:id/day-tack` | json (`{}` refused: `tacked` is required) | yes — `cards.day_tack` alone, of the card and of the one it renumbers | refused: another site · a rebound name |
| PAUSE-1 (D-1119) | PUT | `/api/day-mood/accounts/:id/day-pause` | json (`{}` refused: `until` is required) | yes — one `day_pauses` row of the account; nothing sent, no order touched | refused: another site · a rebound name |
| PAUSE-1 (D-1119) | DELETE | `/api/day-mood/accounts/:id/day-pause` | none | yes — the pause in force ended (`ended_at`, `ended_by`), nothing else | refused: another site · a rebound name |
| PAUSE-1 (D-1123) — **taken out** | DELETE | `/api/day-mood/accounts/:id/day-end` | — | — row 80 above is history: his Q1 = B, the stop is final for the day | — |
| CHART-1 (D-1129) | GET | `/api/plan-chart/accounts/:id/levels` | — | no | refused: another site · a rebound name |
| CHART-1 (D-1129) | POST | `/api/plan-chart/accounts/:id/levels` | json (`{}` refused: `symbol` and `day` are required) | yes — `chart_levels` rows of the account and symbol (added, kind and keep changed, removed, revived), then the account's files in the prep folder; nothing sent, no order touched | refused: another site · a rebound name |
| CHART-1 (D-1129) | GET | `/api/plan-chart/accounts/:id/indicator` | — | no (reads the indicator's status files in the prep folder; writes nowhere) | refused: another site · a rebound name |
| CHART-1 (D-1129) | PUT | `/api/plan-chart/indicator` | json (`{}` refused: `overrides` is required) | yes — `<data root>/chart-indicator.json` (a preference of this machine, in no backup), then every bound login's `settings_<login>.csv` in the prep folder | refused: another site · a rebound name |
| GUARD-READ-1 (D-1147) | POST | `/api/live/accounts/:id/read-now` | none (no body read) | no row, no file — it raises the guard's ask count in memory, which the guard's next tick reads (a whole read of MetaTrader: the live state and the deals); it reads nothing itself; 409 while the guard is not watching the account | refused: another site · a rebound name |
| DAY-STATS-1 C1 (D-1155) | GET | `/api/stats/accounts/:id/days/:day` | — | no (one day's analytics datasets, on its own read-only connection) | refused: another site · a rebound name |
| FEED-MOVE-1 (D-1181) | PUT | `/api/cards/:id/moved-to` | json (`{}` refused: `to` is required) | yes — `cards.moved_to_at` and `cards.moved_to_index` of the one card, nothing else | refused: another site · a rebound name |
| SETUP-BULK-1 (D-1189) | POST | `/api/plays/accounts/:id/bulk/preview` | json (`{}` refused: `refs` and `setup_id` are required) | no — a read, a POST for its body | refused: another site · a rebound name |
| SETUP-BULK-1 (D-1189) | POST | `/api/plays/accounts/:id/bulk` | json (`{}` refused: `refs`, `setup_id` and `expect` are required) | yes — `cards.setup_id` of the cards the confirmed preview named, one revision each under one batch; nothing sent, no order touched | refused: another site · a rebound name |
| SETUP-BULK-1 (D-1189) | POST | `/api/plays/accounts/:id/bulk/undo` | json (`{}` refused: `batch_id` is required) | yes — the same column of the same cards, put back as the account's last bulk change found it | refused: another site · a rebound name |
| SCAN-1 (D-1194) | GET | `/api/scan/accounts/:id` | — | no (the switch's row, and the folder a snapshot would be written to now — judged by its real path; nothing made, nothing written) | refused: another site · a rebound name |
| SCAN-1 (D-1194) | PUT | `/api/scan/accounts/:id` | json (`{}` refused: `writes` is required; ON also `consent_version` and `folder`) | yes — the account's `scan_accounts` row: ON the whole row (refused 409 for another line's version, no folder, or a folder other than the one shown), OFF `writes = 0` alone and nothing with no row; no file is written by the route — the snapshot's writer, after the guard, writes the folder | refused: another site · a rebound name |
