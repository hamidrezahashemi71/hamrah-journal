import { describe, expect, it } from 'vitest'

import { parseShotName, parseShotNote, shotAlert, shotNoteSaid, shotTicket } from './shot-name.ts'

/**
 * **The recorder's chart-picture names and notes, read** (5L-C, D-547, D-548) — exactly the shapes the EA writes
 * (`recorder/HamrahRecorder.mq5`, `Shoot` and `WriteShotNote`), and nothing near them.
 */
describe('parseShotName', () => {
  it('reads a picture and a note: login, deal, timeframe, entry or exit', () => {
    expect(parseShotName('96938-387001234-M5-entry.png')).toEqual({
      name: '96938-387001234-M5-entry.png', login: 96_938, deal: 387_001_234, frame: 'M5', side: 'entry', file: 'picture',
    })
    expect(parseShotName('53196379-342994587-M1-exit.txt')).toMatchObject({ login: 53_196_379, deal: 342_994_587, frame: 'M1', side: 'exit', file: 'note' })
  })

  it.each([
    ['another timeframe', '96938-387001234-H1-entry.png'],
    ['no login', '387001234-M5-entry.png'],
    ['another extension', '96938-387001234-M5-entry.jpg'],
    ['a path', '..\\96938-387001234-M5-entry.png'],
    ['a temp file beside it', '96938-387001234-M5-entry.png.tmp'],
    ['a capital letter', '96938-387001234-M5-Entry.png'],
  ])('is not a shot: %s', (_label, name) => {
    expect(parseShotName(name)).toBeNull()
  })

  it('finds its card by the deal’s ticket', () => {
    const shot = parseShotName('96938-387001234-M5-entry.png')
    expect(shot === null ? null : shotTicket(shot)).toBe('DEAL:387001234')
  })
})

describe('parseShotNote', () => {
  it('reads the EA’s one line, with its end of line', () => {
    expect(parseShotNote('v1,no-chart,0,1791463627,XAUUSD,end\n')).toEqual({ reason: 'no-chart', error: 0, broker_time_unix: 1_791_463_627, symbol: 'XAUUSD' })
    expect(parseShotNote('v1,failed,4001,1791463627,xauusd,end\r\n')).toMatchObject({ reason: 'failed', error: 4001, symbol: 'xauusd' })
  })

  it.each([
    ['another version', 'v2,no-chart,0,1791463627,XAUUSD,end'],
    ['a line cut short, its symbol half written', 'v1,failed,5,1791463627,XAUUS'],
    ['another reason', 'v1,closed,0,1791463627,XAUUSD,end'],
    ['a field missing', 'v1,no-chart,0,XAUUSD'],
    ['a negative error', 'v1,failed,-1,1791463627,XAUUSD,end'],
    ['nothing', ''],
  ])('is null for %s — never guessed at', (_label, text) => {
    expect(parseShotNote(text)).toBeNull()
  })
})

describe('R21', () => {
  const shot = parseShotName('96938-387001234-M5-entry.txt')
  const note = parseShotNote('v1,no-chart,0,1791463627,XAUUSD,end')

  it('is level 1, one per deal and timeframe, and is known as said once stored', () => {
    if (shot === null || note === null) throw new Error('the fixture must parse')
    const alert = shotAlert(shot, note)
    expect(alert).toMatchObject({ rule: 'R21', level: 1, subject: 'DEAL:387001234', step: 5 })
    expect(shotNoteSaid(shot, [])).toBe(false)
    expect(shotNoteSaid(shot, [{ rule: 'R21', subject: 'DEAL:387001234', step: 5, broker_time_unix: 0 }])).toBe(true)
    // The M1 picture of the same deal is its own alert.
    expect(shotNoteSaid(shot, [{ rule: 'R21', subject: 'DEAL:387001234', step: 1, broker_time_unix: 0 }])).toBe(false)
  })
})
