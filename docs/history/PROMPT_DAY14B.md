# Day 14b — copy a plan into MetaTrader

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Day 14 is committed: break-even win rate, total open risk, the
daily loss limit, and the `db:reset` guard.

**This is a short session — about 1.5 hours. Do not fill it.** It exists because of the first UX
finding from real use: the owner wrote a plan in the app, then had to retype every number into
MetaTrader by hand.

> *باید بتونم در کارت `#plan` اعداد … رو با یک کلیک روی یک آیکون هر کدوم، کپی کنم تا کارم برای باز
> کردن معامله در متاتریدر ساده‌تر شه*

---

## Read

1. `client/features/cards/risk/PositionSummary.tsx` — where the figures are rendered today
2. `shared/card-kinds/position.ts` — `POSITION_COLUMNS`, and what each one actually stores
3. `shared/price.ts` — the un-scaling, and whatever already turns a scaled price into a string
4. `ADDENDUM_display_vs_record.md` — the class this feature sits inside
5. `PHASE2_CARD_INTERACTION_SPEC.md` — the click surface, and what is excluded from it
6. `CLAUDE.md`, `ARCHITECTURE.md`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

---

## 1. What gets copied, and why it is four things

MetaTrader's order ticket asks for **Volume, Price, Stop Loss, Take Profit**. So those are the four:

| icon beside | copies | from |
|---|---|---|
| volume | `1.50` | `volume_lots_hundredths` |
| entry | `3358.42` | `entry_price_scaled` |
| stop | `3352.10` | `stop_price_scaled` |
| target | `3371.30` | `target_price_scaled` |

**Not the risk figure**, even though he named it — MetaTrader has no box for it. It is the input the
volume was computed *from*, and pasting it into an order ticket is meaningless. Say this back to him
in the report in one line: if he wants the risk amount copyable for some other reason, it is a
second, separate request and it is cheap.

**`#plan` only.** `PositionSummary` is shared with `#trade`, so put it behind an explicit prop rather
than letting it appear on both. A trade already happened; there is nothing to paste anywhere.

## 2. The trap, and it is a bad one

**Copy neither the rendered string nor the raw column.** Both are wrong, in opposite directions:

```
the rendered string    "3,358.42"  ← separators; and in Farsi, whatever the locale did to it
the raw column          335842     ← scaled by the instrument's digits
                        150        ← volume, in hundredths
the correct value      "3358.42"   /  "1.50"
```

`335842` is a number MetaTrader will accept without complaint, in an order that is nothing like the
one he planned. **This is the display-versus-record class in its most expensive form yet** — the
fifth instance — because here the wrong value does not merely display wrong, it gets executed.

So: **one function produces every copied string**, un-scaling through the existing price helpers, and
the copy button calls nothing else.

```
clipboardValueOf(field, card, instrument) -> string
```

- Latin digits, both languages — the §2 rule, and MetaTrader would not take anything else anyway.
- **No thousands separators.** No currency symbol, no unit, no label. The clipboard holds a number
  and nothing else.
- The instrument's digit count, from the same place the display gets it.
- An empty field has no icon at all. Never an icon that copies `null`, `0`, or an empty string.

### The test that closes it

> **Every copied string, parsed back as a number, equals the record value the field came from** —
> across instruments with different digit counts, and identically in both languages.

Write that before the buttons. Then prove it the §7 way: make `clipboardValueOf` return the raw
column, watch it go red for that reason, revert.

## 3. The click surface

The card is click-to-open, and `PHASE2_CARD_INTERACTION_SPEC.md` already settled what is and is not
part of that surface. **A copy icon that also opens the card is a bug he will hit on the first
trade.** Stop the event, assert it: clicking copy copies and the card does not open.

Keyboard-reachable, with a real label — `aria-label` naming the field, not "copy".

## 4. Feedback, and the failure nobody plans for

A copy with no acknowledgement is a copy he does twice. A brief state change on the icon, ~1.2s, no
layout shift, honouring `prefers-reduced-motion` with the tokens 13b landed.

**And handle the rejection.** `navigator.clipboard.writeText` returns a promise that can reject, and a
silent failure here means he pastes whatever was in the clipboard before — the previous field's
number, into the wrong box. If it rejects, say so visibly.

On availability: `http://127.0.0.1:8787` is a secure context, so the API is there — confirm it rather
than assume, and note in the decision that a non-loopback URL would not be, since the data root is now
configurable and someone will eventually open this from another machine.

---

## What today is NOT

- **No "copy all".** Four fields, four boxes in the ticket, four clicks. A combined string would need
  a format, and MetaTrader has no paste target for one.
- **No risk-amount icon.** §1 says why. If he asks for it after reading the report, it is its own item.
- **No changes to what `PositionSummary` displays.** Only what sits beside it.
- **Nothing on `#trade`.**
- **No order placement path, ever.** This copies a number to the clipboard. The app does not talk to
  MetaTrader, and MT5 integration when it comes is read-only forever.

## The sequence

1. Read. Start with `position.ts` and `price.ts` — the scaling is the whole problem.
2. Plan in plan mode. **About 1.5 hours. If the plan is over 2.5, something has been added.**
3. Build: `clipboardValueOf` and its test → the icons → the click-surface assertion → the feedback.
4. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, no existing test file
   modified.
5. Append decisions. Commit.
6. Hand him a browser list: copy each of the four on a real plan, paste into a text editor, and check
   the four strings against the card **and against what he would have typed** — on a two-digit
   instrument and on a five-digit one.

## Done means

He writes the plan, clicks four icons, and opens the trade in MetaTrader without retyping a digit —
and the number on his clipboard is the number in the row, proved by a test rather than by looking.

---

## On premises

Verified, by reading the files on 2026-09-16: `shared/card-kinds/position.ts` in full — the four
columns are `volume_lots_hundredths`, `entry_price_scaled`, `stop_price_scaled`,
`target_price_scaled`, all nullable — and `client/features/cards/kinds/plan/View.tsx`, which renders
`PositionSummary` above the prose.

Not verified: what `PositionSummary` displays and how it formats, what `shared/price.ts` already
exposes for un-scaling, and whether an icon-only button pattern exists in `client/design/` already.
**Read before adding a seventh design component.**

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
