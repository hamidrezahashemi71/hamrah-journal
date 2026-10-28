# Day 14d — backups that happen without him

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 14a, 14b and 14c are committed.

**This session exists because a premise changed.** `ADDENDUM_balance_and_adjustments.md` §3 named
automatic backups as a real gap and deferred them. The owner is now writing real trades and real
screenshots into `data/` every day, and the only recovery is him remembering to press a button. The
gap is the same; what it costs is not.

About 4 hours.

---

## Read

1. **`server/backup/store.ts`** — in full. It is today's specification and it contains today's trap.
2. `server/backup/export.ts`, `restore.ts`, `refusal.ts`
3. `client/features/backup/BackupPanel.tsx` and `RestoreDialog.tsx`
4. `server/db/paths.ts` — `BACKUPS_ROOT`
5. `CLAUDE.md` (priority 2: data is never lost), `ARCHITECTURE.md`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

---

## 1. The trap — read this before planning

`store.ts` already says it, about the manual button:

> *with one slot, pressing "Back up now" after noticing a mistake destroys the last good backup*

Three slots survive that, **because a person decides when to press.** Automation removes the person.

With `BACKUPS_KEPT = 3` and a backup taken automatically, a mistake he does not notice for three
backups is in all three, and the last good copy is gone — **and he will not know, because nothing
failed.** Automating the current design makes the feature worse at the one job it has.

So automation is not "call `takeBackup` on a timer". Three things move together, or none of them do.

## 2. Once a day, driven by writes — not a timer

The server runs from logon and holds the database, so a schedule is possible. Do not use one.

> **The first successful write after the calendar day changes takes a backup.**

- No timer, no cron, no `setInterval` — nothing that fires while he is asleep or the machine is idle.
- **A day with no writes takes no backup**, so an untouched journal does not push good copies out.
- The day is the local day, the same one cards are filed under. `ARCHITECTURE.md`'s ⚠ banner stands:
  `day` and `occurred_at` are independent, and this uses `day`.
- It runs **after** the write succeeds, and **a failed backup never fails the write.** He is recording
  a trade; a disk problem must not lose the card. Log it, surface it quietly, keep the card.

## 3. `BACKUPS_KEPT` becomes 7, with the reason written down

Three was right for a feature a person operated. Seven is a week, which is the window in which he
would actually notice something wrong with his own journal.

**Measure the cost before committing to the number.** Media is copied in full — `copyFileSync`, no
hardlinks, no dedupe — so seven backups of a journal with a week of screenshots is seven copies of
every screenshot. Report the actual size of `data/backups/` after seven, and if it is unreasonable,
say so and propose the smaller number rather than shipping a disk-filler.

Do not implement dedupe or hardlinks today. Name it if it is needed and leave it.

## 4. Restore stops being newest-only — and this reverses a `scope-warden` cut

`store.ts` records the cut plainly: *"no listing endpoint, no picker, no `:id` parameter. Restore
always takes the newest."*

That was correct for three manual backups. **It is wrong the moment backups are automatic**, because
the automatic ones are exactly the backups taken without him looking — so "the newest" is the most
likely one to contain the mistake, and the one he needs is two days back.

Build the listing endpoint and the picker. Each entry shows its date and what it holds — accounts,
cards, images — read from `journal.json`, so he is choosing between things he can tell apart rather
than between timestamps.

**Record this as an overrule with its reason**, the same way `BACKUPS_KEPT = 3` records the last one.
A cut reversed without a written reason is how a project forgets why it ever cut anything.

## 5. What must not change

- **The atomic write.** Temp folder beside the destination, rename into place. It is right, and the
  reasoning in `store.ts` is right. Do not touch it.
- **Prune after rename, never before.** Same.
- **`copyFileSync` without `force: false`** — a row whose file is missing must still throw. A backup
  that quietly skips a damaged file is the failure this whole feature exists to prevent.
- **Backups stay inside the data root.** D-004: a backup is a folder copy, and copying `data/` to a
  USB stick carries them along. The honest limit stays stated in the UI: this protects against a
  mistake in the app, not against losing the drive.

## 6. Tell him it happened

A line in the backup panel: when the last automatic backup ran, and how many are kept. Not a toast,
not a notification — something he can look at when he wonders, and never something that interrupts
writing a trade.

## 7. The Farsi

A handful of strings. `FARSI_COPY_REVIEW.md`'s vocabulary, R1, Latin digits. **Show the list and stop
for approval before committing the copy.**

---

## What today is NOT

- **No scheduled or background timer.** §2.
- **No zip, no archiver dependency.** `store.ts` gives the reason and it still holds.
- **No dedupe, no hardlinks, no incremental backups.** §3 — name it, do not build it.
- **No cloud, no off-machine copy.** The limit stays what the UI already says it is.
- **No schema change, no migration, no `cards` rebuild.** Nothing today touches the card tables.

## The sequence

1. Read `store.ts` in full before planning. §1 is the whole design.
2. Plan in plan mode. **About 4 hours. If the plan is over 6, something has been added.**
3. Run **`scope-warden`**. Binding. Tell it §1, §2 and §4 move together — automating the current
   design without §3 and §4 makes the feature worse, so a plan that keeps only part of them is not a
   smaller version of this session, it is a defect.
4. Show the plan and wait.
5. Build: the daily trigger → `BACKUPS_KEPT` and the size measurement → the listing and picker → §6.
   Stop at the Farsi list.
6. Run **`data-integrity-reviewer`**. It has now found things three builds of `pnpm verify` did not,
   and this is the feature where a miss costs the most.
7. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, no existing test file
   modified.
8. Append decisions. Commit.
9. Hand him a browser list — including **one real restore**, from a backup that is not the newest,
   into a scratch data root. A restore path nobody has walked is not a restore path.

## Done means

He writes a trade, and a backup of yesterday's journal exists without him thinking about it. A week of
them is kept. When something is wrong he can pick the day before it happened, not merely the most
recent copy of the problem. And the day he actually needs it, the path has been walked before.

---

## On premises

Verified, by reading `server/backup/store.ts` in full on 2026-09-16: `BACKUPS_KEPT = 3`; the temp-then-
rename write; `prune` after the rename, which also sweeps `.tmp-` debris; `copyFileSync` per media
path through `resolveMediaPath`; `listBackups` sorting newest-first by folder name; and the recorded
`scope-warden` cut of the listing endpoint and picker. Also verified: `takeBackup` copies the media
files alongside the rows, and `reset.ts` does not delete `BACKUPS_ROOT`.

Not verified: where writes are committed on the server, so where §2's trigger belongs; what
`restore.ts` does with a backup that is not the newest; and what `BackupPanel.tsx` shows today.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
