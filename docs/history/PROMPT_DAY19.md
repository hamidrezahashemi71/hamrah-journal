# Day 19 — the instrument from the broker, and the connector at logon

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Day 18 is committed and its live check passed: a `#plan` filled
from `ORDER:379793117` on `Prop-Demo-2` matched MetaTrader's Trade tab digit for digit, and a second
fill on the same order was refused.

This session has two parts, plus one standing instruction in §0. §1 is today's reason for existing.
§2 was cut from day 18. About **3 hours**. If the plan comes out over 5, the `#trade` session has
leaked into it.

---

## Read

1. `PHASE2_MT5_FILL_SPEC.md`: the sizing section and §18
2. **D-239, D-240, D-245**, and day 18's D-251–D-258
3. `server/db/migrations/0002_plan_and_instruments.sql`: the `instruments` table, its seeded row, and
   **the comment verifying 10000 against a real fill** (4.71 × 0.02 × 100 = 9.42)
4. `shared/risk.ts`, `server/repository/instruments.ts`, `connector/src/hamrah_journal_connector/`
5. The read-only guard's rules (R1–R5) and `terminal_process.py`
6. `scripts/install-startup.ps1`, `scripts/README.md`
7. `CLAUDE.md`, `ARCHITECTURE.md` §7 **and its six banners**

## The rule

> **Every existing behavioural test passes unmodified.** Inventory tests are not behavioural (day 18's
> definition): they change when a correct addition changes the thing they list, and you name each one.

---

## 0. Day 18's backfill is DEFERRED, and `53080421` is not touched today

The owner has confirmed that **the 2026-09-18 executions were traded on `53080421`**, and he has
decided that **`53080421` is not to be bound or synced for now.**

So, today:

- **`Alpari-MT5-Demo-53080421` stays unbound.** Nothing in this session binds it: no account-form
  edit, and no fill on that account. If the terminal is on `53080421` at any point, do not press fill
  from that journal account. The ask-once dialog would bind it.
- **The import does not run.** It selects its account by the bound login (day 18's ruling), so it has
  nothing to import into, and it must keep refusing. **Do not loosen that rule to get around the
  owner's decision.** Matching by name would put back the second definition of "this account" that
  the ruling removed.
- **The one-off stays in the tree, unchanged**: the script, its `.json`, and the `package.json` line.
  It is deleted after it has run, not before.
- Record the state in one decision line: *the 18th's executions are not in the journal; import
  deferred by the owner until `53080421` is bound; the script stays until then.* That way the gap in
  the journal is written down and not just remembered.

---

## 1. `symbol_info`: the instrument values come from the broker

### What the table holds today, and why it matters

`instruments` has one row, `XAUUSD`, `value_source = 'SEEDED'`. Its `value_per_unit_minor = 10000` was
typed in and then **checked against one real fill**. Every money-at-risk figure on every card is
computed from it. **Those figures are derived, not stored (D-003).** So changing this value
**retroactively changes the risk shown on every card already in the journal.**

That one fact sets the shape of the session.

### What the connector reads

`symbol_info(symbol)`: `digits`, `trade_contract_size`, `trade_tick_size`, `trade_tick_value`,
**`trade_tick_value_profit` and `trade_tick_value_loss`**, `volume_min`, `volume_step`,
`currency_profit`, plus the account currency it already reads.

- **The guard first.** Confirm that R1–R5 allow `symbol_info` and still refuse everything else. It is a
  read, but day 16 learned that the guard's fragment rules catch names nobody expected (`order_type`,
  `login`). State in the decision how you established it, and do not widen a rule to fit.
- **Exact conversion or refusal**, with day 16's `Decimal(repr(x))`:
  `value_per_unit_minor = tick_value ÷ tick_size × 100` (minor units of a USD account). If the result
  is not an exact integer, **refuse**. Do not round.
- **Refuse when the value is not a constant:**
  - if `currency_profit` differs from the account currency, the tick value moves with the exchange
    rate, and today's number is a snapshot presented as a specification;
  - if `trade_tick_value_profit` ≠ `trade_tick_value_loss`, there is no single value to store.

  XAUUSD in a USD account should pass both checks. The rule is written for the day it doesn't.

### The measurement that gates the plan (§0 of day 18, again)

Read `symbol_info("XAUUSD")` with the terminal on **`53167383` only** and report it **before planning**.
§0 applies here too: the terminal is not switched to `53080421` today, not even to read.

**`instruments` is global, but it is checked against one of his two logins.** Write that down, and do
not paper over it:

- the decision records that the row was confirmed against `53167383` only;
- the confirmation stored with the row names the login it was checked against, so a later reader can
  see that the Alpari account's cards use a row its own login has never confirmed;
- **the open question, with its gate:** do the two logins share one specification? Gate: the day
  `53080421` is bound. Reading it then is one call. If the specifications differ, per-account
  instruments is the owner's decision (`V1_DISTRIBUTION_SPEC.md` §6).

The expected result is `10000`, lot step `1`, minimum lot `1`, price scale `100`, matching the seeded
row. The 9.42 fill in 0002's comment is the same check done by hand.

### What gets written: never automatically, and never silently retroactive

> **The terminal proposes. He decides.** No read writes to `instruments` by itself.

On `#/terminal`, the symbol's specification is shown next to the journal's row, **field by field**.
Then:

- **Every field equal** → one action, *"confirm from MetaTrader"*, sets `value_source = 'MT5'` and
  changes no number. This is the expected case, and it turns a hand-checked value into a
  broker-checked one.
- **Any field different** → **nothing can be written from this screen today.** Show the difference,
  and state plainly what writing it would do:

  > *"Changing this changes the risk shown on N existing cards."*

  N is counted from the journal, not estimated. The decision on whether to apply it retroactively,
  version it, or snapshot risk onto cards is the owner's, and it is not today's. Record it as an open
  question with this session's numbers.

`lot_step` and `min_lot` follow the same rule. `volume_max` is not stored. Nothing sizes a position
above what he types.

### What this is NOT

- Not a sizing change. `ScratchCalculator` and the plan form compute exactly what they compute today.
- Not a new instrument. Only rows that already exist are confirmed. A second symbol is still a row the
  owner adds deliberately.
- No money and no timestamps from the terminal beyond these specification fields.

---

## 2. The connector starts at logon (D-245, cut from day 18)

`scripts/install-startup.ps1` starts the connector hidden at logon, the same mechanism as the journal
server. **Not a button in the app, and no `child_process` in `server/`.**

### The one thing that will go wrong, found by D-239 itself

D-239 records that **a connector orphaned from its console got exit `0xC0000142` from `tasklist` and
reported an open terminal as closed.** A process started hidden at logon **has no console.** That is
exactly the condition D-239 found, and today it is being created on purpose.

So the proof for this section is not "it starts". The proof is:

> **Started hidden by the logon task, with MetaTrader open, `#/terminal` lists the orders.**

If `tasklist` fails without a console, fix the process check: a creation flag that gives the child
process a hidden console, or a check that does not need one. Record which one and why. **Do not pass
this section on a connector started from a terminal window.** That is the one configuration that
cannot show the defect.

### Also

- **Pin the interpreter.** D-240 records two Pythons on this machine: 3.14.4 runs the tests, and 3.12.3
  has `MetaTrader5` but no pytest. The logon task names the exact interpreter that has the package,
  resolved once and written into the task. It must not depend on whatever `python` resolves to.
- Starting before MetaTrader is normal. The connector reports "terminal absent" and never starts the
  terminal (D-239).
- `install-startup.ps1 -Stop` stops it too. `scripts/README.md` gets one section, including how to see
  whether it is running.
- `pnpm connector` stays for development and is no longer the answer for daily use.

---

## What today is NOT

- **No `#trade` fill, no deals, no history, no broker clock.** Tomorrow's session begins with the clock.
- **No cost columns.** §0 records the gap they will close.
- **No per-account instruments.** §1's measurement can raise the question; it cannot answer it.
- **No retroactive change to any card's risk.** §1.
- **No orders, ever.** D-236's guard is read before it is relied on.

## The sequence

1. Read. §0 is an instruction, not a task: nothing binds `53080421`, and the import does not run.
2. **§1's measurement on `53167383`.** Report before planning.
3. Plan in plan mode: about 3 hours; over 5 means something from tomorrow has been pulled in.
4. `scope-warden`. Binding. §1's refusals and §2's hidden-start proof cannot be cut.
5. Build: §1 (guard check → read → conversion and refusals → display → confirm action) → §2.
6. **`pnpm verify` only**: with the connector unreachable (the e2e pin), then once by hand with it
   running hidden from the logon task.
7. `data-integrity-reviewer`. §1 decides the multiplier on every money-at-risk figure.
8. Decisions. Commit.
9. Hand the owner a checklist: sign out and back in → without opening any window, `#/terminal` lists
   his orders; the XAUUSD specification on `53167383` shows equal field by field; press *confirm from
   MetaTrader* and see `value_source` change while no card's risk moves.

## Done means

The number that turns every price distance into money comes from his broker, checked on the login he
is trading, with that limit written down, and with a refusal for every case where it would not be a fixed number. No card's past changed
to get there. The connector is running when he sits down, without a window, and is shown to work in
the one configuration that has broken it before.

---

## On premises

Verified in this conversation: the 18th was traded on `53080421`, and the owner does not want
`53080421` bound or synced for now (both 2026-09-21); the terminal
was on `53167383` at day 18's check; `Prop-Demo-2` is bound to `53167383` and `Alpari-MT5-Demo-53080421`
is unbound; the import now takes `--login` and guards its correction target (`ebb2382`);
`instruments.XAUUSD` is `100 / 10000 / 1 / 1 / SEEDED`.

Not verified, which is why §1 measures before planning: what `symbol_info("XAUUSD")` returns on
`53167383`, and whether the
guard's rules admit `symbol_info` as written. Also not verified: whether `tasklist` fails from a
hidden-at-logon process. D-239 says it did in the closely related orphaned case, and §2 exists to
find out.

If anything here does not match the repo, the repo is right. Say so rather than working around it.

Start by reading.
