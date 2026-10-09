import { describe, expect, it } from 'vitest'

import { LOG_20261006 } from './fixtures-53196379.ts'
import { logModifies } from './terminal-log.ts'

const ACCOUNT = 53196379
const at = (time: string, message: string): string => `XX\t0\t${time}\tTrades\t'${String(ACCOUNT)}': ${message}`
const REQUEST = 'modify #385779063 buy 0.05 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4152.94, tp: 4158.20'
const DONE = 'modify #385779063 buy 0.05 XAUUSD -> sl: 4152.94, tp: 4158.20 done in 196.752 ms'

describe('logModifies — the stops he set on the desktop, from the terminal\'s own log', () => {
  it('reads every confirmed stop change of 10-06, and nothing from the pending orders he moved', () => {
    expect(logModifies(LOG_20261006, ACCOUNT).map((modify) => [modify.position, modify.local_time, modify.after.sl])).toEqual([
      [385735537, '12:08:54.778', '4141.49'],
      [385779063, '14:02:59.825', '4152.94'],
      [385781786, '14:07:38.353', '4147.20'],
      [385787639, '14:31:01.442', '51332.1'],
      [385816903, '15:17:27.394', '4160.73'],
    ])
  })

  it('keeps the values before the change: they tell a stop set here from one set elsewhere', () => {
    const [first] = logModifies(LOG_20261006, ACCOUNT)
    expect(first).toEqual({
      position: 385735537, symbol: 'XAUUSD', local_time: '12:08:54.778',
      before: { sl: '0.00', tp: '0.00' }, after: { sl: '4141.49', tp: '4151.99' },
    })
  })

  it('reads nothing for another account', () => {
    expect(logModifies(LOG_20261006, 53080421)).toEqual([])
  })

  it('takes a request only when a done line confirms it', () => {
    expect(logModifies([at('14:02:59.825', REQUEST)], ACCOUNT)).toEqual([])
    expect(logModifies([at('14:02:59.825', REQUEST), at('14:03:00.022', DONE)], ACCOUNT)).toHaveLength(1)
  })

  it('takes nothing when the done line carries other values', () => {
    const other = DONE.replace('4152.94', '4152.95')
    expect(logModifies([at('14:02:59.825', REQUEST), at('14:03:00.022', other)], ACCOUNT)).toEqual([])
  })

  it('confirms only the request its done line follows: a refused one before it is not a second change', () => {
    const lines = [at('14:02:50.000', REQUEST), at('14:02:59.825', REQUEST), at('14:03:00.022', DONE)]
    expect(logModifies(lines, ACCOUNT).map((modify) => modify.local_time)).toEqual(['14:02:59.825'])
  })

  it('ignores a line from another source than Trades', () => {
    const network = at('14:02:59.825', REQUEST).replace('\tTrades\t', '\tNetwork\t')
    expect(logModifies([network, at('14:03:00.022', DONE)], ACCOUNT)).toEqual([])
  })
})
