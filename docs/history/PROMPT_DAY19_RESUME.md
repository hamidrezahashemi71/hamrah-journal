# Day 19, resumed: finish §1, commit it, then §2

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Day 19 (`PROMPT_DAY19.md`) was started on 2026-09-21 and the
session ended mid-way. **Nothing from day 19 is committed.** Last commit: `e55193e` (day 18).

This session does not restart day 19. It audits what is on disk, finishes §1, commits it on its own,
and only then starts §2.

---

## Read

1. `PROMPT_DAY19.md`: all of it. It is still the spec, and its §0 still binds.
2. `CLAUDE.md`, and `ARCHITECTURE.md` §6 (last entry is **D-258**) and §7 with its banners.
3. `git status` and `git diff`. This is the work you are auditing, not trusting.

## What is on disk (observed 2026-10-06, not verified)

The changes look like day 19 §1 (`symbol_info`):

- **Modified (real content):** `connector/src/hamrah_journal_connector/{mt5_client,normalize,server}.py`
  and their tests; `server/http/terminal.ts`, `server/terminal/connector.ts`,
  `server/repository/instruments.ts` (`confirmFromMt5`), `server/main.ts`; `client/features/terminal/*`;
  `e2e/terminal.spec.ts`; `server/http/terminal.integration.test.ts`,
  `server/repository/instruments.integration.test.ts`.
- **Untracked:** `shared/instrument-spec.ts`, `shared/instrument-spec.test.ts`,
  `shared/schemas/instrument-spec.ts`, `client/features/terminal/InstrumentSpec.tsx`, and
  `PROMPT_DAY16–19.md`.
- **Possibly line-ending noise only:** many other files (including `.claude/skills/**`) may show as
  modified with no content change. Check with `git diff --ignore-cr-at-eol --stat`. Do not commit
  EOL-only churn mixed into the feature commit. If it is real, it is a separate, named commit or a
  `.gitattributes` question for the owner.
- **Not started:** §2. `scripts/install-startup.ps1` is unchanged since 2026-09-16.
- **No day-19 decisions** are written yet.

Unknown: whether `pnpm verify` was green, whether the guard check (R1–R5 admit `symbol_info` and
nothing else) was done and how, and what `symbol_info("XAUUSD")` returned on `53167383`.

## The rule (unchanged from day 19)

> **Every existing behavioural test passes unmodified.** Name each inventory test that changed.

§0 of day 19 still holds: **`53080421` is not bound, not synced, not read.** The import does not run.

---

## Sequence

1. **Audit, read-only.** Report against `PROMPT_DAY19.md` §1, item by item: built / partly built /
   missing. Look specifically for:
   - the guard check for `symbol_info`, with how it was established;
   - exact `Decimal(repr(x))` conversion that **refuses** a non-integer result;
   - both "not a constant" refusals: `currency_profit` ≠ account currency, and
     `trade_tick_value_profit` ≠ `trade_tick_value_loss`;
   - the field-by-field comparison; confirm only when every field is equal;
   - when any field differs: nothing writable, and *"changes the risk shown on N cards"* with N
     **counted** from the journal;
   - the stored confirmation names the login it was checked against (`53167383`).
   Any existing test modified? List it, with the reason.
2. **`pnpm verify`** with the connector unreachable (the e2e pin). Report before fixing anything.
3. **Plan mode.** Plan only the gaps the audit found, plus §2. `scope-warden` before building.
4. **Finish §1.** Then the live check with the owner: terminal on `53167383` only, the XAUUSD
   specification shows equal field by field (expected `10000` / lot step `1` / min lot `1` /
   scale `100`), press *confirm from MetaTrader*, `value_source` becomes `MT5`, and no card's risk moves.
5. **`data-integrity-reviewer`** on the §1 diff.
6. **Decisions from D-259 on**, including the line §0 asks for (the 18th's executions are not in the
   journal; import deferred until `53080421` is bound; the script stays until then), the
   `53167383`-only confirmation and its open question. **Commit §1 on its own.**
7. **§2: the connector starts at logon**, exactly as `PROMPT_DAY19.md` §2. The proof is a connector
   started hidden by the logon task, with MetaTrader open, listing orders on `#/terminal`. Not one
   started from a terminal window. Pin the interpreter (D-240). Decisions, `pnpm verify`, commit.
8. Hand the owner day 19's checklist (end of `PROMPT_DAY19.md`).

If the session runs out after step 6, stop there. A committed §1 is the goal of this session; §2 can
be its own session.

## What this session is NOT

Everything in day 19's "What today is NOT" still applies: no `#trade` fill, no broker clock, no cost
columns, no per-account instruments, no retroactive change to any card's risk, no orders.

If anything here does not match the repo, the repo is right. Say so rather than working around it.

Start with the audit.
