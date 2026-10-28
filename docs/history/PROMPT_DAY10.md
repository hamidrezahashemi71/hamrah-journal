# Day 10 kickoff — backup, the punch list, and the first real journal day

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Days 1–9 are done and committed on `master`. 609 tests,
17 browser tests, `pnpm verify` and `pnpm test:smoke` green.

**Today is Day 10.** Per `SPEC.md` §8 and `DAY10_PUNCH_LIST.md`: JSON backup and restore, the design
remediation punch list, the two subagent reviews, and the decision log finalised.

## Read

`CLAUDE.md`, `SPEC.md` §8 (three amendments — read them), `ARCHITECTURE.md` (the whole decision log,
the ⚠ banner above §6, and §8 "Who writes this document"), and `DAY10_PUNCH_LIST.md`.

Then `design:ux-copy` for any copy you touch, and `web-design-guidelines` for the closing pass.

## Step 1 — clear the 68 test accounts, through the UI

The real journal at `data/hamrah.db` currently holds **69 accounts, 18 cards and 11 image rows**.
I read the database directly. The breakdown:

```
5× Keyboard digits / typing / modifier / N / save      5× Draft reload / cleared / empty / per kind
5× Reject non image    3× Retry test / Affordance test / Paste test / Text paste test
2× Counts test / Reorder test    1× Dbg    1× Dbg2
1× Initial   ← the only real one
```

**`Initial` is the owner's**: DEMO, broker Alpari, opening balance 10,000.00, created
2026-09-10T18:27:22+03:30, **zero cards**. Every card and every image row belongs to a test account.
Approved to delete all 68 others; keep `Initial`.

**Delete them through the app's own UI, not with SQL.** This is acceptance test 1 running for real,
on real data, against the cascade and the file cleanup day 8 built. When it is done, assert by hand:

- `accounts` = 1, `cards` = 0, `card_images` = 0
- **`data/media/` is empty** — there are 14 files under `data/media/2026/09/` right now

If any file survives, you have found a genuine defect that no test caught, and it is the most
important thing in the day. If they all go, day 8's work is proven on production data, which no
fixture can do.

## Step 2 — backup and restore, and a bug I found while reading your database

**Read this before designing the backup.** When I staged `data/hamrah.db` on its own and opened it,
I saw **one account**. The truth was elsewhere:

```
hamrah.db       45 KB    last written 2026-09-10
hamrah.db-wal  1.34 MB   last written 2026-09-12   ← where 68 of the accounts actually lived
```

SQLite is in WAL mode (D-…, `journal_mode = WAL`). Committed data sits in the `-wal` file until a
checkpoint. **Any backup that copies `hamrah.db` alone produces a silently stale snapshot** — in this
case two days stale, missing almost everything.

So the backup must either checkpoint first (`PRAGMA wal_checkpoint(TRUNCATE)`) or use SQLite's own
backup API, and this must be *tested*: write a row, take a backup **without** checkpointing in
between, restore it, and assert the row is there. A backup feature that is only tested after a clean
shutdown is exactly the one that fails on the day it is needed.

The rest of the shape:

- JSON is the interchange format per `SPEC.md` §2 — accounts, cards, image metadata.
- **Decide and record what happens to the image files.** JSON cannot hold them. Either the backup is
  a folder (JSON + media) or the JSON references files that must be copied alongside — but a backup
  that restores rows pointing at files that were never copied is worse than no backup, because it
  looks like it worked. `ARCHITECTURE.md` §5's "rows must never point at a file that does not exist"
  applies to restore too.
- Restore must be explicit about what it does to existing data: replace, merge, or refuse if the
  database is non-empty. Pick one, say it in the UI, test it.

This is the only item today that protects data he has not written yet. It comes before polish.

## Step 3 — the precondition that closes a four-occurrence defect class

Four times now the suite has passed while testing the wrong thing:

| | |
|---|---|
| **D-039** | client source swallowed by the dev proxy — blank page, everything green |
| **D-053** | paste listener on a sibling — `Ctrl+V` dead, 542 tests green |
| **D-060** | e2e asserting the staged strip, not the day list — green while the upload was in flight |
| **D-070** | e2e writing to the real journal — every spec green, answered by the wrong server |

The shared root: **the harness's assumption about what it is talking to was never itself verified.**
All four were found by a person looking at a browser or at the data. None by the suite.

Close it mechanically: **`GET /api/health` returns the resolved data root**, and the e2e suite
asserts before the first spec that it equals the expected test path. That single assertion would have
caught D-070 on run one, and it is a few lines. Record it as a decision, and add the pattern itself
to `ARCHITECTURE.md` §7 the way the date banner sits above §6 — this class has earned a standing
warning.

## Step 4 — the punch list

`DAY10_PUNCH_LIST.md` is already triaged at file:line. Two notes on priority:

- **Bucket A item 5 (M10) is not cosmetic.** A six-figure balance is clipped by a fixed `6.5rem`
  rail under `overflow: hidden` — *a truncated balance is a wrong balance on screen*, and prop
  accounts run six figures. Treat it as correctness and do it first in the bucket.
- **Bucket A item 2 (M1)** — control borders at 1.22:1 means text inputs have no visible edge until
  hover. That is the form he will use every day.

Bucket A is sixteen items, most under fifteen minutes. Bucket B is seven larger ones and **will not
all fit**. Put the whole of B to `scope-warden` and let it rank. My steer, for what it is worth: B1
(the tablist contract) and B3 (focus breaking on the last press of a reorder sequence) are keyboard
paths that are currently broken, not merely imperfect; B2 (live regions) is what makes the headline
paste feature usable without sight; B5 (focus the first error) is a daily annoyance. B4, B6 and B7
are the ones to push to day 11.

## Step 5 — the thing that has never been tested

`SPEC.md` §9 defines done as: *he can log a full trading day — two analyses with screenshots, a
trade, a result, a note — **faster than he can in Telegram**, and reopen it a week later with every
image and number intact.*

**Nobody has ever run that test.** After the cleanup the app holds one account and zero cards. Ten
days of work, 626 tests, and the completion criterion has never been executed by the person it was
written for.

So end the day by asking him to do exactly that: write one real trading day into `Initial`, with real
screenshots, while timing it. Then hand him the result. Whatever that session turns up outranks
everything still in Bucket B — it is the only feedback in this project that comes from use rather
than from review.

## Housekeeping

- `PROMPT_DAY7.md`, `PROMPT_DAY8.md`, `PROMPT_DAY9.md` and this file: **track them.** They are the
  briefs each day was built from and the reports reference them; they are project history now, not
  scratch.
- `ARCHITECTURE.md` decision log: finalise. Read the whole file once for coherence — after seventy
  decisions appended over ten days, §1–§5 may now describe things that changed underneath them.

## Budget

Day 9 spent the day-11 buffer and ran ~2.35 h past it. Day 10 is a real day of work again: the punch
list alone is twenty-three items.

Plan it with the review slot sized from days 7–9 actuals, and **say in the plan what moves to day 11
if it will not fit** — that decision belongs in the plan, not at hour ten. Day 12 is approved if
needed. `SPEC.md` §8 is explicit that delivery speed yields to correctness, and every overrun so far
has been a real defect, not scope.

## The sequence

1. Read everything above's documents.
2. Plan Day 10 in plan mode, hours per item, explicit day-11 spillover. Check your arithmetic.
3. Run **`scope-warden`** — including the Bucket B ranking. Binding.
4. Show me the plan and wait.
5. Build in the order above: cleanup → backup/restore → health precondition → Bucket A → Bucket B.
6. Run **`data-integrity-reviewer`** on backup/restore — it is a data path, on a different model.
7. `web-design-guidelines` closing pass. `pnpm verify` and `pnpm test:smoke` green.
8. Append decisions; finalise the log; commit.
9. Hand him Step 5 and stop.

Start by reading.
