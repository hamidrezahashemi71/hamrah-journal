import { z } from 'zod'

import type { DaySyncProposal } from '../../shared/day-sync/proposal.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { TicketSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { planSync, type Choices } from '../domain/sync-plan.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { WriteRefused } from '../repository/cards.ts'
import { readSyncJournal } from '../repository/sync-journal.ts'

/**
 * **The one confirm both syncs share** (day 23A-2, D-322; shared since 23B-2) — the day sync's and "sync what's
 * missing"'s. What a confirm may ask for, and its answer as a status. The two routes differ only in which days they
 * read; how the rows he chose become writes is `server/domain/sync-plan.ts`, which the live guard's automatic
 * recording calls too (5L-B, D-423).
 */

/** What a confirm sends beside the fingerprint: tickets only — the rows are always the server's. */
export const ChoicesShape = {
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  /** The rows to WRITE as new cards, by ticket. */
  ticked: z.array(TicketSchema),
  /** The rows to LINK to the card he typed, filling its blanks only (23B-1, D-311). Absent from a 23A-2 client. */
  linked: z.array(TicketSchema).default([]),
  /** The rows whose card is recorded from the `#plan` he typed beside it (23B-1, D-326). */
  with_plan: z.array(TicketSchema).default([]),
  /** The closure rows to write — the plans the broker's order state closes (23B-5, D-359). Absent from an older client. */
  closed: z.array(TicketSchema).default([]),
  /** The stop rows to write — all the preview offered, or none (23C-2, one tick for the group). Absent from an older client. */
  stopped: z.array(TicketSchema).default([]),
  /** The add rows he says are NOT adds: each is written as the first leg of a pyramid of its own (5L-B2). Absent from an older client. */
  not_adds: z.array(TicketSchema).default([]),
}

export type ApplyOutcome =
  | { readonly status: 201; readonly written: Card[] }
  | { readonly status: 400; readonly error: string }
  | { readonly status: 409; readonly error: string }

/**
 * Read the journal, plan the writes, write them as one transaction — the cards written, or why not. `fresh` is the
 * server's own read made for this confirm; a fingerprint other than the one he saw is a 409 the caller answers with
 * the new preview.
 */
export function applySync(
  db: Db,
  account: Pick<Account, 'id' | 'initial_balance_minor'>,
  fresh: { readonly proposal: DaySyncProposal | null; readonly fingerprint: string | null },
  choices: Choices,
  now: Date,
  newPlanOnChart: boolean,
): ApplyOutcome {
  const plan = planSync(fresh, choices, readSyncJournal(db, account, fresh.proposal), now, () => crypto.randomUUID())
  if (!plan.ok) return { status: plan.status, error: plan.error }
  try {
    return { status: 201, written: applyDaySyncWrites(db, plan.writes, plan.at, newPlanOnChart) }
  } catch (error) {
    if (error instanceof WriteRefused) return { status: 409, error: error.message }
    throw error
  }
}
