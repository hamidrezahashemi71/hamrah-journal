import { describe, expect, it } from 'vitest'

import { SETUPS_BEFORE_0029 } from '../../../../shared/settings-before-0029.ts'
import { addItem, formInput, formProblems, moveItem, openingForm, removeItem, typeItem } from './setupForm.ts'

/**
 * **A setup in the Settings form** (SET-1). Pure.
 *
 * Red-proofs, each run against this file alone: `moveItem` moving the first item up (wrapping it to the end); a
 * removed item's id reused by the next added one (`nextKey` taken from the list's length); an empty checklist line
 * sent as an item; a carried item sent without its id; the form's text sent untrimmed — each turned a case below red.
 */
const SP2L = SETUPS_BEFORE_0029[0] ?? null
const wordings = (state: ReturnType<typeof openingForm>): string[] => state.items.map((item) => item.wording)

describe('opening the form', () => {
  it('holds exactly what the setup’s row holds, each item with its own id', () => {
    const form = openingForm(SP2L)
    expect(form).toMatchObject({ name: 'SP2L', version: '1.0', description: '', ownExitPlan: true })
    expect(form.items.map((item) => item.item_id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(formInput(form)).toEqual({ name: 'SP2L', version: '1.0', description: '', own_exit_plan: 1, rr_min_hundredths: null, day_context: null, checklist: SP2L?.checklist })
  })

  it('is empty for a new setup, with no exit plan and no item', () => {
    expect(formInput(openingForm(null))).toEqual({ name: '', version: '', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] })
  })
})

describe('the checklist', () => {
  const three = typeItem(typeItem(typeItem(addItem(addItem(addItem(openingForm(null)))), 0, 'first'), 1, 'second'), 2, 'third')

  it('adds a line at the end, with no id yet — the server gives it one', () => {
    expect(wordings(three)).toEqual(['first', 'second', 'third'])
    expect(formInput(three).checklist).toEqual([{ wording: 'first' }, { wording: 'second' }, { wording: 'third' }])
  })

  it('moves a line one place, and leaves the list alone at either end', () => {
    expect(wordings(moveItem(three, 2, -1))).toEqual(['first', 'third', 'second'])
    expect(wordings(moveItem(three, 0, 1))).toEqual(['second', 'first', 'third'])
    expect(moveItem(three, 0, -1)).toBe(three)
    expect(moveItem(three, 2, 1)).toBe(three)
    expect(moveItem(three, 99, 1)).toBe(three)
  })

  it('removes a line and never hands its key to another', () => {
    const fewer = addItem(removeItem(three, 1))
    expect(wordings(fewer)).toEqual(['first', 'third', ''])
    expect(new Set(fewer.items.map((item) => item.key)).size).toBe(3)
    expect(fewer.items.map((item) => item.key)).not.toContain(1)
  })

  it('keeps the id of every item that is carried, wherever it is moved to, and gives a new one none', () => {
    const edited = typeItem(addItem(moveItem(removeItem(openingForm(SP2L), 1), 7, -1)), 8, 'تازه')
    expect(formInput(edited).checklist.map((item) => item.item_id)).toEqual(['1', '3', '4', '5', '6', '8', '7', undefined])
    expect(formInput(edited).checklist.at(-1)).toEqual({ wording: 'تازه' })
  })

  it('does not send a line he left empty, and trims the ones he typed', () => {
    const typed = typeItem(typeItem(addItem(addItem(openingForm(null))), 0, '   '), 1, '  قیمت بالای بیس  ')
    expect(formInput(typed).checklist).toEqual([{ wording: 'قیمت بالای بیس' }])
    // …while the form itself still holds what he typed, to the character.
    expect(wordings(typed)).toEqual(['   ', '  قیمت بالای بیس  '])
  })
})

describe('what would be refused', () => {
  const named = { ...openingForm(null), name: ' BLSH ', version: ' 1 ' }

  it('is nothing for a name and a version, trimmed — a description and a checklist are optional', () => {
    expect(formProblems(named)).toEqual({})
    expect(formInput(named)).toMatchObject({ name: 'BLSH', version: '1' })
  })

  it('names each box the server’s own schema would refuse', () => {
    expect(formProblems(openingForm(null))).toEqual({ name: true, version: true })
    expect(formProblems({ ...named, name: 'x'.repeat(25) })).toEqual({ name: true })
    expect(formProblems({ ...named, version: 'x'.repeat(13) })).toEqual({ version: true })
    expect(formProblems({ ...named, description: 'x'.repeat(281) })).toEqual({ description: true })
    expect(formProblems(typeItem(addItem(named), 0, 'x'.repeat(121)))).toEqual({ checklist: true })
  })
})

/** CTX-1: a version's own least R:R — `1.00` is 100 hundredths, empty is none, and nothing else is sent. */
describe('the least R:R of a version', () => {
  const typed = (rrMin: string) => ({ ...openingForm(null), name: 'BLSH', version: '1.1', rrMin })
  it('reads 1.00 as 100 and shows 100 back as 1.00', () => {
    expect(formInput(typed('1')).rr_min_hundredths).toBe(100)
    expect(openingForm({ name: 'BLSH', version: '1.1', description: '', own_exit_plan: 0, rr_min_hundredths: 150, day_context: null, checklist: [] }).rrMin).toBe('1.50')
  })
  it('takes an empty box as none — the account’s minimum stands', () => {
    expect(formInput(typed(' ')).rr_min_hundredths).toBeNull()
    expect(formProblems(typed(''))).toEqual({})
  })
  it.each(['0', '0.00', 'one', '1.005', '-1'])('refuses %s at its own box', (text) => {
    expect(formProblems(typed(text))).toEqual({ rrMin: true })
  })
})

/** PLAY-1A (D-991): his «روز روند / روز رنج» mark — opened as the row holds it, sent as pressed, none by default. */
describe('the day mark of a version', () => {
  it('opens as the row holds it, and none on a new setup', () => {
    expect(openingForm(null).dayContext).toBeNull()
    expect(openingForm({ name: 'PLAY-1', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: 'TREND', checklist: [] }).dayContext).toBe('TREND')
  })
  it('sends what is pressed, and null when nothing is', () => {
    const base = { ...openingForm(null), name: 'PLAY-2', version: '0' }
    expect(formInput({ ...base, dayContext: 'RANGE' }).day_context).toBe('RANGE')
    expect(formInput(base).day_context).toBeNull()
  })
})
