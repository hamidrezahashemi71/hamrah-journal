# Kickoff prompt — paste this into the VS Code agent

> Open the folder `C:\Forex Trading\hamrah-journal` first, then paste everything below the line.

---

You are building **HAMRAH-JOURNAL**: a local-only, single-user trading journal that replaces a
Telegram channel. Read these three files completely before anything else — they are normative and
they answer most of the questions you are about to have:

- `CLAUDE.md` — priorities, stack with reasoning, engineering and UX rules
- `ARCHITECTURE.md` — layering, the card-kind registry, the decision log, testing strategy
- `SPEC.md` — data model, scope fence, acceptance tests, day plan

## The priorities, in order — every trade-off resolves down this list

1. **Maintainability.** The cost of the *next* edit matters more than the speed of this one.
2. **Correctness.** Data is never lost, never silently wrong.
3. **Usability and craft.** Fast to use, pleasant to look at.
4. **Delivery speed.** ~10 working days. Real, but it yields to 1–3.

**The budget was raised from 3–4 days to ~10 for quality, not for features.** The scope fence in
`SPEC.md` §2 is unchanged. Spare hours go into tests, review passes and refactoring — never into
"since we have time, let's also add…". The `scope-warden` subagent enforces this and its verdict is
binding.

## Session 1 — do this, in this order, and stop where it says stop

**0. Install the project agents and the data skill.** They are staged in `setup/`. Move them into
place, then delete `setup/`:

```
setup/scope-warden.md              ->  .claude/agents/scope-warden.md
setup/data-integrity-reviewer.md   ->  .claude/agents/data-integrity-reviewer.md
setup/local-data-layer-SKILL.md    ->  .claude/skills/local-data-layer/SKILL.md
```

Confirm both subagents are visible to you before continuing — steps 4 and 7 depend on them.

**1. Read** `CLAUDE.md`, `ARCHITECTURE.md`, `SPEC.md`. Do not read the frontend skills yet; day 1
has no UI.

**2. Plan Day 1 only, in plan mode.** Day 1 is: repo and tooling, the `pnpm verify` pipeline, the
`shared/` Zod schemas, and **the card-kind registry implemented as code** exactly as
`ARCHITECTURE.md` §3 specifies — including the lint rule that forbids `switch (kind)` outside it.
Estimate each item in hours.

**3. Run the `scope-warden` subagent on that plan.** Binding. If it returns APPROVED WITH CUTS,
apply the cuts before showing me anything.

**4. Show me the plan and wait for approval.** No code until I say go.

**5. Build Day 1.** Test-first for anything with an invariant: write the failing test with a
hand-computed expected value, then the implementation.

**6. Before calling the day done:** `pnpm verify` green, and append any non-obvious decision to the
`ARCHITECTURE.md` §6 decision log — three lines each: what, why, what it rules out.

**7. Stop.** Do not start Day 2 in the same session. Summarise what is green, what is left, and the
hours spent against the budget.

## Rules that will not be repeated later

**Data**
- **Money is integer minor units.** Every such field and variable ends in `_minor`. No float
  arithmetic, no `parseFloat`, no `toFixed` outside the one display formatter.
- **The balance is never stored.** Derived from Result cards, every time.
- **The journal day is a LOCAL date.** `toISOString().slice(0,10)` is wrong here — Tehran is UTC+3:30
  and that expression files every evening entry under tomorrow.
- **`PRAGMA foreign_keys = ON` on every connection**, in the one factory, with real
  `ON DELETE CASCADE` in the DDL. Deleting a card also deletes its image files from disk.

**Structure — this is what "maintainable" means here**
- **Layers call downward only:** `http → domain → repository → db`. The domain layer is pure — no
  SQL, no `fs`, no ambient clock.
- **No SQL string outside `server/repository/`.** If you are writing a query in a route, a repository
  function is missing.
- **`switch (kind)` may exist only inside the card-kind registry.** Enforced by lint. Adding a fifth
  card kind must touch one folder plus one migration, in under an hour — that is an acceptance
  criterion, not an aspiration.
- **Feature folders, not type folders.** No `components/ hooks/ utils/` bins of unrelated things.
- TypeScript strict. No `any`, no `@ts-ignore` without a comment naming why.

**Process**
- Plan mode first, every session. One commit per meaningful step. `pnpm verify` green before each.
- Run `data-integrity-reviewer` on every diff touching schema, migrations, deletes, media, or the
  balance — on a different model than the one that wrote the code.
- Run `scope-warden` before implementing any plan.

## The later days, so you can plan around them

Days 2–3 finish the data layer, domain and API. **Day 4 establishes the design system once** —
tokens, dark theme, primitives — so days 5–8 invent nothing. Load `ui-ux-pro-max` and
`bencium-controlled-ux-designer` before designing, `frontend-design` for visual direction,
`react-best-practices` and `composition-patterns` while writing components.

**Day 8 is the day the app beats Telegram**, and it is the one day that never slips:
- **`Ctrl+V` pastes a screenshot from the clipboard straight into a card.** He screenshots
  TradingView all day. If this does not work, nothing else in the app matters.
- Drag-drop and picker, thumbnails for list views, reorder, per-image delete with file cleanup.

Day 9 is interaction polish — keyboard map (`N` new, `1/2/3/4` kind, `Ctrl+Enter` save, `Esc`
cancel), drafts that survive a reload, empty and error states, `dir="auto"` on every text field so
Farsi and English align correctly in the same field with Latin numerals, Gregorian + Jalali dates,
and a `web-design-guidelines` review pass. Day 10 is Playwright, guard tests, JSON backup/restore and
the two subagent reviews.

## What "done" means

1. He can log a full trading day — two analyses with screenshots, a trade, a result, a note —
   **faster than he can in Telegram**, and reopen it a week later with every image and number intact.
2. **Adding a fifth card kind takes under an hour**, touching one folder plus one migration.

Those two. Not coverage, not feature count, not the roadmap.

Start with step 0.
