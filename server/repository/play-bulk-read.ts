import { type BulkBook, type BulkCard, bulkBook } from '../../shared/play-bulk/groups.ts'
import type { PastedCard } from '../../shared/play-bulk/refusal.ts'
import { isOpenTrade } from '../../shared/trade-open.ts'
import type { Db } from '../db/connection.ts'
import { CARRIES_A_PLAY, TAKES_A_PLAY } from './card-play.ts'
import { visible } from './card-visibility.ts'

/**
 * **What a bulk change of plays is judged by** (SETUP-BULK-1, D-1189): the account's cards that carry a play, and the cards a
 * pasted code names. Reads only; which kinds carry a play, and which take a position, is the registry's answer (`card-play.ts`).
 */

/** Every card of the account that carries a play, in any state: a card in the bin holds its group (`refusal.ts`). */
export function readBulkBook(db: Db, accountId: string): BulkBook {
  type Row = Omit<BulkCard, 'trade' | 'binned' | 'answers' | 'open'> & Parameters<typeof isOpenTrade>[0] &
    { readonly trade: number; readonly binned: number; readonly answers: number }
  const rows = db.prepare<[string], Row>(
    `SELECT id, ref, kind, day, occurred_at, symbol, direction, setup_id, from_plan_card_id, pyramid_id, leg_index, mt5_ticket, mt5_position_ticket,
            volume_lots_hundredths, kind IN (${TAKES_A_PLAY}) AS trade, deleted_at IS NOT NULL AS binned, checklist_answers IS NOT NULL AS answers
       FROM cards WHERE account_id = ? AND kind IN (${CARRIES_A_PLAY}) ORDER BY occurred_at, id`,
  ).all(accountId)
  const settling = closesByTrade(db, accountId)
  return bulkBook(rows.map(({ mt5_position_ticket, volume_lots_hundredths, trade, binned, answers, ...card }): BulkCard => ({
    ...card, trade: trade === 1, binned: binned === 1, answers: answers === 1,
    open: trade === 1 && isOpenTrade({ mt5_ticket: card.mt5_ticket, mt5_position_ticket, volume_lots_hundredths }, settling.get(card.id) ?? []),
  })))
}

interface Close {
  readonly settles_card_id: string
  readonly closed_volume_lots_hundredths: number | null
}

/** What has closed each trade, from the live cards that settle one — as `isOpenTrade` is asked everywhere. */
function closesByTrade(db: Db, accountId: string): ReadonlyMap<string, readonly Close[]> {
  const by = new Map<string, Close[]>()
  const closes = db.prepare<[string], Close>(
    `SELECT settles_card_id, closed_volume_lots_hundredths FROM cards WHERE account_id = ? AND settles_card_id IS NOT NULL AND ${visible('live')}`,
  ).all(accountId)
  for (const close of closes) by.set(close.settles_card_id, [...(by.get(close.settles_card_id) ?? []), close])
  return by
}

/** The cards these codes name, wherever they lie: another account's and one in the bin are said, never silently "not found". */
export function readPasted(db: Db, refs: readonly string[]): ReadonlyMap<string, PastedCard> {
  if (refs.length === 0) return new Map()
  const rows = db.prepare<string[], Omit<PastedCard, 'binned' | 'carries'> & { readonly binned: number; readonly carries: number }>(
    `SELECT card.ref, card.id AS card_id, card.account_id, account.name AS account_name, card.kind,
            card.deleted_at IS NOT NULL AS binned, card.kind IN (${CARRIES_A_PLAY}) AS carries
       FROM cards AS card JOIN accounts AS account ON account.id = card.account_id
      WHERE card.ref IN (${refs.map(() => '?').join(', ')})`,
  ).all(...refs)
  return new Map(rows.map((row) => [row.ref, { ...row, binned: row.binned === 1, carries: row.carries === 1 }]))
}
