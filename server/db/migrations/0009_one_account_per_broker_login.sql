-- 0009 — one journal account per MetaTrader login (D-244, found by `data-integrity-reviewer` on day 18).
--
-- 0008 gave `accounts` a broker account number and 0008's own decision said what it means:
-- **this journal account IS that broker account.** The column permitted the inverse, and nothing
-- refused it — two journal accounts could carry the same login.
--
-- ## What that costs, which is D-235 going quiet
--
-- `bindingOf` answers `matching` for **both**, so one `ORDER:` ticket can become a live `#plan` in each,
-- and `idx_cards_ticket` cannot see it: that index keys on `account_id`, so two accounts holding one
-- ticket is exactly the case it is written to allow (two brokers may issue the same number). One
-- execution, counted twice, reached by a typo in the account form rather than by anything exotic.
--
-- ## The check before the index, and why it is here rather than left to the index
--
-- A migration runs at server start. `UNIQUE constraint failed: index 'idx_accounts_mt5'` arriving at
-- that moment is the failure this project has paid for before: the app does not come up, and the
-- message names a thing he has never heard of instead of the thing he can fix.
--
-- So the duplicates are looked for first, and the refusal is a **named constraint** — SQLite reports a
-- named CHECK by its name, which is the one way to get a readable sentence out of pure SQL. The same
-- trick 0008 used for `mt5_ticket_is_namespaced`.
--
-- **What this cannot do, said plainly:** SQLite's `RAISE()` takes a string literal, so no error raised
-- from SQL can interpolate the account names or the login. The sentence therefore says what happened
-- and where to fix it, and **the repository is what names the other account** (`accounts.ts`,
-- `AccountBindingTaken`) on every live write — which is the path this can actually be reached from.
--
-- On the real journal this finds nothing: there is one account, and 0008 and 0009 land in the same
-- session. It is here for the case where they do not.
--
-- Written with `pnpm dev`, the e2e server and the logon server confirmed stopped (D-089).

CREATE TEMP TABLE mt5_binding_guard (
  login INTEGER,
  CONSTRAINT "two journal accounts are bound to one MetaTrader account; open the accounts screen and clear the MetaTrader account number on one of them, then start again"
  CHECK (login IS NULL)
);

-- Inserts one row per login held by more than one account — and a row that is not NULL breaks the
-- CHECK above, aborting the migration with that sentence. No duplicates means no rows, and no abort.
INSERT INTO mt5_binding_guard (login)
SELECT mt5_account_number
  FROM accounts
 WHERE mt5_account_number IS NOT NULL
 GROUP BY mt5_account_number
HAVING COUNT(*) > 1;

DROP TABLE mt5_binding_guard;

-- Partial, like `idx_cards_ticket`: **unbound is not a value.** Every account starts with NULL, and a
-- unique index over NULLs would refuse the second account he ever creates.
CREATE UNIQUE INDEX idx_accounts_mt5 ON accounts(mt5_account_number)
  WHERE mt5_account_number IS NOT NULL;
