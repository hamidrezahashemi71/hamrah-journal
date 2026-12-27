import { INBOX_SETTLE_MS } from '../../shared/scan/inbox.ts'
import { OUTSIDE_MAX_BYTES } from '../../shared/scan/outside-text.ts'
import { readPlanBlock, type PlanBlock } from '../../shared/scan/plan-block.ts'
import type { BlockRefusal } from '../../shared/scan/plan-block-refusal.ts'

/**
 * **A plan file's bytes, read as one block** (SCAN-2, D-1270; the plan's §3B) — pure. The paste's reader reads it (`readPlanBlock`),
 * after the two things a paste cannot be: longer than the bound on disk, or not UTF-8.
 *
 * `WAIT`: refused, and so young that its writer may not be done. A whole block never waits: its END is its writer's word.
 */
export type FileRead =
  | { readonly read: 'WAIT' }
  | { readonly read: 'REFUSED'; readonly refusal: BlockRefusal }
  | { readonly read: 'WHOLE'; readonly block: PlanBlock }

export function readFileBytes(bytes: Uint8Array, mtimeMs: number, nowMs: number): FileRead {
  const read = readBytes(bytes)
  // Either side of now: a file dated ahead by a stepped clock must not wait for ever.
  return read.read === 'REFUSED' && Math.abs(nowMs - mtimeMs) < INBOX_SETTLE_MS ? { read: 'WAIT' } : read
}

function readBytes(bytes: Uint8Array): Exclude<FileRead, { read: 'WAIT' }> {
  const refused = (why: 'TOO_LONG' | 'NOT_TEXT' | 'NO_BLOCK' | 'HALF_WRITTEN'): FileRead & { read: 'REFUSED' } => ({ read: 'REFUSED', refusal: { line: null, why: { why } } })
  if (bytes.length > OUTSIDE_MAX_BYTES) return refused('TOO_LONG')
  const text = textOf(bytes)
  if (text === null) return refused('NOT_TEXT')
  const read = readPlanBlock(text)
  if (read.read === 'NONE') return refused('NO_BLOCK')
  return read.read === 'REFUSED' && read.refusal.why.why === 'NO_END' ? refused('HALF_WRITTEN') : read
}

/** The bytes as UTF-8, or null when they are not: never with a character put in place of one that did not read. */
export function textOf(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}
