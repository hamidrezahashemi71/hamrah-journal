# Day 22 — the journal stops guessing which market he is in, and then US30 lands

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.
> **Runs after day 21.**

---

You are continuing **HAMRAH-JOURNAL**. This session exists because a short one was stopped before it
wrote a line of code, and the reason it was stopped is the whole of §1.

A session on 2026-10-06 set out to add **US30** as the owner's second `instruments` row. It measured
everything it needed, and then found that the migration alone would have **silently moved every new
card's default instrument from gold to an index**. `scope-warden` ruled, bindingly, that the hazard
must be dealt with before the row ships. The owner ruled that the row waits rather than ship behind a
stopgap. Both rulings are **D-273**; the measurements are **D-274**.

**The order below is the point.** §1 and §2 come before §3. A session that does §3 first has
reintroduced the thing D-273 exists to prevent.

About **1.5 days**. §4 is small and may be folded into §3's commit.

---

## Read

1. **D-273 and D-274** — this session's whole brief, and the only place the US30 measurements live
2. `CLAUDE.md`; `ARCHITECTURE.md` §7 **and its six banners**
3. `V1_DISTRIBUTION_SPEC.md` §6 — "a position sized against the wrong contract size is a wrong lot
   size, which is the most expensive failure this app could hand someone". That sentence is §1's reason
4. D-252 (exact symbol lookup, untouched), D-259–D-264, D-270–D-272
5. `client/features/cards/risk/positionRules.ts` — **`resolveSymbol` and its docstring**, which is
   D-101's successor and explains why the default exists at all
6. `server/db/migrations/0011_instrument_fill_confirmation.sql`, for the header a new migration copies
7. `FARSI_COPY_REVIEW.md` §§22–24

## The rule

> **Every existing behavioural test passes unmodified, except where §2 changes the behaviour it
> asserts — and you name each one you touch and say what it now asserts instead.** The e2e specs in §2
> are not being patched to go green; they are being corrected, because they were asserting a guess.

---

## 1. The default instrument — the journal stops picking one for him

Today `resolveSymbol` (`client/features/cards/risk/positionRules.ts:49`) returns
`chosen ?? instruments[0]?.symbol ?? null`, fed by `server/repository/instruments.ts`'s
`ORDER BY symbol`. With one row that is invisible. With two it is the journal choosing a **multiplier**
for him, by alphabet.

**The owner's ruling: no default once there is a choice.** Default only when the table holds exactly
one row; otherwise the box starts empty and he picks.

`client/features/calculator/ScratchCalculator.tsx:65` carries the identical default and changes with it.

### The part that makes this a session rather than a line

Three gold-shaped fallbacks are **dead code today and go live the moment the default can be null**:

| where | what it reads |
|---|---|
| `client/features/cards/risk/positionRules.ts:180` | `position.instrument?.price_scale ?? 100` |
| `client/features/cards/risk/PositionFields.tsx:68` | `position.instrument?.price_scale ?? 100` |
| `client/features/cards/risk/useRiskDraft.ts:105` | `instrument?.price_scale ?? HUNDREDTHS_SCALE` |

`HUNDREDTHS_SCALE` is `100` (`client/features/cards/risk/format.ts:37`) and is the **volume** scale —
equal to gold's price scale only by coincidence, which is exactly the kind of agreement that survives
until it is load-bearing.

**Remove them; do not re-point them.** A price typed before a symbol is chosen has no scale, and must
not be parsed, hinted or refused against one. Re-pointing them at some other number keeps the guess and
only changes whose it is.

Then the consequence `resolveSymbol`'s own docstring predicts: `working` exists so that "the first
keystroke in Entry already has a scale". Remove the default and that is no longer true, so:

- the three `PriceField`s are **inert until a symbol is chosen**. `PriceField` has **no disabled state
  in the design layer today** — verified — so this adds one, through `client/design/` and
  `client/features/cards/risk/RiskFields.tsx`;
- that state needs **one new string** ("pick a symbol first", or whatever he settles on). It goes into
  `FARSI_COPY_REVIEW.md` **first**, and the standing rule holds: **he corrects the whole list before
  any extraction.** Do not write a Farsi string into a locale file ahead of his ruling.

`PositionFields.tsx:66` already special-cases *zero* instruments with `<NoInstruments />`; the one/many
distinction belongs beside it, not in a new place.

### What §1 must not do

- No change to `server/repository/instruments.ts`'s `ORDER BY symbol`. That order is the picker's and
  `#/terminal`'s, and reordering it to fix a default would hide the default problem rather than fix it.
- **Not the `created_at` stopgap.** `scope-warden` offered it and the owner declined it (D-273). It is
  recorded so it is not re-proposed as a new idea.
- No "remember his last symbol" feature. That is a different idea with its own prompt.

---

## 2. The specs that were asserting the guess

Roughly ten e2e specs type gold prices without ever touching the Symbol box, and two assert the
defaulted value outright:

- `e2e/calculator.spec.ts:28` — `expect(box('Symbol')).toHaveAttribute('data-value', 'XAUUSD')`
- `e2e/column.spec.ts:72-84` — fills Entry/Stop/Target only, then asserts `'XAUUSD Long'`
- and: `break-even`, `compliance`, `open-risk`, `bidi`, `display-vs-record`, `warnings`, `copy-plan`

`e2e/form-cases.ts:48,124` already shows the shape of an explicit pick
(`{ label: 'Symbol', select: 'XAUUSD' }`); the specs that post through `e2e/journal-api.ts` (`fold`,
`soft-delete`, `copy-trade`) carry a symbol already and need nothing.

**Name every spec you touch and say what it now asserts.** A spec that used to prove "gold is the
default" and now proves "he picked gold" is a different claim, and the diff should say so.

Add one spec that is new rather than corrected: **with two instruments, no symbol is chosen and the
price boxes are inert.** That is the behaviour §1 exists to create, and nothing above proves it.

---

## 3. US30 — the row, the screen, and his own confirmation

Only once §1 and §2 are green.

### 3a. `server/db/migrations/0013_us30.sql`

> **Renumbered from `0012` by the owner's ruling, 2026-10-07, and that is the only edit day 21 made to
> this file.** Day 21B took `0012` for the `#trade` fill's cost columns, and it runs first. The runner
> applies migrations in lexicographic order and skips whatever `schema_migrations` already holds, so a
> `0012` added *after* `0013` had been applied would run out of order on his existing database while
> running in order on a fresh one — two different schemas from one set of files. D-273's wording ("before
> `0012` ships") refers to **this** migration, whatever its number; the gate is this session, not a
> filename.

One `INSERT`. No `ALTER`, no backfill, no `UPDATE`.

```sql
INSERT INTO instruments
  (symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
VALUES
  ('US30', 10, 100, 1, 1, 'SEEDED', '<the day it is applied>T00:00:00+03:30', '<same>');
```

A fixed instant rather than `datetime('now')`, for 0002's two reasons: it records when the figure was
seeded, and `datetime('now')` carries no UTC offset.

**`SEEDED`, not `MANUAL`** — the confirmation is an act he performs on a screen with the terminal
present and the login asserted. A migration writing `MANUAL` would be inventing his evidence.

The header carries **D-274's readings**, in 0011's style: the raw `symbol_info` fields; that the
Specification dialog's `TICK SIZE 0.0` / `TICK VALUE 0` was display rounding and the raw values are
`0.1` / `0.1`; both derivations and that **they agree**, unlike gold's; the two deal rows with their
commission read from the deal's own field; and the arithmetic below.

`SymbolSchema` (`/^[A-Z0-9]{3,12}$/`) accepts `US30`; `PriceScaleSchema` accepts `10`
(`decimalsFor(10) = 1`). Check both against the schemas rather than assuming.

### 3b. The arithmetic, and the rule it tests

His fill — position **385787639**, 0.01 lot, **51550.9 → 51641.2**, profit **0.90**, commission
`−0.01` + `−0.01`:

```
round(903 × 1 × 100 / (10 × 100)) = round(90.3) = 90 minor = $0.90   ← what he was paid
```

`fillComparisonFor` confirms this **with no code change and no tolerance**: the prediction is already
rounded to the cent by `riskForVolumeMinor`'s `Math.round`, and the broker rounds the same `0.903` to
the same grid the same way. **Do not add a tolerance.** The limit is the window
`price_scale × 100 ÷ (distance × volume)` = `1000 ÷ 903 ≈ 1.11` minor units, which admits exactly one
integer. Put that in `shared/fill-confirms-instrument.test.ts` as three rows, not as a sentence:

```
V =  99  →  round(89.397) =  89  ≠ 90   refused
V = 100  →  round(90.300) =  90  = 90   confirmable
V = 101  →  round(91.203) =  91  ≠ 90   refused
```

And the trap, which is D-270's `512`-against-`526` in US30's numbers: **`88`** — the payout after
commission — **must be refused**, carrying both figures.

### 3c. The screen

- `client/features/terminal/ConfirmFromFill.tsx:54` labels its `<section>` `words.title` alone. With
  two rows that is **two landmarks with the same accessible name**. Scope it with the symbol, exactly
  as `InstrumentSpec.tsx:40` already composes `${spec.title} — ${instrument.symbol}`. No new string.
- `e2e/terminal.spec.ts`: the unscoped `region: 'Confirm from a real fill'` lookups (≈264, 294, 321,
  343) and the unmocked first test's `/^Instrument specification/` region become ambiguous.
- One spec serving **both** rows: US30's specification beside XAUUSD's, each in its own region — and
  US30 showing **`Confirm from MetaTrader`**, which no spec in this suite has ever asserted, because
  US30 is the first row whose `symbol_info` agrees with the journal (D-274). XAUUSD still shows its
  `contract-size-disagrees` refusal in the same render. That one spec is the proof.

### 3d. Tests that stop being vacuous

- `server/repository/instruments.integration.test.ts:48` — the full-array `toEqual` gains US30's row,
  integers written out by hand for the reason that test already states.
- `:147` — `it('touches no other row')` asserts `toHaveLength(1)` against a table with no other row.
  With US30 present it becomes real: confirm XAUUSD, assert US30's row is unchanged in every column.
- Add the mirror: confirm US30 from his fill, assert XAUUSD untouched. That is the case D-264
  reproduced by hand, now standing.

### 3e. Applying it to the real journal

**D-261b's pre-migration image rule applies.** Start the server normally so `main.ts`'s `beforeApply`
runs; confirm the log names `backups/pre-migration-0013-<instant>/`, that it holds one self-sufficient
`hamrah.db`, and that the image's `schema_migrations` does **not** contain `0013`. (If 21B's `0012` has
not yet been applied to the real journal, both are pending and the image is named for the range —
`pre-migration-0012-0013-<instant>`, D-261b.) A failed image
refuses the migration — that is the design, not an obstacle.

Then, with MetaTrader open on **53196379**: US30 appears **first** on `#/terminal` (`ORDER BY symbol`),
its broker column reads `10 / 100 / 1 / 1` against the journal's identical four, and no refusal shows.
**He confirms it from the fill himself** — ticket `385787639`. Afterwards `value_source` is `MANUAL`,
`fill_login` is `53196379`, and `confirmed_login` is null.

---

## 4. Two small things this session is also the right place for

- **A fill may replace a MetaTrader confirmation** (owner's ruling, 2026-10-06). D-272 refuses the
  reverse — a MetaTrader confirmation may not discard a stored fill — and this direction is an upgrade
  of evidence, not a loss. It becomes reachable for the first time with US30, since gold's MetaTrader
  confirm can never be pressed. The existing test asserting the replacement stays; record the ruling
  and say what is lost (which terminal's `symbol_info` had agreed).
- **D-270's open commission question is still open for XAUUSD.** US30's was read from the deal's own
  `commission` field this time; gold's `0.14` is still a subtraction. If `#trade` reads deals in this
  session's reach, close it properly; otherwise leave it open and do not close it by analogy.

---

## Not in this session

No third instrument. No symbol mapping — D-252's exact lookup is untouched, and no suffix stripping,
prefix matching or near-miss resolution appears anywhere. No change to XAUUSD's figures. No
`instruments` editing dialog (`PHASE2_PLAN_CARD_SPEC.md` §15). No change to the backup payload —
D-261's gate stays shut, and D-271b(1) says why the fill evidence not surviving a restore is recorded
rather than fixed. No "remember his last symbol".

## Before you call it done

- `scope-warden` **before** implementing, and again if a new idea appears mid-build. Its verdict binds.
- `data-integrity-reviewer` on the finished diff, on a different model — it touches a migration, the
  seeded multipliers and a confirmation write path.
- Red-proof the money tests: set the seeded `value_per_unit_minor` to `99` in a scratch copy and watch
  the US30 `confirmable` test go red; change `90` to `88` and watch the trap go red. A guard whose
  mutation does not go red is not a guard (D-264's lesson).
- `pnpm verify` green, and `pnpm test:connector` green.
- Three lines in `ARCHITECTURE.md` §6 for every non-obvious decision, and **close D-273's gate in
  writing** — it names this file, so this file's session is the one that discharges it.
