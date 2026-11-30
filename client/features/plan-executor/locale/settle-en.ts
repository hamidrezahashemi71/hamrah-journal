/**
 * **A send MetaTrader answered unclearly, in words** (EXEC-SENT-1, D-1106) — `FARSI_COPY_REVIEW.md` §152, APPROVED 2026-11-30: the doubt
 * on the card's line and under the send dialog's S7 row, his two presses and the order's number, what a settlement says of
 * itself, and what the executor does not keep for an adopted order. Its file beside `en.ts`, in `plan-executor`'s table as
 * `settle`. A moment named here is the read of MetaTrader's DEALS (kept until something happens) — never the account's 5-second
 * read, which has its own words.
 */
const settle = {
  // 1b–4: the question under S7's row, his two presses, the order's number.
  ask: 'If it is in MetaTrader, or is not, say so:',
  there: 'It is in MetaTrader',
  notThere: 'It is not in MetaTrader',
  ticket: 'Order number in MetaTrader',
  record: 'Record',
  // The read's name, in strings 1 and 7.
  lastRead: (time: string) => `last deals read ${time}`,
  noRead: 'the deals are not read since',
  // 7: the line of a doubt, after its refusal.
  maybe: ' — it may have been placed',
  looking: (read: string) => ` · the journal is looking for it (${read})`,
  // 7b: what settled it.
  foundByJournal: (time: string) => ` · found in MetaTrader by the journal ${time}`,
  // … and once it has ended: whoever found it first, its end is the journal's own reading.
  seenByJournal: (time: string) => ` · seen in MetaTrader by the journal ${time}`,
  foundByYou: (time: string) => ` · by your word ${time}`,
  notPlacedByJournal: (time: string) => `Not placed — the journal did not find it in MetaTrader ${time}`,
  notPlacedByYou: (time: string) => `Not placed — by your word ${time}`,
  // 9, with data-integrity-reviewer's m4: an adopted order.
  unwatched: 'The executor does not watch this order’s conditions — «Cancel and send again» gives it back.',
  unwatchedPast: ' Past its cancel time a stopped day does not remove it either.',
  // 10, 11, 15: his word not recorded — 409 `settled`; 409 `not-a-candidate`, by the press.
  already: 'The journal has just settled it from MetaTrader — your word was not recorded.',
  notThatOrder: 'That order is not in the journal’s last deals read as this plan’s — check the number, or press again after the next read.',
  notAsRead: 'Your word was not recorded: the journal’s last deals read does not agree with it — see the plan’s line, and press again after the next read.',
  // 13: another live card holds the order as its own.
  held: (order: string, card: string) => `Order ${order} is in MetaTrader but held by card ${card} — settle that card first.`,
}

export default settle
