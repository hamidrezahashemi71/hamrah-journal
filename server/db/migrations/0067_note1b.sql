-- 0067 — every card's reference id: `N-7K3QM` (NOTE-1B, the owner's NOTE-1 item 2 and his plan-mode rulings of
-- 2026-11-12: stored; five characters, the later card growing by one on a clash; D-975).
--
-- WHY. NOTE-1 makes a card something he refers to by name — "refer to it in an AI that knows the project — here, for
-- instance — by that id". day.md, the «گفت‌وگو» pack and the day-review package print it beside each card, and
-- «گفت‌وگو» resolves `#N-7K3QM` typed in a message to that card's text. Stored, not computed: an id derived on every
-- read would change for a later card when the earlier one it clashed with left with a deleted account, and an old
-- reference would then name another card.
--
-- WHAT CHANGES, AND ONLY THIS: one column, `ref`, and its unique index. An added column, so no rebuild (D-227, D-232):
-- the CHECK names no other row and no kind — any capital, then five to twenty-six Crockford digits
-- (`shared/card-ref/ref.ts`) — so a new kind is not a cards rebuild. The column allows NULL only for the moment between
-- this ALTER and the backfill that follows it in the same transaction (`server/db/post-steps.ts`, 0054's precedent:
-- SQLite has no base 32), which gives every card — deleted ones too — its ref, earliest written first, and refuses to
-- finish if one is left without. From then on `createCard` writes it for every card and nothing updates it.
--
-- Not watched by the card's history: an identity, as `id` is. **Written once, in the schema too** (data-integrity-
-- reviewer M3): an UPDATE that would change a ref already written is refused by a trigger — only the backfill below and
-- a card's own INSERT give one, from nothing. Nothing updates it today (`updateCard` never names it); this keeps it so.
--
-- Applied to his journal only by `pnpm db:migrate`, which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN ref TEXT DEFAULT NULL
  CONSTRAINT ref_shape
  CHECK ( ref IS NULL OR (
    length(ref) BETWEEN 7 AND 28
    AND ref GLOB '[A-Z]-[0-9A-HJKMNP-TV-Z][0-9A-HJKMNP-TV-Z][0-9A-HJKMNP-TV-Z][0-9A-HJKMNP-TV-Z][0-9A-HJKMNP-TV-Z]*'
    AND substr(ref, 3) NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'
  ) );

CREATE UNIQUE INDEX idx_cards_ref ON cards(ref);

CREATE TRIGGER card_ref_is_written_once
BEFORE UPDATE OF ref ON cards
WHEN OLD.ref IS NOT NULL AND NEW.ref IS NOT OLD.ref
BEGIN
  SELECT RAISE(ABORT, 'cards.ref is written once: a card''s reference id never changes (D-975)');
END;
