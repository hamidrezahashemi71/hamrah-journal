# hamrah-journal MetaTrader connector

A small local sidecar that **reads** the MetaTrader 5 terminal for the journal. It is optional: the
journal is complete without it, and nothing here is part of `pnpm verify`'s requirements.

## It can never place an order

`SPEC.md` §2's advisory-only rule. `shared/read-only-connector.test.ts` scans every file in this folder
on every `pnpm verify`, with the rules in `shared/connector-guard.ts` (D-234, D-236):

- **R1** the order surface (`order_send`, `order_check`, `order_calc_*`, `TRADE_ACTION_*`) appears nowhere;
- **R2** every `mt5.<name>` is one of `initialize`, `shutdown`, `terminal_info`, `account_info`,
  `last_error`, `orders_get`, `positions_get`, `symbol_info`, `history_deals_get`, `history_orders_get`,
  `copy_rates_range` (M1 bars over a closed trade's window, owner's ruling 2026-10-12, D-474 — no other
  bar or tick function);
- **R3** `MetaTrader5` is imported once, as `import MetaTrader5 as mt5`, in `mt5_client.py`, and the alias
  never escapes;
- **R4** nothing resolves a name at runtime (`getattr`, `__import__`, `importlib`, `eval`, `exec`, and the
  others listed in the rules);
- **R5** no string spells an order function or a fragment of one;
- **R6** the HTTP server answers GET only;
- **R7** this folder holds only `.py`, `.md`, `.toml` and `.gitignore` files;
- **R8** it reads files and writes none (day 23C, D-371). `open` appears only in `stop_files.py`, and only as
  `open(<path>, "rb")` or `open(<path>, "r")`. Every name that changes the file system (`write_text`, `unlink`,
  `rename`, `shutil`, …) is refused under `src/`. Its tests may write their own temporary fixtures.

## What it reads besides the terminal (day 23C)

- `GET /recorder-events?account=<n>` returns every file the recorder EA wrote for that account, verbatim, from
  `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\`. It needs no MetaTrader call. The journal decides
  which lines count (`shared/stops/`): a torn or malformed line is absent, never zero.
- `GET /terminal-log?account=<n>&date=<YYYYMMDD>` returns that local day's lines from the terminal's own log that
  name the account. They are used only for the stops he set before the recorder existed (D-320).

Reading never locks the recorder out: Python's `open` shares read and write, so the EA keeps writing while the
connector reads its file.

**Read the limits before relying on it.** It is a token scan, weaker than a syntax-tree walk: it cannot
follow a value through a variable, and it allows *calls*, not *fields* — `symbol_info` returns every
field, and reading only `digits` from it is a discipline of `mt5_client.py`, not something the guard sees.

## Running it

Python 3.12 or later with the `MetaTrader5` package, on the machine where the terminal is open and
logged in. **It asks for no password and stores nothing** (D-239): it attaches to that terminal, and
if no terminal is running it says so rather than starting one.

```powershell
pnpm connector        # http://127.0.0.1:18813 — GET /health, GET /snapshot
pnpm test:connector   # pytest, against a fake MetaTrader5; never touches a terminal
```

Run it in its own terminal window and stop it with `Ctrl+C` there. Killing only the `pnpm` wrapper leaves the
Python process running without a console; it keeps answering, but can no longer check for a terminal, and says
so as an error rather than guessing (D-239).

Neither is part of `pnpm verify`. The journal is complete without this folder running.
