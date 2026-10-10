-- 0019 — whether a fired alert reached his phone (5L-A-2; owner's ruling 2026-10-10, D-394).
--
-- One new table and nothing else: no existing table is altered, rebuilt or read. Applied to his journal only by
-- `pnpm db:migrate` (D-294).
--
-- ## `alert_pushes` — one row per alert of level 2 or 3
--
-- A level-2 or level-3 alert goes to his phone through the recorder EA: the journal writes a line into
-- `notify-queue.csv`, the EA sends it and acknowledges it in a file of its own. This table is where the journal keeps
-- what became of each alert, so that it is **sent once** — across a restart of the journal, of the EA, or a reconnect —
-- and so that an alert which could not go out **stays visible as unsent** instead of being dropped. A push only moves
-- forward: pending, queued, then sent or unsent, and neither of those is ever tried again. (One correction: a line
-- given up as expired whose acknowledgement turns up late was sent, and its row is put right.)
--
--   state       pending   fired, not yet written into a queue line (the rate limit made it wait)
--               queued    written into the queue line `line_id`; the EA has not acknowledged it yet
--               sent      the EA acknowledged the line as pushed
--               unsent    it did not go out, and `error_code` says why
--   line_id     the queue line that carries it. Several alerts may share one line: they are coalesced under
--               MetaTrader's limit of 10 pushes a minute
--   error_code  why it is unsent. MetaTrader's own code when the EA reported one (4515 … 4518), otherwise one of the
--               journal's, which are negative so they can never be mistaken for a MetaTrader code:
--                 -1  the line was not acknowledged before it expired
--                 -2  the recorder had stopped answering when the alert fired
--                 -3  no recorder has ever run for this login (an account where expert advisors are forbidden)
--                 -4  the EA reported a failure and gave no code
--
-- A level-1 alert has no row: it is a line in the journal and nothing else. That an alert here is of level 2 or 3 is
-- the writer's rule (`server/live/deliver.ts`) — a CHECK cannot read another table.
--
-- The row goes with its alert, and the alert with its account (`ON DELETE CASCADE`, twice).

CREATE TABLE alert_pushes (
  alert_id TEXT PRIMARY KEY REFERENCES alert_events(id) ON DELETE CASCADE,

  state TEXT NOT NULL
  CONSTRAINT push_state_is_known
  CHECK ( state IN ('pending', 'queued', 'sent', 'unsent') ),

  line_id TEXT
  CONSTRAINT push_line_id_is_an_id
  CHECK ( line_id IS NULL OR (length(line_id) = 36 AND line_id NOT GLOB '*[^0-9a-f-]*') ),

  error_code INTEGER
  CONSTRAINT push_error_code_is_a_code
  CHECK ( error_code IS NULL OR (typeof(error_code) = 'integer' AND (error_code BETWEEN -4 AND -1 OR error_code > 0)) )
  CONSTRAINT push_state_has_its_facts
  CHECK ( (state = 'pending' AND line_id IS NULL     AND error_code IS NULL)
       OR (state = 'queued'  AND line_id IS NOT NULL AND error_code IS NULL)
       OR (state = 'sent'    AND line_id IS NOT NULL AND error_code IS NULL)
       OR (state = 'unsent'  AND error_code IS NOT NULL) ),

  updated_at TEXT NOT NULL
  CONSTRAINT push_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL
      AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') )
);
