import { describe, expect, it } from 'vitest'

import { SETUPS_BEFORE_0029 } from '../settings-before-0029.ts'
import type { Setup, SetupInput } from '../schemas/setup.ts'
import { isSetupInUse, planSetupEdit, sameChecklist, withItemIds } from './edit.ts'

/**
 * **What saving a setup does** (SET-1, D-508) — the versioning rule, every case of it. The owner's words: "a version
 * that any card references is never edited. Changing its checklist or exit-plan flag saves a NEW version; typos in the
 * description may be edited in place."
 *
 * Red-proofs, each run against this file alone: a checklist change on a version in use saved in place; a description
 * change on a version in use sent to a new version; the exit-plan flag left out of what makes a new version; a new
 * version allowed under the label the old one holds; a rename of a version in use allowed; `sameChecklist` blind to
 * order; `withItemIds` handing a new item an id another item holds; `withItemIds` ignoring the ids of the version
 * before; `withItemIds` keeping an id the version being edited does not hold; `isSetupInUse` without SP2L v1.0 — each
 * turned a case below red.
 */
const SP2L = SETUPS_BEFORE_0029[0] as Setup
const asTyped: SetupInput = { name: 'SP2L', version: '1.0', description: '', own_exit_plan: 1, rr_min_hundredths: null, day_context: null, checklist: SP2L.checklist }
const IN_USE = true
const FREE = false

const fewer = SP2L.checklist.slice(0, 7)
const reworded = SP2L.checklist.map((item, index) => (index === 0 ? { ...item, wording: 'روند H1 هم‌جهت است' } : item))
const reordered = [SP2L.checklist[1], SP2L.checklist[0], ...SP2L.checklist.slice(2)] as Setup['checklist']
const longer = [...SP2L.checklist, { wording: 'حجم طبق پلن است' }]

describe('saving exactly what is there', () => {
  it.each([IN_USE, FREE])('changes nothing, in use or not (%s)', (inUse) => {
    expect(planSetupEdit(SP2L, inUse, asTyped)).toEqual({ how: 'unchanged' })
  })
})

describe('a version no card names', () => {
  it.each([
    ['its name', { name: 'SP2L-B' }],
    ['its version label', { version: '1.0b' }],
    ['its description', { description: 'Breakout after a base.' }],
    ['its exit-plan flag', { own_exit_plan: 0 as const }],
    ['its least R:R (CTX-1)', { rr_min_hundredths: 100 }],
    ['an item removed', { checklist: fewer }],
    ['an item added', { checklist: longer }],
    ['an item reworded', { checklist: reworded }],
    ['two items swapped', { checklist: reordered }],
    ['everything at once', { name: 'X', version: '2', description: 'd', own_exit_plan: 0 as const, checklist: [] }],
  ])('is his to change freely — %s is saved in place', (_label, change) => {
    expect(planSetupEdit(SP2L, FREE, { ...asTyped, ...change })).toEqual({ how: 'in-place', fields: 'all' })
  })
})

describe('a version a card names', () => {
  it('takes a corrected description in place, and nothing else with it', () => {
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, description: 'Breakout after a base.' })).toEqual({ how: 'in-place', fields: 'description' })
  })

  it('takes his day mark in place too — it changes nothing a card says (PLAY-1A, D-991)', () => {
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, day_context: 'TREND' })).toEqual({ how: 'in-place', fields: 'description' })
    expect(planSetupEdit({ ...SP2L, day_context: 'TREND' }, IN_USE, asTyped)).toEqual({ how: 'in-place', fields: 'description' })
  })

  it.each([
    ['its exit-plan flag', { own_exit_plan: 0 as const }],
    ['its least R:R (CTX-1)', { rr_min_hundredths: 100 }],
    ['an item removed', { checklist: fewer }],
    ['an item added', { checklist: longer }],
    ['an item reworded', { checklist: reworded }],
    ['two items swapped', { checklist: reordered }],
  ])('is never edited: changing %s is a new version, under a new version label and the same name', (_label, change) => {
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, ...change, version: '1.1' })).toEqual({ how: 'new-version' })
    // The description may change in the same save: it is the new row's.
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, ...change, version: '1.1', description: 'Tighter.' })).toEqual({ how: 'new-version' })
    // Under the label the old version holds there would be two SP2L v1.0: refused, and nothing written.
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, ...change })).toEqual({ how: 'refused', reason: 'needs-a-new-version-label' })
    // And a new version is the same setup: it keeps the name.
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, ...change, name: 'SP3L', version: '1.1' })).toEqual({ how: 'refused', reason: 'needs-a-new-version-label' })
  })

  it.each([
    ['its name', { name: 'SP2L-B' }],
    ['its version label', { version: '1.0b' }],
    ['both', { name: 'SP3L', version: '2' }],
    ['its name, with a new description', { name: 'SP2L-B', description: 'd' }],
  ])('cannot be renamed: changing only %s is refused — that would rename history', (_label, change) => {
    expect(planSetupEdit(SP2L, IN_USE, { ...asTyped, ...change })).toEqual({ how: 'refused', reason: 'renames-a-version-in-use' })
  })
})

describe('whether a version is in use', () => {
  it('is yes when a card names it — and always for SP2L v1.0, which backups from before the list may answer', () => {
    expect(isSetupInUse({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', cards: 0 })).toBe(false)
    expect(isSetupInUse({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', cards: 1 })).toBe(true)
    expect(isSetupInUse({ id: 'SP2L@1.0', cards: 0 })).toBe(true)
    expect(isSetupInUse({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', cards: 0, moved_off: true }), 'a bulk change’s undo puts cards back on it (D-1189)').toBe(true)
    expect(isSetupInUse({ id: 'NONE', cards: 0 })).toBe(false)
  })
})

describe('whether two checklists are the same list', () => {
  it('is the same items, with the same words, in the same order — and nothing looser', () => {
    expect(sameChecklist(SP2L.checklist, SP2L.checklist.map((item) => ({ ...item })))).toBe(true)
    expect(sameChecklist(SP2L.checklist, reordered)).toBe(false)
    expect(sameChecklist(SP2L.checklist, reworded)).toBe(false)
    expect(sameChecklist(SP2L.checklist, fewer)).toBe(false)
    expect(sameChecklist(SP2L.checklist, longer)).toBe(false)
    // The same words under another id is another item: an answer on a card keys onto the id.
    expect(sameChecklist(SP2L.checklist, SP2L.checklist.map((item, index) => (index === 7 ? { ...item, item_id: '9' } : item)))).toBe(false)
    expect(sameChecklist([], [])).toBe(true)
  })
})

describe('the ids a checklist is stored under', () => {
  it('keeps every id an item already has, wherever it stands', () => {
    expect(withItemIds(reordered).map((item) => item.item_id)).toEqual(['2', '1', '3', '4', '5', '6', '7', '8'])
  })

  it('gives a new item the smallest whole number no item of the list holds — 9 after 1 … 8', () => {
    expect(withItemIds(longer).at(-1)).toEqual({ item_id: '9', wording: 'حجم طبق پلن است' })
    expect(withItemIds([{ wording: 'a' }, { wording: 'b' }, { wording: 'c' }]).map((item) => item.item_id)).toEqual(['1', '2', '3'])
  })

  it('never hands a new item an id another item holds, before it or after it in the list', () => {
    const mixed = withItemIds([{ wording: 'new first' }, { item_id: '1', wording: 'kept' }, { wording: 'new last' }, { item_id: '3', wording: 'kept too' }])
    expect(mixed.map((item) => item.item_id)).toEqual(['2', '1', '4', '3'])
    expect(new Set(mixed.map((item) => item.item_id)).size).toBe(4)
  })

  it('carries an id only from the version being edited, when told which those are: a claimed id is a new line', () => {
    const own = ['1', '2']
    expect(withItemIds([{ item_id: '2', wording: 'kept' }, { item_id: '8', wording: 'claimed' }, { item_id: 'zz', wording: 'invented' }], ['1', '2', '8'], own).map((item) => item.item_id)).toEqual(['2', '3', '4'])
    // With no version named, every id given is kept — what a restore relies on.
    expect(withItemIds([{ item_id: '8', wording: 'kept' }]).map((item) => item.item_id)).toEqual(['8'])
  })

  /** One id, one question, across the versions of a setup: the statistics will follow an item by its id. */
  it('never gives a new line the id of an item the version it was edited from held — a removed item takes its id with it', () => {
    const before = SP2L.checklist.map((item) => item.item_id)
    const next = withItemIds([...SP2L.checklist.filter((item) => item.item_id !== '2'), { wording: 'تازه' }], before)
    expect(next.map((item) => item.item_id)).toEqual(['1', '3', '4', '5', '6', '7', '8', '9'])
    // Without the version before it, the gap would be filled: this is what `before` is for.
    expect(withItemIds([...SP2L.checklist.filter((item) => item.item_id !== '2'), { wording: 'تازه' }]).at(-1)?.item_id).toBe('2')
  })
})
