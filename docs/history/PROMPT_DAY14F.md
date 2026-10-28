# Day 14f — what the rules say when they say nothing

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.
> **Order: after `PROMPT_DAY14D.md`.** §1 is the half that protects the account; §3 is the half he
> asked for by name.

---

You are continuing **HAMRAH-JOURNAL**. 14a–14e and 14d are committed.

About 4 hours.

> *میخوام اگر هشدارها موقع ساخت پلن یا trade، مثبت هستند و در جهت قوانین مدیریت سرمایه ما هستند: با
> رنگ سبز به نمایش در بیان و در صورت حالت برعکس، منفی باشند*

**The request is right about a real gap, and the gap is bigger than the colour.**

---

## Read

1. **`client/features/cards/risk/PositionNotes.tsx`** — in full, including its header. It already
   states two rules this session must not break.
2. **`shared/position-checks.ts`** and `position-checks.test.ts` — where the gap actually is.
3. `client/design/tokens.css`, **`tokens.test.ts` — read the test first**, it is the specification.
4. `client/design/palette-use.test.ts`
5. `PROMPT_DAY11E.md` B1 and B2 — advice on a plan, a mark on a trade
6. `CLAUDE.md`, `ARCHITECTURE.md` — **D-031 and D-140 especially**

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

---

## 1. The gap: `null` currently means three different things

`checksOf` returns `checks.rrBelowMin` and `checks.riskOverMax`, and each is `null` when the rule is
not broken. But `null` is returned for **three states that are not the same**:

| what is true | what he sees today |
|---|---|
| the figure was checked and is **within** his rule | nothing |
| **no threshold is set** on the account, so nothing was checked | nothing |
| the figure **could not be computed** — no target, so no R:R | nothing |

**A plan with no target and a plan that meets his R:R floor look identical.** So does a plan measured
against a ceiling he never set. During the week his account is actually exposed, "the app said
nothing" reads as "fine" in all three cases, and in two of them the app said nothing because it knew
nothing.

> **This is the half that matters. `positionChecks` must return which of the three it is, and the
> read-out must show a "not checked" state that no one could mistake for a pass.**

Three states, named, in the shared module with its own test. Not a boolean, not `null` doing double
duty — the same argument D-120 made about an unset Direction and D-125 about `null` being a real
value.

**Prove it the §7 way:** collapse "not checked" back into "within", watch the new test go red for that
reason, revert.

## 2. What the existing file already rules, and neither may be broken

`PositionNotes.tsx` says both in its own header. Read them there, not here:

> **D-031 — profit and loss keep the saturated colours.** Neither the advice tone nor the mark tone
> uses one.

> **The words carry the meaning, never the colour** (WCAG 1.4.1).

### Why D-031 decides §3's colour

**Green already means profit in this app.** Spend it on rule-compliance and it means two things at
once — and the specific confusion is the one a trading journal cannot afford: *a well-sized plan that
went on to lose, and a trade that made money, wearing the same green.* One is about process, the other
about outcome, and keeping those apart is most of what this journal is for.

So:

> **Compliance gets its own pair of tones, quieter than profit and loss, and never the same values.**
> The saturated pair stays reserved for money.

Write that into the decision log as the extension of D-031 that it is.

## 3. The pass tone — what he asked for, done within §2

- **Within the rule**: a quiet positive tone plus a word or the figure against its limit — *"1.00% of
  your 1.00% ceiling"*, *"2.00, at your 2.00 floor"*. Colour is the fast read; the words are what a
  colourblind eye and a screen reader get, and they are not optional.
- **Over the rule**: the advice and mark that already exist, unchanged in behaviour.
- **Not checked** (§1): visibly a third thing. Not a tone at all — a plain, unstyled line saying what
  is missing: no ceiling set, or no target so no R:R.

**The plan/trade split from 11e extends unchanged.** On a `#plan` a pass is reassurance before the
fact; on a `#trade` it is a record of what he did. Same computation, two tones — and by the same seam
the file already uses: **which component the parent renders, never a flag passed into a shared one.**

**Nothing here blocks a save.** B1 stands. These render inside the read-out and are read by nothing
that builds a payload.

## 4. The palette, in the right order

`tokens.test.ts` carries day 10's contrast work across both themes.

**Extend the test first, watch it fail for the missing values, then write them.** Writing the tones
and adjusting the test to suit is how a contrast guarantee quietly becomes a comment — 13b's rule,
and it applies to every new token from now on.

`palette-use.test.ts` too: the new tones are tokens, used through tokens, in both themes.

## 5. Farsi

Eight or so strings — the pass wording for both tones, §1's two "not checked" sentences, and §6's
tally. `FARSI_COPY_REVIEW.md`'s vocabulary and R1, Latin digits. **Show the list and stop for
approval.**

---

## 6. The day's tally — about 1.5 hours, and it needs nothing from MetaTrader

From the owner's observed flow, step 7: *"after the close, a `#result` for each `#trade`. At the end
of the day, if there are more trades, show the user an error."*

The count is trivial — `#trade` cards on the day against `#result` cards on the day. Both already
exist; `countCardsByDayInMonth` is already there; **no schema change, no link, no terminal.**

### It is a tally, not an error — and this is the whole design

A trade opened today and closed tomorrow legitimately has no result today. **The app cannot tell that
apart from a forgotten result**, and an alarm that is wrong on every overnight position is an alarm he
learns to ignore — and it will be ignored on the day it is right.

So it states the fact and stops:

> **۲ معامله · ۱ نتیجه** — shown on the day only when the two differ, in the neutral "not checked"
> register §1 establishes. No colour, no warning tone, no exclamation.

He reads it and knows instantly which case it is, because he was there. The app does not pretend to.

- **On today**: it is information — the day is not over.
- **On a past day**: the same line, same register. Still not a fault: a position can span days, and
  `ARCHITECTURE.md`'s ⚠ banner means a result can be filed under the day the trade belongs to.
- **Equal counts, or zero trades**: nothing at all. A day that is fine says nothing, which is exactly
  what §1 makes safe to do again.

### Where it becomes a real error

`PHASE2_MT5_FILL_SPEC.md` Amendment 2 §13.3: once the terminal can say a position is closed, this
tally becomes a finding — *"this trade is closed in MetaTrader and has no result"* — and only then is
it an error, because only then does the app know one. **Do not anticipate that here.** Leave a line in
the decision saying where it goes.

### Derived, never stored

Two counts off the day's cards. D-003. No column, no flag, nothing in a backup.

---

## 7. The `#result` form must say which number it wants — 20 minutes

**A real incident, 2026-09-16.** He entered the figure from MetaTrader's History tab `Profit` column
and the journal came out **0.93 above** the terminal on a single 0.04-lot trade. Nothing was broken:
**`Profit` in that table is gross, and `Commission`, `Fee` and `Swap` are separate columns.** The
balance moves by all four; he typed one.

A form that asks for "profit" and silently means "profit net of costs" is the display-versus-record
class with a number in it — and this one is worse than most, because the wrong value does not look
wrong, it looks like the number the broker printed.

**Fix it where it is cheap: in the field's hint, once.**

> the net figure — in MetaTrader, `Profit + Commission + Fee + Swap` from the same History row

Both languages, Latin digits, and in the hint rather than repeated on every render — the same ruling
as 14a §1's *"before costs"*.

**Nothing else.** No cost columns, no Net R, no arithmetic on his behalf. Those are
`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.3, they need the four figures stored separately, and the
MetaTrader phase fills them from the deal. Today the app cannot compute what it is not given; it can
at least ask for the right thing.

Record it as the fifth instance of the class, and note in the decision where the real fix lives.

---

## What today is NOT

- **No new rules.** The thresholds are the three on `accounts`. No new check, no new column.
- **No blocking.** B1 is unchanged and is not negotiable.
- **No saturated green or red.** §2.
- **No colour on anything outcome-related.** Profit and loss are untouched.
- **No statistics.** Still behind `SPEC.md` §2's trigger. §6 is two counts of today, not a figure
  across history — keep it that way.
- **No trade→result link.** §6 needs none, and the `cards` rebuild stays deferred.
- **Nothing from MetaTrader.** §6's real-error version is Amendment 2 §13.3's, not this session's.

## Scope and the cut order

1. **Never cut: §1.** It is the account-protecting half — an unset threshold that looks like
   compliance is a hole during exactly the week this matters.
2. **Never cut: §4's ordering.** Test before palette.
3. **Never cut: §6.** It is 1.5 hours, it needs nothing that does not already exist, and it is the
   only thing standing between a forgotten `#result` and a wrong balance for the rest of the month.
4. **First cut: §3's pass tone.** If the session runs long, §1's three states and §6's tally shipped
   with plain words and no new colour is a complete, correct, smaller version. The colour can follow.

## The sequence

1. Read `PositionNotes.tsx` and `position-checks.ts` first, then `tokens.test.ts`.
2. Plan in plan mode. **About 5.5 hours. If the plan is over 7, something has been added.**
3. Run **`scope-warden`** with the cut order above. Binding.
4. Show the plan and wait.
5. Build: §1's three states and their test → §6's tally → §4's token extension → §3's tones. Stop at
   the Farsi list.
6. `pnpm verify` and `pnpm test:smoke` green, **both directions and both themes**, no existing test
   file modified.
7. Append decisions. Commit.
8. Hand him a browser list: a plan within both rules, a plan over each of them, **a plan on an account
   with a threshold cleared**, and **a plan with no target** — four different appearances, in both
   languages and both themes. **For §6:** a day with two trades and one result, a day with two of
   each, and a day with no trades — the middle one and the last one must say nothing.

## Done means

When the app says nothing, it is because there is nothing to say — and when it has nothing to check,
it says so instead of looking like approval. A plan inside his own rules reads as inside them at a
glance, without borrowing the colour that means money. And at the end of a day he can see, in one
line, whether every trade he took has a result against it.

---

## On premises

Verified, by reading the files on 2026-09-16: `PositionNotes.tsx` in full — `checksOf`, the four
components `RrAdvice` / `RiskAdvice` / `RrMark` / `RiskMark`, each returning `null` when its check is
`null`, the `Note` component's two variants, and the header's statements of D-140, B1, B2, D-031 and
WCAG 1.4.1. Also verified: `shared/position-checks.ts` and `position-checks.test.ts` exist, as do
`tokens.test.ts` and `palette-use.test.ts`.

Not verified: **what `positionChecks` actually returns for each of §1's three cases** — read it before
planning, because §1 is written from the call site, not from the function. If it already distinguishes
them and only the read-out collapses them, say so: the session gets shorter and §1 moves to the
component.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
