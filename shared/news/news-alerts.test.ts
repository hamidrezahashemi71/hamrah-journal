import { describe, expect, it } from 'vitest'

import type { Alert, Fired } from '../live-guard/facts.ts'
import type { CalendarEvent } from './calendar.ts'
import { newsAlerts, newsSubject, valueIdOfSubject } from './news-alerts.ts'

const AT = 1_792_069_800 // the release, on the broker's clock
const NFP: CalendarEvent = { value_id: '1001', event_id: '840030016', at_unix: AT, currency: 'USD', code: 'nonfarm-payrolls', name: 'Nonfarm Payrolls', importance: 'HIGH' }
const ECB: CalendarEvent = { value_id: '1002', event_id: '999010001', at_unix: AT, currency: 'EUR', code: 'ecb', name: '', importance: 'HIGH' }
const USD = new Set(['USD'])
const minutes = (count: number): number => count * 60

function at(offsetSeconds: number, fired: readonly Fired[] = [], ignored: ReadonlySet<string> = new Set(), events = [NFP, ECB]): Alert[] {
  return newsAlerts({ events, currencies: USD, brokerNow: AT + offsetSeconds, ignored, fired })
}
const firedFrom = (alerts: readonly Alert[]): Fired[] => alerts.map((alert) => ({ ...alert, broker_time_unix: 0 }))
const keys = (alerts: readonly Alert[]): string[] => alerts.map((alert) => `${alert.rule}/${String(alert.step)}/L${String(alert.level)}`)

describe('R22 and R23 — a high-impact release on a currency this account trades (5L-D)', () => {
  it('says nothing earlier than fifteen minutes before', () => {
    expect(at(-minutes(15) - 1)).toEqual([])
  })

  it('at fifteen minutes before: R22 at level 2 and the window opens (R23, level 1)', () => {
    const alerts = at(-minutes(15))
    expect(keys(alerts)).toEqual(['R22/15/L2', 'R23/0/L1'])
    expect(alerts[0]).toMatchObject({ subject: 'NEWS:1001', measured: { currency: 'USD', event: 'Nonfarm Payrolls', at_broker_unix: AT } })
  })

  it('repeats R22 at five minutes before, once, and never the window', () => {
    const first = at(-minutes(15))
    expect(at(-minutes(10), firedFrom(first))).toEqual([])
    const second = at(-minutes(5), firedFrom(first))
    expect(keys(second)).toEqual(['R22/5/L2'])
    expect(at(-minutes(1), firedFrom([...first, ...second]))).toEqual([])
  })

  it('a journal started inside the last five minutes says only the later warning', () => {
    expect(keys(at(-minutes(3)))).toEqual(['R22/5/L2', 'R23/0/L1'])
  })

  it('after the release: no warning; the window still opens until fifteen minutes after, then nothing', () => {
    expect(keys(at(0))).toEqual(['R23/0/L1'])
    expect(keys(at(minutes(15) - 1))).toEqual(['R23/0/L1'])
    expect(at(minutes(15))).toEqual([])
  })

  it('an event on a currency the account does not trade fires nothing', () => {
    expect(at(-minutes(15), [], new Set(), [ECB])).toEqual([])
  })

  it('an event he marked «نادیده» fires neither rule', () => {
    expect(at(-minutes(15), [], new Set(['1001']))).toEqual([])
    expect(at(-minutes(5), [], new Set(['1001']))).toEqual([])
  })

  it('names an event with no name by its code', () => {
    const [alert] = newsAlerts({ events: [ECB], currencies: new Set(['EUR']), brokerNow: AT - minutes(15), ignored: new Set(), fired: [] })
    expect(alert?.measured.event).toBe('ecb')
  })

  // GREEN-4 (D-985): a medium release warns nothing and opens no window — and cannot stand in for a high one at its
  // minute. Red-proof, against this file alone: `isHigh` taken out of `newsAlerts` — R22 and R23 fired for ISM.
  it('says nothing for a medium release, at any minute, and still warns of the high one beside it', () => {
    const ISM: CalendarEvent = { ...NFP, value_id: '1003', code: 'ism-services-pmi', name: 'ISM Services PMI', importance: 'MEDIUM' }
    for (const offset of [-minutes(15), -minutes(5), 0, minutes(10)]) expect(at(offset, [], new Set(), [ISM])).toEqual([])
    expect(at(-minutes(15), [], new Set(), [ISM, NFP]).map((alert) => alert.subject)).toEqual(['NEWS:1001', 'NEWS:1001'])
  })

  it('reads its own subject back', () => {
    expect(valueIdOfSubject(newsSubject(NFP))).toBe('1001')
    expect(valueIdOfSubject('POSITION:1')).toBeNull()
  })
})
