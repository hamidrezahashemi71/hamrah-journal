import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ChartLevelRow } from '../../../../shared/schemas/chart-level.ts'
import { LanguageContext, wordsFor } from '../../../app/locale/useWords.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import { createStatusPoll, STATUS_AFTER_WRITE_MS, STATUS_EVERY_MS, type PollClock } from '../statusPoll.ts'
import { boxPressOf } from './box.ts'
import { drawnLineOf, FRESH_MS, lastSeenText, type ChartStatusRead } from './drawn.ts'
import { KeptLines, LevelList, levelPriceText, type LevelPresses } from './LevelList.tsx'

/**
 * **«سطوح»** (CHART-1, the plan's §2.1, §2.4 and §6; D-1133) — pure helpers and static markup (D-034): a press of the box
 * on his own example, what stays in it and why, what the chart says it drew, the status's read while the tab shows, and
 * the list — an earlier day's kept level is no press (scope-warden). The real window is `e2e/chart-panel.spec.ts`.
 *
 * Red-proofs, against this file alone: a heading dropped from the box; a refused line kept without its reason; ids not
 * made per level; a stale chart read as drawing; the poll running on after `stop`; two reads in flight at once; an
 * earlier day's kept level drawn as a press; the undo line missing after a removal.
 */
const ZWNJ = '‌'
const EN = '–'
/** His example as the plan's §1.1 copied it: a heading and eight rows, nine levels — and one line he mistyped. */
const PASTE = [
  'سطح\tمعنی',
  `3640.50\tسقف پایین${ZWNJ}تر صبح`,
  `3625.00${EN}3628.90\tناحیه فروش`,
  '3577.20 / 3558.38\tکف پولبک / PDL',
  '',
  'x3600\tنادرست',
  '3607.505\tریزتر',
].join('\n')

let made = 0
const ids = (): string => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`

describe('a press of the box', () => {
  it('writes every level it reads, each with an id of its own, at the symbol’s scale', () => {
    made = 0
    const press = boxPressOf(PASTE, 100, 40, ids)
    expect(press.adds.map((add) => [add.price_scaled, add.upper_scaled, add.label, add.kind])).toEqual([
      [364_050, null, `سقف پایین${ZWNJ}تر صبح`, null],
      [362_500, 362_890, 'ناحیه فروش', 'ZONE'],
      [357_720, null, 'کف پولبک', null],
      [355_838, null, 'PDL', null],
    ])
    expect(new Set(press.adds.map((add) => add.id)).size).toBe(4)
    expect(press.adds.every((add) => add.price_scale === 100)).toBe(true)
  })

  it('keeps in the box only the lines it did not read — the heading too — as he wrote them, each with why', () => {
    const press = boxPressOf(PASTE, 100, 40, ids)
    expect(press.kept.map((line) => [line.line, line.read === 'heading' ? 'heading' : line.reason])).toEqual([[1, 'heading'], [6, 'noPrice'], [7, 'finer']])
    expect(press.text).toBe(`${['سطح\tمعنی', 'x3600\tنادرست', '3607.505\tریزتر'].join('\n')}\n`)
  })

  it('leaves a line break after the kept lines, so his next paste starts a line of its own (the review of commit 9)', () => {
    const first = boxPressOf('سطح\tمعنی\n3640.50\tسقف', 100, 40, ids)
    expect(first.text).toBe('سطح\tمعنی\n')
    const second = boxPressOf(`${first.text}3631.50\tسقف قبلی`, 100, 40, ids)
    expect(second.adds.map((add) => add.price_scaled)).toEqual([363_150])
    expect(second.kept.map((line) => line.read)).toEqual(['heading'])
  })

  it('keeps a line past the room in the box, never half of it', () => {
    const press = boxPressOf('3640.50\ta\n3577.20 / 3558.38\tb', 100, 2, ids)
    expect(press.adds).toHaveLength(1)
    expect(press.kept.map((line) => (line.read === 'unread' ? line.reason : line.read))).toEqual(['tooMany'])
  })

  it('leaves the box empty when everything was read', () => {
    expect(boxPressOf('3640.50\tسقف', 100, 40, ids).text).toBe('')
  })
})

const status = (over: Partial<ChartStatusRead>): ChartStatusRead => ({
  login: 96_440, symbol: 'XAUUSD', timeframe: 'M5', version: '1.03', state: 'running', items: [], drawn: [{ file: 'levels', day: '2026-12-03', rows: 7, refused: 0 }], age_ms: 2000, ...over,
})

describe('what the chart says it drew', () => {
  it('is the freshest running chart of the symbol that reports its levels', () => {
    const line = drawnLineOf([status({ age_ms: 4000, drawn: [{ file: 'levels', day: '2026-12-03', rows: 5, refused: 0 }] }), status({})], 'XAUUSD', 9)
    expect(line).toEqual({ state: 'drawn', drawn: 7, total: 9, ageMs: 2000 })
  })

  it('is «not seen» when every chart is stale, stopped or another symbol’s — naming the newest report', () => {
    const line = drawnLineOf([status({ age_ms: FRESH_MS + 1 }), status({ state: 'stopped', age_ms: 900 }), status({ symbol: 'US30', age_ms: 100 })], 'XAUUSD', 3)
    expect(line).toEqual({ state: 'notRunning', lastMs: 100 })
    expect(drawnLineOf([], 'XAUUSD', 3)).toEqual({ state: 'notRunning', lastMs: null })
  })

  it('names the last report as a clock time of his, «—» when none ever came', () => {
    const now = new Date(2026, 11, 3, 13, 7, 30).getTime()
    expect(lastSeenText(120_000, now)).toBe('13:05')
    expect(lastSeenText(null, now)).toBe('—')
  })
})

/** Every pending promise's turn — a real macrotask, so no count of microtasks is guessed. */
const flush = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

/** A clock the test turns by hand. */
function handClock(): PollClock & { readonly due: () => { ms: number }[]; readonly fire: () => Promise<void> } {
  let next = 1
  const timers = new Map<number, { run: () => void; ms: number }>()
  return {
    set: (run, ms) => { timers.set(next, { run, ms }); return next++ },
    clear: (handle) => { timers.delete(handle) },
    due: () => [...timers.values()].map(({ ms }) => ({ ms })),
    fire: async () => {
      const all = [...timers.entries()]
      timers.clear()
      for (const [, timer] of all) timer.run()
      await flush()
    },
  }
}

describe('the status, read while the tab shows', () => {
  it('reads at once, then every five seconds — and nothing after `stop`', async () => {
    const clock = handClock()
    let reads = 0
    const poll = createStatusPoll(() => { reads += 1; return Promise.resolve() }, clock)
    poll.start()
    await flush()
    expect(reads).toBe(1)
    expect(clock.due()).toEqual([{ ms: STATUS_EVERY_MS }])
    await clock.fire()
    expect(reads).toBe(2)
    poll.stop()
    expect(clock.due()).toEqual([])
    await clock.fire()
    expect(reads).toBe(2)
  })

  it('reads once ~1.5 s after a write, in place of the five-second wait', async () => {
    const clock = handClock()
    const poll = createStatusPoll(() => Promise.resolve(), clock)
    poll.start()
    await flush()
    poll.afterWrite()
    expect(clock.due()).toEqual([{ ms: STATUS_AFTER_WRITE_MS }])
  })

  it('keeps the short wait when a write comes while a read is out (the review of commit 9)', async () => {
    const clock = handClock()
    let finish: () => void = () => undefined
    const poll = createStatusPoll(() => new Promise<void>((resolve) => { finish = resolve }), clock)
    poll.start()
    poll.afterWrite()
    expect(clock.due(), 'nothing scheduled while the read is out').toEqual([])
    finish()
    await flush()
    expect(clock.due()).toEqual([{ ms: STATUS_AFTER_WRITE_MS }])
  })

  it('keeps one read in flight at a time, and stays silent when a read fails', async () => {
    const clock = handClock()
    let open = 0
    let most = 0
    let finish: () => void = () => undefined
    const poll = createStatusPoll(() => {
      open += 1
      most = Math.max(most, open)
      return new Promise<void>((resolve) => { finish = () => { open -= 1; resolve() } })
    }, clock)
    poll.start()
    poll.afterWrite()
    await clock.fire()
    expect(most).toBe(1)
    finish()
    await flush()
    const failing = createStatusPoll(() => Promise.reject(new Error('offline')), handClock())
    expect(() => { failing.start() }).not.toThrow()
  })
})

const row = (over: Partial<ChartLevelRow>): ChartLevelRow => ({
  id: '11111111-1111-4111-8111-000000000001', account_id: '11111111-1111-4111-8111-00000000000a', symbol: 'XAUUSD', day: '2026-12-03',
  price_scaled: 364_050, upper_scaled: null, price_scale: 100, label: 'سقف', kind: null, kept: 0, source_card_id: null, position: 0,
  created_at: '2026-12-03T06:00:00.000Z', updated_at: '2026-12-03T06:00:00.000Z', removed_at: null, ...over,
})
const PRESSES: LevelPresses = { kind: () => undefined, keep: () => undefined, remove: () => undefined, undo: () => undefined }
const list = (rows: readonly ChartLevelRow[], undo: number | null = null): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
    createElement(LevelList, { rows, today: '2026-12-03', drawn: { state: 'drawn', drawn: rows.length, total: rows.length, ageMs: 2000 }, busy: false, undo, on: PRESSES })))
const blockOf = (markup: string, id: string): string => markup.slice(markup.indexOf(`data-level-row="${id}"`), markup.indexOf('</li>', markup.indexOf(`data-level-row="${id}"`)))

describe('the list, as drawn', () => {
  const fa = wordsFor(PLAN_LINES_WORDS, 'fa')
  const TODAY = row({})
  const ZONE = row({ id: '11111111-1111-4111-8111-000000000002', price_scaled: 362_500, upper_scaled: 362_890, kind: 'ZONE', kept: 1 })
  const KEPT_EARLIER = row({ id: '11111111-1111-4111-8111-000000000003', day: '2026-12-01', kept: 1 })

  it('says its count and what the chart drew, then one row a level: its price, meaning, kind, keep and removal', () => {
    const markup = list([TODAY, ZONE])
    expect(markup).toContain(fa.levels.onChart(2))
    expect(markup).toContain(fa.levels.drawn(2, 2, '·').split('·')[0] ?? '')
    expect(blockOf(markup, ZONE.id)).toContain('>3625.00–3628.90<')
    expect(levelPriceText(TODAY)).toBe('3640.50')
    expect(blockOf(markup, ZONE.id)).toMatch(/<option value="ZONE" selected="">/)
    expect(blockOf(markup, ZONE.id), 'kept today: its keep pressed').toMatch(/<button[^>]*aria-pressed="true"[^>]*data-level-keep|<button[^>]*data-level-keep[^>]*aria-pressed="true"/)
    expect(markup).toContain(fa.levels.removeAll)
  })

  it('lets today’s level be kept or let go, and says «ماندگار» of an earlier day’s, with no press (scope-warden)', () => {
    const markup = list([TODAY, KEPT_EARLIER])
    expect(blockOf(markup, TODAY.id)).toContain('data-level-keep')
    expect(blockOf(markup, TODAY.id)).toMatch(/<button[^>]*aria-pressed="false"[^>]*data-level-keep|<button[^>]*data-level-keep[^>]*aria-pressed="false"/)
    const earlier = blockOf(markup, KEPT_EARLIER.id)
    expect(earlier).not.toContain('data-level-keep')
    expect(earlier).toContain(`data-level-kept="true">${fa.levels.kept}<`)
    expect(earlier).toContain('data-level-remove')
  })

  it('says what to do next with no level, and offers no «برداشتن همه»', () => {
    const markup = list([])
    expect(markup).toContain(fa.levels.empty)
    expect(markup).not.toContain(fa.levels.removeAll)
  })

  it('holds the undo line after a removal, as a status', () => {
    expect(list([TODAY], 8)).toMatch(new RegExp(`role="status"[^>]*>${fa.levels.removed(8)}`))
    expect(list([TODAY])).not.toContain('data-levels-undo')
  })
})

describe('the lines the box kept, as drawn', () => {
  const fa = wordsFor(PLAN_LINES_WORDS, 'fa')
  it('shows each line as he wrote it with its reason — the heading’s too', () => {
    const { kept } = boxPressOf(PASTE, 100, 40, ids)
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(KeptLines, { kept, symbol: 'XAUUSD' })))
    expect(markup).toContain(fa.levels.unread(3))
    expect(markup).toContain(fa.reason.heading)
    expect(markup).toContain(fa.reason.noPrice)
    expect(markup).toContain(fa.reason.finer('XAUUSD', '2'))
    expect(markup).toContain('x3600')
  })
})
