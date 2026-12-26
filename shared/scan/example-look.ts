import type { ScanBar } from './bars.ts'
import type { LiveFacts } from './facts.ts'

/**
 * **The plan's §4.6 worked example, as a look's facts** — the tests' one fixture (`state.test.ts`, `schema.test.ts`,
 * `format-doc.test.ts`), never read by the writer. Wednesday 2026-12-09, 13:42:05 Tehran = 12:12:05 broker (offset +120): one
 * closed trade and one open position today, two open plans (one with a placed order, one on a 3-digit symbol), prep levels,
 * one shadow signal, a call, one news event. Illustrative figures.
 */
const brokerSeconds = (stamp: string): number => Date.parse(`${stamp.replace(' ', 'T')}Z`) / 1000
const at = (instant: string): number => Date.parse(instant)

const bar = (stamp: string, open: number, high: number, low: number, close: number): ScanBar => ({ time: brokerSeconds(stamp), open, high, low, close })

export const EXAMPLE_ON_DISK: readonly ScanBar[] = [
  bar('2026-12-08 01:00:00', 365_510, 365_642, 365_487, 365_605),
  bar('2026-12-09 12:10:00', 368_040, 368_137, 368_012, 368_109),
  bar('2026-12-09 12:11:00', 368_110, 368_155, 368_088, 368_122),
]

export function exampleLook(): LiveFacts {
  return {
    writtenAtMs: at('2026-12-09T13:42:05.400+03:30'),
    clock: {
      brokerOffsetMinutes: 120, localOffsetMinutes: 210, brokerDay: '2026-12-09', marketClosedDay: false,
      dayStartsAtMs: at('2026-12-09T01:30:00+03:30'), dayEndsAtMs: at('2026-12-10T01:30:00+03:30'),
    },
    connection: { state: 'WATCHING', lastReadAtMs: at('2026-12-09T13:42:03+03:30') },
    symbol: { name: 'XAUUSD', priceScale: 100 },
    account: { login: 53_270_668, currency: 'USD', type: 'PROP', balanceMinor: 1_013_420, equityMinor: 1_010_180, readAtMs: at('2026-12-09T13:42:03+03:30') },
    quote: { bidScaled: 368_142, askScaled: 368_152, tickBrokerTime: brokerSeconds('2026-12-09 12:12:04'), readAtMs: at('2026-12-09T13:42:04+03:30') },
    forming: bar('2026-12-09 12:12:00', 368_120, 368_161, 368_105, 368_142),
    bars: { file: 'bars_53270668_XAUUSD.csv', onDisk: EXAMPLE_ON_DISK, state: 'WHOLE', unreadReason: null, writeRefused: false, readAtMs: at('2026-12-09T13:42:04+03:30') },
    day: { stoppedAtMs: null, paused: null, moodGateAtMs: null, liveOrders: 1 },
    risk: {
      readAtMs: at('2026-12-09T13:42:03+03:30'),
      budget: {
        budget_minor: 30_000, halved: false, used: { state: 'known', open_risk_minor: 12_300, used_minor: 12_300 },
        lock: { state: 'waiting', trigger_minor: 30_000, level_minor: 20_000, secured: { state: 'known', secured_minor: 0 } },
      },
      dayPnlMinor: 870, balanceAtDayStartMinor: 1_009_310, trades: null,
      prop: {
        daily: { limit_bp: 500, setting: 'balance_sod', basis: { state: 'known', basis_minor: 1_009_310, from: 'balance' }, ceiling: { limit_bp: 500, base_minor: 1_009_310, limit_minor: 50_466, used_minor: 0, room_minor: 38_166 }, freeze: null },
        total: { limit_bp: 1200, base_minor: 1_000_000, limit_minor: 120_000, used_minor: 0, room_minor: 107_700, mode: 'static' },
      },
      unavailable: [],
      sizeCeiling: { state: 'SIZED', money_minor: 5_046, bp: 50, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: 39, dayLosses: 0 },
    },
    plans: [
      {
        ref: 'P-9QH3M', symbol: 'XAUUSD', side: 'SHORT', entryType: 'FIRST_TOUCH', orderType: 'LIMIT', priceScale: 100,
        entryScaled: 369_240, stopScaled: 369_680, targetScaled: 368_360, lotsHundredths: 25, riskPctBp: 100,
        expiryBrokerTime: brokerSeconds('2026-12-09 15:00:00'), structuralCancelScaled: 370_000, invalidation: null,
        play: { name: 'BLSH-60', version: '1.1' }, planSource: null, fromSignalBrokerTime: null, writtenAtMs: at('2026-12-09T12:58:40+03:30'),
        executor: { status: 'PLACED', orderTicket: 'ORDER:987654321', expiresBrokerTime: brokerSeconds('2026-12-09 15:00:00'), cancelPriceScaled: 370_000, mayBeLive: true }, target2Scaled: null, halves: null,
      },
      {
        ref: 'P-2XW8B', symbol: 'USDJPY', side: 'LONG', entryType: 'BREAKOUT_PULLBACK', orderType: 'STOP', priceScale: 1000,
        entryScaled: 151_234, stopScaled: 150_990, targetScaled: 151_720, lotsHundredths: null, riskPctBp: 50,
        expiryBrokerTime: null, structuralCancelScaled: null, invalidation: { kind: 'M5_CLOSE_BEYOND', levelScaled: 150_990 },
        play: null, planSource: null, fromSignalBrokerTime: null, writtenAtMs: at('2026-12-09T13:31:12+03:30'), executor: null, target2Scaled: null, halves: null,
      },
    ],
    positions: [{
      position: {
        ticket: 'POSITION:1234567890', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 30, price_scale: 100, entry_scaled: 368_250,
        stop_scaled: 367_840, target_scaled: 369_070, profit_minor: -3240, swap_minor: 0, opened_broker_time_unix: brokerSeconds('2026-12-09 11:58:21'),
      },
      tradeRef: 'T-4KQ7D', planRef: 'P-7KD2Q',
    }],
    trades: [{
      ref: 'T-H2M9C', planRef: 'P-1TR6F', symbol: 'XAUUSD', side: 'SHORT', priceScale: 100, lotsHundredths: 25,
      entryScaled: 369_010, stopScaled: 369_430, targetScaled: 368_170, avgExitScaled: 368_845,
      openedAtMs: at('2026-12-09T11:47:02+03:30'), closedAtMs: at('2026-12-09T12:20:15+03:30'), state: 'closed',
      netMinor: 4110, rHundredths: 39, mfeRHundredths: 82, maeRHundredths: -21, play: { name: 'BLSH-60', version: '1.1' }, namedAfterClose: false,
      pyramidId: null, legIndex: null,
    }],
    levels: { computedAtBrokerTime: brokerSeconds('2026-12-09 09:30:00'), items: [{ kind: 'PDH', priceScaled: 370_215 }, { kind: 'PDL', priceScaled: 366_180 }] },
    signals: [{ brokerTime: brokerSeconds('2026-12-09 11:05:00'), side: 'SHORT', entryScaled: 369_020, stopScaled: 369_410, targetScaled: 368_240, status: 'SHADOW', planRef: null }],
    dayCalls: {
      proposal: { label: 'RANGE', computedAtMs: at('2026-12-09T11:00:03+03:30') },
      calls: [{ context: 'RANGE', setAtMs: at('2026-12-09T11:02:40+03:30'), source: 'PROPOSAL' }],
    },
    news: {
      calendar: 'fresh', writtenAtMs: at('2026-12-09T13:00:11+03:30'),
      events: [{
        brokerTime: brokerSeconds('2026-12-09 17:00:00'), currency: 'USD', name: 'ISM Services PMI', importance: 'HIGH',
        windowFromBrokerTime: brokerSeconds('2026-12-09 16:45:00'), windowToBrokerTime: brokerSeconds('2026-12-09 17:15:00'),
      }],
    },
  }
}
