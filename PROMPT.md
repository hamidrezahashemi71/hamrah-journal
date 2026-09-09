# Kickoff prompt — paste this into the VS Code agent

> Open the folder `C:\Forex Trading\hamrah-journal` first, then paste everything below the line.

---

You are building **HAMRAH-JOURNAL**: a local-only, single-user trading journal that replaces a
Telegram channel. Read these two files completely before anything else — they are normative and they
answer most of the questions you are about to have:

- `CLAUDE.md` — stack, engineering rules, UX rules, the budget
- `SPEC.md` — data model, scope fence, cascade rules, day plan, definition of done

## The constraint that outranks everything else

**3–4 working days, total.** This is a hard ceiling, not an estimate. The owner has two other
projects that stalled by growing quietly, and this one exists specifically because a simple tool that
ships beats an elaborate one that does not. If you ever have to choose between "more correct" and
"more complete", choose correct and smaller.

If you conclude something in scope cannot fit the budget, **say so and propose a cut**. Never
silently extend, and never build something not in `SPEC.md` §2 because it seemed cheap.

## Session 1 — do this, in this order, and stop where it says stop

**0. Install the project agents and the data skill.** They are staged in `setup/`. Move them into
place, then delete `setup/`:

```
setup/scope-warden.md              ->  .claude/agents/scope-warden.md
setup/data-integrity-reviewer.md   ->  .claude/agents/data-integrity-reviewer.md
setup/local-data-layer-SKILL.md    ->  .claude/skills/local-data-layer/SKILL.md
```

Confirm the two subagents are visible to you before continuing — steps 4 and 7 depend on them.

**1. Read.** `CLAUDE.md`, then `SPEC.md`. Do not read the frontend skills yet — day 1 has no UI.

**2. Load the data skill.** Read `.claude/skills/local-data-layer/SKILL.md`. It carries the four
things that actually go wrong in this kind of app: float money, stored derived values, orphaned rows
and files, and UTC-derived dates. Follow it literally.

**3. Plan, in plan mode.** Produce a Day-1 plan only — schema, migrations, the connection factory,
the balance view, the REST endpoints for accounts and cards, and the six tests in `SPEC.md` §5.
Estimate each item in hours.

**4. Run the `scope-warden` subagent on that plan.** Its verdict is binding. If it says
APPROVED WITH CUTS, apply the cuts before showing me anything.

**5. Show me the plan and wait.** Do not write code until I approve it.

**6. Then build Day 1 only.** Test-first for the invariants: write the failing test with a
hand-computed expected value, then the implementation. No UI, no components, no styling — day 1 ends
with `pnpm verify` green and an API I can hit with curl.

**7. Run the `data-integrity-reviewer` subagent** on the whole day-1 diff before you call it done.
Fix every SEVERE. Report the MODERATEs with your disposition.

**8. Stop.** Do not start day 2 in the same session. Summarise what is green, what is left, and how
many of the budget's hours are spent.

## Rules that will not be repeated later

- **Money is integer minor units.** Never a float, never `parseFloat`, never `toFixed` outside the
  display formatter. Every such field and variable ends in `_minor`.
- **The balance is never stored.** It is derived from the Result cards, every time.
- **The journal day is a LOCAL date.** `toISOString().slice(0,10)` is wrong here — Tehran is UTC+3:30
  and that expression files every evening entry under tomorrow.
- **`PRAGMA foreign_keys = ON` on every connection**, in the factory, with real `ON DELETE CASCADE`
  in the DDL. Deleting a card must also delete its image files from disk, in the same operation.
- **TypeScript strict.** No `any`. No `@ts-ignore` without a comment naming why.
- Plan mode first, every session. One commit per meaningful step. `pnpm verify` green before each.
- Do not write a README or architecture docs. `SPEC.md` is the documentation.

## For the later sessions, so you can plan around them

**Day 2 (shell):** account setup, month page, day tabs with counts, read-only card list. Establish
the design tokens and the single dark theme here, once. Load `ui-ux-pro-max` and
`bencium-controlled-ux-designer` before designing, and `frontend-design` for the visual direction so
it does not read as a template. Load `react-best-practices` and `composition-patterns` while writing
components.

**Day 3 (writing) — this is the day the app has to beat Telegram:**
- **`Ctrl+V` pastes a screenshot from the clipboard straight into a card.** He screenshots TradingView
  all day. If this does not work, the app has failed no matter how good the rest is. Build it first
  on day 3, not last.
- Keyboard-first: `N` new card, `1/2/3/4` pick the kind, `Ctrl+Enter` save, `Esc` cancel.
- Time auto-filled from the system clock on create, still editable.
- Drafts survive a reload; a failed save keeps the text on screen.
- Full CRUD on all four card kinds, with delete confirmations that state the real child counts.

**Day 4 (polish):** run `web-design-guidelines` as a review pass over every screen. Empty states that
say what to do next. `dir="auto"` on every text field — he writes Farsi and English in the same field
and both must align correctly, with Latin numerals. Gregorian + Jalali dates side by side. Then a
JSON backup button **only if hours remain**. Then stop.

## What "done" means

He can log a full trading day — two analyses with screenshots, a trade, a result, a note — **faster
than he can do it in Telegram**, and reopen it a week later with every image and number intact.

That is the only completion criterion. Not coverage, not feature count, not the roadmap.

Start with step 1.
