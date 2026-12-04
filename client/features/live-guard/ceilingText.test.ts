import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import { ceilingLimitsNote, ceilingStripText, r30Text, r31Text } from './ceilingText.ts'
import { textOfNode } from './collapse.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **R30 and R31 on screen, and the strip's ceilings** (PROP-2, D-676), in English as the e2e reads them.
 *
 * Red-proofs, each against this file alone: a drawdown rounded down in his favour; the strip drawn with both ceilings
 * off; R30's frozen basis row said as a state — each turned a case below red.
 */
const ceiling = (used: number, base: number, limit_bp: number) => ({ limit_bp, base_minor: base, limit_minor: Math.round((limit_bp * base) / 10_000), used_minor: used, room_minor: null })
const DRAWDOWN: PropDrawdown = {
  daily: { limit_bp: 500, setting: 'equity_sod', basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' }, freeze: null, ceiling: ceiling(11_001, 1_000_000, 500) },
  total: { mode: 'static', ...ceiling(4_000, 1_000_000, 1_200) },
}

const alert = (rule: string, measured: AlertEvent['measured'], subject = ''): AlertEvent => ({
  id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', account_id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f21', rule, level: 2, subject, step: 0,
  broker_day: '2026-10-27', broker_time: '2026-10-27T10:00:00', day: '2026-10-27', occurred_at: '2026-10-27T10:30:00+03:30', measured,
})

describe('the strip’s ceilings', () => {
  it('says each ceiling’s drawdown of its own base, rounded up — never in his favour', () => {
    expect(ceilingStripText(DRAWDOWN, en)).toEqual(['Daily drawdown 1.2% of 5%', 'total drawdown 0.4% of 12%'])
  })

  it('says the daily one unknown while its start equity cannot be known', () => {
    const unknown: PropDrawdown = { ...DRAWDOWN, daily: { ...DRAWDOWN.daily!, basis: { state: 'unknown', reason: 'carried-over' }, ceiling: null } }
    expect(ceilingStripText(unknown, en)).toEqual(['Daily drawdown unknown', 'total drawdown 0.4% of 12%'])
  })

  it('draws nothing with both off, or nothing measured — an older server’s status included', () => {
    expect(ceilingStripText({ daily: null, total: null }, en)).toBeNull()
    expect(ceilingStripText(null, en)).toBeNull()
    expect(ceilingStripText(undefined, en)).toBeNull()
  })
})

describe('R30 and R31 as sentences', () => {
  it('says the state each moved to, with its figure and its limit', () => {
    const measured = { used_minor: 30_000, base_minor: 1_000_000, limit_bp: 500, limit_minor: 50_000 }
    expect(r30Text(alert('R30', { ...measured, state: 'l2' }), en, () => '?')).toBe('Prop daily drawdown reached 60% of its limit: 3.0% of 5%.')
    expect(r31Text(alert('R31', { ...measured, state: 'breach', limit_bp: 1_200, used_minor: 120_000 }), en)).toBe('Prop total drawdown BREACHED: 12.0% of 12%.')
    expect(r30Text(alert('R30', { state: 'unknown', reason: 'carried-over' }), en, () => '?')).toBe(en.ceiling.R30.unknown)
  })

  it('says R30’s frozen basis as the money it froze', () => {
    expect(r30Text(alert('R30', { basis_minor: 994_950, seconds_after_midnight: 20 }, 'basis'), en, () => '9,949.50 USD')).toBe(
      'Prop daily drawdown measured from the equity at the broker’s midnight: 9,949.50 USD.',
    )
  })

  it('notes R15’s ceilings, and nothing when neither was set', () => {
    const both = { prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'static' }
    expect(ceilingLimitsNote(both, en).map(textOfNode)).toEqual([
      'daily drawdown limit 5% (of the equity at the broker’s midnight) · total drawdown limit 12% (of the initial balance).',
    ])
    expect(ceilingLimitsNote({ budget_minor: 20_000 }, en)).toEqual([])
    // GUARD-BOX-1 C1 (D-1139): in Farsi the same words, each limit its own isolate — bare, its % stood on the number's left.
    const [note] = ceilingLimitsNote(both, fa)
    expect(textOfNode(note)).toBe('حد افت روزانه 5 % (از اکوئیتی نیمه‌شب بروکر) · حد افت کل 12 % (از موجودی اولیه).')
    const html = renderToStaticMarkup(createElement('p', null, note))
    expect(html).toContain('حد افت روزانه <bdi dir="ltr">5 %</bdi> (')
    expect(html).toContain('حد افت کل <bdi dir="ltr">12 %</bdi> (')
  })
})
