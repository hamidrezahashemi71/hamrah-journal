import type { CardOutsideInput } from '../../../../../../shared/schemas/card-outside.ts'
import { brokerDayOfUnix } from '../../../../../../shared/broker-day.ts'
import { brokerClockOf } from '../../../../../../shared/plan-cancel.ts'
import type { CardSeed } from '../../types.ts'

/**
 * **Which block a kept draft is of** (SCAN-2, D-1267): its identity, written with the form's text. A draft comes back only into a
 * form of the same block. In another block's form its texts would stand beside figures it never had — the parts he has not
 * touched are the new block's (data-integrity-reviewer, 2026-12-27) — so it is dropped before that form opens.
 */
export const BLOCK_DRAFT_KEY = 'outsideBlock'

export const blockDraft = (outside: CardOutsideInput | undefined): Record<string, string> => (outside === undefined ? {} : { [BLOCK_DRAFT_KEY]: outside.block_sha256 })

export const isDraftOfBlock = (values: Readonly<Record<string, string | undefined>>, sha256: string | undefined): boolean =>
  sha256 !== undefined && values[BLOCK_DRAFT_KEY] === sha256

/**
 * **The block's expiry has left the broker's today** while the form stood open: the plan keeps a minute alone, read on the day it
 * is saved, so «23:50» saved after midnight would be tonight's. Only while the box still says the block's own minute — a time he
 * typed is his. The broker's clock is the one the block was read by, so nothing has to be read again at the save.
 */
export function expiryMoved(seed: CardSeed | undefined, expiryText: string, nowMs: number): boolean {
  const { expiryDay = null, brokerOffsetSeconds = null } = seed?.outsideTerms ?? {}
  const minute = seed?.plan_expiry_broker_minute ?? null
  if (expiryDay === null || brokerOffsetSeconds === null || minute === null) return false
  return expiryText.trim() === brokerClockOf(minute) && brokerDayOfUnix(Math.floor(nowMs / 1000) + brokerOffsetSeconds) !== expiryDay
}
