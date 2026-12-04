import { createElement, useContext } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { AccountRules } from './AccountRules.tsx'
import { DayRulesContext, type DayRulesState } from './dayRules.ts'

/**
 * **`AccountRules` — a page that draws one account's money reads THAT account's rules** (D-1144): inside it, another
 * account than the app's rules account is its own read — still on its way here (static markup runs no read, D-034), so
 * not the rules account's answer — and the rules account itself is the one read already held, passed through.
 * Red-proofs, against this file alone: always passed through (another account's answer taken); never passed through (a
 * second read of the rules account).
 */
const RULES = 'acct-of-the-rules'
const SHOWN = 'acct-on-the-page'

const outer: DayRulesState = {
  accountId: RULES, status: 'ready', today: { day: '2026-12-04', balance_shown: true } as DayRulesToday,
  unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined,
}

/** What a reader inside the scope is handed: whose rules, and how far their read has come. */
function Probe() {
  const rules = useContext(DayRulesContext)
  return createElement('i', { 'data-rules': rules.accountId, 'data-status': rules.status, 'data-shown': String(rules.today?.balance_shown ?? null) })
}

const inside = (accountId: string): string =>
  renderToStaticMarkup(createElement(DayRulesContext, { value: outer }, createElement(AccountRules, { accountId, children: createElement(Probe) })))

describe('AccountRules', () => {
  it('another account: its own rules, its own read — never the rules account’s answer', () => {
    expect(inside(SHOWN)).toBe('<i data-rules="acct-on-the-page" data-status="loading" data-shown="null"></i>')
  })

  it('the rules account itself: passed through — the one read already held', () => {
    expect(inside(RULES)).toBe('<i data-rules="acct-of-the-rules" data-status="ready" data-shown="true"></i>')
  })
})
