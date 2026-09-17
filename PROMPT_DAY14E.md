# Day 14e — a delete he can take back

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.
> **Run this before `PROMPT_DAY14D.md`** — see "Why this comes before backups" at the end.

---

You are continuing **HAMRAH-JOURNAL**. 14a, 14b and 14c are committed.

**This session exists because of an incident on 2026-09-16.** The owner deleted a `#plan` card by
mistake while writing up the day, and it is gone.

About 7 hours.

## What is not the answer

`DeleteCardDialog.tsx` is already a strong confirmation: it shows the hashtag, the clock time, the
day, the card's own words, the true image count read from the server, and the sentence *"this cannot
be undone"*. The confirm button stays disabled until the counts arrive, deliberately.

**He read all of that, confirmed, and still deleted the wrong card.** So do not add friction. The
dialog is not the defect; the irreversibility is.

---

## Read

1. **`server/repository/cards.ts`** — in full. It holds §2, which is where this session goes wrong if
   it goes wrong.
2. `server/repository/card-images.ts`, `server/media/storage.ts`
3. `client/features/cards/DeleteCardDialog.tsx`
4. `shared/schemas/card.ts`, `shared/card-kinds/trade.ts` (the `from_plan_card_id` notes)
5. `server/backup/export.ts`, `restore.ts`
6. `CLAUDE.md` (priority 2: data is never lost), `ARCHITECTURE.md`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

---

## 1. Soft delete — `ALTER TABLE` only

```sql
ALTER TABLE cards ADD COLUMN deleted_at TEXT;   -- NULL = not deleted
```

A plain nullable column, **no rebuild, no cascade path**, the same shape as `risk_pct_max_bp`,
`rr_min_bp` and `daily_loss_max_bp`. The deferred `cards` rebuild stays deferred.

`deleteCard` stops running `DELETE FROM cards` and stops removing files. It sets `deleted_at` to an
instant with its offset, through `nowIsoWithOffset` — the one source of "now", as 14c §8 established.

**Two things stop happening, and both are gains:**

- `card_images ON DELETE CASCADE` never fires, so the image rows and **the files on disk** survive.
  Today the dialog's own words are *"and the image files on disk"* — they are destroyed, and nothing
  can bring them back.
- `from_plan_card_id ON DELETE SET NULL` never fires. **Today, deleting a `#plan` silently severs the
  link from the `#trade` that was recorded from it, and restoring the plan would not restore the
  link** — the column is write-once and absent from the UPDATE. That whole failure disappears.

Record both in the decision log. The second one is a bug that was never filed, and it is being fixed
by accident — say so rather than letting it look like it was always fine.

## 2. The filter is NOT uniform — this is the session's real work

There are nine `FROM cards` sites in `cards.ts`. **They do not all filter.** A rule of "add
`deleted_at IS NULL` everywhere" is wrong, and so is "add it where it seemed needed".

| site | filters? | why |
|---|---|---|
| `getCard` | **yes** | |
| `listCardsByDay` | **yes** | |
| `listCardsByMonth` | **yes** | |
| `countCardsByDayInMonth` | **yes** | the day-tab counts |
| `listBalanceAffectingCards` | **yes — and this is the dangerous one** | a deleted `#result` still counted is a **wrong balance**, silently, everywhere |
| `listOpenPlans` | **yes** | a deleted plan is not an open plan |
| `listAllCards` | **NO** | it is the backup export. A backup that drops deleted cards makes a restore destroy what was still recoverable |
| `getMaxSortIndex` | **NO** | a restored card must not collide with a live one's `sort_index` |
| `deleteCard` | n/a | it is the writer |

**Verify this table against the repo rather than trusting it** — it was read on 2026-09-16 and the
file may have moved on.

### The guard

Two deliberate exceptions is exactly where the next bug lives. So:

> **Every query against `cards` either goes through the helper that adds the predicate, or names
> itself in an allow-list with a one-line reason.**

An AST guard test, the way the float and digits guards work — walking for the table, not grepping for
a string. Prove it the §7 way: drop the predicate from `listBalanceAffectingCards`, watch the guard
**and** a balance test go red for that reason, revert.

The balance test matters on its own: **delete a `#result`, and the derived balance must move.
Restore it, and the balance must come back.** That is the assertion a reviewer would ask for.

## 3. Getting it back — two paths, both minimal

### Immediately: the undo strip

After a delete, a strip with a restore action. It stays until he does something else or a short time
passes — not a toast that vanishes while he is still reading the dialog he just closed.

### Later: the day's deleted cards

A card deleted yesterday is not reachable by any strip. On a day that has deleted cards, a small
control says how many and reveals them **in place, on their own day, visibly marked**, each with a
restore action.

Not a separate page, not a trash route. He would look on the day he lost it, and that is where it is.
Hidden by default, so a normal day looks exactly as it does now.

## 4. The sentence that stops being true

`common.delete.cannotUndo` — *"this cannot be undone"* — becomes false the moment §1 lands.

**A sentence that quietly stops being true is the same class as a document asserting what nothing
verifies.** Change it in the same commit, in both languages, and say in the decision that it changed
and why. Do not leave it as a scary-but-wrong reassurance.

## 5. Backup and restore

- `listAllCards` does not filter (§2), so backups carry deleted cards with their `deleted_at`.
- `restore.ts` restores them as deleted. A restore does not resurrect what he deleted on purpose.
- **An older backup has no `deleted_at` key.** `.default(null)` on the row schema, for D-086's exact
  reason — `CardRowSchema` is a `strictObject`, so without a default every older backup is refused at
  the one moment nobody can afford it. This is the fourth column to need that; if there is a test that
  pins it, extend it rather than writing a new one.

## 6. No purge today

Deleted cards accumulate. At his volume that is harmless for a long time, and a purge is a real
`DELETE` — which is the cascade path this session just stopped using, so it needs its own thought.

**Name it as a known omission in the decision and build nothing.** When it is built it pairs naturally
with 14d's daily backup: purge only what is older than the oldest kept backup, so nothing is ever
destroyed that no backup holds. Write that sentence down; do not implement it.

## 7. The copy icons go on `#trade` too — about 30 minutes, and it is a correction

14b put the clipboard icons on `#plan` only. **That restriction was wrong and it was mine.** The brief
said *"a trade already happened; there is nothing to paste anywhere"* — an assertion about the owner's
workflow with nothing behind it. He is using the app daily now and says he needs them on `#trade`.
That is evidence; the sentence in the brief was not.

**The deeper reason it was wrong:** `#plan` and `#trade` declare the same `POSITION_COLUMNS`, and
`shared/card-kinds/position.ts` says why in the file itself — the symmetry is *"the only thing that
makes the later question, 'did I do what I said I would?', answerable at all"*, and §10 says the two
must not drift. A prop whose only job was to make the icons appear on one and not the other is exactly
the asymmetry that principle exists to prevent.

So this is **removing a restriction, not adding a feature**:

- Turn the icons on for `#trade`. The same four fields, the same `clipboardValueOf`, no new logic —
  the columns are identical by construction.
- If 14b implemented the restriction as a prop on `PositionSummary`, **delete the prop** rather than
  setting it true in two places. A flag with no remaining caller is a thing for someone to get wrong
  later.
- Extend 14b's tests to cover `#trade`: the copied string parsed back equals the record value, on both
  kinds, on a two-digit and a five-digit instrument, in both languages.
- The click-surface assertion too — the icons must not open the card, on `#trade` as on `#plan`.

Record it in the decision log as a reversal with its reason, the same way `store.ts` records
`BACKUPS_KEPT`. A restriction removed without a written reason is how the next person re-adds it.

## 8. Farsi

A handful of strings — restore, deleted, "N deleted cards", and §4's replacement sentence.
`FARSI_COPY_REVIEW.md`'s vocabulary and R1. **Show the list and stop for approval.**

---

## What today is NOT

- **No general undo stack, no Ctrl+Z.** Costed at 15–20 hours plus a permanent tax on every future
  mutation, and it would have to be built on this anyway. Deferred with a trigger: **a second incident
  that soft delete does not cover.**
- **No `cards` rebuild.** §1 is `ALTER TABLE` only.
- **No purge.** §6.
- **No change to the delete dialog beyond §4's sentence.** The dialog is not the defect.
- **No trash page, no new route.** §3.

## The sequence

1. Read `cards.ts` in full and **rebuild §2's table from what is actually there.** Say where it
   differs.
2. Plan in plan mode. **About 7.5 hours. If the plan is over 9, something has been added.**
3. Run **`scope-warden`**. Binding. Tell it §2 and its guard are the session — §1 without §2 is a
   wrong balance, which is worse than the bug being fixed. §7 is 30 minutes and not cuttable: it is a
   correction to shipped work, not a feature.
4. Show the plan and wait.
5. Build: **§7 first** — it is half an hour and it unblocks his daily use. Then the migration →
   `deleteCard` → §2's helper, the allow-list and the guard → the balance assertions → §3's two paths
   → §4. Stop at the Farsi list.
6. Run **`data-integrity-reviewer`**. A new column, a changed delete path, and the balance derivation.
7. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, no existing test file
   modified.
8. Append decisions. Commit.
9. Hand him a browser list: copy all four fields from a `#trade` and paste them into a text editor;
   delete a `#result` and watch the balance move, restore it and watch it come back; delete a card
   with screenshots, restore it, and **open the screenshots**; delete a `#plan` that a `#trade` was
   recorded from, restore it, and confirm the trade still points at it.

## Done means

Deleting a card is a thing he can take back — the card, its screenshots, and the trade that was
recorded from it. The balance is right in both directions. And no query anywhere shows him something
he deleted, proved by a test rather than by having checked once.

## Why this comes before backups

14d makes backups automatic, which is the wider protection. But a backup restores the **whole
journal**, so using it to recover one card destroys everything written since. Wrong granularity for
the failure that actually happened, today, to him. This is the one that matches the incident.

---

## On premises

Verified, by reading the files on 2026-09-16: `DeleteCardDialog.tsx` in full, including the
`cannotUndo` line and the server-read image counts; `server/repository/cards.ts`'s nine `FROM cards`
sites at lines 141, 147, 155, 165, 208, 265, 288, 299 and 352, and that `deleteCard` reads
`file_path, thumb_path` from `card_images` before `DELETE FROM cards`; `shared/card-kinds/trade.ts`'s
notes that `from_plan_card_id` is write-once with `ON DELETE SET NULL`; and that `accounts` already
carries three nullable columns added by `ALTER TABLE` alone.

Not verified: what `deleteCard` does with the file paths it reads (confirm the files are actually
unlinked before claiming §1 fixes it), how `restore.ts` writes rows, whether a test already pins the
older-backup-missing-a-column case, and **how 14b actually implemented the `#plan`-only restriction**
— §7 assumes a prop on `PositionSummary`, which is what the 14b brief asked for, not what was
necessarily built.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
