# hamrah-journal MetaTrader connector

A small local sidecar that **reads** the MetaTrader 5 terminal for the journal. It is optional: the
journal is complete without it, and nothing here is part of `pnpm verify`'s requirements.

## It can never place an order

`SPEC.md` §2's advisory-only rule. `shared/read-only-connector.test.ts` scans every file in this folder
on every `pnpm verify`, with the rules in `shared/connector-guard.ts` (D-234, D-236):

- **R1** the order surface (`order_send`, `order_check`, `order_calc_*`, `TRADE_ACTION_*`) appears nowhere;
- **R2** every `mt5.<name>` is one of `initialize`, `shutdown`, `terminal_info`, `account_info`,
  `last_error`, `orders_get`, `positions_get`, `symbol_info`;
- **R3** `MetaTrader5` is imported once, as `import MetaTrader5 as mt5`, in `mt5_client.py`, and the alias
  never escapes;
- **R4** nothing resolves a name at runtime (`getattr`, `__import__`, `importlib`, `eval`, `exec`, and the
  others listed in the rules);
- **R5** no string spells an order function or a fragment of one;
- **R6** the HTTP server answers GET only;
- **R7** this folder holds only `.py`, `.md`, `.toml` and `.gitignore` files.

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
