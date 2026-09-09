import { z } from 'zod'

/**
 * The shapes every other schema is built from. Each one mirrors a DB CHECK constraint in
 * SPEC.md §3 — the CHECK is the guarantee, this is the message the user gets first.
 */

/** Row ids are generated (crypto.randomUUID), never supplied by a user. */
export const IdSchema = z.uuid()

/**
 * A LOCAL calendar day, 'YYYY-MM-DD'. SPEC.md §3.
 *
 * Zod validates the calendar too, so 2026-02-30 and 2023-02-29 are rejected here. The DB
 * CHECK is only a GLOB shape test, which means this is the *only* layer that catches an
 * impossible date — worth knowing before anyone trims it.
 */
export const LocalDaySchema = z.iso.date()

/**
 * An instant, ISO-8601, offset required. SPEC.md §3.
 *
 * `offset: true` accepts 'Z' and '±HH:MM' and rejects a naive timestamp. A naive one is
 * unrecoverable later: nothing downstream can tell which local moment it meant.
 */
export const IsoInstantSchema = z.iso.datetime({ offset: true })

/**
 * Money, in integer minor units. CLAUDE.md rule 1.
 *
 * Rejects 12.34, NaN and Infinity. Every field and variable holding one of these ends in
 * `_minor`; between the parser and the display formatter money is an integer and nothing else.
 */
export const MinorAmountSchema = z.int()

export const AccountTypeSchema = z.enum(['DEMO', 'LIVE', 'PROP'])

export const TimeframeSchema = z.enum(['M1', 'M5', 'M15', 'M45', 'H1', 'H4', 'D1', 'W1'])

/** ISO-4217-shaped: three uppercase letters. */
export const CurrencySchema = z.string().regex(/^[A-Z]{3}$/, 'expected a 3-letter currency code')

export type Id = z.infer<typeof IdSchema>
export type LocalDay = z.infer<typeof LocalDaySchema>
export type IsoInstant = z.infer<typeof IsoInstantSchema>
export type MinorAmount = z.infer<typeof MinorAmountSchema>
export type AccountType = z.infer<typeof AccountTypeSchema>
export type Timeframe = z.infer<typeof TimeframeSchema>
export type Currency = z.infer<typeof CurrencySchema>
