# Day 11c — the live risk form, the `#plan` card kind, and the linkage

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 11b is committed as `2d61af0`: migrations 0002 and 0003,
the `instruments` table, the `migrate.ts` runner fix, and `foreign_key_check` guarding every rebuild.
668 unit · 218 integration · 18 e2e green. The schema now has room for `#plan` with no further
rebuild.

**Nothing of `#plan` is visible yet, and `#trade`'s risk fields are not built.** That is today.

---

## Before anything: two corrections to what you were told, and one to the repo

**1. Two spec documents on disk were stale. They are now complete.**

`PHASE2_PLAN_CARD_SPEC.md` was missing Part 5, and `PHASE2_MT5_FILL_SPEC.md` was missing
Amendment 1. 11b's brief cited both and the files did not contain them — the brief was right about
what they said and wrong about where they were. Both have been written to disk. **Re-read both.**
Part 5 and Amendment 1 are short; Part 5 in particular states the thing today depends on.

Part 3 §16 is, as you found, an argument rather than a column list. The column list is Part 2 §10.
That stands corrected — §16 will not be cited again.

**2. `pnpm dev` migrating the real journal on save is now a known hazard.**
Confirm `pnpm dev` is stopped before creating or editing any `.sql` file. If that is not already a
line in `ARCHITECTURE.md`, add it — on this machine, saving a migration runs it.

**3. Take a real backup, through the app's own UI, before writing any code. ~15 minutes.**

`server/backup/` exists and is tested — `export.ts`, `restore.ts`, `store.ts`, `refusal.ts`, a 17 KB
integration suite. It has **never been run by the owner**. There is no folder under `data/backups/`.
What exists instead is `backup/9.12.2026/`, a hand-made raw copy of `data/` — which is exactly the
D-071 trap: a raw copy of `hamrah.db` without a checkpoint is silently stale.

So: press the button, then verify by hand that `data/backups/backup-<UTC>/` contains `journal.json`
**and** a `media/` tree holding all four screenshots. This is day 10's acceptance test running for
real on real data, it protects the journal before a session that adds a card kind, and it is the last
untested feature from day 10.

If it fails, that outranks everything else in this brief.

---

## Read

1. `CLAUDE.md`, `ARCHITECTURE.md` (decision log through D-091, the ⚠ banner above §6, §7, §8)
2. `PHASE2_PLAN_CARD_SPEC.md` — **Part 2 §9, §10, §11 are today's specification.** Part 1 §5 for the
   maths, Part 4 §18 for the component seam, **Part 5** for why the calculation runs in opposite
   directions on the two cards.
3. `SPEC.md` §2, §8, §9
4. `shared/risk.ts` and `risk/recompute.ts` — already written and tested in 11a. Today wires them to
   a form; do not rewrite the maths.

Then `react-best-practices` and `composition-patterns` before components, and `ui-ux-pro-max` before
designing the form — it is the densest form in the app and he will use it every day.

---

## What today is

**1. The live risk form on `#trade`** — this is 11b′, deferred out of 11b. Part 2 §10 and §11.
Entry, stop, target, volume, risk mode, risk percent. Lot size, dollar risk, percent risk and R:R
appear as he types. Volume rounds **down**; the number shown is the **realised** risk after rounding.

**2. `#plan` — the fifth card kind.** Registry entry, form, picker, timeframe. Same fields as
`#trade`, opposite meaning: intended, not actual.

**3. The linkage.** `from_plan_card_id`, the "Record the trade" button, and the derived open-plans
list.

### The one ruling you flagged in 11a, still unimplemented

§11's stop row and target row contradict each other. The ruling, unchanged from 11b's brief:

**2R is a seed, not an invariant.** The target tracks 2R only until the human types in it. After
that the target is his — moving the stop changes the displayed **R:R**, not the target.

The card exists to record what he intended. An app that silently rewrites a hand-chosen 3R target
the moment he nudges the stop has destroyed the one thing the card is for. Implement as a
`targetTouched` boolean in **form state — not a database column**; it dies with the form. Keep
`TARGET_R_HUNDREDTHS`. One test per direction: untouched target follows the stop, touched target
does not.

### Part 5, in one line

`#plan` — give it three prices and a percentage, get a size.
`#trade` — give it four facts, get the risk you actually ran.

Same component, opposite arrow. Part 4 §18 is explicit that this is one component with a different
parent, **not a `mode` prop**.

---

## The four things most likely to go wrong

**1. D-091 becomes live today.** You recorded it in 11b as inert because no kind could write
`from_plan_card_id`. Creating `#plan` makes it writable, so the enforcement is today's work, not a
later inheritance. A CHECK cannot express it, so it belongs in the repository or domain layer with a
test for each case:

- a `#trade` may link only to a card whose `kind = 'PLAN'` — never a `NOTE`, `ANALYSIS` or `RESULT`
- the plan must belong to the **same `account_id`**

A cross-account link would put one account's plan in another's journal and make the balance rail
ask a question it cannot answer.

**2. `#plan` must not mutate into `#trade`.** The button **creates a linked trade card**. The plan is
not modified, not consumed, not deleted. `ON DELETE SET NULL`, never `CASCADE`.

If the plan becomes the trade, the intended numbers are gone and *"did I do what I said?"* is
unanswerable forever. That question is the entire reason this feature exists.

**3. No status column on plans.** An open plan is *a `#plan` with no `#trade` linking to it* — a left
join, derived at query time. A `PLACED/FILLED/CANCELLED` enum is a second source of truth that will
drift from the link, and the day it drifts the list is wrong with nothing to show for it. Same
reasoning as D-003 and the balance.

**Check whether 0002 indexed `from_plan_card_id`.** If it did not, that join is a full scan. An index
needs no rebuild, so a `0004` is cheap — but confirm before writing one, and remember hazard 2 above.

**4. The registry criterion is finally under test.** `SPEC.md` §9: adding a kind is one folder plus
one migration, under an hour. The migration landed in 11b. Today measures the rest, and **three
numbers must be reported separately**:

| | |
|---|---|
| **Registry work** | the kind folder and nothing else. If the picker, the list, the routes or the repositories need touching, the registry has leaked — fix that and report it |
| **Renumbering churn** | you predicted ~8 `keymap.test.ts` assertions and ~15 e2e `press` calls from inserting `#plan` at index 1. Test churn from an ordering choice, **not** leakage. Report the actual count against your prediction |
| **Feature work** | the form, the calculator wiring, the linkage, the open-plans list. Legitimately large and does not count against the hour |

Conflating these would make the project's second completion criterion meaningless. This is the first
and only honest chance to measure it.

---

## What today is NOT

- **No warnings.** Risk-over-threshold and R:R-under-threshold are **11d**. Today computes and
  displays; nothing judges yet.
- **No scratch calculator.** Part 4 §18's standalone parent is 11d. Build the component so it is
  *possible*, build the second parent later.
- **No MetaTrader.** Amendment 1 is read for context only.
- **No statistics across cards.** Plan-versus-trade comparison, adherence rates — unchanged,
  still out. `SPEC.md` §2.
- **No ordering repair.** Part 2 §13.

---

## The sequence

1. Read. Re-read Part 5 and Amendment 1, which you have not seen before.
2. **Take the backup and verify it by hand.** Before code.
3. Plan in plan mode, hours per item. Check the arithmetic.
4. Run **`scope-warden`**. Binding. If this exceeds one session, the natural seam is `#trade`'s form
   first — it stands alone and is immediately useful — then `#plan` and the linkage.
5. Show the plan and wait.
6. Build.
7. `pnpm verify` and `pnpm test:smoke` green.
8. **Open a browser and enter a real plan and a real trade.** Five sessions running, the browser has
   found a defect every test passed over. Budget for it finding one.
9. Append decisions to `ARCHITECTURE.md` §6. Report the three registry numbers.
10. Commit. Report what is green, hours, and whether the backup worked.

## Done means

He can write a `#plan` before the market opens — entry, stop, target, timeframe — and watch the lot
size for 1% risk appear as he types. When he takes the trade, one button creates a linked `#trade`
he corrects to what actually filled. **The plan still says what he intended**, and the open-plans
list shows what is still sitting in the market.

---

## On premises, again

11b's brief asserted six things about the repo that were not true, and you found all six. Three of
them were mine to fix and are now fixed; the others were mine to stop repeating.

**Treat every "X already exists" in this brief as a claim to verify.** What I checked myself before
writing it: `server/backup/` and its file list, `data/backups/` being absent, `package.json`'s
scripts, and Part 2 §9–§11 as written on disk. What I did **not** check: whether 0002 indexed
`from_plan_card_id`, and the current contents of `keymap.ts`.

If something here does not match the repo, the repo is right. Say so in the report rather than
working around it.

Start by reading.
