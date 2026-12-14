import fs from 'node:fs'
import { createServer, type Server } from 'node:http'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayReviewWritten, ExportAnswer } from '../../shared/schemas/day-review.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { BOM } from '../domain/day-export/csv.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCardImage } from '../repository/card-images.ts'
import { setStarred } from '../repository/card-star.ts'
import { createCard, listCardsByDay, updateCard } from '../repository/cards.ts'
import { listAllDayReviews } from '../repository/day-reviews.ts'
import { createSetup } from '../repository/setups.ts'
import { createTag, setCardTags } from '../repository/tags.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount, makeCard, makeImage, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { readDayExport } from './day-export.ts'
import { mountDayReview } from './day-review-routes.ts'

/**
 * **The AI export, through its real routes and onto a real disk** (owner's item 9, D-542) — into a folder under the
 * test's own temp directory, never his. What the package holds, what it must not hold (the account number, a path out
 * of the package), that a re-export replaces one day's folder and no other, and that an export follows every save
 * without ever being able to fail it.
 */
const LOGIN = 96_938
const INITIAL = 10_000_000
const DAY = '2026-10-12'
const OTHER_DAY = '2026-10-09'
const NEXT_MORNING = new Date('2026-10-13T06:00:00Z')
const ANSWERS = { best: 'منتظر ستاپ ماندم', mistake: '', tomorrow: 'فقط SP2L', discipline: 4 }

let temp: TempDb
let fake: Server | null = null

beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

async function journal(exportTo: 'folder' | 'nowhere' | 'a-file' = 'folder') {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX-96938', mt5_account_number: LOGIN, opened_on: '2026-10-01', initial_balance_minor: INITIAL }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-08', offset_minutes: 180, measured_at: '2026-10-08T12:00:00+03:30' })

  const trade = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, body: 'ورود با شکست' }), { by: 'owner' })
  createCard(temp.db, makeResultCard(account.id, { day: DAY, occurred_at: `${DAY}T10:40:00+03:30`, settles_card_id: trade.id, loss_minor: 942 }), { by: 'owner' })
  createCard(temp.db, makeCard(account.id, { day: OTHER_DAY, occurred_at: `${OTHER_DAY}T09:00:00+03:30`, body: 'یک تحلیل قدیمی' }), { by: 'owner' })
  // A chart on the trade: a row, and a real file where the row says it is.
  const image = createCardImage(temp.db, makeImage(trade.id), { by: 'owner' })
  fs.mkdirSync(path.dirname(path.join(temp.mediaRoot, image.file_path)), { recursive: true })
  fs.writeFileSync(path.join(temp.mediaRoot, image.file_path), 'png bytes')

  const snapshot: TerminalSnapshot = { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: LOGIN, balance_minor: INITIAL - 942 } }
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const url = `http://127.0.0.1:${String(await listenFetchable(fake))}`

  const root = path.join(temp.dataRoot, 'exports')
  // A FILE where the folder should be: every write under it fails, as a full or read-only disk would.
  if (exportTo === 'a-file') fs.writeFileSync(root, 'not a folder')
  let ids = 0
  const app = new Hono()
  mountDayReview(app, {
    source: connectorAt(url), db: temp.db, now: () => NEXT_MORNING, commit: null, mediaRoot: temp.mediaRoot, exportRoot: exportTo === 'nowhere' ? null : root, openFolder: () => undefined,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
  const post = (at: string, body: unknown) => app.request(`/api/day-review/accounts/${account.id}${at}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return {
    account, root, image, post,
    exportRange: async (from: string, to: string): Promise<ExportAnswer> => (await (await post('/export', { from, to })).json()) as ExportAnswer,
    read: (...parts: string[]): string => fs.readFileSync(path.join(root, ...parts), 'utf8'),
  }
}

describe('the AI export of a day', () => {
  it('writes day.md, trades.csv and images\\ under the account’s name and the day — and says where', async () => {
    const { exportRange, root, read, image } = await journal()
    expect(await exportRange(DAY, DAY)).toEqual({ ok: true, written: [path.join('FeneFX-6938', DAY)], skipped: [] })

    expect(fs.readdirSync(path.join(root, 'FeneFX-6938', DAY)).sort()).toEqual(['day.md', 'images', 'trades.csv'])
    expect(fs.readdirSync(path.join(root, 'FeneFX-6938', DAY, 'images'))).toEqual([path.basename(image.file_path)])
    expect(read('FeneFX-6938', DAY, 'images', path.basename(image.file_path))).toBe('png bytes')

    const csv = read('FeneFX-6938', DAY, 'trades.csv')
    expect(csv.startsWith(BOM)).toBe(true)
    expect(csv.split('\r\n')[1]).toContain(',XAUUSD,LONG,0.02,4394.12,4389.41,4403.54,,closed,-9.42,USD,-1.00,')
  })

  it('holds no account number, no absolute path and no path out of the package — an image is named by its file', async () => {
    const { exportRange, read, image, root } = await journal()
    await exportRange(DAY, DAY)
    const text = read('FeneFX-6938', DAY, 'day.md')

    expect(text).toContain('# Trading day 2026-10-12 — FeneFX-6938 (MetaTrader account …6938)')
    expect(text).toContain(`![](images/${path.basename(image.file_path)})`)
    expect(text).toContain('ورود با شکست')
    for (const leak of [String(LOGIN), temp.mediaRoot, temp.dataRoot, root, image.file_path, '..']) expect(text.includes(leak), leak).toBe(false)
    // The journal's own file is where it was: the package holds a copy.
    expect(fs.existsSync(path.join(temp.mediaRoot, image.file_path))).toBe(true)
  })

  /** FIELD-1D (D-597): his tags and ★ as they read now — the CSV's last two columns, day.md's heading. */
  it('carries a trade’s tags and its star into trades.csv and day.md', async () => {
    const { exportRange, read, account } = await journal()
    // The day's trade is the card its result settles — found without naming a kind (ARCHITECTURE.md §3).
    const day = listCardsByDay(temp.db, account.id, DAY)
    const trade = day.find((card) => day.some((other) => other.settles_card_id === card.id))
    if (trade === undefined) throw new Error('the journal above holds a settled trade')
    const news = createTag(temp.db, account.id, '00000000-0000-4000-8000-0000000000a1', { name: 'news', colour: 'blue', emoji: '📰' }, NEXT_MORNING.toISOString())
    const aplus = createTag(temp.db, account.id, '00000000-0000-4000-8000-0000000000a2', { name: 'A+', colour: 'gold', emoji: null }, NEXT_MORNING.toISOString())
    setCardTags(temp.db, trade.id, [aplus.id, news.id], NEXT_MORNING.toISOString())
    setStarred(temp.db, trade.id, true)
    await exportRange(DAY, DAY)
    // Columns 26–28 — tags, ★, revisions — by their place from the left: GREEN-1 appended seven after them (D-659).
    expect(read('FeneFX-6938', DAY, 'trades.csv').split('\r\n')[1]?.split(',').slice(26, 29)).toEqual(['📰 news، A+', 'Y', '1'])
    // NOTE-1B (D-975): the package DAY-REVIEW-1 exports prints the trade's reference id after its hashtag.
    expect(trade.ref).toMatch(/^T-[0-9A-HJKMNP-TV-Z]{5,}$/)
    expect(read('FeneFX-6938', DAY, 'day.md')).toContain(`### 10:05 #trade ${String(trade.ref)} ★ [📰 news] [A+]`)
  })

  /** SETUP-BULK-1 (D-1187): read from the card's history at the export, and never one of the facts a review freezes. */
  it('says a play was named after the close — in trades.csv’s last column and under the play in day.md, never in the facts', async () => {
    const { exportRange, read, account } = await journal()
    const day = listCardsByDay(temp.db, account.id, DAY)
    const trade = day.find((card) => day.some((other) => other.settles_card_id === card.id))
    if (trade === undefined) throw new Error('the journal above holds a settled trade')
    createSetup(temp.db, 'play-1', { name: 'BREAK', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, `${DAY}T07:00:00+03:30`)
    const lastCell = (): string | undefined => read('FeneFX-6938', DAY, 'trades.csv').split('\r\n')[1]?.split(',').at(-1)

    await exportRange(DAY, DAY)
    expect(lastCell()).toBe('') // no play: nothing named, before or after
    updateCard(temp.db, trade.id, { setup_id: 'play-1' }, `${DAY}T11:00:00+03:30`, { by: 'owner' })
    await exportRange(DAY, DAY)
    expect(lastCell()).toBe('Y')
    expect(read('FeneFX-6938', DAY, 'day.md')).toContain('- Setup: BREAK v1.0\n- Setup named after the close.\n')
    const facts = readDayExport({ db: temp.db, today: () => DAY }, account, DAY)?.facts
    expect(facts?.trades.rows).toHaveLength(1)
    expect(JSON.stringify(facts)).not.toMatch(/after_close|AfterClose/)
  })

  it('exports an unreviewed day too, saying so — and stores nothing for it', async () => {
    const { exportRange, read } = await journal()
    await exportRange(DAY, DAY)
    const text = read('FeneFX-6938', DAY, 'day.md')
    expect(text).toContain('Not reviewed: no review of this day has been saved')
    expect(text).not.toContain('Computed facts')
    expect(listAllDayReviews(temp.db)).toEqual([])
  })

  it('exports a range day by day, naming the days that had no card', async () => {
    const { exportRange, root } = await journal()
    const answer = await exportRange(OTHER_DAY, DAY)
    expect(answer).toEqual({ ok: true, written: [path.join('FeneFX-6938', OTHER_DAY), path.join('FeneFX-6938', DAY)], skipped: ['2026-10-10', '2026-10-11'] })
    expect(fs.readdirSync(path.join(root, 'FeneFX-6938')).sort()).toEqual([OTHER_DAY, DAY])
  })

  it('replaces one day’s folder on a re-export — a stale file in it goes, and every other day’s folder is untouched', async () => {
    const { exportRange, root } = await journal()
    await exportRange(OTHER_DAY, DAY)
    const stale = path.join(root, 'FeneFX-6938', DAY, 'old-notes.txt')
    const kept = path.join(root, 'FeneFX-6938', OTHER_DAY, 'my-own-notes.txt')
    const beside = path.join(root, 'FeneFX-6938', 'README.txt')
    for (const file of [stale, kept, beside]) fs.writeFileSync(file, 'his')
    const otherDay = fs.statSync(path.join(root, 'FeneFX-6938', OTHER_DAY, 'day.md')).mtimeMs

    expect((await exportRange(DAY, DAY)).ok).toBe(true)

    expect(fs.existsSync(stale)).toBe(false)
    expect([fs.existsSync(kept), fs.existsSync(beside)]).toEqual([true, true])
    expect(fs.statSync(path.join(root, 'FeneFX-6938', OTHER_DAY, 'day.md')).mtimeMs).toBe(otherDay)
    // No temp folder is left beside the days.
    expect(fs.readdirSync(path.join(root, 'FeneFX-6938')).filter((name) => name.startsWith('.tmp-'))).toEqual([])
  })

  it('refuses a backwards range, and writes nothing where no folder is configured', async () => {
    const { exportRange } = await journal('nowhere')
    expect(await exportRange(DAY, OTHER_DAY)).toMatchObject({ ok: false })
    expect(await exportRange(DAY, DAY)).toEqual({ ok: false, error: 'no export folder is configured for this journal' })
  })
})

describe('the export that follows a saved review', () => {
  it('is written by the save itself, with the frozen facts and his answers in it', async () => {
    const { post, read } = await journal()
    const saved = (await (await post(`/days/${DAY}`, ANSWERS)).json()) as DayReviewWritten

    expect(saved.export).toEqual({ ok: true, written: [path.join('FeneFX-6938', DAY)], skipped: [] })
    const text = read('FeneFX-6938', DAY, 'day.md')
    expect(text).toContain(`Reviewed. Snapshot \`${saved.snapshot?.id ?? ''}\``)
    expect(text).toContain('- Best thing today: منتظر ستاپ ماندم')
    expect(text).toContain('- Trades: n=1, closed 1; net -9.42 USD; sum -1.00 R (n=1).')
  })

  /** An export is a copy made for a reader. It may fail — a full disk, a folder he has open — and the review is still saved. */
  it('never fails the save: the review is stored, and the failed export is said beside it', async () => {
    const { post } = await journal('a-file')
    const response = await post(`/days/${DAY}`, ANSWERS)
    const saved = (await response.json()) as DayReviewWritten

    expect(response.status).toBe(201)
    expect(saved.review).toMatchObject(ANSWERS)
    expect(saved.export.ok).toBe(false)
    expect(listAllDayReviews(temp.db)).toHaveLength(1)
  })
})
