import { z } from 'zod'

import { CardKindIdSchema } from '../../../shared/card-kinds/index.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { EMPTY_FILTER, type CardFilter } from './filter.ts'

/**
 * **The day's filter, remembered per browser** (FIELD-1D, D-598) — one key, each account's filter under its id, as the
 * quote interval is a browser's (D-578): in no journal and no backup. Storage that throws, or holds what is not a
 * filter, reads as no filter and writes as nothing — never as an error. «پلن‌های فعال» (UX-11 item 9) came later: a
 * filter stored before it has no `openPlans`, and reads as it was, with it off.
 */
export const CARD_FILTER_STORAGE_KEY = 'hamrah.cardFilter'

const FilterSchema = z.strictObject({
  kinds: z.array(CardKindIdSchema),
  openPlans: z.boolean().default(false),
  tags: z.array(z.string()),
  untagged: z.boolean(),
  starred: z.boolean(),
})
const StoredSchema = z.record(z.string(), z.unknown())

const local = (): Storage => window.localStorage

function readAll(storage: () => ReadableStorage): Record<string, unknown> {
  const parsed = StoredSchema.safeParse(JSON.parse(storage().getItem(CARD_FILTER_STORAGE_KEY) ?? '{}'))
  return parsed.success ? parsed.data : {}
}

export function readCardFilter(accountId: string, storage: () => ReadableStorage = local): CardFilter {
  try {
    const parsed = FilterSchema.safeParse(readAll(storage)[accountId])
    return parsed.success ? parsed.data : EMPTY_FILTER
  } catch {
    return EMPTY_FILTER
  }
}

/** False when the browser refused it — the filter holds for this page, it just will not be remembered. */
export function writeCardFilter(accountId: string, filter: CardFilter, storage: () => ReadableStorage & WritableStorage = local): boolean {
  try {
    storage().setItem(CARD_FILTER_STORAGE_KEY, JSON.stringify({ ...readAll(storage), [accountId]: filter }))
    return true
  } catch {
    return false
  }
}
