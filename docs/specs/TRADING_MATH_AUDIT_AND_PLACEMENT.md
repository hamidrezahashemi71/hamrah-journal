# Trading math — audit, placement, and the variables that are missing

**Written:** 2026-09-16 · **Owner:** Hamidreza Hashemi
**Purpose:** the owner asked for nine formulas to be checked, mapped against what the app already
computes, and placed — plus whatever risk and money management variables the list leaves out.
**Status of the app:** phase 4 in progress; the MetaTrader phase and the statistics phase are both
still behind their own triggers. *(Stale since 2026-09-16: phase 4 closed that day, and phase 5 is in
progress — `SPEC.md` §8.)*

> ## Corrections, 2026-09-17 (day 15b), from `CLAIMS_AUDIT.md` part B
>
> Every numeric table was **recomputed**, not re-read.
>
> **Corrected here:**
> - **§3.4, the streak table, was low by 0.4–0.9 in every cell.** It is replaced below, and the method
>   is stated. This matters more than its size, because an understated drawdown is the dangerous
>   direction to be wrong in.
> - **§1.1** said the code works in ticks. It works per price unit.
> - **§4.2** said the 11c link reaches a trade's initial risk from a `#result`. It does not; no such
>   link exists.
> - **Part 2**'s row 5 was stale: the break-even rate was built on day 14. Four of nine formulas are
>   built, not three.
> - **Part 5**'s cross-reference is corrected.
>
> **Checked and correct**, and recorded so the next reader does not re-derive them:
> - §1.1's worked 0.20 lot;
> - §1.3's `E = +0.20R`;
> - all eighteen figures in §1.4's drawdown/recovery table;
> - §1.5's break-even table (R = 3 with cost is 26.25, printed as 26.2);
> - §3.7's 22%–61% interval for 40% of 27 (exact Clopper–Pearson for 11/27 is 22.4–61.2; Wilson at
>   exactly 40% is 23.9–58.6; "roughly" covers both);
> - §3.8's Kelly 10% and 13.3%;
> - §4.1's streak-cost figures 7.7% / 8.4%, which are §1.4's 1% row.

---

# Part 1 — the nine formulas, checked

| # | As written | Verdict |
|---|---|---|
| 1 | `Risk = Balance × Risk%` | ✅ correct — one clarification below |
| 2 | `Stop Distance = \|Entry − Stop\|` | ✅ correct as a **price** distance |
| 3 | `Position Size = Risk / Stop Distance` | ❌ **dimensionally wrong** — see §1.1 |
| 4 | `R:R = Potential Profit / Potential Loss` | ✅ correct — it is the **planned** figure, not the realised one |
| 5 | `Break-even Win Rate = 1/(1+R)` | ✅ **correct** — before costs |
| 6 | `E = p·AvgWin − (1−p)·AvgLoss` | ✅ correct — better expressed in R, see §1.3 |
| 7 | `Drawdown = 1 − (1−r)ⁿ` | ⚠ **correct only under fixed-fractional sizing** — see §1.4 |
| 8 | `Recovery = DD / (1 − DD)` | ✅ **correct** |
| 9 | `Net R = (Gross − Costs) / Initial Risk` | ✅ correct, and **the most important one in the list** |

## 1.1 Formula 3 is wrong, and the app already does it right

`Risk Amount` is money. `Stop Distance` is price. Dividing money by price gives money-per-price-unit
— not lots. The missing term is **what one price unit is worth on one lot**:

```
Position Size (lots) = Risk Amount ÷ (Stop Distance × Value per price unit per lot)
```

Worked, on his instrument: XAUUSD is 100 oz per lot, so a 1.00 move is worth $100 per lot.
Stop 10.00 → $1,000 per lot. Risk $200 → **0.20 lot**.

The form the code uses (`sizeForRisk`, `shared/risk.ts`) is the one above, **per price unit**, in
integers:

```
volume_hundredths = floor( budget_minor × price_scale × 100 ÷ (distance_scaled × value_per_unit_minor) ÷ lot_step ) × lot_step
```

The value per price unit must come from the broker — MetaTrader reports it as a tick value
(`SYMBOL_TRADE_TICK_VALUE`) per tick size — and never from a hardcoded pip value. That is already the
rule in the owner's own TEDP specs. The `instruments` table exists to receive it, **converted to a
price-unit value** (`PHASE2_MT5_FILL_SPEC.md` §6.1). Today its only row is `SEEDED`.

*(Corrected 2026-09-17: this said the code uses `StopDistanceInTicks × TickValue`. Ticks and tick
values appear nowhere in the code.)*

Two further terms the formula omits and the app implements:

- **round down to `volume_step`** — never up, or the realised risk exceeds the intended one
- **`volume_min` floor** — below it the trade cannot be placed at all, which is a refusal, not a size

**So `shared/risk.ts` is correct and the formula as written is incomplete.**

## 1.2 Formula 1 — which balance?

Balance and equity differ while positions are open. The app resolves this deliberately: risk is
computed against **`balance_at_plan_minor`**, the balance at the moment the plan was written, so a
plan made at $10,000 still reports the percentage that was true when the decision was made. That is
the right choice and it is already recorded.

## 1.3 Formula 6 — express expectancy in R, not money

```
E(R) = p × AvgWin(R) − (1−p) × AvgLoss(R)
```

In money, expectancy changes when the account grows or the position size changes, so two periods
cannot be compared. In R it is a property of the **method**, and it is comparable across any account
size. `AvgLoss` is a positive magnitude in both forms.

A system that loses 1R when wrong and makes 2R when right, winning 40%:
`E = 0.4 × 2 − 0.6 × 1 = +0.20R` per trade.

## 1.4 Formula 7 — right for his sizing, wrong for the other kind

`1 − (1−r)ⁿ` is the drawdown from n consecutive losses **when each loss risks a fixed fraction of
current equity** — equity multiplies by (1−r) each time, so it compounds downward and the drawdown
is slightly *less* than n×r.

If instead a fixed **amount** is risked, or a fixed percentage of the *starting* balance, the
drawdown is simply **n × r**, which is larger.

| | 5 losses | 8 losses | 10 losses |
|---|---|---|---|
| **1% risk** | 4.90% → recover 5.15% | 7.73% → recover 8.37% | 9.56% → recover 10.57% |
| **2% risk** | 9.61% → recover 10.63% | 14.92% → recover 17.54% | 18.29% → recover 22.39% |
| **3% risk** | 14.13% → recover 16.45% | 21.63% → **recover 27.59%** | 26.26% → **recover 35.61%** |

The app computes size from the balance at plan time, which **is** fixed-fractional — so formula 7
matches his actual practice. Worth stating in the code, because the two are easy to confuse.

The table is also the whole argument for a small r, computed from his own formulas: the damage grows
roughly linearly with risk, but **the recovery needed grows faster than the damage**.

## 1.5 Formula 5 — correct, and what costs do to it

`p = 1/(1+R)` is exact before costs. With a cost of `c` R-units per trade:

```
p = (1 + c) / (1 + R)
```

| R:R | break-even win rate | with a 5% cost |
|---|---|---|
| 1.0 | 50.0% | 52.5% |
| 1.5 | 40.0% | 42.0% |
| 2.0 | 33.3% | 35.0% |
| 3.0 | 25.0% | 26.2% |

## 1.6 Formula 9 — and what it needs that the app does not store

`Net R = (Gross Profit − Costs) ÷ Initial Risk` is the number that makes every other statistic
honest, because it is the only one that survives contact with spread, commission and swap.

It requires two things:

- **Initial Risk as planned** — entry to stop, times the size actually sent. The app has this once a
  `#trade` carries both.
- **Costs recorded separately** — the app currently stores `profit_minor` and `loss_minor` only.
  Commission and swap arrive from MetaTrader (`history_deals_get`) and are in his Alpari export too.
  **Until they are stored separately, Net R cannot be computed and every expectancy figure is
  optimistic.**

---

# Part 2 — what the app already computes

| # | In the app today | Where |
|---|---|---|
| 1 | ✅ | `risk_pct_bp` × `balance_at_plan_minor` |
| 2 | ✅ | scaled entry/stop prices |
| 3 | ✅ **correctly, including the term the formula omits** | `shared/risk.ts`, `instruments` |
| 4 | ✅ live as he types | `#plan` and `#trade` |
| 5 | ✅ *(built day 14, D-203)* | `shared/break-even.ts` `breakEvenBp` |
| 6 | ❌ | needs aggregation across `#result` cards |
| 7 | ❌ | — |
| 8 | ❌ | — |
| 9 | ⚠ partly | profit and loss stored; **costs are not, and the link back to initial risk is not** |

**Four of nine are built, and the hardest one is among them** *(three when written; formula 5 landed
on day 14)*. Formulas 5, 7 and 8 need no history at all — they are pure functions of R and r, and
could be shown today. Formulas 6 and 9 need the
statistics phase and, for 9, the MetaTrader phase.

---

# Part 3 — the variables the list leaves out

Ordered by how much each would actually protect the account.

## 3.1 A daily loss limit — the single biggest omission

Risk per trade is not what empties accounts. **Three losses in a row followed by a fourth trade taken
in anger** empties accounts. Every prop firm enforces a daily loss limit; almost no individual does.

```
Today's realised loss ÷ balance at the start of the day  ≥  daily limit  →  stop
```

The app already sums `#result` cards per day. **This is nearly free**, and it is the one rule that
acts at the moment it matters.

## 3.2 Total open risk, not risk per trade

Three open plans on gold at 1% each is **3% at risk**, not 1% — and on one instrument they are not
three independent bets, they are one bet in three pieces.

The open-plans strip already knows every open plan and its risk. **Summing them is a query, not a
feature.** Same pattern as the balance: derived, never stored.

## 3.3 Cost per trade, in R

Spread plus commission divided by initial risk. On a 10.00 stop with a 0.30 spread, that is 3% of the
risk gone at entry, every trade — and on gold at news, spreads widen far beyond that.

It is what turns formula 5 from `1/(1+R)` into `(1+c)/(1+R)`, and it makes formula 9 computable.

## 3.4 The expected longest losing streak

Formula 7 says what n losses cost. It does not say **what n to expect** — which is what decides
whether a bad run means "the method broke" or "this is Tuesday".

The expected length of the longest losing run:

| win rate | over 50 trades | over 100 | over 200 |
|---|---|---|---|
| 35% | 7.5 in a row | 9.1 | 10.7 |
| 40% | 6.5 | 7.9 | 9.2 |
| 50% | 5.0 | 6.0 | 7.0 |

> **Corrected 2026-09-17: the first version of this table was low by 0.4–0.9 in every cell** (40%
> over 100 read 7.2, not 7.9). It was the leading-order approximation `log_{1/q}(n·p)`, not the
> expected value. For a drawdown, understating is the dangerous direction.
>
> **Method (exact, so no seed or trial count applies).** With loss probability `q = 1 − p` over `n`
> independent trades, `E[L] = Σ_{k≥1} P(L ≥ k)`. `P(L < k)` comes from a dynamic programme over the
> length `j` of the current losing run, `0 ≤ j < k`. Start with `s₀ = 1`. Each trade maps a run `j` to
> `j + 1` with probability `q`, dropping any run that reaches `k`, and sends every run back to `0`
> with probability `p`. After `n` steps, `P(L < k) = Σ_j s_j`. Unrounded:
> 35% 7.53 / 9.12 / 10.71 · 40% 6.53 / 7.87 / 9.22 · 50% 5.01 / 5.99 / 6.98.

At a 40% win rate, **a run of seven losses inside a hundred trades is expected, not evidence of
anything** — and eight is closer to the expectation than seven. Knowing that number in advance is what stops a working method being abandoned in the
middle of an ordinary streak.

## 3.5 Risk of ruin — simulate it, do not look for a formula

The closed forms all assume a fixed payoff. Real R-multiples are a distribution, not a constant.

The honest method: **resample his own recorded R-outcomes a few thousand times** and report the share
of paths that hit a chosen drawdown. That needs his real R-distribution, which needs formula 9, which
needs costs — so it sits at the end of the chain, and it is the right thing to build last.

## 3.6 The R-distribution itself, not the average

Average R hides everything that matters. Most positive-expectancy systems are carried by a small
number of large winners; an average cannot show that, and cannot show whether last month's profit was
method or one lucky trade.

## 3.7 Sample size — the caveat that must sit next to every statistic above

This is the most important item in Part 3, and it points the other way from all the others.

With **27 trades**, a measured win rate of 40% has a 95% interval of roughly **22% to 61%**. That is
not a number to size positions from. Expectancy starts to mean something around 30–50 trades and
starts to be trustworthy around 100.

**Any statistic the app shows must carry its n.** A dashboard that reports "expectancy +0.31R" from
27 trades, with no sample size beside it, is worse than showing nothing — it converts noise into
false confidence, which is exactly the failure this app was built to prevent.

## 3.8 Kelly — for context only, not as a target

`f* = p − (1−p)/R`. At p=0.40 and R=2 that is **10% of equity per trade**; at p=0.35, R=3 it is
13.3%.

Those numbers are not a recommendation — they assume p is known exactly, and a full-Kelly path
routinely draws down 50% or more. Their only use here is to show that 1% is a long way from the
aggressive end, deliberately.

---

# Part 4 — where each belongs

## 4.1 On the `#plan` form, live — no history needed

| | |
|---|---|
| **Break-even win rate** | *"This plan needs 40% to break even."* From the R:R already on screen |
| **Total open risk** | *"With your two open plans, this takes you to 2.8%."* A query over the open-plans strip |
| **Streak cost** | on the risk field: *"Eight losses at this size costs 7.7%, needing 8.4% to recover."* |

The first of these is the highest-value single addition in the whole document, because it converts
an abstract ratio into a question he can answer: *do I win four times in ten?*

## 4.2 On the `#result` card

| | |
|---|---|
| **Costs, stored separately** | commission and swap — their own columns, from MetaTrader |
| **Net R** | the realised R after costs, against the linked plan's initial risk |

Net R is the bridge between the journal and every statistic. It needs the initial risk, which is on
the `#trade`, so it needs **a result→trade link, which does not exist**. The 11c link runs plan→trade.
A `#result` links to nothing: `settles` is a declaration, not a link. That pairing is the remaining
customer of the `cards` rebuild (`PHASE5_BEFORE_MT5_SPEC.md` §8, gated on the cost columns).

*(Corrected 2026-09-17: this said the 11c plan→trade link is what makes Net R computable.)*

## 4.3 On the day and month view

| | |
|---|---|
| **Daily loss limit** | live against today's `#result` cards, with the warning before the next trade |
| **Monthly drawdown from peak** | not from the start of the month — from the highest equity reached |

## 4.4 In the statistics phase, all of it carrying n

Expectancy in R · the R-distribution · win rate with its confidence interval · average cost in R ·
actual longest losing streak against the expected one · **plan versus trade adherence**, which the
data has been recording deliberately since 11c and which nothing else in this document can give him.

## 4.5 The one sentence that would make it an assistant rather than a journal

On a plan, beside the R:R:

> **"This plan needs 40% to break even. Your last 50 trades: 38%."**

Every piece of that sentence is already being recorded. It requires no new input from him, it appears
at the moment the decision is being made, and it answers the only question that matters — *is this
trade, at this ratio, one I have historically been able to win often enough?*

It is also the sentence that most needs §3.7's caveat attached to it.

---

# Part 5 — the order, and what gates what

```
costs stored separately  →  Net R  →  the R-distribution  →  expectancy, risk of ruin
        ↑                                    ↑
   MetaTrader phase                  statistics phase
```

**Needs nothing new** — could be built any time: break-even win rate on the plan (4.1), total open
risk (§3.2, placed in §4.1), daily loss limit (4.3), the streak table (3.4).
*(The first three were built on day 14, D-203–D-205. The streak read-out is gated on the statistics
phase — `PHASE5_BEFORE_MT5_SPEC.md` §11.)*

**Needs the MetaTrader phase**: costs, and therefore Net R.

**Needs the statistics phase**: everything in 4.4.

**Nothing here changes the triggers.** `SPEC.md` §2 keeps statistics behind evidence from real use,
and this document does not release it — it says what to build when it is released, and which three
items do not need to wait.

And the first of those three — the break-even win rate on a plan — is small enough that it should
not be a phase at all.
