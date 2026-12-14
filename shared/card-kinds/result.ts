import { z } from 'zod'

import { ExitPriceScaleSchema, ExitReasonSchema } from '../schemas/exit-facts.ts'
import { ExitWhySchema } from '../schemas/exit-why.ts'
import { BrokerTimeSchema, IdSchema, MinorAmountSchema, ScaledPriceSchema, TicketSchema, VolumeLotsSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The outcome of a position.
 *
 * Both money fields are magnitudes and both are non-negative: a loss is recorded in
 * `loss_minor`, never as a negative `profit_minor`. The sign lives in which column it is,
 * which is what makes a result's net a plain difference of two columns (SPEC.md §4).
 *
 * **They are the NET figure** (D-223): profit + commission + swap of the closing deal, as MetaTrader's
 * History row shows it. The four columns below 0014 are what the broker said about that same closing
 * deal, kept beside the net — never added to it again, which is why the balance's terms (`balanceTerms`)
 * count a result's net and nothing else of it (D-312).
 */
export const ResultPayloadSchema = z.strictObject({
  body: z.string(),
  profit_minor: MinorAmountSchema.nonnegative(),
  loss_minor: MinorAmountSchema.nonnegative(),
  /**
   * **What the closing deal said** — 0014, day 23B-1c. Its ticket (`DEAL:<exit>`, write-once, under the
   * same partial unique index as every ticket), its own commission and swap, and the broker's stamp. All
   * null on a result he typed. Written by the day sync's `#result` rows (23B-1d), never by a patch.
   */
  mt5_ticket: TicketSchema.nullable().default(null),
  commission_minor: MinorAmountSchema.nullable().default(null),
  swap_minor: MinorAmountSchema.nullable().default(null),
  mt5_broker_time: BrokerTimeSchema.nullable().default(null),
  /**
   * **The `#trade` this result settles** — the column behind `settles` below (0014). Many results to one
   * trade: a partial close is one result per closing deal (`PHASE2_MT5_FILL_SPEC.md` §7.3). Checked by
   * `settlesLinkRefusal` (`link.ts`) the way `from_plan_card_id` is by `planLinkRefusal`.
   */
  settles_card_id: IdSchema.nullable().default(null),
  /**
   * **The price that closing deal was filled at, the scale it is in, and why MetaTrader says it closed** — 0024
   * (`exit-facts.ts`). Read from the deal when the sync creates the result; null on one he typed, which cannot type
   * them. **Not money**: neither list of terms below names them, and the slippage they give is derived, never stored.
   */
  exit_price_scaled: ScaledPriceSchema.nullable().default(null),
  exit_price_scale: ExitPriceScaleSchema.nullable().default(null),
  exit_reason: ExitReasonSchema.nullable().default(null),
  /** **How much of the position that deal closed** — 0028, the deal's own volume, 1 = 0.01 lot. Not money either. */
  closed_volume_lots_hundredths: VolumeLotsSchema.nullable().default(null),
  /**
   * **Why he closed it, in his words** — 0043 (G6, D-682). His, so in the create and the patch; MetaTrader's
   * `exit_reason` above is never overwritten by it. Read through `exitWhyOf`, which falls back to the broker's.
   */
  exit_why: ExitWhySchema.nullable().default(null),
})

export const resultKind = {
  id: 'RESULT',
  hashtag: '#result',
  refLetter: 'R',
  label: 'Result',
  bodyLabel: 'entry',
  accent: 'kind-result',
  schema: ResultPayloadSchema,
  hasImages: true,
  entry: 'form',
  writing: 'form',
  /** A result is money: a second card would move the balance by it again. */
  copy: 'never',
  priceAlert: 'none',
  reminder: 'none',
  lesson: 'offered',
  madeUnder: 'none',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'never',
  scenario: 'none',
  breakout: 'none',
  /**
   * Its net: profit, less loss. **Never its own commission or swap** — they are already inside that net (D-223),
   * and counting them again would charge the exit deal's costs twice.
   */
  balanceTerms: [
    { column: 'profit_minor', sign: 1, whenAbsent: 'refuse' },
    { column: 'loss_minor', sign: -1, whenAbsent: 'refuse' },
  ],
  /** Its net is the day's P/L exactly as it is the balance's — what a result is for (D-340). */
  pnlTerms: [
    { column: 'profit_minor', sign: 1, whenAbsent: 'refuse' },
    { column: 'loss_minor', sign: -1, whenAbsent: 'refuse' },
  ],
  linkedFrom: null,
  /** The kind whose cards a result closes, and since 0014 the kind `settles_card_id` must point at. */
  settles: 'TRADE',
  drawnFrom: null,
  liveOf: null,
  annotated: 'none',
  contextAsk: 'none',
  /** **The closing deal** (23B-1c) — `DEAL` on the side `#trade` does not claim. */
  filledFromTerminal: [{ namespace: 'DEAL', side: 'closing' }],
} as const satisfies CardKindDefinition

export type ResultPayload = z.infer<typeof ResultPayloadSchema>
