import fs from 'node:fs'
import path from 'node:path'

import { openDb } from '../../server/db/connection.ts'
import { dataPathsOf } from '../../server/db/paths.ts'
import { DEFINITIONS_BEFORE_0027 } from '../../shared/definitions-before-0027.ts'
import type { CreateCardInput } from '../../shared/schemas/card-input.ts'
import { REPO_ROOT, runFolders } from '../lib/harness.ts'
import { FIXTURE_JOURNAL, FIXTURE_ROOT, newRunRoot, startOptServer } from '../lib/server-process.ts'
import { FIXTURE, type FixtureFacts } from './facts.ts'

/**
 * **The OPT fixture journal** (OPT-0 §6, §7): one account with **a 30-card day** of every writable kind, two days before
 * it, a second account archived, a lesson — written through the public API the dialogs post to, by a server on the frozen
 * clock (`FIXTURE.frozenAt`, the 30-card day is "today"). The finished journal is copied to `opt/out/fixture/journal/`;
 * every golden, visual and baseline run copies it again (`copyFixtureInto`). Rebuilding it changes ids and so the
 * goldens: rebuild only at the start of a slice, from its base commit, and re-baseline there.
 *
 *     node opt/fixture/seed.ts
 */

const IMAGES = [path.join(REPO_ROOT, 'brand', 'icon-512.png'), path.join(REPO_ROOT, 'brand', 'icon-192.png')]

async function call(url: string, method: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${url} answered ${String(response.status)}: ${text}`)
  return text === '' ? null : (JSON.parse(text) as unknown)
}

const at = (day: string, minutes: number): string =>
  `${day}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00+03:30`

const position = (direction: 'LONG' | 'SHORT', entry: number, stop: number, target: number, lots: number) => ({
  symbol: 'XAUUSD',
  direction,
  entry_price_scaled: entry,
  stop_price_scaled: stop,
  target_price_scaled: target,
  volume_lots_hundredths: lots,
  risk_pct_bp: 100,
  risk_input_mode: 'PERCENT' as const,
})

const RICH_NOTE = [
  'جمع‌بندی سشن لندن — London session wrap-up',
  '',
  'Price swept the Asian low at 4392.40 and reclaimed it inside two M5 bars. منتظر تأیید ماندم و ورود نکردم.',
  '',
  '- What worked: waiting for the reclaim',
  '- What did not: moved the stop once — دیگر تکرار نشود',
  '',
  'Tomorrow: only the NY open setup, one position, no adds.',
].join('\n')

/** The 30-card day: ordered by `occurred_at`, a quarter-hour apart from 08:00. */
function dayCards(accountId: string, day: string): CreateCardInput[] {
  const cards: CreateCardInput[] = []
  const add = (card: Omit<CreateCardInput, 'account_id' | 'day' | 'occurred_at'>): void => {
    cards.push({ account_id: accountId, day, occurred_at: at(day, 8 * 60 + cards.length * 15), ...card })
  }
  for (let round = 0; round < 6; round += 1) {
    const up = round % 2 === 0
    const base = 440_000 + round * 350
    add({ kind: 'ANALYSIS', timeframe: (['H4', 'H1', 'M15'] as const)[round % 3], body: up ? `بایاس صعودی بالای ${String(base / 100)} — HTF demand holds` : `Range ${String(base / 100)}–${String((base + 900) / 100)}, no edge until it breaks` })
    add({ kind: 'PLAN', timeframe: 'M5', body: up ? 'Long the reclaim of the Asian low' : 'Short the retest of the range top', ...position(up ? 'LONG' : 'SHORT', base, up ? base - 1000 : base + 1000, up ? base + 2000 : base - 2000, 10) })
    add({ kind: 'TRADE', body: up ? 'Filled on the reclaim' : 'Filled at the retest — early by a tick', ...position(up ? 'LONG' : 'SHORT', base + 20, up ? base - 980 : base + 1020, up ? base + 2000 : base - 2000, 10) })
    if (round < 4) add({ kind: 'RESULT', body: round % 2 === 0 ? 'Target hit' : 'Stopped out', profit_minor: round % 2 === 0 ? 20_000 : 0, loss_minor: round % 2 === 0 ? 0 : 10_000 })
    add({ kind: 'NOTE', body: round === 0 ? RICH_NOTE : round % 2 === 0 ? 'آرام ماندم. Breathing before the click.' : `Note ${String(round)}: patience before the London open.` })
  }
  // 6 rounds × (analysis, plan, trade, note) + 4 results = 28; two more plans make the day thirty.
  add({ kind: 'PLAN', timeframe: 'M15', body: 'NY open: long only above the London high', ...position('LONG', 442_500, 441_500, 444_500, 10) })
  add({ kind: 'PLAN', timeframe: 'M15', body: 'If the London high fails: short back to the range mid', ...position('SHORT', 442_400, 443_400, 440_400, 10) })
  return cards
}

async function postCard(url: string, card: CreateCardInput): Promise<string> {
  return ((await call(`${url}/api/cards`, 'POST', card)) as { id: string }).id
}

async function attach(url: string, cardId: string, file: string): Promise<void> {
  const form = new FormData()
  form.append('file', new Blob([fs.readFileSync(file)], { type: 'image/png' }), path.basename(file))
  form.append('original_name', path.basename(file))
  const response = await fetch(`${url}/api/cards/${cardId}/images`, { method: 'POST', body: form })
  if (!response.ok) throw new Error(`image upload answered ${String(response.status)}: ${await response.text()}`)
}

async function main(): Promise<void> {
  const root = newRunRoot('seed')
  const server = await startOptServer({ root, frozenAt: FIXTURE.frozenAt })
  try {
    const { url } = server
    // Every account this journal makes takes the two definitions every journal held before 0027 — e2e's
    // seed-definitions.ts trigger, dropped again once the accounts exist, so the fixture's schema is the app's own.
    const db = openDb(dataPathsOf(runFolders(root).journal).dbFile)
    const values = DEFINITIONS_BEFORE_0027.map((row) => `(NEW.id, '${row.symbol}', ${String(row.price_scale)}, ${String(row.value_per_unit_minor)}, ${String(row.lot_step)}, ${String(row.min_lot)}, 'SEEDED', NEW.created_at, NEW.created_at)`)
    db.exec(`CREATE TRIGGER opt_fixture_definitions AFTER INSERT ON accounts BEGIN INSERT OR IGNORE INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at) VALUES ${values.join(', ')}; END`)

    const account = (name: string): Promise<{ id: string }> =>
      call(`${url}/api/accounts`, 'POST', { name, account_type: 'LIVE', broker: 'FTMO', currency: 'USD', opened_on: FIXTURE.openedOn, initial_balance_minor: 1_000_000, risk_pct_max_bp: 150, rr_min_hundredths: 150 }) as Promise<{ id: string }>
    const main = await account(FIXTURE.accountName)
    const archived = await account(FIXTURE.archivedName)
    db.exec('DROP TRIGGER opt_fixture_definitions')
    db.close()

    const ids: string[] = []
    for (const card of dayCards(main.id, FIXTURE.day)) ids.push(await postCard(url, card))
    // Images on the first analysis, the first two plans and the first trade — paste's own route.
    for (const [index, file] of [[0, IMAGES[0]], [1, IMAGES[1]], [1, IMAGES[0]], [5, IMAGES[1]], [2, IMAGES[0]]] as const) {
      const id = ids[index]
      if (id !== undefined && file !== undefined) await attach(url, id, file)
    }
    for (const [offset, day] of FIXTURE.earlierDays.entries()) {
      for (const card of dayCards(main.id, day).filter((_card, index) => index % (offset + 5) === 0)) await postCard(url, card)
    }
    await postCard(url, { account_id: archived.id, kind: 'NOTE', day: FIXTURE.earlierDays[0] ?? FIXTURE.day, body: 'The old account, archived.' })
    await call(`${url}/api/accounts/${archived.id}/archive`, 'POST')
    await call(`${url}/api/lessons`, 'POST', {
      text_fa: 'اول نفس، بعد تصمیم — breathe, then decide', detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'Steenbarger', source_ref: null,
      triggers: ['AFTER_LOSS'], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', from_card_id: null, from_day_review: null,
    })

    const facts: FixtureFacts = { ...FIXTURE, accountId: main.id, archivedAccountId: archived.id, dayCards: ids.length, builtAt: new Date().toISOString() }
    await server.stop()
    fs.rmSync(FIXTURE_ROOT, { recursive: true, force: true })
    fs.mkdirSync(FIXTURE_ROOT, { recursive: true })
    fs.cpSync(runFolders(root).journal, FIXTURE_JOURNAL, { recursive: true })
    // No backups ride along: the seed's own (taken of an empty journal at its start) would share the frozen name of the
    // backup a golden run takes of the full one.
    fs.rmSync(path.join(FIXTURE_JOURNAL, 'backups'), { recursive: true, force: true })
    // A killed server leaves its last writes in the WAL: fold them into the one file every copy starts from.
    const fixtureDb = openDb(dataPathsOf(FIXTURE_JOURNAL).dbFile)
    fixtureDb.pragma('wal_checkpoint(TRUNCATE)')
    fixtureDb.close()
    fs.writeFileSync(path.join(FIXTURE_ROOT, 'fixture.json'), `${JSON.stringify(facts, null, 2)}\n`)
    console.log(`fixture: ${String(ids.length)} cards on ${FIXTURE.day} → ${path.relative(REPO_ROOT, FIXTURE_JOURNAL)}`)
  } finally {
    await server.stop()
    fs.rmSync(root, { recursive: true, force: true })
  }
}

await main()
