# Day 9 kickoff — interaction polish, and closing the last registry leak

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Days 1–8 are done and committed. 548 tests, `pnpm verify` and
`pnpm test:smoke` green. The app can now do the thing it exists for: paste a screenshot into a card
and save it.

**Today is Day 9**, per the amended `SPEC.md` §8:

- the keyboard map, including `Ctrl+Enter`
- drafts that survive a reload
- empty and error states
- the `dir="auto"` audit
- the `web-design-guidelines` review pass over every screen
- **plus the `listResultCards` registry leak** — moved here from day 10 because it sits on the
  balance path

## Read

`CLAUDE.md`, `SPEC.md` §8 (amended twice — read the amendment notes), and `ARCHITECTURE.md`:
the whole decision log, the **⚠ banner above §6**, and the new **§8 "Who writes this document"**.

That banner was written on 2026-09-10, silently lost during day 8's rewrite of the file, and has been
restored. §8 now says this document has one writer — you. Append to it; if a whole-file rewrite is
ever unavoidable, re-read the file on disk first and diff against it. Nothing tests a document, which
is exactly why losing a paragraph costs more than losing a function.

Then load `react-best-practices`, `composition-patterns`, and — new today — **`design:ux-copy`** for
the empty and error states, and **`web-design-guidelines`** for the review pass.

## The structural item: `listResultCards`

`server/repository/cards.ts:84` reads:

```sql
SELECT … FROM cards WHERE account_id = ? AND kind = 'RESULT' …
```

`affectsBalance` already exists on `CardKindDefinition` and is documented as *"Only RESULT, today.
The balance is derived from exactly these cards."* The query should read it, not restate it.

Three parts, and the third is the one that matters most:

1. Build the predicate from the kinds where `affectsBalance` is true.
2. **Rename the function.** `listResultCards` bakes the kind into the name — the leak is in the API
   surface, not only the string. `listBalanceAffectingCards` or similar.
3. **Extend the guard.** Day 6 proved by `grep` that no card-kind literal appears in `client/`
   outside the registry — but this literal has been sitting in `server/` since day 3, which means
   the guard never covered the server. Widen it to `server/` and `shared/` (excluding the registry
   folder itself). Fixing the one instance without widening the guard leaves the next one free to
   arrive.

This also removes a line from the §3 fifth-kind recipe, and that is the point: a kind with
`affectsBalance: true` should need no query change at all.

## The same move applies to the keyboard map

`ARCHITECTURE.md` §3's recipe currently says *"Add the kind to the keyboard-shortcut map (`5`)"*.
Do not build a map that needs that line. **Derive the digit from the kind's index in
`CARD_KIND_LIST`** — `1` is the first kind, `2` the second, and a fifth kind gets `5` for free.

Then delete that step from the recipe. Day 9 should end with the fifth-kind recipe **shorter** than
it started, not longer.

## The trap in "drafts survive a reload"

This is the item most likely to produce silent data loss, and after day 8 it has a new edge.

**A draft cannot contain images.** Staged screenshots are `File`/`Blob` objects; they do not survive
`JSON.stringify`, and writing them to `localStorage` is not an option at screenshot sizes. So:

- The draft is **text and field values only**.
- The form must be **honest about it** — if a draft is restored and images were staged before the
  reload, say so where the user will see it. Restoring a draft that silently drops three screenshots
  he had already pasted is worse than not restoring at all, because he will not notice until the
  card is saved.
- A restored draft must **never overwrite newer server state**. Key it by account + day + card id
  (or "new"), clear it on successful save, and decide explicitly what happens when a draft exists for
  a card that has since changed on the server.
- `localStorage` is a convenience, **not a second source of truth**. If you find yourself reading it
  anywhere outside the form that wrote it, stop — that is the state manager `SPEC.md` §2 rules out,
  arriving through a side door.

## `dir="auto"` — audit it, and know its limit

Days 5–7 put `dir="auto"` on inputs and on the account name. Today is the sweep across everything
that renders user text, including the new image captions and alt text if any exist.

Know what it actually does: direction comes from the **first strong directional character**. A note
that begins `XAUUSD روند صعودی…` renders left-to-right, because `X` is the first strong character.
That is not a bug you can fix with a different attribute value. Decide whether to accept it, and
write down what you decided — this will come up the first week he uses the app, and a recorded
decision beats rediscovering it.

## Budget — read this before planning

Days 7 and 8 both overran, and both times for the same reason:

| Day | Planned | Actual | Where it went |
|---|---|---|---|
| 7 | 7.0 | 8.0 | reviewer SEVERE + its regression tests |
| 8 | 8.5 | 10.5 | reviewer SEVERE + an hour of test forensics |

That is **~3.5 h of the day-11 buffer already spent**, before day 9 starts. Neither overrun was
scope — both were review findings, which is what the buffer is for. But the pattern is now data:
**both plans allotted ~0.5 h to the review slot and both needed 1.5–2 h.**

So: allocate the review slot from the actuals, not from optimism. A plan that budgets 2 h for
`data-integrity-reviewer` plus fixes is not padding; it is the only estimate this project has
evidence for.

Day 9 is a full day on its own. If it will not fit, **say so in the plan** — day 11 exists and
`SPEC.md` §8 is explicit that delivery speed yields to correctness. Discovering it at hour 10 is the
failure mode, not needing day 11.

## The sequence

1. Read the three docs, the ⚠ banner and §8.
2. Plan Day 9 in plan mode, hours per item, **with a review slot sized from days 7–8 actuals**.
   Check your arithmetic.
3. Run **`scope-warden`**. Binding.
4. Show me the plan and wait for approval.
5. Build. Do the `listResultCards` fix and the guard widening **first** — it is the only correctness
   item in the day and it is small.
6. Run **`data-integrity-reviewer`** on the balance-path change, on a different model than the one
   that wrote it.
7. `web-design-guidelines` review pass over every screen, image UI included.
8. `pnpm verify` and `pnpm test:smoke` green. Verify the keyboard path and a draft restore **in a
   real browser** — days 7 and 8 both had defects that every test passed over.
9. Append decisions to `ARCHITECTURE.md` §6, and **shorten** the §3 recipe by the keyboard line.
10. Stop. Report what is green, what is left, hours against the budget, and how much of the day-11
    buffer remains.

## Done means

Every common action has a key, and the digits come from the registry. A reload does not cost him
typing, and never silently costs him a screenshot. Every empty and error state says what to do next.
The balance query no longer names a kind. And the fifth-kind recipe is one step shorter than it was
this morning.

Start by reading.
