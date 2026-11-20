import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CardShell } from '../../../../design/CardShell.tsx'
import { planInactivityOf } from './inactive.ts'

/**
 * **A plan that no longer acts, at a glance** (UX-8 A6, D-980; no DOM layer here, D-034): «از دست رفت» or «کنار گذاشتم»
 * — his or the sweep's withdrawal — and nothing else; the shell draws `inactive` with the hashtag faint and says so in
 * its markup, and `active` exactly as before. Red-proof, this file alone: `planInactivityOf` answering null — both red.
 */
const ID = '11111111-0000-4000-8000-000000000001'
const KIND = { id: 'PLAN', name: 'Plan', accent: 'kind-plan' } as const

describe('which plans are inactive', () => {
  it('a missed plan, and one he (or the sweep) set aside — not one the broker closed, nor an open one', () => {
    expect(planInactivityOf({ id: ID, missed_at: '2026-11-11T08:00:00.000Z' }, [])).toBe('MISSED')
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: ID, source: 'WITHDRAWN' }])).toBe('WITHDRAWN')
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: ID, source: 'BROKER' }])).toBeNull()
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: 'another', source: 'WITHDRAWN' }])).toBeNull()
  })

  // UX-11A1 (D-1029). Red-proof, this file alone: `isOwn` answering only WITHDRAWN — red.
  it('one whose time ran out, and one that closed by itself — each by its own name, for its own chip', () => {
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: ID, source: 'EXPIRED' }])).toBe('EXPIRED')
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: ID, source: 'LAPSED' }])).toBe('LAPSED')
    expect(planInactivityOf({ id: ID, missed_at: null }, [{ card_id: 'another', source: 'EXPIRED' }])).toBeNull()
  })
})

describe('the shell’s two tones', () => {
  const shell = (tone?: 'active' | 'inactive'): string => renderToStaticMarkup(createElement(CardShell, { kind: KIND, time: '10:42', children: 'OR-H buy', ...(tone === undefined ? {} : { tone }) }))

  it('inactive: marked, its hashtag in the faint ink — a token, never a colour of its own', () => {
    const markup = shell('inactive')
    expect(markup).toContain('data-tone="inactive"')
    expect(markup).toContain('--kind-accent:var(--text-faint)')
  })

  it('active, or not said: exactly as before', () => {
    expect(shell()).toBe(shell('active'))
    expect(shell()).not.toContain('data-tone')
    expect(shell()).toContain('--kind-accent:var(--kind-plan)')
  })
})
