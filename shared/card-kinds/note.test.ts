import { describe, expect, it } from 'vitest'

import { NotePayloadSchema } from './note.ts'

describe('the NOTE payload', () => {
  it('accepts a body, in Farsi as readily as in English', () => {
    expect(NotePayloadSchema.safeParse({ body: 'امروز صبر کردم و وارد نشدم.' }).success).toBe(true)
  })

  it('accepts an empty body — a note may be nothing but a screenshot', () => {
    expect(NotePayloadSchema.safeParse({ body: '' }).success).toBe(true)
  })

  it('rejects money — this is the CHECK that a NOTE carries no profit_minor', () => {
    expect(NotePayloadSchema.safeParse({ body: '', profit_minor: 100 }).success).toBe(false)
  })

  it('rejects a timeframe — a note is not chart analysis', () => {
    expect(NotePayloadSchema.safeParse({ body: '', timeframe: 'M15' }).success).toBe(false)
  })
})
