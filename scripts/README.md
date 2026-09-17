# Running the journal without a terminal

The journal is two things: the **server** (it holds the database and the screenshots) and the **app window**
(an installed Chrome app). The window does not start the server, so the server is started at logon and
simply stays up. Decisions: ARCHITECTURE.md D-194 to D-200.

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
| `install-startup.ps1` | creates the startup shortcut and starts the server. `-Remove` deletes the shortcut, `-Start` starts the server now, `-Stop` stops it. |

`pnpm start` does the same as the `.cmd`, in a terminal.

## Everyday

- **After an update** (`git pull`, or a session's commit): run `pnpm build`, then restart the server —
  `install-startup.ps1 -Stop`, then `install-startup.ps1 -Start`. The server does not watch files, so it
  keeps serving the old build until it restarts. Nothing is cached in the browser, so the next window you
  open shows the new build.
- **Before `pnpm dev`:** `install-startup.ps1 -Stop`. Development uses the same port, 8787, on purpose:
  the two can never both be running against `data/`. If you forget, `pnpm dev` refuses to start and says so.
  Start the server again afterwards with `-Start`.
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
