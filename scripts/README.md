# Running the journal without a terminal

The journal is two things: the **server** (it holds the database and the screenshots) and the **app window**
(an installed Chrome app). The window does not start the server, so the server is started at logon and
simply stays up. Decisions: ARCHITECTURE.md D-194 to D-200.

On the machine where MetaTrader is open there is a third thing, the **connector**, and it starts at logon the
same way. See *The MetaTrader connector* below. Decisions: D-245, D-268, D-269.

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

1. **Build the app.** In the repo folder: `pnpm build`
2. **Start the server at logon.** In the repo folder:
   `powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1`
   This puts a shortcut in the startup folder (`shell:startup`) and starts the server now.
3. **Install the app.** In Chrome, open **http://127.0.0.1:8787**, then click the install icon at the right
   of the address bar, or open ⋮ → *Cast, save and share* → *Install page as app…*. From then on, open the
   journal from its Start menu or taskbar icon.

## The files

| file | what it does |
|---|---|
| `journal-server.cmd` | runs `node server/main.ts --client dist` from the repo root: the built app and the API on port 8787, against `data/`. Output goes to `logs\journal-server.log`. |
| `journal-server-hidden.vbs` | runs the `.cmd` with no console window. The startup shortcut points here. |
| `connector.cmd` | runs the MetaTrader connector on port 18813, with the interpreter pinned in `connector-python.txt`. Output goes to `logs\connector.log`. |
| `connector-hidden.vbs` | runs that `.cmd` with no console window. The connector's startup shortcut points here. |
| `connector-python.txt` | **generated, not committed** — the absolute path of the Python that has `MetaTrader5`. Written by `install-startup.ps1`. |
| `install-startup.ps1` | creates both startup shortcuts and starts both. `-Server` / `-Connector` narrow it to one; `-Remove` deletes the shortcut(s), `-Start` starts now, `-Stop` stops. |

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
| what happened at logon? | `logs\connector.log` — each start writes the date and the interpreter it used |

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

## Everyday

- **After an update** (`git pull`, or a session's commit): run `pnpm build`, then restart the server —
  `install-startup.ps1 -Stop`, then `install-startup.ps1 -Start`. The server does not watch files, so it
  keeps serving the old build until it restarts. Nothing is cached in the browser, so the next window you
  open shows the new build.
- **If the server refuses to start and says a migration is pending**, that is deliberate (D-294): a start
  never upgrades your journal, because then it would happen at a moment nobody chose. Run **`pnpm
  db:migrate`** — it copies the journal first and prints where the copy is — then start the server again.
  A session that adds a migration is supposed to do this for you and tell you the copy's name, so if you
  are reading this message, say so.
- **Before `pnpm dev`:** `install-startup.ps1 -Stop` — which now stops the connector too. Development uses
  the same port, 8787, on purpose: the two can never both be running against `data/`. If you forget,
  `pnpm dev` refuses to start and says so. Start them again afterwards with `-Start`.
- **Nothing opens?** The server is not running. Read `logs\journal-server.log`: the most common causes are
  a missing build (`pnpm build`) and a `pnpm dev` still holding the port.
- **Where is my data?** In `data\`, as always. Set the `HAMRAH_DATA_ROOT` environment variable to use a
  different folder. The server prints the folder it uses when it starts, and `/api/health` reports it.

## The service worker

The app registers `/sw.js`, which **caches nothing**. It exists so Chrome offers the install, and the
reasons are written in `client/public/sw.js`. A registered worker stays registered even after the file is
deleted. To remove it: open http://127.0.0.1:8787 → F12 → *Application* → *Service workers* →
*Unregister*, or go to `chrome://serviceworker-internals`.

## Why no `--watch` here

`pnpm dev` runs the server under `node --watch`, and on 11b that meant **saving a `.sql` file migrated
the real journal**. Daily use now runs the built server with no watcher, so that hazard stays in
development.
