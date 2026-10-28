# Phase 2 — the `#plan` card and the risk calculator

**Status:** APPROVED, DEFERRED. **Trigger:** day 10–11 closed, plus **one week of real journal use.**
**Owner:** Hamidreza Hashemi · **Written:** 2026-09-12
This is a specification, not a brief. It is built only after its trigger fires.

---

## 1. Why this exists, and why it is not the feature that was first asked for

The request was: *warn me if a trade's risk is above 1% of the account.*

His own trade history says that alarm would almost never fire. From the Alpari export, 27 XAUUSD
trades, 5 Aug – 7 Sep 2026:

| | |
|---|---|
| Risk per trade | **$1.93 – $137.42** — a 71× spread |
| Median risk | **0.15%** of account |
| Maximum risk | 1.37% |
| Trades above 1% | **1 of 27** |
| Median **planned** R:R | **1.00** — his own rule is 2R minimum |
| Trades with planned R:R ≥ 2 | **5 of 25** |
| Sum of R over 27 trades | **+1.22R** — flat |

A 1% ceiling would have fired once in a month. An R:R < 2 warning would have fired on **20 of 25**.
And the 71× risk spread means his R-multiples are not comparable to each other at all, which quietly
makes the whole record unanalysable.

So the ceiling is kept — it is cheap and it closes the tail — but the feature is built around the
two failures the data actually shows: **inconsistent risk**, and **targets too close to stops**.

The design answer to inconsistent risk is not a warning. It is to **compute the lot size from a
fixed risk percentage**, so constant risk is the default path rather than a thing to be reminded
about.

---

## 2. Placement — a fifth card kind

`#plan`. Not an extension of `#analysis`.

An analysis is a chart read; a plan is a commitment with numbers in it; a trade is what happened. His
own Telegram posts already tag `#ANALYSIS #PLAN` as two things. Keeping them separate also keeps
`#analysis`'s schema unconditional.

**This is the first real exercise of `SPEC.md` §9's second completion criterion.** Two things are
being measured and they should not be confused:

- **The registry part must still be one folder plus one migration.** If adding `#plan` requires
  touching the picker, the list, the routes or the repositories, the registry has leaked and that is
  a defect to fix before the feature continues.
- **The feature part is legitimately bigger than the four existing kinds** — computed fields,
  cross-field validation, a new instruments table. That is not registry leakage and should not be
  counted against the hour.

Definition:

```ts
{
  id: 'PLAN',
  hashtag: '#plan',
  label: 'Plan',
  accent: '<token>',
  hasImages: true,          // a plan is drawn on a chart
  affectsBalance: false,
  schema: PlanPayloadSchema,
}
```

---

## 3. Prices are scaled integers, exactly like money

The existing rule is that money is integer minor units and never a float. **Instrument prices need
the same treatment and it is not the same scale.** Gold trades at 4394.12 (2 decimals); EURUSD at
1.16752 (5). A float here reintroduces the defect the whole codebase was built to avoid, in a place
the `_minor` guard test does not look.

Prices are stored as **integers scaled by the instrument's `price_scale`**:

| Symbol | `price_scale` | 4394.12 stored as |
|---|---|---|
| XAUUSD | 100 | `439412` |
| EURUSD | 100000 | `116752` |

Field names carry the scale in the same spirit as `_minor`: `entry_price_scaled`,
`stop_price_scaled`, `target_price_scaled`. **Extend the guard test to these identifiers.**

---

## 4. Instruments — a small table, not an engine

```sql
CREATE TABLE instruments (
  symbol             TEXT PRIMARY KEY,
  price_scale        INTEGER NOT NULL,   -- 100 | 100000
  value_per_unit_minor INTEGER NOT NULL, -- account-currency minor units, per 1.00 price unit, per 1.00 lot
  lot_step           INTEGER NOT NULL,   -- in hundredths of a lot: 1 = 0.01
  min_lot            INTEGER NOT NULL,
  created_at         TEXT NOT NULL
);
```

Seeded with three rows, which is his entire trading universe:

| symbol | price_scale | value_per_unit_minor | meaning |
|---|---|---|---|
| XAUUSD | 100 | 10 000 | $100.00 per 1.00 price unit per lot |
| EURUSD | 100000 | 10 000 000 | $100,000.00 per 1.00 price unit per lot |
| GBPUSD | 100000 | 10 000 000 | same |

Verified against his own fills: 0.02 lot XAUUSD, 4394.12 → 4389.41, profit $9.42.
`4.71 × 0.02 × 100 = 9.42`. ✓

**Note the unit deliberately: money per 1.00 *price unit*, never "per pip".** Alpari defines a gold
pip as 0.01 while much of the industry says 0.10 — a disagreement already recorded as a trap in the
owner's TEDP notes. Defining the constant per price unit removes the argument entirely, and the word
"pip" should not appear in this code.

---

## 5. The calculation — pure, in `server/domain/risk.ts`

```
stop_distance   = |entry_scaled − stop_scaled|                    (scaled price units)
risk_budget_minor = round(risk_pct × balance_minor)               (balance is already derived)
volume_lots     = risk_budget_minor × price_scale
                  ────────────────────────────────────
                  stop_distance × value_per_unit_minor

planned_rr      = |target_scaled − entry_scaled| / stop_distance
risk_actual_minor = stop_distance × volume × value_per_unit_minor / price_scale
```

Three rules that are correctness, not preference:

1. **Volume rounds DOWN to `lot_step`, never up.** Rounding up silently exceeds the risk budget the
   whole feature exists to hold. Test at a boundary that rounds both ways.
2. **Report `risk_actual`, not `risk_intended`.** After rounding down they differ, and the number
   shown must be the one that will really be at risk.
3. **Refuse rather than round when volume falls below `min_lot`.** A stop so wide that 0.01 lot
   already exceeds the budget is a real answer — "this trade cannot be taken at this risk" — not a
   number to fudge.

All of it pure: integers in, integers out, no DB, no clock. Its test is a table of hand-computed
values, one row of which is the verified fill above.

---

## 6. The warnings

A pure function `checkPlan(plan, account) → Warning[]`. Warnings are **advisory and never block a
save** — the advisory-only rule (`SPEC.md` §2) applies to the owner's own discipline too.
*(Corrected 2026-09-17: this first cited "`CLAUDE.md`'s advisory-only rule", which does not exist — D-228.)*

| id | Fires when | Why it is here |
|---|---|---|
| `RISK_OVER_CAP` | `risk_actual_pct > 1.0%` | the original request; closes the tail |
| `RR_BELOW_MIN` | `planned_rr < 2.0` | **his own written rule, broken on 20 of 25 trades** |
| `RISK_OFF_STANDARD` | `risk_actual_pct` differs from the account's `standard_risk_pct` by > 50% relative | the 71× spread — the failure his data shows most |

`RISK_OFF_STANDARD` needs one new column: `accounts.standard_risk_pct`. It is the cheapest of the
three to add and addresses the largest defect, so it is not optional.

### The part that makes this behavioural rather than decorative

**Record which warnings fired, on the card.** A warning that is dismissed and forgotten is a popup he
learns to click past in a week. A warning stored on the plan means a later review can ask *how often
did I save a plan that warned me?* — which is the single most useful number this app could ever show
him, and it costs one column.

Store as a sorted array of warning ids; re-derive on edit. Do **not** store the warning text.

---

## 7. Scope fence for this phase

**In:** the `#plan` kind, the instruments table with three seeded rows, the pure calculator, the three
warnings, the fired-warnings record, and `standard_risk_pct` on the account.

**Out, and still out:** any statistic computed *across* plans — adherence rates, how often a warning
was ignored, win rate by warning, charts of any kind. The data to answer those is being recorded
deliberately; reading it back is a later phase with its own trigger. `SPEC.md` §2's exclusion of
analytics is unchanged.

Also out: broker or MT5 integration, live prices, automatic lot placement, any order path.

---

## 8. The trigger, and why it is a trigger and not a date

Build this after day 10–11 close **and after one week of real journal use**.

The reason is in §1. This specification was written from a month of his trade history, which is good
evidence — but every design decision in it is a guess about how he will *use* the plan card, and a
week of writing real plans will answer questions no amount of analysis can. Specifically: whether a
plan and its trade want to be linked, whether he plans before or during a session, and whether the
three warnings fire often enough to be useful or often enough to be noise.

Building it before that means designing the plan card from the same place the 1% threshold came
from — reasonable intuition that the data then contradicted.

---

# Part 2 — revised from real use, 2026-09-13

Two `#trade` cards were back-filled by hand. That was enough to correct the design, and the
corrections are not what §1 predicted. This part supersedes §2's card table and adds the lifecycle.

## 9. The lifecycle — four cards, one trade

```
#analysis    the chart read
    │
#plan        the commitment: intended entry / stop / target / lot, order placed
    │        ┌─ button: "Record the trade"
    │        └─ creates a LINKED #trade. The plan is NOT modified and NOT consumed.
#trade       what actually happened: filled entry / stop / target / lot
    │
#result      profit or loss
```

### The button creates; it never converts

`cards.from_plan_card_id` — nullable, `REFERENCES cards(id) ON DELETE SET NULL`.

**A plan is never mutated into a trade and never deleted by the button.** If the plan becomes the
trade, the intended numbers are gone and the only question worth asking — *did I do what I said I
would?* — is unanswerable forever. This is the pre-registration discipline the owner's TEDP specs are
built on, and it costs one nullable column.

`ON DELETE SET NULL`, not `CASCADE`: deleting a plan must never take a real executed trade with it.

### "Currently placed" is derived, not stored

An open plan is **a `#plan` card with no `#trade` linking to it.** A left join, not a status column.

No `PLACED` / `FILLED` / `CANCELLED` enum. A status column is a second source of truth that must be
kept in step with the link, and the day it drifts the list is wrong with nothing to show for it —
the same reasoning as the balance in `ARCHITECTURE.md` D-003.

A plan that was placed and then cancelled is deleted, or left open and ignored. If that turns out to
be insufficient after real use, a status column can be added then, with evidence.

## 10. The fields, on both `#plan` and `#trade`

Identical fields, different meaning: on `#plan` they are **intended**, on `#trade` they are **actual**.
That symmetry is what makes the later comparison possible, so the schema must not drift between them.

| Field | Notes |
|---|---|
| `symbol` | from `instruments`. **XAUUSD only for now** — the table exists, it has one row |
| `direction` | `LONG` \| `SHORT` |
| `entry_price_scaled` | integer, scaled by the instrument (§3) |
| `stop_price_scaled` | integer, scaled |
| `target_price_scaled` | integer, scaled |
| `volume_lots_hundredths` | integer; `1` = 0.01 lot |
| `risk_input_mode` | `MONEY` \| `PERCENT` — which one the human last typed |
| `risk_pct_bp` | basis points; `100` = 1.00% |

Derived and **displayed, never stored**: risk in money, risk in percent, and R:R. All three are pure
functions of the row plus the account balance, exactly like the running balance.

## 11. Defaults are seeds, and editing one recomputes the others

Every default is a starting value the human overwrites. Unspecified, the recomputation direction is
ambiguous and the form fights whoever is typing — so it is specified here.

**On opening a new `#plan` or `#trade` form:**

| Field | Default |
|---|---|
| entry | empty — nothing is guessed |
| stop | entry ∓ 1.00 price unit (direction-aware) |
| target | 2R from entry, i.e. entry ± 2 × (entry − stop) |
| volume | computed so risk = **1.00%** of the current derived balance |

**When the human edits a field, exactly this happens and nothing else:**

| Edited | Recomputes |
|---|---|
| **entry** | stop and target keep their *distances* and move with it; volume recomputes to hold the risk % |
| **stop** | target recomputes to hold 2R; volume recomputes to hold the risk % |
| **target** | nothing but R:R — the human is choosing a different reward |
| **volume** | risk % and risk money — the human has taken manual control of size |
| **risk % or risk money** | volume recomputes; prices untouched |

Volume always rounds **down** to the lot step (§5 rule 1), and the figure displayed is the realised
risk after rounding, never the intended one.

The risk toggle is display only: both money and percent are always shown; the mode records which one
the human typed, so reopening the card shows it the way it was entered.

## 12. Time is 24-hour, everywhere

No AM/PM in any input or any display, in any card kind. `clockTime` already reads the digits off the
`occurred_at` string rather than through `Intl` (D-041), so this is the input control and any
remaining 12-hour formatting, not a change to how instants are stored.

## 13. Card ordering, and why no manual effort goes into it now

Entering by hand means a trade taken at 14:30 may be written up at 23:00, and `occurred_at`
auto-fills from the clock at *write* time. The order within a day is therefore the order things were
**written**, not the order they **happened**.

**This is deliberately left uncorrected during back-fill.** The reason it is safe to leave:

- ordering is derived from the instant at query time and **never stored** (D-026);
- so correcting `occurred_at` later — by hand, or from MT5's `time` / `time_msc` on the deal —
  re-orders the day and re-numbers the balance rail **for free**, with no migration and no repair.

Digging each true instant out of MT5 by hand is not worth the minutes. The MT5 fill
(`PHASE2_MT5_FILL_SPEC.md`) supplies them, and the lifecycle in §9 gives each card exactly one
instant to supply: the plan's placement, the trade's fill, the result's close.

Until then: enter approximately, and do not spend time on it.

---

# Part 3 — the formula's parameters, made separable. 2026-09-13

The owner asked whether `position size = amount to risk / (stop loss × value per pip)` is the rule
that was specified. It is — Part 1 §5 is that formula in exact integer arithmetic. He then asked for
two things it did not cover: the parameters editable in their own dialog, and each input a separate
column. Both are right, and one of them closes a real defect.

## 14. `balance_at_plan_minor` — store the denominator, not the percentage

Part 2 §10 stores `risk_pct_bp` and derives the risk in money. That is wrong, and the reason is
specific to this number rather than to derivation in general.

The balance is a function of **today's** data. A plan's risk percentage is a function of the balance
**at the moment the plan was made**. Plan at $10,000 with 1% risk, and three weeks later the account
is at $12,000 — recomputing the percentage against today's balance reports **0.83%**, a figure that
was never true and that nobody chose.

```sql
balance_at_plan_minor INTEGER   -- the derived balance at the instant the card was saved
```

Stored once on create, never recomputed. Risk percentage and risk money stay derived — from **this**
column, not from the live balance.

This is not a departure from D-003. D-003 forbids caching a value that is a function of current
state; this stores an *input* that was current then and is not current now. The owner's own
`COMPLIANCE_ENGINE_SPEC.md` reaches the same conclusion for `RISK_PCT_MAX`: *"the plan-time balance
snapshot, so later P&L doesn't move the denominator."*

### Why the instrument values are NOT snapshotted the same way

`value_per_unit_minor` and `price_scale` describe the contract, not the account. They change only
when the seeded figure was **wrong**. If a correction is made, every old card's risk was always
wrong, and recomputing with the corrected value is the desired behaviour, not a distortion.

The asymmetry is principled: the balance changes legitimately, the contract does not.

## 15. The instruments dialog

The third parameter — value per price unit — currently has no UI at all. Editing it means SQL.

Build a small settings dialog: one row per symbol, showing and editing `price_scale`,
`value_per_unit_minor`, `lot_step`, `min_lot`. It is the natural place to add a second symbol later.

```sql
value_source TEXT NOT NULL DEFAULT 'SEEDED'   -- 'SEEDED' | 'MANUAL' | 'MT5'
CHECK (value_source IN ('SEEDED','MANUAL','MT5'))
updated_at   TEXT NOT NULL
```

`value_source` matters because these values are destined to come from MT5 `symbol_info` — the owner's
TEDP rule is *"point and tick values come from `SYMBOL_TRADE_TICK_VALUE`; never hardcode a pip
value."* When that arrives, a row a human typed and a row the terminal supplied are different
evidence, and the sync must not silently overwrite a deliberate manual correction. Recording the
source now costs a column; discovering the conflict later costs a debugging session.

**Editing an instrument does not rewrite any card.** Cards keep their stored prices and volumes;
only the derived figures change on next render. A confirmation says so in one line, because silently
changing what a month of plans appears to have risked would be alarming and unexplained.

## 16. Both of these are `cards` columns and must land in migration 0002

`balance_at_plan_minor` joins `plan_source` (MT5 amendment §11) as a column that has to be in the
**0002 rebuild**, not a later migration.

`plan_source` carries a kind-conditional `CHECK`, which SQLite cannot add by `ALTER` — so deferring
it costs a second full table rebuild, and that rebuild is the one that drops `cards` with cascade
live. `balance_at_plan_minor` is a plain nullable column and could technically be added later, but
adding it in the same rebuild costs nothing and saves a migration.

This is the same reasoning that already put `timeframe` on `PLAN` into 0002: the rebuild freezes the
table, so everything foreseeable goes in once.

> **Correction 2026-09-17:** "a kind-conditional `CHECK`, which SQLite cannot add by `ALTER`" is false on SQLite 3.53.4; see `server/db/sqlite-add-column-check.integration.test.ts` and `CLAIMS_AUDIT.md` finding #1.

---

# Part 4 — the scratch calculator. 2026-09-13

The owner asked whether the app should carry a position-size calculator like myfxbook's, given his
intent: **this app is to be the first place his daily analysis lands, open all day beside TradingView
and MetaTrader.** That intent changes what "good enough" means — a tool that is always open has to
answer a quick question in seconds without ceremony.

## 17. What myfxbook has that this does not, and what to take

| | myfxbook | already specified here |
|---|---|---|
| Account size | typed by hand | derived balance |
| Risk % | ✔ | ✔ |
| Stop loss | **in pips — a distance** | a **price** |
| Pair | 100+ dropdown | the instruments table |
| Account currency + FX conversion | ✔ | **not needed** |
| Target and R:R | **absent** | ✔ |
| Warnings | absent | ✔ |
| Arithmetic | floating point | exact integers |

The specified calculator is already the larger tool. Two things are worth taking, and one is worth
refusing.

**Refused: account-currency conversion.** XAUUSD, EURUSD and GBPUSD all quote in USD and the account
is USD, so `value_per_unit_minor` is already in account currency. Conversion would mean live FX
rates, which means a data source, which is a feature — for no gain. Templates are likewise premature
with one instrument.

## 18. The scratch calculator — the same component, a different parent

A dialog reachable from anywhere that answers *"what size should I take?"* and **saves nothing**.

The reason it is nearly free is a constraint on how the plan form is built, not a new feature:

> **The risk fields are a self-contained component that receives values and emits changes. Whether
> those values are persisted is the parent's business, not the component's.**

Then the card is one parent, and the scratch dialog is another — `composition-patterns`' core lesson,
and the difference between building this twice and building it once. There is no `mode` prop and no
branch inside the component; if one appears, the seam is in the wrong place.

Differences the parent supplies, not the component:

| | on a `#plan` card | in the scratch dialog |
|---|---|---|
| Account size | the derived balance, frozen into `balance_at_plan_minor` on save | **freely typed** — what-ifs are the point |
| Saving | the card's normal save | none. Closing discards |
| Warnings | shown and recorded in `warnings_fired` | shown, recorded nowhere |

Opened by keyboard from anywhere. An in-app shortcut only — a global OS-level hotkey needs the
desktop shell that D-006 deferred, and that trade is unchanged.

## 19. Stop as a price or as a distance

One toggle on the stop field, the same shape as the money/percent risk toggle in Part 2 §11.

Prices are what he reads off a chart, and stay the default. A distance is what he thinks in when
sizing from a level — *"a twenty-point stop"* — and converting it in his head is exactly the friction
an always-open tool should not have.

The stored value is unchanged: `stop_price_scaled`. The toggle is a display transform over it, and
which one he typed is remembered the same way `risk_input_mode` is.

**Priority: lower than everything else in Part 4.** It is a convenience, not a correctness item, and
it is the first thing `scope-warden` should cut if the session is full.

## 20. Where this lands

**Session 11c**, with the `#plan` card — not 11b. 11b builds the live risk form; the moment that
component exists with the right seam, the scratch dialog is a small second parent. Building it
earlier would mean designing the seam before the thing it serves exists.

Touches no schema, so it does not affect migration 0002 and is not urgent.

---

# Part 5 — the arrow points the other way on `#trade`. 2026-09-13

Asked: *should the calculation be automatic on `#trade` and typed by hand on `#plan`?*

It is the reverse, and the reason is what each card is for.

| | `#plan` | `#trade` |
|---|---|---|
| entry / stop / target | typed | typed (later, filled from MT5) |
| **volume** | **computed by the app** | **typed — it is a fact** |
| risk money · risk % · R:R | computed, shown | computed, shown |

A plan is a commitment not yet executed. He knows the three prices — he reads them off the chart.
What he does not know is the size, and that is precisely what the calculator answers. **Typing the
volume by hand on a plan gives up the feature's only job**, and hands back the 71× risk spread the
whole design exists to close.

A trade is what happened. Entry is the fill, stop is what was actually set, volume is what was
actually sent — four facts, not four choices. Nothing is left to calculate. What is worth computing
is the risk and R:R he *actually took*, so that later it can be set beside what he intended.

In one line:

> **`#plan` — give it three prices and a percentage, get a size.**
> **`#trade` — give it four facts, get the risk you actually ran.**

Same fields, same pure function, the arrow reversed.

## 21. What this means for the component seam

Part 4 §18 requires one component with no `mode` prop. That still holds, because the difference is
**which fields the parent renders as inputs**, not a branch inside the calculator:

- the plan parent renders a **risk-percent input** and a volume field seeded from it;
- the trade parent renders a **volume input** and risk percent as a **read-out**.

Part 2 §11's recompute table already covers both directions — *editing volume recomputes risk % and
risk money* is exactly the trade card's whole behaviour. Nothing new is needed in the calculator.

If a `readOnlyFields` set, an `isPlan` flag or any equivalent appears inside the component, the seam
has been cut in the wrong place: compose the fields differently instead.

**Volume on a plan is a default, never a constraint.** §11 already says editing it takes manual
control of size. The app proposes; the human decides — the same advisory rule as the warnings.
