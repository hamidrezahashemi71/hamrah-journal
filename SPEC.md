# HAMRAH-JOURNAL — build specification

**Owner:** Hamidreza Hashemi · **Budget: 3–4 working days** · **Status:** approved to build
This document is normative. `CLAUDE.md` carries the engineering and UX rules.

---

## 1. What this is

A local desktop-browser app for writing a **daily trading journal by hand**. One user, one machine,
no network. It replaces a Telegram channel where the same notes are currently typed and screenshotted.

The user's flow, exactly:

1. Create an account once (type, broker, opening date, starting balance).
2. Open the month page. Pick a day tab.
3. Write cards for that day: **Analysis**, **Trade**, **Result**, **Note** — as many as he likes,
   in any order, each with text and screenshots.
4. Result cards move the running account balance.

That is the whole product.

---

## 2. Scope fence

### In scope
- Account creation and editing (one or more accounts).
- Month view with a tab per day; navigation between months.
- The four card kinds, with full create / read / update / delete.
- Multiple images per card: paste, drag-drop, file picker. Reorder and delete individual images.
- Derived running balance per account, updating as Result cards change.
- Confirmed, cascade-correct deletion at every level.

### Explicitly OUT of scope — refuse these
MetaTrader or any broker integration · statistics, analytics, charts, equity curves, win rates ·
tags or hashtags beyond the four fixed ones · full-text search · authentication or users ·
cloud sync, sharing, multi-device · PDF/HTML export · rich-text editor (plain text + line breaks
is enough) · themes beyond the one dark theme · mobile layout · Docker · CI · i18n framework ·
undo history · attachments other than images.

A JSON backup/restore button is the **only** optional extra, and only if day 4 has spare hours.

---

## 3. Data model

SQLite. `PRAGMA foreign_keys = ON` on every connection. Migrations are plain numbered `.sql` files
applied in order and recorded in a `schema_migrations` table.

```sql
CREATE TABLE accounts (
  id                    TEXT PRIMARY KEY,          -- uuid/ulid
  name                  TEXT NOT NULL,
  account_type          TEXT NOT NULL,             -- 'DEMO' | 'LIVE' | 'PROP'  (CHECK)
  broker                TEXT NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  opened_on             TEXT NOT NULL,             -- 'YYYY-MM-DD', local date
  initial_balance_minor INTEGER NOT NULL,          -- integer cents. NEVER a float.
  created_at            TEXT NOT NULL,             -- ISO-8601 with offset
  updated_at            TEXT NOT NULL
);

CREATE TABLE cards (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,                     -- 'ANALYSIS'|'TRADE'|'RESULT'|'NOTE' (CHECK)
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset; auto on create, editable
  timeframe     TEXT,                              -- 'M1','M5','M15','M45','H1','H4','D1','W1' or NULL
  body          TEXT NOT NULL DEFAULT '',          -- free text, Farsi or English
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only
  sort_index    INTEGER NOT NULL DEFAULT 0,        -- order within the day
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- amounts exist only on RESULT, and are non-negative magnitudes
  CHECK ( (kind = 'RESULT' AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),
  -- timeframe is meaningful only on ANALYSIS and TRADE
  CHECK ( kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL )
);
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);

CREATE TABLE card_images (
  id            TEXT PRIMARY KEY,
  card_id       TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  file_path     TEXT NOT NULL,                     -- relative to data/media/, e.g. '2026/09/<id>.png'
  original_name TEXT,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  width         INTEGER,
  height        INTEGER,
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_images_card ON card_images(card_id, sort_index);
```

**Months and days are derived, not stored.** A month page is a query over `cards` for
`day LIKE 'YYYY-MM-%'`; the day tabs are the calendar days of that month, each flagged with its card
count. Do not create `months` or `days` tables.

**The hashtag is not a column.** `#analysis / #trade / #result / #note` are a fixed, one-to-one
rendering of `kind`. Never store it, never let the user type it.

---

## 4. The balance rule

```
balance_after(account, t) = initial_balance_minor
                          + Σ profit_minor  over RESULT cards with occurred_at <= t
                          − Σ loss_minor    over RESULT cards with occurred_at <= t
```

- Exposed as a SQL view or a single query function. **Never a stored column.**
- The UI shows: current balance (top of the account/month view) and the running balance after each
  Result card in the day.
- Editing or deleting any Result card changes every balance after it, automatically, because nothing
  was cached. This is the entire reason the field does not exist.
- Display: `1,234.56 USD`. Formatting happens at the edge only; the value is an integer everywhere else.

---

## 5. Cascade and integrity rules

| Action | Must happen |
|---|---|
| Delete an account | all its cards and their images (DB rows **and** files on disk) are deleted; confirmation names the counts |
| Delete a card | its image rows and its image files are deleted in the same transaction |
| Delete one image | its row and its file are deleted; remaining images re-index their `sort_index` |
| Edit a Result card | balances recompute for free (derived); no migration of stored values |
| Change a card's day | it moves to that day's tab and re-indexes at the end |
| Any orphan row or orphan file | is a bug — covered by a test |

**Required tests (Vitest), these are the acceptance bar for the data layer:**

1. Deleting an account with 2 cards and 3 images leaves zero rows in all three tables **and** zero
   files in `data/media/`.
2. Deleting a card deletes exactly its own images and nothing else.
3. Balance after a known sequence of Result cards equals a hand-computed integer.
4. Editing a Result card's profit changes the derived balance by exactly the delta.
5. A card with `kind='NOTE'` and a non-null `profit_minor` is rejected by the DB (CHECK fires).
6. A money value never passes through a float: source scan for float ops on `_minor` identifiers.

---

## 6. Which skill to use, and when

The six installed frontend skills are not decoration — load them at these moments:

| Moment | Skill |
|---|---|
| Before designing any screen: layout, colour, type, spacing | `ui-ux-pro-max`, `bencium-controlled-ux-designer` |
| Choosing the visual direction so it doesn't look like a bootstrap template | `frontend-design` |
| While writing components — hooks, effects, re-render cost | `react-best-practices` |
| Component APIs, variants, avoiding boolean-prop soup | `composition-patterns` |
| The review pass on every screen before calling it done | `web-design-guidelines` |
| Schema, migrations, cascade, money, timestamps | `local-data-layer` (project skill) |

Two subagents must be used:
- **`scope-warden`** — reviews every plan before implementation. Binding verdict.
- **`data-integrity-reviewer`** — reviews every diff touching schema, migrations, deletes, or the
  balance calculation.

---

## 7. Day plan

Ship something usable at the end of every day. If a day runs over, cut from that day's polish, never
from the next day's foundation.

**Day 1 — data layer and API.** Schema + migrations + `PRAGMA foreign_keys` + the six tests above +
REST endpoints for accounts and cards. No UI. Ends green on `pnpm verify`.

**Day 2 — the shell.** Account setup screen, month page, day tabs with counts, card list rendering
the four kinds read-only. Real data from the API. Design tokens and the dark theme established here,
once, so day 3 has nothing to invent.

**Day 3 — writing.** The four card forms, image paste/drop/picker, full CRUD, delete confirmations
with real counts, the running balance. **This is the day the app becomes better than Telegram** —
`Ctrl+V` paste and the keyboard shortcuts land here, not on day 4.

**Day 4 — polish and truth.** `web-design-guidelines` review pass, empty states, keyboard map,
Jalali dates, `dir="auto"`, error states, and the JSON backup button if hours remain. Then stop.

---

## 8. Definition of done

The project is done when Hamidreza can log a full trading day — two analyses with screenshots, a
trade, a result, and a note — **faster than he can do it in Telegram**, and reopen it a week later
with every image and number intact.

Nothing else is a completion criterion. Not test coverage, not a feature count, not the roadmap.
