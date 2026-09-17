# Day 14g — delete that really deletes

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 14a–14f are committed. 14e made deleting a card reversible;
this session gives him a way to finish the job when he means to.

About 6 hours, 7.5 with §6.

---

## Read

1. **`server/repository/cards.ts`** — and **`git log -p` on it around the 14e commit.** The hard-delete
   path you are rebuilding is the one 14e replaced; it existed, it was tested, and it is in history.
2. `server/repository/card-images.ts`, `server/media/storage.ts`
3. `client/features/cards/DeleteCardDialog.tsx` — the standard this session's dialog must meet
4. `server/backup/store.ts` — `BACKUPS_KEPT`, `listBackups`
5. `shared/card-kinds/trade.ts` — the `from_plan_card_id` notes
6. `CLAUDE.md` (priority 2: data is never lost), `ARCHITECTURE.md`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

---

## 1. Two steps, never one

> **Permanent delete is reachable only from the deleted-cards view that 14e built. Never from the
> normal delete path, never from a card on the day.**

So the only way to destroy a card is: soft-delete it, then go and find it, then confirm again. Two
deliberate acts with a gap between them — which is the right amount of friction for the one action in
this app that cannot be taken back, and it is exactly what stops 2026-09-16's incident from happening
in a form with no recovery.

**There is no bulk "empty everything" button.** §6 is a rule, not a button.

## 2. The cascade comes back — treat it accordingly

14e stopped using the most dangerous code path in this project. This session reintroduces it
deliberately, for one caller:

```
DELETE FROM cards  →  card_images ON DELETE CASCADE  →  the rows go
                   →  the files on disk must go too
```

**Order matters and it is not obvious:**

> **Read the paths, delete the rows, then unlink the files. In that order.**

If unlinking fails after the rows are gone, the leftovers are unreferenced files — wasted disk,
nothing broken. If the files go first and the row delete fails, the journal holds rows pointing at
files that are not there — and `takeBackup`'s `copyFileSync` has no `force: false` **on purpose**, so
every future backup throws. One order costs disk; the other breaks backups.

Write that reasoning next to the code, not just in the decision log.

## 3. The dialog must state what is actually lost

`DeleteCardDialog.tsx` set the standard: *"the TRUE child counts, never a generic 'Are you sure?'"*.
This dialog has more to say than that one.

### The images

The count, read from the server, and that the files go from disk. Same as today's dialog.

### The plan link — the one that is easy to miss

A `#trade` recorded from this `#plan` holds `from_plan_card_id`. Hard-deleting the plan fires
`ON DELETE SET NULL`, and **that link can never be restored**: the column is write-once, absent from
`UpdateCardInputSchema` and from the repository's UPDATE. 14e made this impossible by never deleting;
this session makes it possible again.

**So the dialog counts it and names the consequence**, in the same register as the image count:

> *1 trade was recorded from this plan. Its link to this plan will be lost, and cannot be put back.*

Do not refuse the delete. State the cost and let him decide — he can hard-delete the trade first if
that is what he means.

### The balance — and the good news

A soft-deleted `#result` is already out of `listBalanceAffectingCards` (14e §2), **so the balance
already moved when he soft-deleted it.** Hard-deleting changes nothing about the balance.

Say so in one line. A person about to permanently delete a result card will wonder, and the answer is
reassuring — which is only worth saying because it is true. **Verify it before writing it.**

### The sentence that must not overstate

> **"Permanently" is not quite true for up to seven days.**

The card leaves the journal now, so the next backup will not contain it — but **existing backups still
hold it and its files** until they age out of `BACKUPS_KEPT`. A dialog that says "gone forever" is
wrong in the same way 14e §4's *"cannot be undone"* was wrong.

Say it plainly: removed from the journal now; existing backups still hold it until they roll. That is
a feature, not a caveat — and it is why §1's two steps are enough friction rather than too little.

## 4. Guards and proofs

- **The hard-delete path is the only caller of the cascade.** A guard test, AST-walked, asserting that
  `DELETE FROM cards` appears in exactly one function and that nothing else unlinks media. Prove it
  the §7 way.
- **`listBalanceAffectingCards` and every other filtered site (14e §2) are untouched.** A hard delete
  removes the row, so the filter has nothing to do; re-run 14e's guard and confirm it still passes
  unchanged.
- **The balance test both ways:** hard-delete a soft-deleted `#result` and the balance does **not**
  move. That is the assertion for §3's reassurance.
- **The backup test:** hard-delete a card with images, then take a backup, and the backup completes —
  this is the failure §2's ordering exists to prevent, so assert it rather than reasoning about it.

## 5. What it looks like, and what it says

Small, quiet, at the end of a deleted card's row in 14e's view. Not a red slab — the friction is the
two steps, not the styling. The confirm button carries the word, not a colour (WCAG 1.4.1, the same
rule `PositionNotes.tsx` states).

## 6. The size readout, and the purge rule — first cut

**The readout is small and answers a question he has already asked:** somewhere in the backup panel,
how large `data/` is and how many deleted cards are being kept. Then he looks instead of wondering.

**The purge is the rule already written in `PROMPT_DAY14D.md` §6:**

> purge only what is older than the oldest kept backup, so nothing is ever destroyed that no backup
> holds.

Build it only if the session has room. If it lands, it is **a named action he runs**, not a schedule —
the same reasoning as 14d §2's write-driven backup: nothing that destroys data fires while he is
asleep.

If it does not land, say so and leave the rule where it is.

## 7. Farsi

A handful of strings — permanent delete, the confirmation, the link consequence, the backup sentence,
and §6's if it lands. `FARSI_COPY_REVIEW.md`'s vocabulary and R1, Latin digits. **Show the list and
stop for approval.**

---

## What today is NOT

- **No hard delete from the day view, no bulk button, no keyboard shortcut.** §1.
- **No change to soft delete or to 14e's filters.** They are correct; this sits beside them.
- **No schedule, no automatic purge.** §6.
- **No `cards` rebuild, no migration.** Nothing today changes the schema.
- **No change to what a backup contains.** 14e §2's reasoning stands.

## The sequence

1. Read `cards.ts` and the 14e diff first. Most of §2 already existed and was tested; rebuilding it
   from memory instead of from history would be the slower and worse path.
2. Plan in plan mode. **About 6 hours, or 7.5 with §6. If the plan is over 9, something has been
   added.**
3. Run **`scope-warden`**. Binding. §6 is the only cuttable item; §1–§4 are the session.
4. Show the plan and wait.
5. Build: the hard-delete function and §2's ordering → §4's guards and the four assertions → §3's
   dialog → §5 → §6 if there is room. Stop at the Farsi list.
6. Run **`data-integrity-reviewer`**. A destructive path, a cascade, and file unlinking — this is the
   session where a miss costs the most, and it has now found things three `pnpm verify` runs did not.
7. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, no existing test file
   modified.
8. Append decisions. Commit.
9. Hand him a browser list: soft-delete a card with two screenshots, hard-delete it from the deleted
   view, and confirm the files are gone from `data/media/`; **take a backup afterwards and confirm it
   completes**; soft-delete a `#plan` that a `#trade` was recorded from and check the dialog counts
   the trade and names what is lost; and confirm the balance does not move when a soft-deleted
   `#result` is hard-deleted.

## Done means

When he means it, a card is really gone — the row, the screenshots, the disk space. It takes two
deliberate acts to get there, the dialog tells him the truth about what goes with it including the
plan link and the seven days of backups, and the one dangerous code path in this project has exactly
one caller and a test holding it there.

---

## On premises

Verified, by reading on 2026-09-16: `DeleteCardDialog.tsx` in full and its "true child counts"
standard; `shared/card-kinds/trade.ts`'s statement that `from_plan_card_id` is write-once, absent from
the update schema, with `ON DELETE SET NULL`; `server/backup/store.ts`'s `BACKUPS_KEPT`, its
newest-first `listBackups`, and the deliberate absence of `force: false` on `copyFileSync`.

Not verified: what 14e actually left in `deleteCard` and whether the old hard-delete body was removed
or kept behind a branch; whether 14e's deleted-cards view has a per-card row that an action can attach
to; and **whether `BACKUPS_KEPT` ended up at 7** — §3's "seven days" sentence must use the real number.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
