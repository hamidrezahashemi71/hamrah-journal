import { describe, expect, it } from 'vitest'

import { canSave, leaveAsks, saveInOrder, type BlockOutcome, type SaveStep } from './categorySave.ts'
import type { BlockId } from './registry.ts'
import { searchSettings } from './settingsSearch.ts'

const step = (id: BlockId, dirty: boolean, outcome: BlockOutcome, log: BlockId[]): SaveStep => ({
  id,
  dirty,
  save: () => { log.push(id); return Promise.resolve(outcome) },
})

describe('a category’s one save (UX-6B, D-819)', () => {
  it('is live only when something is dirty and nothing dirty is invalid', () => {
    expect(canSave([])).toBe(false)
    expect(canSave([{ dirty: false, valid: true }, { dirty: false, valid: false }])).toBe(false)
    expect(canSave([{ dirty: true, valid: true }, { dirty: false, valid: false }])).toBe(true)
    expect(canSave([{ dirty: true, valid: true }, { dirty: true, valid: false }])).toBe(false)
  })

  it('writes only the dirty blocks, in the pane’s order', async () => {
    const log: BlockId[] = []
    const outcome = await saveInOrder([
      step('account-facts', false, { state: 'saved' }, log),
      step('guard-rules', true, { state: 'saved' }, log),
      step('day-rules', true, { state: 'saved' }, log),
    ])
    expect(log).toEqual(['guard-rules', 'day-rules'])
    expect(outcome).toEqual({ state: 'saved', saved: ['guard-rules', 'day-rules'] })
  })

  it('stops at the first that does not go through — what came before is saved, the rest is not sent', async () => {
    const log: BlockId[] = []
    const outcome = await saveInOrder([
      step('guard-rules', true, { state: 'saved' }, log),
      step('day-rules', true, { state: 'failed', reason: 'Request failed (500)' }, log),
      step('prop-rules', true, { state: 'saved' }, log),
    ])
    expect(log).toEqual(['guard-rules', 'day-rules'])
    expect(outcome).toEqual({ state: 'failed', saved: ['guard-rules'], at: 'day-rules', reason: 'Request failed (500)' })
  })

  it('a throw is a failure with its message, and a refusal or a step back stops it too', async () => {
    const thrown: SaveStep = { id: 'prop-rules', dirty: true, save: () => Promise.reject(new Error('offline')) }
    expect(await saveInOrder([thrown])).toEqual({ state: 'failed', saved: [], at: 'prop-rules', reason: 'offline' })
    expect(await saveInOrder([step('account-facts', true, { state: 'cancelled' }, [])])).toEqual({ state: 'cancelled', saved: [], at: 'account-facts', reason: null })
    expect(await saveInOrder([step('account-facts', true, { state: 'refused' }, [])])).toEqual({ state: 'refused', saved: [], at: 'account-facts', reason: null })
    expect(await saveInOrder([step('account-facts', false, { state: 'saved' }, [])])).toEqual({ state: 'nothing' })
  })
})

describe('leaving a category with an edit (D-819)', () => {
  it('asks only when dirty, only on a real move, and not twice for a move he confirmed', () => {
    expect(leaveAsks({ dirty: false, from: '#/settings/account', to: '#/settings/chat', confirmed: null })).toBe(false)
    expect(leaveAsks({ dirty: true, from: '#/settings/account', to: '#/settings/account', confirmed: null })).toBe(false)
    expect(leaveAsks({ dirty: true, from: '#/settings/account', to: '#/settings/chat', confirmed: null })).toBe(true)
    expect(leaveAsks({ dirty: true, from: '#/settings/account', to: '#/accounts', confirmed: null })).toBe(true)
    expect(leaveAsks({ dirty: true, from: '#/settings/account', to: '#/settings/chat', confirmed: '#/settings/chat' })).toBe(false)
  })
})

describe('the search box (UI_DESIGN_SYSTEM §4)', () => {
  it('an empty box marks and dims nothing', () => {
    expect(searchSettings('  ', 'en')).toEqual({ blocks: null, categories: null, first: null })
  })

  it('finds a field by its label and names its category first', () => {
    const found = searchSettings('allowed hours', 'en')
    expect([...(found.blocks ?? [])]).toEqual(['guard-rules'])
    expect(found.first).toBe('account')
    expect([...(searchSettings('TELEGRAM', 'en').categories ?? [])].toSorted()).toEqual(['alerts', 'connections'])
  })

  it('reads Farsi with either yeh and kaf, and without the zero-width non-joiner', () => {
    // «قوانین پراپ», typed with an Arabic yeh (U+064A) and a stray zero-width non-joiner.
    const typed = searchSettings('قوانين پرا‌پ', 'fa')
    expect([...(typed.blocks ?? [])]).toEqual(['prop-rules'])
    expect(typed).toEqual(searchSettings('قوانین پراپ', 'fa'))
    expect(searchSettings('ژورنال', 'fa').first).not.toBeNull()
  })

  it('no match is an empty result, and a hidden block is never found', () => {
    expect(searchSettings('zzqq', 'en')).toEqual({ blocks: new Set(), categories: new Set(), first: null })
    expect(searchSettings('bar file', 'en', (_id, entry) => entry.where !== 'journal-window').first).toBeNull()
  })
})
