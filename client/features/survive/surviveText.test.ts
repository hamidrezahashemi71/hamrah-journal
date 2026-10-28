import { describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { Finding } from '../../../shared/survive/consistency.ts'
import type { SurviveFacts } from '../../../shared/survive/tomorrow.ts'
import { textOfNode } from '../live-guard/collapse.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { findingDetail, rulesStripLine, survivalLabel, surviveNotices, tomorrowLine } from './surviveText.ts'

/**
 * **SURVIVE-1's sentences** — the strip's «فردا» and «قوانین» lines, a finding's row, and R32's label, in his words.
 *
 * Red-proofs, each against this file alone: the last chance never said; (f) counted on the strip; the rules line drawn
 * only while the guard watches (a Settings fact hidden when MetaTrader is off); a finding's figures swapped — each
 * turned a case below red.
 */
const say = (parts: readonly ReactNode[]): string => parts.map((part) => textOfNode(part)).join('')
const ACCOUNT = 'account-a'
const SURVIVE: SurviveFacts = { limits: [{ limit: 'prop-total', limit_minor: 120_000, worst_minor: 87_000, floor_minor: 0, l2_pct: 60 }], unknown: null, last_chance: true }
const watching = (survive: SurviveFacts | null): GuardStatus => ({ state: 'watching', account_id: ACCOUNT, survive } as unknown as GuardStatus)
const finding = (over: Partial<Finding>): Finding => ({ key: 'c', severity: 'warn', field: 'risk_pct_max_bp', ours_bp: 100, theirs_bp: 73, ...over })

describe('«فردا معامله می‌کنم؟» on the strip', () => {
  it('says each answer in his words, the limit named, and the last chance after it', () => {
    expect(say(tomorrowLine({ state: 'yes' }, false, fa))).toBe('فردا معامله می‌کنم؟ بله')
    expect(say(tomorrowLine({ state: 'at_risk', limit: 'prop-total', pct_tenths: 725 }, true, fa)))
      .toBe('فردا معامله می‌کنم؟ در خطر: افت کل پراپ به 72.5 % می‌رسد · نقض = پایان حساب، بدون شانس دوم')
    expect(say(tomorrowLine({ state: 'no', limit: 'own-daily' }, false, fa))).toBe('فردا معامله می‌کنم؟ نه: حد ضرر روزانهٔ خودت نقض می‌شود')
    expect(say(tomorrowLine({ state: 'unknown', why: 'no-stop' }, false, en))).toBe('Trade tomorrow? unknown — a position has no stop')
  })

  it('is drawn today for the watched account only; «قوانین» whatever the guard is doing', () => {
    const open = [finding({}), finding({ key: 'f', severity: 'info' })]
    const notices = surviveNotices(watching(SURVIVE), ACCOUNT, open, fa)
    expect(notices.survive?.state).toBe('at_risk')
    expect(notices.rules).toBe('قوانین: 1 ناسازگاری')
    expect(surviveNotices({ state: 'absent', reason: 'terminal' }, ACCOUNT, open, fa)).toEqual({ survive: null, rules: 'قوانین: 1 ناسازگاری' })
    expect(surviveNotices(watching(SURVIVE), 'account-b', [], fa)).toEqual({ survive: null, rules: null })
    expect(surviveNotices(null, ACCOUNT, open, fa)).toEqual({ survive: null, rules: null })
  })
})

describe('«سازگاری قوانین»', () => {
  it('counts only what is open — (f) is information', () => {
    expect(rulesStripLine([finding({ key: 'f', severity: 'info' })], fa)).toBeNull()
    expect(rulesStripLine(undefined, fa)).toBeNull()
  })

  it('names a finding with his figure first and the prop’s second, or the prop fields still empty', () => {
    const c = findingDetail(finding({}), fa)
    expect(c.title).toBe('ریسک هر معامله بالاتر از ریسک بقا')
    expect(textOfNode(c.detail)).toBe('خودت 1 % · پراپ 0.73 %')
    expect(findingDetail(finding({ key: 'a', field: 'prop_daily_dd_max_bp', ours_bp: null, theirs_bp: null, missing: ['prop_daily_dd_max_bp', 'prop_target_bp'] }), fa).detail)
      .toBe('خالی: افت روزانه، هدف سود')
  })
})

describe('R32’s label', () => {
  it('reads «ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %)», and nothing while R32 is off', () => {
    const his = { prop_total_dd_max_bp: 1_200, strategy_max_dd_r_hundredths: 1_100, survival_safety_hundredths: 150 }
    expect(textOfNode(survivalLabel(his, fa))).toBe('ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %)')
    expect(survivalLabel({ ...his, strategy_max_dd_r_hundredths: null }, fa)).toBeNull()
  })
})
