-- 0095 — DAY-SYMBOLS-1 Part A: the day's structure is a symbol's (owner, chat 2026-12-17 12:06, ruled 13:05; the plan
-- `specs\plans\DAY-SYMBOLS-1_PLAN.md` §1.4, §3.1 and §5; D-1216, D-1217).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He trades two symbols a day (XAUUSD and US500 since 2026-12-15). A call («ساختار روز») belonged to the account's
-- broker day, so one symbol's call weighed the other's plans, judged its fills (R25, R26) and filtered its signals: on
-- 12-15 a US500 trade was filed under a structure re-checked on XAUUSD's bars. From now each call names the symbol it is
-- about.
--
-- WHAT CHANGES, AND ONLY THIS: one added column, and the past given a symbol where the journal proves it.
--
--   symbol   the instrument the call is about. NULL is "unknown": a call written before this migration whose symbol the
--            journal cannot prove, or one an older backup puts back (a restore runs no resolver) — and applies to every
--            symbol of its day, as every call did before. Every new write names one (`addDayContext`), which a CHECK
--            cannot say while those rows stand. The form is 0052's `context_proposals.symbol`. No foreign key, as there:
--            ADD COLUMN cannot add a composite key. An instrument's delete must therefore count or refuse the calls that
--            name its symbol (today the only one is a restore's wipe, after the accounts' cascade has taken the calls).
--            No index: a reader filters one day's rows, which `idx_day_contexts_day` already reads.
--
-- THE PAST, row class by row class — a symbol is written only where the journal names exactly one for the call's day, and
-- only one the account DEFINES
-- (`analysis_symbol`, `context_proposals.symbol` and `prep_runs.symbol` have no reference to `instruments`; a call with
-- an undefined symbol would match no reader):
--   PROPOSAL, RECHECK   the account-day's proposal's symbol. The route took a PROPOSAL call only equal to the day's
--                       proposal, and a re-check reads that proposal's symbol's bars and is refused without one.
--   OWNER, or NULL      the ONE symbol its broker day names: its proposal, its prep runs, and the TRADE, PLAN and ANALYSIS
--   (before 0075)       cards — binned ones too, a binned card still says what he looked at — of tabs D and D+1: a card's
--                       `day` is his tab, and a fill after his midnight and before the broker's is filed on the next one
--                       (D-655). Tab D+1 needs no clock constant (C14). When tab D, the proposal and the prep runs
--                       name nothing, a lone tab-D+1 card names the call (a late fill of D, or D+1's own — the plan's
--                       ruled row); otherwise tab D+1 can only add a second name, and so a NULL.
--   anything else       NULL. A PROPOSAL or RECHECK call whose proposal is gone falls to the OWNER rule.
-- An undefined symbol still counts as one the day names, so it makes the day's count two, never one.
--
-- A second run changes no value: only NULL rows are written, and nothing it reads moves. `views.sql` does not name
-- `day_contexts`. An account's delete takes its calls by cascade, unchanged. Applied to his journal only by
-- `pnpm db:migrate` (his release runs it), which takes a full image of the database first (D-261b, D-294) — the image is
-- the way back from the rewritten rows.

ALTER TABLE day_contexts ADD COLUMN symbol TEXT DEFAULT NULL
  CONSTRAINT day_context_symbol_is_a_symbol
  CHECK ( symbol IS NULL OR (typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32) );

UPDATE day_contexts SET symbol = (
  SELECT i.symbol FROM instruments AS i
   WHERE i.account_id = day_contexts.account_id
     AND i.symbol = coalesce(
       CASE WHEN day_contexts.source IN ('PROPOSAL', 'RECHECK') THEN
         (SELECT cp.symbol FROM context_proposals AS cp
           WHERE cp.account_id = day_contexts.account_id AND cp.broker_day = day_contexts.day)
       END,
       (SELECT CASE WHEN count(DISTINCT named.symbol) = 1 THEN min(named.symbol) END FROM (
          SELECT coalesce(c.analysis_symbol, c.symbol) AS symbol
            FROM cards AS c
           WHERE c.account_id = day_contexts.account_id
             AND c.day IN (day_contexts.day, date(day_contexts.day, '+1 day'))
             AND c.kind IN ('TRADE', 'PLAN', 'ANALYSIS')
          UNION ALL
          SELECT cp.symbol FROM context_proposals AS cp
           WHERE cp.account_id = day_contexts.account_id AND cp.broker_day = day_contexts.day
          UNION ALL
          SELECT pr.symbol FROM prep_runs AS pr
           WHERE pr.account_id = day_contexts.account_id AND pr.broker_day = day_contexts.day
        ) AS named WHERE named.symbol IS NOT NULL)
     )
)
WHERE day_contexts.symbol IS NULL;
