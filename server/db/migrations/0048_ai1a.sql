-- 0048 — «گفت‌وگو», Claude inside the day view: the day's conversation, and three settings per account (AI-1A; the
-- owner's brief of 2026-10-22, his inputs and plan-mode rulings of 2026-10-28, D-795…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He had a third window open all day — claude.ai — to ask about the chart. The conversation now happens beside
-- the day, and is kept per day so the evening review can read it. Nothing in it is a card until he clicks.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables, `ai_threads` and `ai_messages`, and three columns added to
-- `account_guard_settings`. No table is rebuilt, no row is deleted, no value a journal holds is changed. The API key
-- is NOT here: it lives in `secrets/anthropic.json`, never in the database (D-795). Spend is NOT stored: today's meter
-- is the sum of the day's messages' tokens, derived on every read (rule 2's spirit). Screenshots are NOT stored: they
-- go to Claude and, only when he saves an answer as #analysis, to that card (D-797). Applied to his journal only by
-- `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `ai_threads` — one per account and broker day; goes with the account (CASCADE)
-- ## `ai_messages`
--
--   seq            1, 2, 3 … within the thread, his question then Claude's answer
--   role           USER (his) · AI (Claude's)
--   body           the text; an answer that failed holds what arrived before the failure, '' when nothing did
--   image_count    the screenshots sent with his question; 0 on an answer (D-797: the images themselves are not kept)
--   gate           the time gate it was asked under: MORNING · ALERT · EVENING · ANY (gates off) — the ALERT window's
--                  one question is read from here (D-799)
--   model          the model that answered; NULL exactly on his question
--   input_tokens   the API's own count, 0 on his question — the meter adds these two
--   output_tokens
--   outcome        ANSWERED · FAILED on an answer, NULL on his question. A failed call keeps its tokens: they were spent
--   saved_card_id  the #analysis he saved this answer as; SET NULL if that card is ever permanently deleted
--
-- ## `account_guard_settings`, three columns (the «حساب» section)
--
--   ai_model                the model, as the API names it; 'claude-sonnet-5-5' by default
--   ai_daily_budget_tokens  the day's hard stop, 50,000 by default
--   ai_time_gates           1: the box opens only in the MORNING / ALERT / EVENING gates (the default, "locked"); 0: any
--                           time a position is not open

CREATE TABLE ai_threads (
  id TEXT PRIMARY KEY
  CONSTRAINT ai_thread_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT ai_thread_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  created_at TEXT NOT NULL
  CONSTRAINT ai_thread_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  CONSTRAINT one_ai_thread_per_day UNIQUE (account_id, broker_day)
);

CREATE TABLE ai_messages (
  id TEXT PRIMARY KEY
  CONSTRAINT ai_message_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  thread_id TEXT NOT NULL REFERENCES ai_threads(id) ON DELETE CASCADE,

  seq INTEGER NOT NULL
  CONSTRAINT ai_message_seq_counts_from_one
  CHECK ( typeof(seq) = 'integer' AND seq >= 1 ),

  role TEXT NOT NULL
  CONSTRAINT ai_message_role_is_known
  CHECK ( role IN ('USER', 'AI') ),

  body TEXT NOT NULL
  CONSTRAINT ai_message_body_is_text
  CHECK ( typeof(body) = 'text' AND length(body) <= 40000 ),

  image_count INTEGER NOT NULL
  CONSTRAINT ai_message_image_count_in_range
  CHECK ( typeof(image_count) = 'integer' AND image_count BETWEEN 0 AND 4 ),

  gate TEXT NOT NULL
  CONSTRAINT ai_message_gate_is_known
  CHECK ( gate IN ('MORNING', 'ALERT', 'EVENING', 'ANY') ),

  model TEXT
  CONSTRAINT ai_message_model_is_a_claude
  CHECK ( model IS NULL OR (typeof(model) = 'text' AND model LIKE 'claude-%' AND length(model) <= 64) ),

  input_tokens INTEGER NOT NULL
  CONSTRAINT ai_message_input_tokens_counted
  CHECK ( typeof(input_tokens) = 'integer' AND input_tokens >= 0 ),

  output_tokens INTEGER NOT NULL
  CONSTRAINT ai_message_output_tokens_counted
  CHECK ( typeof(output_tokens) = 'integer' AND output_tokens >= 0 ),

  outcome TEXT
  CONSTRAINT ai_message_outcome_is_known
  CHECK ( outcome IS NULL OR outcome IN ('ANSWERED', 'FAILED') ),

  saved_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  created_at TEXT NOT NULL
  CONSTRAINT ai_message_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  -- His question: no model, no tokens, no outcome, never saved. Claude's answer: all of them, and no images.
  CONSTRAINT ai_message_role_has_its_facts
  CHECK ( (role = 'USER' AND model IS NULL AND input_tokens = 0 AND output_tokens = 0 AND outcome IS NULL AND saved_card_id IS NULL)
       OR (role = 'AI' AND model IS NOT NULL AND outcome IS NOT NULL AND image_count = 0) ),

  CONSTRAINT one_ai_message_per_seq UNIQUE (thread_id, seq)
);

CREATE INDEX idx_ai_messages_saved_card ON ai_messages(saved_card_id) WHERE saved_card_id IS NOT NULL;

ALTER TABLE account_guard_settings ADD COLUMN ai_model TEXT NOT NULL DEFAULT 'claude-sonnet-5-5'
  CONSTRAINT ai_model_is_a_claude
  CHECK ( typeof(ai_model) = 'text' AND ai_model LIKE 'claude-%' AND length(ai_model) <= 64 );

ALTER TABLE account_guard_settings ADD COLUMN ai_daily_budget_tokens INTEGER NOT NULL DEFAULT 50000
  CONSTRAINT ai_daily_budget_in_range
  CHECK ( typeof(ai_daily_budget_tokens) = 'integer' AND ai_daily_budget_tokens BETWEEN 1000 AND 2000000 );

ALTER TABLE account_guard_settings ADD COLUMN ai_time_gates INTEGER NOT NULL DEFAULT 1
  CONSTRAINT ai_time_gates_is_a_switch
  CHECK ( typeof(ai_time_gates) = 'integer' AND ai_time_gates IN (0, 1) );
