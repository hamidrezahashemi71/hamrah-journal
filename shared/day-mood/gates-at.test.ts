import { describe, expect, it } from 'vitest'

import { gatesAt, type GateFacts } from './gates-at.ts'

const at = (hhmmss: string): string => `2026-10-20T${hhmmss}Z`
const instant = (hhmmss: string): Date => new Date(at(hhmmss))

const NONE: GateFacts = { moods: [], endMoods: ['IMPATIENT', 'GREEDY', 'ANGRY'], dayEndAt: null, missedAts: [], missedUrgeMinutes: 60, entryType: null }

describe('gatesAt — which of the sizing panel rows stood at an instant', () => {
  it('is empty on a day with nothing in it', () => {
    expect(gatesAt(instant('10:00:00'), NONE)).toEqual([])
  })

  it('Q1 from the first end mood set at or before the instant — and a calmer one after it does not close it', () => {
    const facts = { ...NONE, moods: [{ mood: 'CALM' as const, at: at('08:00:00') }, { mood: 'ANGRY' as const, at: at('10:00:00') }, { mood: 'CALM' as const, at: at('10:30:00') }] }
    expect(gatesAt(instant('09:59:59'), facts)).toEqual([])
    expect(gatesAt(instant('10:00:00'), facts)).toEqual(['Q1'])
    expect(gatesAt(instant('11:00:00'), facts)).toEqual(['Q1'])
    expect(gatesAt(instant('11:00:00'), { ...facts, endMoods: [] })).toEqual([]) // his gate switched off
  })

  it('DAY_END from the press at or before the instant, never one after it', () => {
    const facts = { ...NONE, dayEndAt: at('12:00:00') }
    expect(gatesAt(instant('11:59:59'), facts)).toEqual([])
    expect(gatesAt(instant('12:00:00'), facts)).toEqual(['DAY_END'])
  })

  it('MISSED_URGE inside his window after the latest mark before the instant — half-open, as missedUrgeOpen', () => {
    const facts = { ...NONE, missedAts: [at('10:30:00'), at('08:00:00')] }
    expect(gatesAt(instant('08:59:59'), facts)).toEqual(['MISSED_URGE'])
    expect(gatesAt(instant('09:00:00'), facts)).toEqual([])
    expect(gatesAt(instant('10:15:00'), facts)).toEqual([]) // 10:30's mark had not happened; 08:00's window is over
    expect(gatesAt(instant('11:29:59'), facts)).toEqual(['MISSED_URGE'])
    expect(gatesAt(instant('07:59:59'), facts)).toEqual([])
    expect(gatesAt(instant('10:45:00'), { ...facts, missedUrgeMinutes: 0 })).toEqual([]) // zero minutes: his switch off
  })

  it('FIRST_TOUCH for the warned entry type only', () => {
    expect(gatesAt(instant('10:00:00'), { ...NONE, entryType: 'FIRST_TOUCH' })).toEqual(['FIRST_TOUCH'])
    expect(gatesAt(instant('10:00:00'), { ...NONE, entryType: 'SP2L_E1' })).toEqual([])
  })

  it('names every row that stood, in the panel order', () => {
    const facts: GateFacts = { ...NONE, moods: [{ mood: 'GREEDY', at: at('09:00:00') }], dayEndAt: at('09:10:00'), missedAts: [at('09:20:00')], entryType: 'FIRST_TOUCH' }
    expect(gatesAt(instant('09:30:00'), facts)).toEqual(['Q1', 'DAY_END', 'MISSED_URGE', 'FIRST_TOUCH'])
  })
})
