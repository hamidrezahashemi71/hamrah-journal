# Day 11c″ — the button, the open-plans list, the calculator, and one visible lie

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 11c′ is committed as `0a3fa09` and `c96ebfa`. The trade↔plan
link is written, enforced at the single write point, restorable, and indexed. 771 unit · 250
integration · 25 e2e.

**Nothing in the UI uses it yet.** `#plan` is still a card that does nothing. That is today, and it
is a shorter session than the last three.

---

## Step 0 — before any code, in this order

**1. Take a backup.** The feature works; use it. It takes one click and this session changes the
schema on the real journal.

**2. Apply migration 0004 to the real journal and verify it.** 11c′ did not run it — the next
`pnpm dev` applies it on startup. The counts recorded before it were:

```
1 account · 4 cards · 4 image rows · 8 media files · migrations 0001–0003
```

After startup, every one of those must be unchanged and `schema_migrations` must hold `0004`. 0004
is an index, so there is no rebuild and no cascade risk — but "no risk" has been wrong once already
in this project, and checking costs a minute.

---

## Read

1. `CLAUDE.md`, `ARCHITECTURE.md` (through D-113, both standing banners, §7, §8)
2. `PHASE2_PLAN_CARD_SPEC.md` **Part 2 §9** — the button and the derived list. **Part 4 §20** — the
   scratch calculator.
3. `SPEC.md` §8, §9
4. `GET /api/accounts/:id/open-plans` and the link enforcement written in 11c′ — today consumes
   them, it does not change them.

Then `react-best-practices`, `composition-patterns`, and `ui-ux-pro-max`.

---

## 1. The symbol bug is not cosmetic — it is D-101's twin

> *"A new plan or trade shows XAUUSD in the Symbol box, but if no position field is touched it saves
> no symbol and reopens as '—'."*

D-101 was **a value he chose being discarded.** This is **a value he never chose being displayed.**
Same root: the form's display state and the record's state were never made to agree, and the screen
is the one that lies.

It is worse than it looks, because of the reviewer's own finding about scaled prices: `439412` is
4394.12 at one scale and 4.39412 at another. **A row with prices and no symbol has integers with no
meaning.** The symbol is not a label on the position; it is what makes the numbers numbers.

The rule, which matches everything already built:

- **Any position field set → the symbol is required**, and defaults to the single instrument.
- **No position field set → no symbol**, consistent with "a words-only plan writes no phantom
  position."
- The Symbol box must never display a value the save would not write. If it shows XAUUSD, saving
  stores XAUUSD.

Test both directions, and do the round-trip spec's trick on it: break it deliberately first and
confirm the test goes red.

## 2. "Record the trade"

The button **creates a linked `#trade`**. The plan is not modified, not consumed, not deleted.
`from_plan_card_id` is set on the new trade; 11c′ already refuses a link to a non-plan or to another
account's plan, and already refuses to let either the link or a card's kind change afterwards.

Today's work is the button, where it lives on the plan card, and what the new trade is pre-filled
with. Pre-fill it with the plan's numbers as a **starting point he then corrects to what actually
filled** — that is the whole point: the trade records reality, the plan keeps the intention.

## 3. The open-plans list

`GET /api/accounts/:id/open-plans` exists, is indexed, and has a test asserting the query uses the
index. Today is the UI. A plan leaves the list the moment a trade links to it — nothing to mark, no
status, no refresh problem, because it is a query.

Decide where it lives and say why in the decision log. He asked for this so the app can sit open
beside TradingView and MetaTrader and answer *"what do I currently have working?"* at a glance — so
it should be visible without navigating to a day.

## 4. The scratch calculator

Part 4 §20. **The same component, a second parent — not a `mode` prop.** Nothing is saved. If the
component cannot serve both parents without a flag, the seam is wrong; fix the seam rather than
adding the flag.

---

## A practice worth making a rule

You proved the round-trip spec by putting D-101's bug back into the form on purpose, watching it
fail, and reverting. That is the right move, and it caught something no green run could have told
you: **a guard test that has never failed is not known to work.**

Make it standing policy in `ARCHITECTURE.md` §7: every new guard test is proven by reintroducing the
defect it guards against, and the report says whether it went red. It costs two minutes and it is
the difference between a test and a comment.

Your note on the spec's limit — that it would not have caught D-097, because an over-precise price is
now refused at save rather than dropped — is the other half of the same honesty. Keep reporting that.

---

## What today is NOT

- **No warnings.** Risk-over-threshold and R:R-under-threshold are 11e.
- **No card interaction.** The image lightbox and click-to-open are **11d**, specified in
  `PHASE2_CARD_INTERACTION_SPEC.md`. Do not start them — they are one interaction model and must be
  built together.
- **No plan-versus-trade comparison.** After today the data exists to answer *"did I do what I
  said?"*. Reading it back is a later phase with its own trigger. `SPEC.md` §2.
- **No MetaTrader.**

---

## The sequence

1. Read. Backup, then 0004, then verify the five counts.
2. Plan in plan mode, hours per item. This should be the shortest session since day 7 — if the plan
   says otherwise, something has been misunderstood, so check before building.
3. Run **`scope-warden`**. Binding. If it comes in well under a day, say so rather than filling it.
4. Show the plan and wait.
5. Build: symbol → button → open-plans list → calculator.
6. `pnpm verify` and `pnpm test:smoke` green.
7. Append decisions and the §7 rule to `ARCHITECTURE.md`. Commit.
8. **Hand the browser pass to the owner** with a short list of exactly what to click — you cannot
   drive a browser interactively, and every session so far has had its worst defect found that way.
   Make his five minutes count.

## Done means

He writes a `#plan` before the open, sees it in the open-plans list, presses one button when he takes
the trade, corrects the new `#trade` to what actually filled — and **the plan still says what he
intended.** The Symbol box tells the truth. The calculator answers a quick "what size?" without
saving anything.

---

## On premises

Verified before writing this: your 11c′ report. Not verified: where the open-plans endpoint is
mounted, and the current shape of the plan card's footer. If anything here does not match the repo,
the repo is right — say so rather than working around it.

Start by reading.
