import { z } from 'zod'

import { SIM_ACCOUNT_TYPES, WORK_ACCOUNT_TYPES } from '../schemas/primitives.ts'

/**
 * **Which journal: his own (WORK) or the simulator's (SIM)** (SIM-1, D-734) — what `/api/health` says, and what the
 * account form and routes take an account type by: SIM only in a SIM journal, and only SIM there (SIM-D2).
 */
export const InstanceSchema = z.enum(['WORK', 'SIM'])
export type JournalInstance = z.infer<typeof InstanceSchema>

export const accountTypesFor = (instance: JournalInstance): readonly string[] =>
  instance === 'SIM' ? SIM_ACCOUNT_TYPES : WORK_ACCOUNT_TYPES
