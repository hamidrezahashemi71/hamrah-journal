import { z } from 'zod'

import { BrokerTimeSchema, IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **One alert the live guard fired, with what it measured** (`alert_events`, migration 0018; 5L-A, spec §3 L-A: "every
 * fired alert is stored as an event — time, rule, measured values").
 *
 * An event with its evidence, never a verdict on a card (D-140): nothing here names a card. The DDL holds the same
 * rules by name.
 */

/** A rule's id, in the shape the table accepts. Which ids exist is `GUARD_RULES`' list (`shared/live-guard/evaluate.ts`). */
export const AlertRuleIdSchema = z.string().regex(/^R[1-9][0-9a-z]{0,2}$/)

/** 1 banner · 2 + Windows toast and phone push · 3 + the terminal's alert and sound, once (D-393). `server/live/deliver.ts`. */
export const AlertLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)])

/**
 * **The figures an alert was measured from: integers and strings, never a float.** Money is in minor units and its
 * key ends `_minor`, as everywhere else — `z.int()` is what refuses a fraction on the way in and on the way out.
 */
export const MeasuredSchema = z.record(z.string().min(1), z.union([z.int(), z.string()]))

export const AlertEventSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  rule: AlertRuleIdSchema,
  level: AlertLevelSchema,
  /** A position's ticket, a group of them, or '' for the account as a whole. */
  subject: z.string().max(200),
  /** Which firing of the rule: R1's 50 / 75 / 100, R3's repeat number, otherwise 0. */
  step: z.int().nonnegative(),
  /** The BROKER's calendar day the alert belongs to — the day a daily loss is counted over. */
  broker_day: LocalDaySchema,
  /** The broker's wall clock when it fired, verbatim and with no offset. */
  broker_time: BrokerTimeSchema,
  /** His local day: the tab the banner is shown on. */
  day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  measured: MeasuredSchema,
})

/**
 * **An alert proven wrong, voided — kept with its evidence, never counted** (`alert_voids`, migration 0072; D-1008).
 * Written by a migration naming an ended broker day, and by a restore putting one back; no route writes one.
 */
export const AlertVoidSchema = z.strictObject({
  alert_id: IdSchema,
  decision: z.string().regex(/^D-[0-9]{1,6}$/),
  reason: z.string().trim().min(1).max(500),
  evidence: MeasuredSchema,
  voided_at: IsoInstantSchema,
})

export type AlertLevel = z.infer<typeof AlertLevelSchema>
export type Measured = z.infer<typeof MeasuredSchema>
export type AlertEvent = z.infer<typeof AlertEventSchema>
export type AlertVoid = z.infer<typeof AlertVoidSchema>
