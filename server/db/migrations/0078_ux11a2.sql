-- 0078 — an order's own end, the order a change of conditions put in another's place, and a plan he placed by hand
-- (UX-11A2: UX-11 items 6 and 11 and item 14's hold for a hand-placed order; his rulings of 2026-11-19 and his
-- plan-mode answers; D-1033).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Three facts the journal did not keep:
--
--   1. **When an order ends.** The send dialog's cancel time is his now, up to the broker day's end − 15 minutes (item
--      6: the 60-minute ceiling is gone, 60 minutes stays the default). Until now an order could be live at most 65
--      minutes after it was written (`LIVE_FOR_MS`), so E-6's cancels, R9's sum, the account's delete and a restore read
--      that window from `created_at`. An order he gives three hours is still live after one, so each order carries its
--      own end, in UTC, written with its row from the same request object as `expires_broker` (the broker's wall
--      clock, as the EA reads it). NULL on every order written before 0078 — never back-filled: their ends were at most
--      60 minutes after the send, and the 65-minute window still reads them exactly as before.
--
--   2. **Which order a change of conditions put in another's place** (item 11, his ruling of 13:20: one press cancels
--      the live order and sends the same plan again with the new conditions; no OrderModify, the EA untouched). The EA's
--      cancel reasons are a fixed list, so the cancel goes out as OWNER; what says «تغییر شرط‌ها» on the plan's send
--      list is the new order naming the one it replaced. At most one order replaces another (the partial UNIQUE index),
--      and never itself.
--
--   3. **A plan he placed by hand in MetaTrader** (item 14's hold, data-integrity-reviewer's M4 on D-1030; his answer:
--      hold only). The lapse rule would close such a plan while its order is live there — the journal does not know
--      the order until the sync links it — and its fill would then be recorded with no plan. One press holds it open to
--      its broker day's end; another releases it. The release's moment is kept: the lapse clock of a plan never sent
--      restarts from it (his last act), as it restarts from a reopen.
--
-- WHAT CHANGES, AND ONLY THIS: two added columns on `executor_orders`, NULL on every existing row, one partial UNIQUE
-- index and two triggers on it, and one new table. No table is rebuilt; no row changes.
--
--   executor_orders.expires_at   the order's end in UTC (`…Z`): `expires_broker` less the broker's offset the send was
--                                judged with. Never on a row before 0078. After the order's writing and within a day of
--                                it (the cancel time is at most the broker day's end − 15), and a whole number of minutes
--                                from `expires_broker` within ±14 h — an offset, never a far-future end that would hold
--                                the account's delete and R9's sum for good (data-integrity-reviewer's m1)
--   executor_orders.replaces     the order this one replaced (item 11): another of the same account and the same plan.
--                                A CHECK cannot read another row, so two triggers that name only this table hold it
--                                (data-integrity-reviewer's M2: an order of another account would wedge that account's
--                                delete) — on insert and on an update of the column, so a restore can put the pairs
--                                back after every row is in (M1). A plan destroyed for good (SET NULL) fires neither
--
-- ## `plan_hand_holds` — one row per plan he said he placed by hand
--
--   card_id      the plan, and the row's identity: a second press holds it again (held_at now, released_at NULL)
--   account_id   its account (C1), for the cascade and the backup's own check
--   held_at      when he pressed «دستی گذاشتم», UTC
--   released_at  when he pressed «برداشتن», UTC; NULL while held — never before held_at
--
-- Which card may be held — an open plan holding no MetaTrader ticket — is the route's to judge (`hand-holds.ts`); the
-- restore's pre-flight holds only that it is a plan of the row's account (`executorIssues`), since a released row
-- outlives the plan's closing. A check here would need a trigger naming `cards`, which breaks every later rebuild of it
-- (0029 §5). The row's account is its card's, read from `cards` by the one writer (`holdByHand`) — never handed in. It goes with its card and its account (CASCADE) and is none of the counts the account's
-- delete confirmation names — it is part of the plan; a card's delete is a mark (D-218), so the row stays for its
-- restore. In a backup.
--
-- Applied to his journal only by his release (`scripts\release.ps1`, DEPLOY-1), which takes the pre-migration image
-- first (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN expires_at TEXT DEFAULT NULL
  CONSTRAINT executor_expires_at_is_utc
  CHECK ( expires_at IS NULL OR (unixepoch(expires_at) IS NOT NULL AND expires_at GLOB '*Z') )
  CONSTRAINT executor_expires_at_within_a_day
  CHECK ( expires_at IS NULL OR (unixepoch(expires_at, 'subsec') > unixepoch(created_at, 'subsec')
                                 AND unixepoch(expires_at, 'subsec') <= unixepoch(created_at, 'subsec') + 86400) )
  CONSTRAINT executor_expires_at_is_its_broker_time
  CHECK ( expires_at IS NULL OR (abs(unixepoch(expires_broker) - unixepoch(expires_at)) <= 50400
                                 AND (unixepoch(expires_broker) - unixepoch(expires_at)) % 60 = 0) );

ALTER TABLE executor_orders ADD COLUMN replaces TEXT DEFAULT NULL REFERENCES executor_orders(id)
  CONSTRAINT executor_replaces_another
  CHECK ( replaces IS NULL OR replaces <> id );

CREATE UNIQUE INDEX uq_executor_orders_replaces ON executor_orders (replaces) WHERE replaces IS NOT NULL;

CREATE TRIGGER executor_replaces_same_plan_on_insert
BEFORE INSERT ON executor_orders
WHEN NEW.replaces IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM executor_orders AS replaced
   WHERE replaced.id = NEW.replaces AND replaced.account_id = NEW.account_id AND replaced.plan_card_id IS NEW.plan_card_id
)
BEGIN
  SELECT RAISE(ABORT, 'executor_replaces_same_plan: an order replaces only another of its own account and plan');
END;

CREATE TRIGGER executor_replaces_same_plan_on_update
BEFORE UPDATE OF replaces ON executor_orders
WHEN NEW.replaces IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM executor_orders AS replaced
   WHERE replaced.id = NEW.replaces AND replaced.account_id = NEW.account_id AND replaced.plan_card_id IS NEW.plan_card_id
)
BEGIN
  SELECT RAISE(ABORT, 'executor_replaces_same_plan: an order replaces only another of its own account and plan');
END;

CREATE TABLE plan_hand_holds (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT hand_hold_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT hand_hold_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  held_at TEXT NOT NULL
  CONSTRAINT hand_hold_held_at_is_utc
  CHECK ( unixepoch(held_at) IS NOT NULL AND held_at GLOB '*Z' ),

  released_at TEXT DEFAULT NULL
  CONSTRAINT hand_hold_released_at_is_utc
  CHECK ( released_at IS NULL OR (unixepoch(released_at) IS NOT NULL AND released_at GLOB '*Z') )
  CONSTRAINT hand_hold_released_after_held
  CHECK ( released_at IS NULL OR unixepoch(released_at, 'subsec') >= unixepoch(held_at, 'subsec') )
);
