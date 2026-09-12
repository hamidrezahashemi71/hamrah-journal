import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'

import { CARD_KIND_LIST, getCardKind } from '../../../shared/card-kinds/index.ts'
import { FORM_LEVEL, fieldErrors } from './validation.ts'

/**
 * The forms must not restate what the schemas already say (SPEC.md §8, day 7). This is the whole
 * of the client's card validation: a kind's payload is judged by that kind's own schema, read off
 * the registry, and the messages the user reads are the ones Zod produced.
 *
 * The expected values below are written against the schemas as they stand, by hand.
 */

describe('fieldErrors', () => {
  it('is empty for a payload the kind accepts', () => {
    expect(fieldErrors(getCardKind('RESULT').schema, { body: 'Closed.', profit_minor: 12_550, loss_minor: 0 })).toEqual({})
    expect(fieldErrors(getCardKind('ANALYSIS').schema, { body: '', timeframe: 'M15' })).toEqual({})
    expect(fieldErrors(getCardKind('ANALYSIS').schema, { body: '', timeframe: null })).toEqual({})
    expect(fieldErrors(getCardKind('NOTE').schema, { body: 'Slept badly.' })).toEqual({})
  })

  it('reports the offending field and leaves the others alone', () => {
    const errors = fieldErrors(getCardKind('RESULT').schema, {
      body: 'Closed.',
      profit_minor: 12_550,
      loss_minor: -1,
    })

    expect(Object.keys(errors)).toEqual(['loss_minor'])
    expect(errors.loss_minor).toBeTruthy()
  })

  it('reports several fields at once, so a form does not fix them one save at a time', () => {
    const errors = fieldErrors(getCardKind('RESULT').schema, {
      body: 'Closed.',
      profit_minor: -1,
      loss_minor: -1,
    })

    expect(Object.keys(errors).sort()).toEqual(['loss_minor', 'profit_minor'])
  })

  /** Money is an integer number of minor units everywhere between the parser and the display. */
  it('rejects a fractional minor amount', () => {
    const errors = fieldErrors(getCardKind('RESULT').schema, {
      body: '',
      profit_minor: 125.5,
      loss_minor: 0,
    })

    expect(errors.profit_minor).toBeTruthy()
  })

  it('rejects a timeframe that is not one of the eight', () => {
    const errors = fieldErrors(getCardKind('TRADE').schema, { body: '', timeframe: 'M2' })
    expect(errors.timeframe).toBeTruthy()
  })

  /**
   * A missing field is a Form that forgot one — a programmer error, but the only place it can
   * show up is here, so it must not vanish.
   */
  it('reports a field the payload left out', () => {
    expect(fieldErrors(getCardKind('RESULT').schema, { body: '' }).profit_minor).toBeTruthy()
  })

  /**
   * The payload schemas are `strictObject`, so a field that belongs to another kind is refused
   * rather than quietly dropped. Zod reports that against the object, not against a field, which
   * is why there is a form-level slot at all.
   */
  it('puts an issue that belongs to no field under the form-level key', () => {
    const errors = fieldErrors(getCardKind('NOTE').schema, { body: '', profit_minor: 1 })
    expect(errors[FORM_LEVEL]).toBeTruthy()
  })

  /**
   * Driven off the registry, so this still holds for a fifth kind that nobody has written yet:
   * whatever its schema says, an empty object either passes or produces messages — it never
   * throws, and it never silently returns nothing to show.
   *
   * **Which fields are required is asked of the schema, not inferred from the key list.** It used
   * to be "everything except `body`", which was true only while no field had a default. `#trade`'s
   * position columns do (a trade with no position on it is still a trade), so the old version
   * demanded a message for a field that is legitimately optional. A field is required exactly when
   * its own schema refuses `undefined`, which is the question being asked.
   */
  it.each(CARD_KIND_LIST.map((definition) => definition.id))(
    '%s: an empty payload produces messages rather than throwing',
    (id) => {
      const shape: Record<string, ZodType> = getCardKind(id).schema.shape
      const errors = fieldErrors(getCardKind(id).schema, {})
      const required = Object.keys(shape).filter((key) => !shape[key]?.safeParse(undefined).success)

      expect(() => fieldErrors(getCardKind(id).schema, {})).not.toThrow()
      expect(required.length).toBeGreaterThan(0)
      for (const field of required) expect(errors[field]).toBeTruthy()
    },
  )

  it('does not throw on something that is not an object at all', () => {
    expect(() => fieldErrors(getCardKind('NOTE').schema, null)).not.toThrow()
    expect(Object.keys(fieldErrors(getCardKind('NOTE').schema, null))).not.toHaveLength(0)
  })
})
