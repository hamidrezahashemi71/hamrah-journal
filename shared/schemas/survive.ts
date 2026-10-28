import { z } from 'zod'

/**
 * **"Do I trade tomorrow?" — the four answers** (SURVIVE-1, D-778). `yes`: the worst case — every open stop hit now —
 * stays inside every limit; `at_risk`: it passes level 2 of one; `no`: it breaches one; `unknown`: a position has no
 * stop, or a risk the guard cannot price, so there is no worst case to judge. Stored per leg (0046,
 * `leg_survive_state_is_known`) — the DDL holds the same four names.
 */
export const SURVIVE_STATES = ['yes', 'at_risk', 'no', 'unknown'] as const
export const SurviveStateSchema = z.enum(SURVIVE_STATES)
export type SurviveState = z.infer<typeof SurviveStateSchema>

/** «سازگاری قوانین»'s findings (SURVIVE-1 §4, D-782) — `shared/survive/consistency.ts` names what each one is. */
export const FINDING_KEYS = ['a', 'b-loss', 'b-budget', 'c', 'd', 'e', 'f'] as const
export const FindingKeySchema = z.enum(FINDING_KEYS)
export type FindingKey = z.infer<typeof FindingKeySchema>
