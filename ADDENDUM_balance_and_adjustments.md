# Addendum — the current balance, and why there is no field for it

**Raised:** 2026-09-16, from real use. A new account, no backfill, and a real broker balance of
$9,705.23 with nowhere on the month page to type it.

**Ruling: no feature. The account's own fields already say it, and a "current balance" input would be
D-003's violation in its plainest form.**

---

## 1. What the schema already says

Verified by reading `shared/schemas/account.ts` and `shared/card-kinds/result.ts` on 2026-09-16:

```
AccountFieldsSchema   name, account_type, broker, currency,
                      opened_on, initial_balance_minor, + the three thresholds

AccountSchema         "Note what is absent — there is no balance column. The balance is derived
                       from RESULT cards every time (CLAUDE.md rule 2, ARCHITECTURE.md D-003)."

resultKind            affectsBalance: true — the only kind that moves it.
                      profit_minor and loss_minor are both non-negative magnitudes;
                      the sign lives in which column it is.
```

So:

```
balance  =  initial_balance_minor  +  Σ (profit_minor − loss_minor)  over RESULT cards
```

With no backfill there are no RESULT cards, so the derived balance **is** `initial_balance_minor`.
Setting it to `9705.23`, with `opened_on` as the day that figure is true, makes the app report exactly
the right number — today and after every result from here on.

`UpdateAccountInputSchema` is `AccountFieldsSchema.partial()`, and `AccountForm.tsx` renders both
fields in create *and* edit mode. **Nothing needs building.**

## 2. Why a "current balance" field would be wrong

It is a second source of truth, and it goes stale on the first `#result`. The app would then hold two
answers to *"what is my balance?"* — a typed one and a derived one — with no principle for choosing
between them, and the typed one would quietly win because it is the one a person last touched. That
is the exact failure D-003 exists to prevent, and the same shape as the two language toggles ruled on
in 13b.

It also breaks what depends on the derivation: `balance_at_plan_minor` is written on every position
card from the derived balance, and day 14's daily loss limit measures against the balance the day
started from. Both would be measuring against a number someone typed last Tuesday.

## 3. The real need underneath, which is not this

Over the coming weeks the derived balance **will** drift from the broker's, for reasons that are not
mistakes:

| cause | is it a recorded fact today? |
|---|---|
| swap and commission | no — `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.3, cost columns do not exist |
| a deposit or withdrawal | no |
| a trade closed but never journaled | no |
| a partial close or a broker correction | no |

The answer to drift is **not** an override. It is the project's own rule:

> **Derive what is a function of recorded facts. Record what was a human decision.**

A deposit is a decision. A withdrawal is a decision. "I reconciled to the broker and the difference
was $12.40 of swap" is a decision. **A balance is not a decision — it is a consequence.** So the shape
is an *adjustment entry* the derivation consumes, carrying an amount, a direction, a reason and a
date, exactly as a RESULT does.

That keeps one formula, keeps every historical balance reconstructable, and keeps the answer to
*"why is my balance what it is?"* readable down the day list instead of hidden in a field.

## 4. When to build it

**Not now.** It has no proven shape yet: the week of real use will say whether he needs deposits and
withdrawals, reconciliation, or both, and how often. Building it before that is guessing at a form.

It is also **a dependency of the MT5 phase, not a competitor to it.** `PHASE2_MT5_FILL_SPEC.md` fills
trades from the terminal; it does not make deposits, withdrawals or swap into journal facts. A
connected terminal that reports a balance the app cannot explain is worse than no connection, so the
adjustment entry is what the sync reconciles *against*. Specify it with the MT5 phase; do not let the
sync become the override this addendum just refused.

## 5. What to do today

1. Edit the account: `opened_on` = the day the figure is true, `initial_balance_minor` = `9705.23`.
2. Leave history out of the journal deliberately, and say so — a `#note` on day one costs nothing and
   answers the question in six months.
3. Watch the drift during the week. **The size and cause of the first real gap is the specification**
   for §3, and it is better evidence than any design decided now.

---

## 6. The first real gap, 2026-09-16 — and it is not what §3 expected

It arrived within days of §3 being written.

```
app    9,758.11
MT5    9,757.18
                 difference  0.93
```

**Cause: MetaTrader's History tab shows Profit gross of costs.** Its `Commission`, `Fee` and `Swap`
are separate columns, and the account balance moves by their sum. He read `Profit`, typed it into the
`#result`, and the journal is now short by exactly the costs of one 0.04-lot trade.

### What this changes

§3's table listed four causes of drift and treated them as comparable. **They are not.** Deposits and
withdrawals are occasional and deliberate; **costs happen on every single trade**, and they are the
only cause that compounds silently with volume. The first gap was costs, on the first result card.

So the design order inverts:

1. **Costs are not an adjustment.** They belong to the trade that incurred them — `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.3's cost columns and Net R, filled from the deal in the MetaTrader phase. An adjustment card for costs would be recording the same fact in the wrong place.
2. **The adjustment card is for deposits, withdrawals and genuine reconciliation only** — which is a smaller, later, rarer feature than §3 implied.

### Until the cost columns exist

**Enter the net figure in `#result`: `Profit + Commission + Fee + Swap`.** All four are columns in the
same History row. The `#result` form must say so — scheduled as day 14f §7, because a form that asks
for "profit" and means "profit net of costs" is a display-versus-record defect with a number in it.
