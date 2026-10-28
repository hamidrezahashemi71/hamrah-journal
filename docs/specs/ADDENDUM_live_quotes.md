# Addendum to `PHASE2_MT5_FILL_SPEC.md` — live quotes

**Raised:** 2026-09-16. *"Can we have the live price in the MetaTrader phase, or is it expensive?"*

**Answer: the data is free, the mechanism is small, and the cost is entirely in which of three things
it is used for.** One of them is worth building, one is a side effect, and one should be argued
against before it is built.

---

## 1. The money cost is zero

A quote comes from the same terminal connection the fill phase already opens. `symbol_info_tick`
returns the current bid and ask; there is no feed subscription, no data vendor, no API key. He is
already paying for this feed — it is his broker's, and it is already on his screen.

**Nothing here weakens the standing rule.** A quote is a read. `order_send`, `order_check`, order
submission and position modification remain forbidden forever, and the guard test that proves it is
unchanged.

## 2. Three different features hide behind one question

| | what it is | verdict |
|---|---|---|
| **A. Show the current price** | a number in the toolbar | a side effect of B and C; not worth building on its own — MT5 is open beside the app |
| **B. Live unrealised P/L on open plans and trades** | *"your two open plans are at +0.8R and −0.3R"* | **argue about this one before building it.** §4 |
| **C. Fill a price field from the live quote** | writing a `#plan`, one click puts the current price in the entry box | **this is the one.** §3 |

## 3. C is the one worth building

It is the same problem 14b solved from the other side. 14b stopped him retyping the app's numbers into
MetaTrader; this stops him retyping MetaTrader's number into the app. Both are the friction of two
windows that do not talk.

It is also the safest shape, because **the quote never becomes a journal value.** It lands in a form
field as a starting point, he can change it, and what is stored is what he chose — a recorded human
decision, like every other field on the form.

### The rule this establishes, and it should go in the decision log

> **A live quote may be an input to a form. It is never a stored fact, and never an input to a derived
> journal value.**

The reason is the journal's core property: opening a day next year must show the same thing it showed
that evening. A derived figure that depends on "the price right now" is not reproducible, so it is not
a journal figure at all. The price at the moment he wrote a plan *is* a fact about that moment and can
be recorded — as a field on the card, with the rest — but "the current price" is not a fact about
anything the journal holds.

## 4. B is where the cost actually is, and it is not a build cost

Live unrealised P/L is the feature that makes the app something he watches while a position is open.
That is a behavioural change, not a technical one, and it runs against what he is trying to build:
Tom Hougaard's whole argument is for **less** attention on an open position, not a better-instrumented
version of staring at it.

It also creates a screen that updates on its own, which is the one thing in this app that would pull
his eyes during the trade rather than before or after it.

**If it is built, it should be behind a switch that is off by default, and the case for it should be
written down first.** Not refused — but not slipped in as "well, we have the quotes anyway", which is
how it will otherwise arrive.

## 5. Two real costs, both worth naming now

### The terminal must be running

The fill phase can read history whenever the terminal happens to be open. **A quote cannot** — it is
live or it is nothing. So the app gains a state it does not have today: a feature that is simply
unavailable, with no error and nothing wrong.

Handle it as absence, the way the app already handles a missing target or an unset direction: show
nothing, say why in a word, and never substitute.

### A stale quote shown as live — the expensive one

> **If the connection drops and the last price stays on screen, he sizes a position off a number that
> is no longer true.**

This is the display-versus-record class again, and it is the most expensive instance yet — worse than
the copy buttons, because there the wrong number was at least *a* number from the row. Here there is
no row; there is only a number that was true a while ago and looks exactly like one that is true now.

So, before any quote is displayed:

- **Every quote carries the instant it was read**, and the UI shows the age, not just the price.
- **Past a short staleness threshold the price disappears** rather than greys out. Gone is
  unambiguous; dim is a judgement call made at a glance while placing a trade.
- **Assert it.** A test where the connection stops and the displayed price must vanish. Prove it the
  §7 way.

## 6. Cost, honestly

Once the connector from `PHASE2_MT5_FILL_SPEC.md` exists, C is a small addition — one more read on a
connection that is already open, a way to get it to the client, and a button on the price fields. The
staleness handling in §5 is a meaningful part of that, and it is not optional.

**Do not build any of it before the fill phase works.** A quote reader is easy to write and easy to
write twice; it belongs inside the connector the fill phase builds, not beside it.

---

**Status: not scheduled.** Folded into the MetaTrader phase when that phase starts, with C in scope, A
as its by-product, and B requiring the written case in §4 first.

**2026-10-13 (PLAN-1, D-532): the first quote the journal reads — and none of A, B or C.** The scratch calculator
shows the terminal's Bid and Ask beside the entry he typed, and how far that entry is from the side that fills it.
It is a figure beside a box, under this document's own two rules: §3 — it is never stored and never an input to a
derived value — and §5 — it carries its age, measured from the quote's own time, and past ten seconds it is gone,
with the test that proves the price vanishes when the reads stop. It is read from `symbol_info`, which the
connector already called; `symbol_info_tick`, which §1 names, is still refused by the read-only guard.
C — one click putting the quote into the entry box — is still not built, and B still needs its written case.

**2026-10-13 (REVIEW-1 session 1, D-537): C is built, in the scratch calculator only.** By the owner's instruction
the calculator's empty entry box is filled once from the quote — Ask for a buy, Bid for a sell — and two small
buttons, «Bid» and «Ask», put the current quote in on his press. This is §3's first sentence and no more: the quote
is an input to a form. It becomes text in a box he sees and can change, marked «از متاتریدر» until he does; nothing he
typed is ever replaced; and the quote itself is still stored nowhere and feeds no figure the journal derives on its
own. §5 holds unchanged — only a quote at most ten seconds old is used, and with none the box is simply empty.
Not built: a fill on a card's own form, a price in the toolbar (A), live P/L (B).

**2026-10-18 (FIELD-1B, D-578…D-581): B is built, behind its switch, in one place.** His field notes (2026-10-16/17)
are the written case §4 asked for: during a trade he moves the stop and adds to winners, and each move asks where
break-even is with both commissions paid, what the stop now locks, and what the next leg may risk — figures he was
working out by hand beside MetaTrader. So an open `#trade` card linked to a position has a «قیمت لحظه‌ای» button: off on
every load, per card, remembered nowhere — §4's switch, pressed by him each time. Pressed, it shows Bid/Ask with its age,
the floating P/L in money and R, the distance to break-even, what the current stop locks, and the next add. **§3 holds:**
none of it is stored or feeds any figure the journal derives; the card's R stays on the stop when set. **§5 is amended for
this block only** (owner's ruling): a quote is fresh until two of his intervals (30 s … 5 min) pass with no fresh read,
its age always on screen; past that the lines dim, say «قدیمی», and keep their last values — the calculator keeps its
ten seconds. The position (current stop, open volume, swap) comes from the connector's `/live`, already on its
allow-list; the quote from the same route as before. Still not built: A (a price in the toolbar).
