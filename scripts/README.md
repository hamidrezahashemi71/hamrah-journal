# Running the journal without a terminal

The journal is two things: the **server** (it holds the database and the screenshots) and the **app window**
(an installed Chrome app). The window does not start the server, so the server is started at logon and
simply stays up. Decisions: ARCHITECTURE.md D-194 to D-200.

On the machine where MetaTrader is open there is a third thing, the **connector**, and it starts at logon the
same way. See *The MetaTrader connector* below. Decisions: D-245, D-268, D-269.

**Both run from the live checkout, `C:\Forex Trading\hamrah-live`** (DEPLOY-1, D-969…D-971) — a git worktree of this
repository, detached at the last commit you released, with its own `dist\` and `node_modules\`. Development happens in
`hamrah-journal`; nothing done there — a new migration, half-written code, a stash — reaches your journal until you
release it. **Your journal is the folder `hamrah-live\live.json` names**: `C:\Forex Trading\hamrah-journal\data` at the
cut-over, and `C:\Forex Trading\hamrah-data` — beside the checkouts, out of the development tree — once you have run
`scripts\move-data.ps1` (D-973). One journal, served from one place. See *Releasing*, *Moving the data* and *Going back*.

## How to run these commands

`install-startup.ps1` is a PowerShell script. **Typing its name on its own does not work in any shell** —
`cmd.exe` answers *"is not recognized as an internal or external command"*, and PowerShell does not search
the current folder either. Run it from the **repo root**, in whichever shell you have open:

| shell | command |
|---|---|
| `cmd.exe` (and the VS Code terminal, by default) | `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Stop` |
| PowerShell | `.\scripts\install-startup.ps1 -Stop` — and if the execution policy blocks it, use the `cmd.exe` form above |

Everywhere below, **"run `install-startup.ps1 -Stop`" means one of those two lines.** The `-ExecutionPolicy
Bypass -File` form works in both shells, so when in doubt, use it.

## Once

1. **Release a commit** (this also builds it and puts both shortcuts in the startup folder). In the repo folder:
   `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <commit>` — see *Releasing*.
2. **Install the app.** In Chrome, open **http://127.0.0.1:8787**, then click the install icon at the right
   of the address bar, or open ⋮ → *Cast, save and share* → *Install page as app…*. From then on, open the
   journal from its Start menu or taskbar icon.

## The files

| file | what it does |
|---|---|
| `journal-server.cmd` | runs `node server/main.ts --client dist` from its own checkout: the built app and the API on port 8787, against the journal `live.json` names. Output goes to that checkout's `logs\journal-server.log` — `hamrah-live\logs\`. |
| `journal-server-hidden.vbs` | runs the `.cmd` with no console window. The startup shortcut points here. |
| `connector.cmd` | runs the MetaTrader connector on port 18813, with the interpreter pinned in `connector-python.txt`. Output goes to `logs\connector.log`. |
| `connector-hidden.vbs` | runs that `.cmd` with no console window. The connector's startup shortcut points here. |
| `connector-python.txt` | **generated, not committed** — the absolute path of the Python that has `MetaTrader5`. Written by `install-startup.ps1`. |
| `install-startup.ps1` | creates both startup shortcuts and starts both. `-Server` / `-Connector` narrow it to one; `-Remove` deletes the shortcut(s), `-Start` starts now, `-Stop` stops. Acts on the live checkout once one exists, from whichever folder it is run (it says which). |
| `release.ps1` | **your hand-over command**: moves `hamrah-live` to one commit and starts both from there — see *Releasing*. |
| `move-data.ps1` | **run once**: copies your journal out of the development tree into `C:\Forex Trading\hamrah-data` and points `live.json` at it — see *Moving the data*. |
| `hamrah-live\live.json` | **generated, not committed** — the absolute path of your journal's folder. Written by the first `release.ps1`, last, and rewritten by `move-data.ps1` (the old text kept beside it as `live.json.before-move`), in the live checkout only. A checkout with it is the live one. |
| `hamrah-live\released.json` | **generated, not committed** — the commit the last release brought up healthy, and when. Until it exists, a release re-points both startup shortcuts at `hamrah-live`; after, it only starts them. |

`pnpm start` does the same as the server `.cmd`, in a terminal. `pnpm connector` does the same as the
connector `.cmd`, in a terminal, and is for development only.

## The MetaTrader connector

It reads the terminal that is already open and logged in: pending orders, open positions, and one
symbol's contract specification. It **never** starts a terminal and it can never place an order — the
read-only guard refuses that surface outright (D-236, D-239). No credentials anywhere.

Install it once, from the repo root:

```
powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Connector
```

That picks the Python that has the `MetaTrader5` package, writes its absolute path into
`scripts\connector-python.txt`, puts a shortcut in `shell:startup`, and starts it now.

**Why the interpreter is pinned.** There are two Pythons on this machine and **both** have the package
now (D-240, D-263), so "the one that has it" no longer names one, and whatever `python` happens to
resolve to at logon is not a decision anybody made. The pin is re-resolved every time you run
`-Connector` without `-Start`, so if you reinstall Python, run it again.

### Is it running?

| question | how |
|---|---|
| is it up? | open <http://127.0.0.1:18813/health> — `{"ok": true, ...}` |
| does it see the terminal? | open <http://127.0.0.1:18813/snapshot> — the account and the orders, or `503` with `"reason": "terminal"` when MetaTrader is closed |
| what does the journal think? | the **MetaTrader** page in the app, `#/terminal`. It says which connector address it read, and says absence plainly |
| what happened at logon? | `hamrah-live\logs\connector.log` — each start writes the date and the interpreter it used |

There is no window and no tray icon, by design. The page and the log are how you see it.

- **MetaTrader closed is normal.** The connector answers "terminal absent" and the journal says so. It
  never opens the terminal (D-239).
- **Starting before MetaTrader is normal** too — it attaches when asked, not at startup, so it does not
  matter which comes up first at logon.
- **Before `pnpm connector`:** `install-startup.ps1 -Connector -Stop`. Both use port 18813 and only one
  can hold it, the same arrangement as the server and 8787. `pnpm dev` does **not** clash with the
  connector; only `pnpm connector` does.
- **Stop both at once:** `install-startup.ps1 -Stop` with no `-Server`/`-Connector` stops the server and
  the connector. That is what to run before `pnpm dev`.
- **But NOT before `pnpm verify`.** The tests have had an API port of their own since D-070 and now have
  their own everything: each e2e shard binds its own API port, its own Vite port and its own journal under
  `data-e2e\s<N>`, and a guard test proves none of them can ever be 8787 or 18813. `pnpm verify` starts by
  printing what of yours is running and saying it is being left alone. **Run it beside the journal server.**
  On 2026-10-07 `-Stop` was run before verify on the belief that it needed 8787; it killed the server *and*
  the connector twice, and the `-Start` afterwards applied migration 0012 to the real journal (D-291, D-292).

## Releasing

A session ends with one line for you. Run it from `hamrah-journal`, when you are flat:

    powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <commit>

It checks everything first, and **a refusal stops nothing**:

- the commit's own tree must have a green `pnpm verify` recorded — a commit nobody gated is refused;
- MetaTrader must show **no open position and no pending order**. When the connector cannot tell (it is down, or
  MetaTrader is closed) that is refused too. `-AllowOpenPositions` goes ahead anyway and prints what it saw;
- your journal must hold no migration the commit lacks — by name (that is a rollback — see *Going back*). A
  simulator journal in that state is only reported: it is left alone, and refuses its own start;
- the commit must be DEPLOY-1 or newer (an older one would not find your journal from `hamrah-live`);
- `hamrah-live` must hold nothing a release did not put there.

`-Check` runs all of this and prints the plan, and stops, checks out and migrates nothing.

Then it prints its plan and: stops both → checks out the commit in `hamrah-live` → `pnpm install` and `pnpm build`
there **only if** the lockfile or the client changed → `pnpm db:migrate` there, when a migration is pending (the
pre-migration image first, and named) → the simulator's journal too, if you have one → starts both → prints both
health answers. The last line is `release — done: <commit> runs from C:\Forex Trading\hamrah-live`.

**The first release is the cut-over.** `hamrah-live` does not exist yet, so it is created (`git worktree add`),
installed and built, and `live.json` written — all while your journal still runs from `hamrah-journal`. Only then is
it stopped, and started again from `hamrah-live`, with both startup shortcuts re-pointed there. `/api/health`'s
`code_root` says `C:\Forex Trading\hamrah-live` from then on.

If anything fails after the stop, it says **HIS JOURNAL IS STOPPED** in capitals, what state it reached, and the way
back. Nothing is rolled back automatically.

## Moving the data

**Once**, from `hamrah-journal`, when you are flat:

    powershell -ExecutionPolicy Bypass -File scripts\move-data.ps1

It takes your journal out of the development tree — where a `git clean -fdx` would delete it — to
`C:\Forex Trading\hamrah-data`, beside the two checkouts (D-973). It checks everything first, and **a refusal stops
nothing**: your journal must be running from `hamrah-live` on the folder `live.json` names; MetaTrader must show no open
position and no pending order (when the connector cannot tell, that is a refusal too — there is no flag to override it);
nothing a move would create may be there already; git must ignore `data.moved-<day>`; the disk must have room.
`-Check` runs all of that and prints the plan, and changes nothing.

Then: stops both → folds the WAL into `hamrah.db` and runs `PRAGMA integrity_check` → renames `data` to
`data.moved-<day>` → **copies** it to `hamrah-data` (never a move, never a delete) → compares every file (count, size and
sha256) → `live.json` names `hamrah-data` (the old text kept as `live.json.before-move`) → starts both → both health
answers. The last lines are `move — done: his journal is C:\Forex Trading\hamrah-data` and the old folder's new name:
**`hamrah-journal\data.moved-<day>` is yours to delete**, once you have opened yesterday's cards and a screenshot.

- **Up to the start, any failure puts everything back by itself** — the old folder its name, `live.json` its old text,
  the copy kept as `hamrah-data.failed-<stamp>` — and starts both on the old folder. Ctrl+C does the same.
- **After the start nothing is put back.** If your journal does not answer from `hamrah-data` in 90 s it says
  **HIS JOURNAL DID NOT ANSWER**, the state, and these steps back (a journal that comes up late serves `hamrah-data`,
  which is right). The same steps are the way back from a move that worked, any day — in this order:
  1. `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Stop`
  2. rename `C:\Forex Trading\hamrah-data` to `hamrah-data.failed-<anything>`
  3. if `hamrah-journal\data` exists — a development journal a `pnpm dev` made after the move — rename it to
     `data.moved-dev-<anything>` (git ignores that name); then rename `hamrah-journal\data.moved-<day>` back to `data`
  4. copy `hamrah-live\live.json.before-move` over `hamrah-live\live.json`
  5. `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Start`

  While `hamrah-data` holds a journal, your journal refuses — by name — to start on any other folder, and so does a
  release: a `live.json` put back too early can never serve the wrong journal.
- **If the window was closed half way** (the copy unfinished): `live.json` still names `data`, which is not there, so
  your journal **refuses to start** — it never opens an empty one. Rename `data.moved-<day>` back to `data` and
  `hamrah-data.copying` to `hamrah-data.failed-<anything>`, then `install-startup.ps1 -Start`; run the move again later.

Nothing in the database or in a backup holds an absolute path — images and backups are named relative to the journal
folder — so everything opens from `hamrah-data` as it did from `data`.

## Going back

**To the commit that ran before** (a release you regret). Do it soon after the release: the image is your journal as it
was *before* the release's migration, so **everything written since is not in it** — it stays in the files you move
aside, and nothing merges it back. Screenshots added since stay in `data\media\` with no card; ones deleted since come
back as cards with no picture.

1. **Check first, stop nothing:**
   `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <the commit before> -Check`
   If the release you are undoing migrated, the only refusal should be *"his journal holds 00NN…, which … does not
   have"* — the image is what fixes that. Anything else refused (no gate recorded, `hamrah-live` has changes…): stop
   here; nothing has been touched.
2. **Put the image back**, with both stopped — in your journal's folder, the one `hamrah-live\live.json` names
   (`C:\Forex Trading\hamrah-data` after the move; called *the journal folder* below):
   - `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Stop`
   - move `hamrah.db`, `hamrah.db-wal` and `hamrah.db-shm` out of the journal folder (keep them — they hold what you
     wrote since);
   - copy every `hamrah.db*` file of the image folder the release named (`<journal folder>\backups\pre-migration-<number>-…\`)
     into the journal folder. **Never** put `hamrah.db` back beside a newer `-wal`: SQLite would replay it into the old file.
   - If the release also migrated the simulator's journal, do the same in `<SIM root>\journal\` with its own
     `backups\pre-migration-…` (the release's output names it). Otherwise the simulator refuses to start; your journal
     does not mind.
3. `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <the commit before> -AllowOpenPositions`
   (with the connector stopped it cannot tell whether you are flat, so the flag is needed).
4. **If step 3 refuses anyway**, undo step 2 — move the image's files out and your files back — then
   `install-startup.ps1 -Start`: you are where you were before step 2, on the newer commit.

**Going back to b7affca, or any commit before DEPLOY-1b** (D-974): its `package.json` still asks pnpm to compile
better-sqlite3, which needs node-gyp, and this machine has none. The release reinstalls after it has stopped both, so
step 3 then ends with **HIS JOURNAL IS STOPPED** at the install. In `C:\Forex Trading\hamrah-live` run
`pnpm install --frozen-lockfile --ignore-scripts` (the workaround of the cut-over), then step 3 again: it skips the
install and starts both.

A release needs the gate's record of its commit, kept in `hamrah-journal\node_modules\.cache\hamrah-verify\history.jsonl`
(never rotated). Deleting `node_modules` loses it, and the commit must be gated again before it can be released.

**To the arrangement before DEPLOY-1** (the first start from `hamrah-live` failed) — **only while your journal is still
`hamrah-journal\data`.** After `move-data.ps1` this way back is gone: the development tree would start an empty journal
of its own on 8787 (D-973).

1. rename `C:\Forex Trading\hamrah-live\live.json` to `live.json.off`;
2. from `hamrah-journal`: `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1` — with no live
   checkout in sight it re-points both shortcuts at `hamrah-journal` and starts both from there, as before;
3. read `C:\Forex Trading\hamrah-live\logs\journal-server.log` for why. A later release finds `hamrah-live`
   without `live.json` and finishes its setup again.

A commit older than DEPLOY-1 is never released (it would not read `live.json`, and would make an empty journal in
`hamrah-live\data\`); this is the only way back to running one.

## Everyday

- **After a session's commit**: release it (*Releasing*). The server does not watch files; nothing a session does in
  `hamrah-journal` changes what runs until you release. Nothing is cached in the browser, so the next window you open
  after a release shows the new build.
- **If the server refuses to start and says a migration is pending**, that is deliberate (D-294): a start never
  upgrades your journal. With the live checkout that should not happen — a release migrates before it starts. Release
  the commit again: `release.ps1 <commit>`. **If it says the journal is ahead of this code**, the live checkout is
  older than your journal: see *Going back*.
- **`pnpm dev` in `hamrah-journal` never opens your journal** once `hamrah-live` serves it: it refuses by name
  (*"Refusing to open this journal from a development tree"*), and so does `pnpm db:migrate` there — what that tree
  holds reaches your journal only through a release. To try development code, give it a journal of its own, **in a
  window of its own**: `set HAMRAH_DATA_ROOT=C:\some\scratch\folder` there, and stop your journal for the port
  (`install-startup.ps1 -Stop`, then `-Start` afterwards). Your journal never takes that folder: `-Start` drops the
  variable, and the live checkout refuses any folder but the one `live.json` names.
- **Nothing opens?** The server is not running. Read `C:\Forex Trading\hamrah-live\logs\journal-server.log`:
  the most common causes are a refusal written there by name, and a `pnpm dev` still holding the port.
- **Where is my data?** In the folder `hamrah-live\live.json` names: `C:\Forex Trading\hamrah-data` once you have run
  `move-data.ps1`, `hamrah-journal\data\` until then. The server prints the folder it uses and the folder its code runs
  from when it starts; `/api/health` reports both (`data_root`, `code_root`) and the commit.
- **`pnpm dev` in `hamrah-journal` after the move** opens `hamrah-journal\data\` — a new, empty development journal,
  made at its first start (once 8787 is free) — never yours: `hamrah-data` is refused by name, by `data\` or by
  `HAMRAH_DATA_ROOT` alike.

## The service worker

The app registers `/sw.js`, which **caches nothing**. It exists so Chrome offers the install, and the
reasons are written in `client/public/sw.js`. A registered worker stays registered even after the file is
deleted. To remove it: open http://127.0.0.1:8787 → F12 → *Application* → *Service workers* →
*Unregister*, or go to `chrome://serviceworker-internals`.

## Why no `--watch` here

`pnpm dev` runs the server under `node --watch`, and on 11b that meant **saving a `.sql` file migrated
the real journal**. Daily use now runs the built server with no watcher, so that hazard stays in
development.
