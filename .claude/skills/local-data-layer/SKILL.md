---
name: local-data-layer
description: How to build the SQLite + Node data layer for a local-first single-user app — schema and CHECK constraints, numbered migrations, foreign keys and cascade, integer money, local-date handling, image files on disk, and the tests that prove it. Use when writing or changing anything under the server, the schema, migrations, delete paths, image storage, or the balance calculation.
---

# Local data layer — SQLite, integer money, files on disk

For a single-user local app there is no distributed system, no race between servers, and no
migration window. That removes most of the usual complexity — and leaves exactly four places where
this kind of app still goes wrong: **money as floats, stored derived values, orphaned rows and
files, and dates built from UTC.** This skill is about those four.

---

## 1. Connection

`better-sqlite3` is synchronous, which is correct here: one process, one user, no concurrency to
manage. Async adds nothing but colour to the functions.

```ts
import Database from 'better-sqlite3'

export function openDb(file: string) {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')     // survives a hard kill mid-write
  db.pragma('foreign_keys = ON')      // OFF by default — per connection, every time
  db.pragma('synchronous = NORMAL')
  return db
}
```

`foreign_keys` is **off by default in SQLite** and is a per-connection setting. If it is set once in
some init file and a second connection is opened anywhere, cascades silently stop working and you
get orphans that no test catches until the data is already wrong. Set it in the factory that every
caller must go through, and make that the only way to open the DB.

## 2. Migrations

Plain numbered SQL files, applied in order, recorded in a table. No migration framework.

```
server/migrations/0001_init.sql
server/migrations/0002_add_sort_index.sql
```

```ts
db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`)

const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version))
for (const file of fs.readdirSync(dir).sort()) {
  if (applied.has(file)) continue
  db.transaction(() => {
    db.exec(fs.readFileSync(path.join(dir, file), 'utf8'))
    db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(file, new Date().toISOString())
  })()
}
```

Rules: migrations are **append-only** — never edit one that has run; each runs inside a transaction;
sorting is lexicographic so the numeric prefix must be zero-padded.

## 3. Constraints belong in the schema

An invariant enforced in application code is a convention. An invariant in a `CHECK` is a guarantee —
it holds even when a future you writes a quick script against the DB file.

```sql
CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE')),
CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
CHECK ( (kind = 'RESULT' AND profit_minor >= 0 AND loss_minor >= 0)
     OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) )
```

SQLite has no native date type — `GLOB` is the cheap shape check that stops `'2026-9-9'` and
`'09/09/2026'` from ever entering the table.

**Prove each CHECK fires.** A constraint nobody tested is a constraint that might be silently
missing from the file that actually ran.

```ts
expect(() => insertCard({ kind: 'NOTE', profit_minor: 100 })).toThrow(/CHECK/)
```

## 4. Money: integers, always

Floats cannot represent `0.1`. `0.1 + 0.2 === 0.30000000000000004`. Over a few hundred journal
entries this produces a balance that is visibly wrong and impossible to explain.

Store integer minor units. Suffix every such field and variable `_minor` so that a wrong one is
visible in review and greppable in a test.

```ts
// parse "12.34" -> 1234, at the edge only
export function parseMoneyToMinor(input: string): number {
  const m = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim())
  if (!m) throw new Error(`not a money value: ${input}`)
  const [, sign, whole, frac = ''] = m
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return sign === '-' ? -minor : minor
}

// format 1234 -> "12.34", at the edge only
export const formatMinor = (v: number) =>
  `${(v / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
```

Note the string parse rather than `Math.round(parseFloat(x) * 100)` — the latter is right almost
always, and the exceptions are exactly the values a user types by hand.

Between those two functions, money is an integer and nothing else. A guard test keeps it that way:

```ts
it('no float arithmetic on money', () => {
  const bad = scanSources(/\b\w*_minor\b\s*[*/]\s*(?!100\b)/)   // and parseFloat/toFixed on _minor
  expect(bad).toEqual([])
})
```

## 5. Derive, never store

Any value that is a pure function of other rows must be computed, not cached. A stored balance means
every edit and delete path must remember to update it, and the day one path forgets is the day the
number silently stops matching reality — with no error and no way to know when it started.

```sql
CREATE VIEW account_balances AS
SELECT a.id AS account_id,
       a.initial_balance_minor
         + COALESCE(SUM(c.profit_minor), 0)
         - COALESCE(SUM(c.loss_minor), 0) AS balance_minor
FROM accounts a
LEFT JOIN cards c ON c.account_id = a.id AND c.kind = 'RESULT'
GROUP BY a.id;
```

For a running balance, order deterministically — `occurred_at`, then a tiebreaker, then the id.
Without the tiebreaker two cards at the same instant swap places between queries and the running
column changes on refresh.

At this data size (one user, a few thousand rows) recomputation costs nothing. Reach for a cache only
when a measurement, not an instinct, says to.

## 6. Local dates, not UTC dates

The single most common bug in a journal app in a non-UTC timezone:

```ts
new Date().toISOString().slice(0, 10)   // WRONG for a local journal day
```

At UTC+3:30, that returns tomorrow's date for everything logged after 20:30 local. Entries land on
the wrong day tab and the user cannot find them.

```ts
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`   // local getters
}
```

Store instants as ISO-8601 **with offset** so the original local moment is recoverable. Never
hardcode an offset — DST and policy changes make a literal `+03:30` a future bug even where it is
right today.

## 7. Files on disk, rows in the DB

Images belong on disk; the DB stores a relative path. BLOBs bloat the file, slow every query that
touches the row, and make a backup an all-or-nothing operation.

Three rules:

**Generate the filename.** Never build a path from a user-supplied name — that is how a filename
becomes a path traversal.

```ts
const rel = `${yyyy}/${mm}/${crypto.randomUUID()}${ext}`
const abs = path.resolve(MEDIA_ROOT, rel)
if (!abs.startsWith(path.resolve(MEDIA_ROOT) + path.sep)) throw new Error('path escape')
```

**Delete files with the rows.** A cascade cleans the DB and leaves the disk full of orphans unless
something deletes them. SQLite cannot do it, so read the paths first, delete the rows, then unlink:

```ts
const del = db.transaction((cardId: string) => {
  const paths = db.prepare('SELECT file_path FROM card_images WHERE card_id = ?').all(cardId)
  db.prepare('DELETE FROM cards WHERE id = ?').run(cardId)   // images cascade
  return paths.map(p => p.file_path)
})
for (const p of del(cardId)) fs.rmSync(path.resolve(MEDIA_ROOT, p), { force: true })
```

Rows first, then files: a crash between them leaves an unreferenced file (harmless, sweepable), while
the reverse leaves a row pointing at nothing (a broken image the user sees).

**Write atomically** — temp file then rename — so a crash mid-upload cannot leave a truncated image
behind a valid-looking row.

## 8. The tests that are worth writing

Not coverage. These six, which are the ones that catch real loss:

1. Deleting a parent leaves zero orphan rows **and** zero orphan files.
2. Deleting a child leaves its siblings and parent untouched.
3. A derived total equals a hand-computed integer over a known fixture.
4. Editing one input changes the derived total by exactly the delta.
5. Each CHECK constraint rejects the row it is meant to reject.
6. The source contains no float arithmetic on money.

Write the expected values **by hand first**, then make the code produce them. A fixture generated by
the implementation only proves the implementation agrees with itself.
