# Day 11d — make the form tell the truth, then make the cards openable

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 11c″ is committed as `8bbcbe2`. 790 unit · 250 integration ·
29 e2e.

**The owner ran the browser pass.** Six checks passed, including the one that matters most: after
"Record the trade", the plan still said exactly what he intended while the trade said what actually
filled. Five findings came out of it, and four of them are the same defect wearing four coats.

---

## Read

1. `CLAUDE.md`, `ARCHITECTURE.md` (through D-120, both standing banners, §7, §8)
2. **`ADDENDUM_display_vs_record.md`** — written after 11c″. It holds the test you are building
   first, and D-120's decision. **It is the main input to this session.**
3. `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9–§11, Part 4 §20
4. **`PHASE2_CARD_INTERACTION_SPEC.md`** — the lightbox and click-to-open, in full. Short.
5. `SPEC.md` §2, §8, §9

Then `react-best-practices`, `composition-patterns`, `ui-ux-pro-max`, and `design:accessibility-review`
before the interaction work — it touches the keyboard paths day 10 repaired.

---

# Part A — the form tells the truth

## A1. The display-vs-record test. Build it first.

`ADDENDUM_display_vs_record.md` §2. The round-trip spec asserts *what I typed comes back*; it cannot
see any of the four defects below, because in each the field was never typed.

> **After a save, every field the form displayed equals the field the row holds — including the
> fields the human never touched.**

Read the rendered form's complete state at save time, read the persisted row back, compare the whole
set. Shown but not stored fails; stored but not shown fails.

Prove it the §7 way before fixing anything: put the Symbol bug back, watch it go red, revert. Then
run it against the current build and **report what it finds** — it should find D-120 on its own, and
it may find more.

## A2. D-120 — decided, no design work needed

Addendum §3. The rule settled when Symbol was fixed in 11c″; this is that rule applied to Direction
and Risk %, so three fields behave by one rule instead of three.

| state | shows | saves |
|---|---|---|
| **no position field set** | nothing — no direction selected, Risk % blank, Symbol "—" | nothing |
| **any position field set** | `XAUUSD`, `LONG`, `1.00%` appear | exactly what is shown |

An unset toggle looks unusual for about a second, and that is the point. A toggle sitting on `Long`
for a plan with no position is the app asserting something the trader never said, in the one document
whose whole purpose is recording what he did say.

## A3. Open plans must mean *open position* — the browser found this

The words-only plan `تست ۱ — بدون پوزیشن` appears in the OPEN PLANS strip with a **"Record the
trade"** button. It has no position. Two costs:

- it clutters the one strip whose job is answering *"what do I have working right now?"*
- the button creates an empty `#trade`

**An open plan is a `#plan` that has a position and no `#trade` linking to it.** No position → not in
the strip, no button. Still derived at query time, still no status column — this narrows the
predicate, it does not add state.

Decide what "has a position" means in exactly one place and reuse it. A2 needs the same predicate to
choose between its two rows, and A3 needs it for the query. If they are written twice they will
drift, which is D-003's argument in miniature.

## A4. The calculator's two boxes disagree

At account 19,900 with a 10.00 stop, the dialog shows:

```
RISK %  1.00      RISK AMOUNT  190.00      VOLUME  0.19
        └ intended              └ realised          └ realised
RISK 190.00 USD · 0.95%   R:R 2.00   SIZE 0.19 lot
```

`190 ÷ 19,900 = 0.95%`, not `1.00%`. Two editable boxes, identical styling, contradicting each other.

**The rule: the input boxes hold what he asked for; the summary strip is the only place reality is
reported.** So Risk Amount reads `199.00` and the strip reads `190.00 USD · 0.95% · 0.19 lot`.

An editable field that silently rewrites itself to a number he did not type is precisely the pattern
this project keeps getting wrong. Apply the same rule to the card forms if they share it.

## A5. Two small ones from the same pass

- **`ACCOUNT SIZE` is in the wrong group.** It sits under POSITION beside Symbol and Direction, but
  it is not a property of the position — it is the denominator that gives `1.00%` its meaning. Move
  it into RISK AND SIZE, beside Risk %.
- **The hint lies.** "Two decimals, e.g. 125.50" sits under a field that accepted `20000`. Either
  the hint matches the behaviour or the behaviour matches the hint. Use `design:ux-copy`.

---

# Part B — the lightbox and click-to-open

`PHASE2_CARD_INTERACTION_SPEC.md`, in full. Two rules that meet in one place, which is why they are
one piece of work and not two.

The three things most likely to go wrong, all in the spec:

1. **Do not make the card a `<button>`.** A card contains buttons and images; a button may not.
   One real control (the title) carries the keyboard path; the card surface delegates to it.
2. **A click that ends a text selection opens nothing.** The case that always gets skipped and is
   the most irritating in daily use.
3. **The lightbox loads `file_path`, not `thumb_path`.** Reusing the rendered element's `src` looks
   like it works and shows a 400px thumbnail scaled to 1400px — blurriest on exactly the chart
   detail he opened it to read. Assert the source in the test.

**Also in Part B, because it is the same surface:** cards with no images render an empty right-hand
column with a visible rule. At the window width he actually uses — beside TradingView, not
full-screen — that wastes about half the card. Collapse it when a card has no images.

---

## Scope

Part A is ~6 h, Part B ~4 h. **If it will not hold, Part B moves to 11e — never Part A**, and never
A1, which is what makes every other item in Part A provable.

Give `scope-warden` that seam directly.

## What today is NOT

- **No warnings.** Risk-over-threshold and R:R-under-threshold are 11e or 11f. Today the app tells
  the truth; judging comes after.
- **No margin check.** A 1.00 stop on gold computes ~0.99 lot on a 10k account — about $435k
  notional, which the account cannot open. That is real, it is **margin, not risk**, and it belongs
  with the warnings phase. Record it; do not build it.
- **No MetaTrader. No statistics across cards. No ordering repair.**

## The sequence

1. Read, especially the addendum and the interaction spec.
2. Plan in plan mode, hours per item. Check the arithmetic.
3. Run **`scope-warden`** with the A/B seam. Binding.
4. Show the plan and wait.
5. Build: A1 → report what it finds → A2, A3, A4, A5 → B.
6. Run **`data-integrity-reviewer`**. It has now failed two builds that `pnpm verify` passed, both on
   money or risk paths. It is the second of two independent checks, not a formality.
7. `pnpm verify` and `pnpm test:smoke` green.
8. Append decisions to `ARCHITECTURE.md`. Commit.
9. **Hand the owner a browser list**, as you did last time — it was worth it. That pass found A3 and
   A4, which 1,069 tests did not.

## Done means

A1 is green and has been seen red. The three fields obey one rule. The open-plans strip holds only
positions. The calculator's boxes agree with each other. And — if Part B survived — a screenshot
opens full-size in a dialog, and clicking a card opens it without stealing a text selection.

---

## On premises

Verified: the owner's screenshots of the day list, the open-plans strip, and the Position size dialog
at 20,000 and 19,900. Not verified: the current code of the open-plans query, the calculator's
recompute path, and the card's image column. If anything here does not match the repo, the repo is
right — say so rather than working around it.

Start by reading.
