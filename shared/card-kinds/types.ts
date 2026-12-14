import type { ZodObject } from 'zod'

import type { TerminalSource } from '../schemas/terminal.ts'

/**
 * The card kinds, in display order. This list is the single place the ids are written down:
 * `CardKindId`, the registry's completeness check and the Zod enum are all derived from it,
 * so they cannot drift apart.
 *
 * Adding a fifth kind starts here — see the recipe in ARCHITECTURE.md §3.
 *
 * The order is the **lifecycle** of `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9 — the chart read, the
 * commitment, the entry, the outcome — with the catch-all last. `PLAN` was inserted at index 1
 * rather than appended, which renumbers the keyboard digits of the three kinds after it
 * (`#trade` 2→3, `#result` 3→4, `#note` 4→5). That is a deliberate trade: the picker is read left
 * to right and the digits are learned from it, so an order that matches how a trading day
 * actually runs is worth more than never renumbering. It is also as cheap as it will ever be —
 * four cards had been written when this changed.
 */
export const CARD_KIND_IDS = ['ANALYSIS', 'PLAN', 'TRADE', 'RESULT', 'NOTE', 'BALANCE', 'LIVE'] as const

export type CardKindId = (typeof CARD_KIND_IDS)[number]

/** The money columns a kind may count in the balance (D-312). Each is integer minor units. */
export type BalanceColumn = 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor'

/**
 * **One column a kind counts in the derived balance, and with which sign** (R-b, D-312; day 23B-1c).
 *
 * `whenAbsent` says what a NULL in that column means, because the two kinds that move the balance mean
 * opposite things by it:
 * - `refuse` — a state the schema and the DDL already forbid (a `#result` with no profit column). The
 *   balance **throws** rather than count the card as zero, as `netMinor` always has.
 * - `not-recorded` — a `#trade` typed by hand has no commission because nobody recorded one. That term is
 *   **left out**, never read as zero: the absence-as-zero guard holds here as everywhere.
 */
export interface BalanceTerm {
  readonly column: BalanceColumn
  readonly sign: 1 | -1
  readonly whenAbsent: 'refuse' | 'not-recorded'
}

/**
 * Everything the app is allowed to know about a card kind. ARCHITECTURE.md §3.
 *
 * The rest of the codebase reads these fields; it never branches on the id. That is why
 * `switch (kind)` is a lint error outside this folder: each new branch elsewhere is a place
 * that has to be found again when a fifth kind arrives.
 *
 * §3 sketched the schema slot as `ZodTypeAny`. It is `ZodObject` here: every payload is a
 * set of named fields, and having the shape available is what lets the `cards` row schema
 * read the kind-conditional rules off the registry instead of restating them (see
 * shared/schemas/card.ts and ARCHITECTURE.md D-015).
 */
export interface CardKindDefinition<S extends ZodObject = ZodObject> {
  readonly id: CardKindId
  /** Fixed, rendered, never typed by the user and never stored (SPEC.md §3). */
  readonly hashtag: `#${string}`
  readonly label: string
  /**
   * **The letter a card's reference id starts with** (NOTE-1B, D-975) — `N` in `N-7K3QM`, so a ref says what it names.
   * One Latin capital, distinct per kind (`index.test.ts`); a kind never changes (D-112), so neither does its cards' refs.
   */
  readonly refLetter: string
  /**
   * **Which of the form's words names this kind's text box** (FIELD-1E, D-606) — «متن» (`entry`), «یادداشت» (`note`)
   * or «توضیحات» (`notes`), as each kind's form already labels `body`. A key, never the words: they are the copy
   * layer's (`shared/card-revisions/labels.ts`), so the history and `day.md` say what the form says.
   */
  readonly bodyLabel: 'entry' | 'note' | 'notes'
  /** A design-token *name*, never a colour value — day 4 owns what it resolves to. */
  readonly accent: string
  /** The Zod schema for this kind's payload: the fields beyond the common card columns. */
  readonly schema: S
  readonly hasImages: boolean
  /**
   * **How a card of this kind comes to exist** (day 23B-4) — `form`: he writes it, from the picker, its digit and its
   * form, and may edit it; `sync-only`: only a sync writes it (`#balance`), so it has no place in the picker and the
   * create route refuses it; an edit may change his text and nothing the broker wrote (23B-5, D-360,
   * `refuseSyncOnlyEdit`). A variant, not a flag (rule 12).
   *
   * `automatic` (LIVE-1, 0057): the journal makes it from something he did — a `#live` from his edit of an open trade —
   * so, as a sync-only kind, it is in neither the picker nor the create route, and an edit changes his text and images
   * only.
   */
  readonly entry: 'form' | 'sync-only' | 'automatic'
  /**
   * **What he writes this kind's text in** (NOTE-1A, D-964): `form` — the card form's plain text box; `editor` — the
   * built-in editor (headings, lists, quote and code blocks, a direction per paragraph, READ-1's marks), which autosaves
   * the text without a history row and seals it into one on Ctrl+S or close (D-966). Only an `editor` kind's card may
   * carry paragraph attributes (`body_blocks`, 0066) or have its marks written by a save. A variant, not a flag (rule 12).
   */
  readonly writing: 'form' | 'editor'
  /**
   * **Whether a card of this kind can be copied and pasted as a new one** (UX-4, D-469) — `whole`: its text, its own
   * fields and every image, to any day of any account; `never`: it holds something a second card must not — money, a
   * link, a MetaTrader ticket — so there is no copy button and the route refuses. A variant, not a flag (rule 12).
   *
   * `index.test.ts` holds what `whole` promises: such a kind moves no balance and no P/L, links to nothing, settles
   * nothing, is filled from nothing, and is written by him. What a copy carries is the kind's own payload columns
   * (`copy.ts`), so a new copyable kind touches no route.
   */
  readonly copy: 'whole' | 'never'
  /**
   * **Whether a card of this kind offers «هشدار قیمت»** (5L-D part B, owner's brief 2026-10-14) — `offered`: a price
   * alert can be set from it, and remembers it; `none`: no such button. A plan and an analysis are where a level is
   * named before the price gets there. A variant, not a flag (rule 12).
   */
  readonly priceAlert: 'offered' | 'none'
  /**
   * **Whether a card of this kind can remind him later** (FIELD-1C, D-587). `offered`: «یادآور» on the card and in its
   * form, and the server keeps one open reminder for it; `none`: neither. Only a #note, by the owner's brief.
   */
  readonly reminder: 'offered' | 'none'
  /**
   * **Whether a card of this kind offers «تبدیل به درس»** (MENTOR-1A, D-918) — `offered`: its «…» opens the lesson form
   * with its text, and the lesson keeps the card as its source (`lessons.from_card_id`); `none`: no such command. A
   * #note, an #analysis and a #result, by the owner's brief; a #trade's is deferred by his plan-mode ruling (2026-11-03).
   */
  readonly lesson: 'offered' | 'none'
  /**
   * **Whether a card of this kind can be made under another from that card itself** (UX-12 item 7, D-1115) — `offered`: the
   * card's right-click menu and its «…» hold it, and `POST /api/cards` takes `under_card_id` for it; `none`: neither, and
   * the route refuses. A #note and an #analysis, as he wrote; a #live has its own way, and any other kind joins by a drag.
   */
  readonly madeUnder: 'offered' | 'none'
  /**
   * **Whether a card of this kind is duplicated in one press** (PLAN-DUP-1, D-1116) — `one-press`: «تکثیر» is the first entry
   * of its «…», and the route makes a new one with every field of it, under it, never sent; `none`: neither. The #plan only,
   * by his ruling. Not `copy` (UX-4): a copy is pasted anywhere and carries no link, ticket or money; this one is a plan.
   */
  readonly duplicate: 'one-press' | 'none'
  /**
   * **Whether a new card of this kind is written while the day is paused** (PAUSE-1, D-1120; his ruling of 2026-11-25 15:42)
   * — `refused`: «مکث» shuts every way he makes one, and the server's one door (`createCardNow`) answers 409 `PAUSED`;
   * `written`: as ever — "a pause stops new risk, not the journal". The #plan only: C7's one exception to "never block a
   * save", by his ruling, carried by this variant so no other kind inherits it by accident. The day sync, the simulator's
   * player and a restore never pass that door and are never refused.
   */
  readonly whilePaused: 'written' | 'refused'
  /**
   * **Whether he may move a card of this kind in its day's list** (FEED-MOVE-1, D-1179; his ruling of 2026-11-30 13:40) —
   * `in-day`: what he writes; `never`: what MetaTrader wrote stands at its own time. The table's CHECK names the same three.
   */
  readonly moves: 'in-day' | 'never'
  /**
   * **Whether a card of this kind may hold a scenario of his own** (UX-7 item 8, D-843) — `offered`: «افزودن سناریو» in
   * its form writes the fenced block into its body, the card draws it as rows, and the day read offers «ساخت #plan»
   * from it as from a saved answer; `none`: a block in its body is text. Only the #analysis, where an idea is written.
   */
  readonly scenario: 'offered' | 'none'
  /**
   * **Whether the journal measures a breakout snapshot for a card of this kind, and of which moment** (BRK-1, D-869) —
   * a pending row is written with the card, filled once from closed bars, the calendar and the clock, and drawn as one
   * calm line. `at-save`: the moment it was saved (a MetaTrader order's own instant, for one the sync made from an
   * order) — the #plan; `at-entry`: the moment it was entered — the #trade; `none`: never.
   */
  readonly breakout: 'at-save' | 'at-entry' | 'none'
  /**
   * **What a card of this kind adds to the balance** — empty for a kind that moves nothing. Replaced the
   * `affectsBalance` flag on day 23B-1c (D-312, R-b): a `#result` counts its net (profit, less loss), a
   * `#trade` its own commission and swap, which until then the journal stored and left out of the balance it
   * was supposed to explain. The balance is derived from exactly these terms (`balance.ts`), every time.
   */
  readonly balanceTerms: readonly BalanceTerm[]
  /**
   * **What a card of this kind adds to the day's PROFIT OR LOSS** — every P/L figure reads this, never
   * `balanceTerms` (D-340, owner's ruling; day 23B-3). Today the two lists are equal for every kind: a result's net
   * and a trade's own costs are both money won or lost trading. They part with the `#balance` kind (23B-4), whose
   * deposit or withdrawal moves the balance and is never profit, never loss — so it must not reach the day's net,
   * the daily-loss %, a drawdown, an account high, a profit lock or a statistic. Each term here must also be one of
   * the kind's `balanceTerms` (`index.test.ts`): P/L is a part of what moves the balance, never more.
   */
  readonly pnlTerms: readonly BalanceTerm[]
  /**
   * **The kind a card of this kind may be recorded from**, through `from_plan_card_id` — or null for a
   * kind that links to nothing. PLAN on TRADE, today (`PHASE2_PLAN_CARD_SPEC.md` Part 2 §9).
   *
   * Everything that has to know "a trade comes from a plan" reads this instead of naming either:
   * the rule that refuses a link to the wrong kind (`link.ts`, D-091), the open-plans query, and the
   * "Record the trade" button. Without it each of those would spell a kind outside the registry,
   * which is the leak D-062's guard exists to catch.
   *
   * Two invariants are held by `index.test.ts` rather than by the type: a kind with a `linkedFrom`
   * declares the column and a kind without one does not (D-015's rule, as D-063 held it for money),
   * and **a kind that is linked from never itself carries a link** — one level, which is what lets a
   * restore insert every unlinked card before every linked one and be done.
   */
  readonly linkedFrom: CardKindId | null
  /**
   * **The kind whose cards a card of this kind closes** — TRADE on RESULT, today — or null (14f, D-221).
   *
   * Read by the day's tally (`shared/day-tally.ts`), which sets the trades filed under a day beside the results
   * filed under it. A declaration, not a link: nothing joins one card to another, and no column stands behind
   * it. It lives here so the tally names neither kind (`no-kind-literals.test.ts`).
   */
  readonly settles: CardKindId | null
  /**
   * **The kind whose card a card of this kind was drawn from**, through `analysis_card_id` — ANALYSIS on PLAN, today —
   * or null (PLAN-1, 0030). A plan is the commitment made from a chart read, and one read may yield two alternative
   * plans. The third link column, with `linkedFrom`'s promise about it (`index.test.ts`): declared exactly when this
   * names a kind. Unlike the other two it is **his to set and to change** — it says where an intention came from,
   * not which execution answers it — so it rides the form's ordinary patch.
   */
  readonly drawnFrom: CardKindId | null
  /**
   * **The kind whose card a card of this kind annotates while it is open**, through `live_of_card_id` — TRADE on LIVE
   * (LIVE-1, 0057) — or null. The fourth link column, with the other three's promise (`index.test.ts`): declared
   * exactly when this names a kind. Born with the card and never changed: the server writes it from the trade he was
   * editing. **Not `linkedFrom`**: what reads that reads "is a trade recorded from a plan".
   */
  readonly liveOf: CardKindId | null
  /**
   * **Whether his own edit of an open card of this kind is filed as a moment of it** (LIVE-1, owner's rulings
   * 2026-11-02 14:35) — `live-while-open`: an edit he makes by hand while the position is open makes a card of the kind
   * whose `liveOf` names this one; `none`: never. The #trade only — what actually happens in MetaTrader; a #plan never.
   */
  readonly annotated: 'live-while-open' | 'none'
  /**
   * **Whether an open card of this kind asks him the five context questions, once** (SMB7-B, the owner's SMB7 ruling 5b,
   * D-935) — `after-open`: while the position MetaTrader holds is open (`shared/trade-open.ts`, #live's own rule), the
   * card offers Holden's five questions, and his answers are written once to `trade_context_answers` and never again;
   * `none`: never. The #trade only — «تلخی رعایت نکردنشان باید در یادم بماند»: a #plan is never asked, and a #live
   * inherits nothing (the questions belong to the trade).
   */
  readonly contextAsk: 'after-open' | 'none'
  /**
   * **The MetaTrader objects a card of this kind may be filled from** — `['ORDER', 'POSITION']` on
   * `#plan`, empty everywhere else today (day 18, D-233/D-235). `#trade` and `#result` take `DEAL` in
   * their own sessions; a deal is a finished thing, and a plan is never filled from one.
   *
   * Read the way the fill actually asks: **given a row the terminal returned, which kind does it
   * open?** `PHASE2_MT5_FILL_SPEC.md` §8 proposed a `canFillFromMt5` boolean instead, written when the
   * fill was a button on a card and before Amendment 1 reversed the order. A boolean cannot answer
   * this question, and the obvious alternative — a small `{ ORDER: 'PLAN' }` map beside the fill —
   * spells a kind outside this folder, which `no-kind-literals.test.ts` refuses and rightly.
   *
   * It is also the registry's answer to *which kinds carry `mt5_ticket`*: a kind declares the column
   * exactly when this list is non-empty, held by `index.test.ts` the way `linkedFrom`'s promise is.
   *
   * **Side-qualified since day 23B-1c.** A namespace alone stopped naming a kind the day a `#result` could be
   * filled: a `DEAL:` row opens a position (`#trade`) or closes one (`#result`). Each entry therefore says
   * both, and no two kinds may claim the same pair (`index.test.ts`).
   */
  readonly filledFromTerminal: readonly TerminalSource[]
}
