import { describe, expect, it } from 'vitest'

import { countdownParts, SESSION_IDS, SESSIONS, sessionAt, sessionsAt, type SessionId } from './sessions.ts'
import { instantOf, zoneClock, zoneOffsetMin } from './zone-clock.ts'

const at = (iso: string): number => Date.parse(iso)
const MIN = 60_000
const sessionOf = (id: SessionId) => {
  const session = SESSIONS.find((candidate) => candidate.id === id)
  if (session === undefined) throw new Error(id)
  return session
}

describe('zoneClock reads an exchange wall clock (D-635)', () => {
  it.each([
    { zone: 'Europe/London', before: '2027-03-28T00:59:00Z', after: '2027-03-28T01:01:00Z', from: 0, to: 60 },
    { zone: 'Europe/London', before: '2027-10-31T00:59:00Z', after: '2027-10-31T01:01:00Z', from: 60, to: 0 },
    { zone: 'America/New_York', before: '2027-03-14T06:59:00Z', after: '2027-03-14T07:01:00Z', from: -300, to: -240 },
    { zone: 'America/New_York', before: '2027-11-07T05:59:00Z', after: '2027-11-07T06:01:00Z', from: -240, to: -300 },
    { zone: 'Australia/Sydney', before: '2027-04-03T15:59:00Z', after: '2027-04-03T16:01:00Z', from: 660, to: 600 },
    { zone: 'Australia/Sydney', before: '2027-10-02T15:59:00Z', after: '2027-10-02T16:01:00Z', from: 600, to: 660 },
  ])('$zone moves its clock between $before and $after', ({ zone, before, after, from, to }) => {
    expect(zoneOffsetMin(zone, at(before))).toBe(from)
    expect(zoneOffsetMin(zone, at(after))).toBe(to)
  })

  it('reads the calendar and the weekday as integers', () => {
    expect(zoneClock('Asia/Tokyo', at('2027-03-26T15:30:00Z'))).toEqual({ y: 2027, m: 3, d: 27, weekday: 6, hh: 0, mm: 30 })
  })

  it('finds the instant a wall clock reads an hour, on either side of a change', () => {
    expect(instantOf('Europe/London', 2027, 3, 26, 8)).toBe(at('2027-03-26T08:00:00Z'))
    expect(instantOf('Europe/London', 2027, 3, 29, 8)).toBe(at('2027-03-29T07:00:00Z'))
  })
})

/**
 * One trading day each side of every DST change: the Friday before it and the Monday after, opened by their own
 * clock. Instants worked out by hand from each government's rule, never from the code under test.
 */
describe('a session opens at its own local hour across DST (D-634)', () => {
  it.each<{ id: SessionId; opens: string; hours: number }>([
    { id: 'london', opens: '2027-03-26T08:00:00Z', hours: 9 }, // GMT
    { id: 'london', opens: '2027-03-29T07:00:00Z', hours: 9 }, // BST from 28 March
    { id: 'london', opens: '2027-10-29T07:00:00Z', hours: 9 }, // BST
    { id: 'london', opens: '2027-11-01T08:00:00Z', hours: 9 }, // GMT from 31 October
    { id: 'london_new_york', opens: '2027-03-26T13:00:00Z', hours: 4 },
    { id: 'london_new_york', opens: '2027-03-29T12:00:00Z', hours: 4 },
    { id: 'new_york', opens: '2027-03-12T13:00:00Z', hours: 9 }, // EST
    { id: 'new_york', opens: '2027-03-15T12:00:00Z', hours: 9 }, // EDT from 14 March
    { id: 'new_york', opens: '2027-11-05T12:00:00Z', hours: 9 }, // EDT
    { id: 'new_york', opens: '2027-11-08T13:00:00Z', hours: 9 }, // EST from 7 November
    { id: 'sydney', opens: '2027-04-01T20:00:00Z', hours: 9 }, // Friday 2 April, AEDT
    { id: 'sydney', opens: '2027-04-04T21:00:00Z', hours: 9 }, // Monday 5 April, AEST from 4 April
    { id: 'sydney', opens: '2027-09-30T21:00:00Z', hours: 9 }, // Friday 1 October, AEST
    { id: 'sydney', opens: '2027-10-03T20:00:00Z', hours: 9 }, // Monday 4 October, AEDT from 3 October
    { id: 'tokyo', opens: '2027-03-29T00:00:00Z', hours: 9 }, // no DST
  ])('$id opens at $opens', ({ id, opens, hours }) => {
    const start = at(opens)
    expect(sessionAt(sessionOf(id), start - MIN)).toMatchObject({ state: 'upcoming', startsAt: start })
    expect(sessionAt(sessionOf(id), start)).toEqual({ id, state: 'active', endsInMin: hours * 60, startsAt: null })
    expect(sessionAt(sessionOf(id), start + hours * 60 * MIN)).toMatchObject({ state: 'past' })
  })
})

describe('the weekend and the next start', () => {
  it('on Friday night Sydney waits for Monday, and London has closed', () => {
    const friday = at('2027-03-26T22:00:00Z') // Saturday 09:00 in Sydney
    expect(sessionAt(sessionOf('sydney'), friday)).toEqual({
      id: 'sydney', state: 'upcoming', endsInMin: null, startsAt: at('2027-03-28T20:00:00Z'),
    })
    expect(sessionAt(sessionOf('london'), friday)).toEqual({
      id: 'london', state: 'past', endsInMin: null, startsAt: at('2027-03-29T07:00:00Z'),
    })
  })

  it('nothing is active on a Saturday', () => {
    expect(sessionsAt(at('2027-03-27T12:00:00Z')).filter((session) => session.state === 'active')).toEqual([])
  })

  it('answers every session in the registry order', () => {
    expect(sessionsAt(at('2027-03-29T11:30:00Z')).map((session) => [session.id, session.state])).toEqual([
      ['sydney', 'past'], ['tokyo', 'past'], ['london', 'active'], ['new_york', 'upcoming'], ['london_new_york', 'upcoming'],
    ])
    expect(SESSION_IDS).toEqual(['sydney', 'tokyo', 'london', 'new_york', 'london_new_york'])
  })
})

describe('the countdown', () => {
  const end = at('2027-03-29T16:00:00Z') // London's 17:00 in BST

  it('rounds the minutes left up, so an active line never reads 0', () => {
    expect(sessionAt(sessionOf('london'), end - 59_500)).toMatchObject({ state: 'active', endsInMin: 1 })
    expect(sessionAt(sessionOf('london'), end - 60 * MIN - 1)).toMatchObject({ endsInMin: 61 })
    expect(sessionAt(sessionOf('london'), end)).toMatchObject({ state: 'past' })
  })

  it('splits minutes into hours and minutes', () => {
    expect(countdownParts(137)).toEqual({ h: 2, m: 17 })
    expect(countdownParts(17)).toEqual({ h: 0, m: 17 })
    expect(countdownParts(60)).toEqual({ h: 1, m: 0 })
  })
})
