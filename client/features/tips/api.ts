import { hc } from 'hono/client'

import type { TipsAppType } from '../../../server/http/tip-routes.ts'
import type { TipSettings } from '../../../shared/schemas/tip-settings.ts'
import type { TipCounts, TipPresence, TipResponse, TipsToday } from '../../../shared/tips/wire.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * Every request about the mentor's tips (MENTOR-1B), through a typed client of the tip routes alone. **Today's tips are a
 * GET** that carries the page's presence (a dialog open, the theme) and says whether a look is due; **the look is the one
 * POST, sent only then** — so a page that shows no tip sends nothing but GETs. The look is quiet: its answer is the tip
 * it showed, and announcing would make the day read again. His answer is announced, so the liked tips re-read (D-845).
 */
const tips = hc<TipsAppType>('/api/tips')

/** Today's tips, and whether a look is due — with the page's presence as two hints (memory only on the server). */
export async function readTips(accountId: string, presence: TipPresence, signal: AbortSignal): Promise<TipsToday> {
  const query = { busy: presence.busy ? '1' : '0', theme: presence.theme } as const
  return unwrap<TipsToday>(await tips.accounts[':id'].today.$get({ param: { id: accountId }, query }, { init: { signal } }))
}

/** Today's look, sent when the read says one is due: the moments asked, and each tip chosen written. */
export async function lookTips(accountId: string, signal: AbortSignal): Promise<TipsToday> {
  return unwrap<TipsToday>(await tips.accounts[':id'].look.$post({ param: { id: accountId } }, { init: { signal } }))
}

/** A reviewed day: GREEN_DAY_CLOSE asked of its frozen facts, and its tips answered. */
export async function reviewLook(accountId: string, day: string, signal: AbortSignal): Promise<TipsToday> {
  return unwrap<TipsToday>(await tips.accounts[':id'].days[':day']['review-look'].$post({ param: { id: accountId, day } }, { init: { signal } }))
}

/** «به‌دردبخور بود» or «الان نه», once. */
export async function answerTip(impressionId: string, response: TipResponse): Promise<void> {
  await announced(unwrap<{ answered: true }>(await tips.impressions[':id'].response.$put({ param: { id: impressionId }, json: { response } })))
}

export async function readTipSettings(signal: AbortSignal): Promise<TipSettings> {
  return unwrap<TipSettings>(await tips.settings.$get(undefined, { init: { signal } }))
}

export async function saveTipSettings(settings: TipSettings): Promise<TipSettings> {
  return unwrap<TipSettings>(await tips.settings.$put({ json: settings }))
}

export async function readTipCounts(signal: AbortSignal): Promise<TipCounts> {
  return unwrap<TipCounts>(await tips.counts.$get(undefined, { init: { signal } }))
}
