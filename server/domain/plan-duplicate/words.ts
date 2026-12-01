import type { DuplicateInputSchema } from '../../../shared/schemas/plan-duplicate.ts'
import type { z } from 'zod'

/** **The origin line's words** (§154, APPROVED), in the language of the page he pressed on — written into his card's text. */
const ORIGIN = { en: (ref: string) => `Duplicated from ${ref}`, fa: (ref: string) => `تکثیر از ${ref}` } as const

export const originLineOf = (language: z.infer<typeof DuplicateInputSchema>['language'], ref: string | null): string | null =>
  ref === null ? null : ORIGIN[language](ref)
