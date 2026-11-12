import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import { SIM_ENGINE_API, type SimEngineStatus } from '../../../shared/sim/engine.ts'
import { e2eShardRoot } from '../../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT } from '../../db/paths.ts'
import { DEFAULT_SIM_ROOT, simLayout } from '../launch-config.ts'
import { simEngineEnv } from './engine-env.ts'
import { createHandOver, HAND_OVER_TRIES } from './hand-over.ts'
import { mountSimEngine } from './routes.ts'
import { createSimSupervisor, isOurJournal, refusalLines, supervisorRefusals, type SimSupervisor } from './supervisor.ts'
import { testSimPage } from './test-page.ts'

/** The supervisor's own checks, before any process (SIM-3, D-750). The processes are `supervisor.integration.test.ts`'s. */
describe('what the simulator inherits from his journal', () => {
  it('is the allow-list and nothing of his journal’s', () => {
    const env = simEngineEnv({
      SystemRoot: 'C:\\Windows', PATH: 'C:\\bin', APPDATA: 'C:\\Users\\x\\AppData\\Roaming', HAMRAH_SIM_PYTHON: 'py',
      HAMRAH_DATA_ROOT: 'C:\\journal\\data', PORT: '8787', HAMRAH_LIVE_GUARD: 'on', HAMRAH_EXEC_FOLDER: 'C:\\Common\\exec',
      HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:18813', CLIENT_URL: 'http://127.0.0.1:8787', HAMRAH_INSTANCE: 'WORK',
    })
    expect(env).toEqual({ SystemRoot: 'C:\\Windows', PATH: 'C:\\bin', APPDATA: 'C:\\Users\\x\\AppData\\Roaming', HAMRAH_SIM_PYTHON: 'py' })
  })
})

describe('what the supervisor refuses before it starts anything', () => {
  it('a SIM root inside the journal this process writes', () => {
    const work = path.join(path.parse(process.cwd()).root, 'some-test-journal')
    expect(supervisorRefusals({ root: path.join(work, 'sim'), workDataRoot: work }).join('\n')).toContain('inside his journal')
  })

  it('a SIM root inside his data/, whatever journal this process writes', () => {
    expect(supervisorRefusals({ root: path.join(DEFAULT_DATA_ROOT, 'sim'), workDataRoot: path.join(DEFAULT_DATA_ROOT, '..', 'data-e2e') })).not.toEqual([])
  })

  it('a test journal starting his own simulator folder', () => {
    expect(supervisorRefusals({ root: DEFAULT_SIM_ROOT, workDataRoot: path.join(DEFAULT_DATA_ROOT, '..', 'data-e2e', 's1') }).join('\n')).toContain('never starts his own simulator')
  })

  it('a SIM root inside hamrah-data — his journal after the move, named by hamrah-live\\live.json (D-973)', () => {
    const his = path.join(path.parse(process.cwd()).root, 'x', 'hamrah-data')
    const work = path.join(path.parse(process.cwd()).root, 'some-test-journal')
    expect(supervisorRefusals({ root: path.join(his, 'sim'), workDataRoot: work, served: [his] }).join('\n')).toContain(`inside his journal's ${his}`)
  })

  it('nothing, for his journal and his simulator folder', () => {
    expect(supervisorRefusals({ root: DEFAULT_SIM_ROOT, workDataRoot: DEFAULT_DATA_ROOT })).toEqual([])
  })
})

describe('what the window frames', () => {
  const journal = path.join(DEFAULT_SIM_ROOT, 'journal')

  it('the SIM journal on this root', () => {
    expect(isOurJournal({ instance: 'SIM', data_root: journal }, journal)).toBe(true)
  })

  it('never his journal, nor a SIM journal on another root, nor anything else on its port', () => {
    expect(isOurJournal({ instance: 'WORK', data_root: journal }, journal)).toBe(false)
    expect(isOurJournal({ instance: 'SIM', data_root: path.join(DEFAULT_SIM_ROOT, 'elsewhere') }, journal)).toBe(false)
    expect(isOurJournal({ data_root: journal }, journal)).toBe(false)
    expect(isOurJournal('<html>', journal)).toBe(false)
  })
})

describe('the launcher’s refusal, as he reads it', () => {
  it('is its listed sentences', () => {
    expect(refusalLines('hamrah SIM refused to start:\n  - the first\r\n  - the second\n')).toEqual(['the first', 'the second'])
  })

  it('is its last words when it listed none', () => {
    expect(refusalLines('a\nb\nc\nthe replay refused the bar file X\n')).toEqual(['b', 'c', 'the replay refused the bar file X'])
  })
})

describe('the settings route', () => {
  const status: SimEngineStatus = { state: 'stopped', page_url: null, refusals: [], settings: null, bars_found: false, day: null, hidden: false }
  const saved: unknown[] = []
  const fake: SimSupervisor = {
    status: () => Promise.resolve(status), start: () => Promise.resolve(status), stop: () => Promise.resolve(), heartbeat: () => undefined,
    saveSettings: (settings) => { saved.push(settings); return Promise.resolve(status) }, days: () => Promise.resolve({ days: [], error: null }), playDay: () => Promise.resolve(status), savePacks: () => ({ ok: false, error: 'not here' }), layout: simLayout(DEFAULT_SIM_ROOT),
  }
  const app = new Hono()
  mountSimEngine(app, fake, () => Promise.resolve(null))
  const put = (body: unknown): Promise<Response> => Promise.resolve(app.request(`${SIM_ENGINE_API}/settings`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))

  it('refuses an offset beyond ±14 h and a field it does not set', async () => {
    expect((await put({ bars: 'C:\\bars.csv', broker_offset_minutes: 900 })).status).toBe(400)
    expect((await put({ bars: 'C:\\bars.csv', broker_offset_minutes: 120, ports: { journal: 8787, replay: 18813 } })).status).toBe(400)
    expect(saved).toEqual([])
  })

  it('passes his two settings on', async () => {
    expect((await put({ bars: 'C:\\bars.csv', broker_offset_minutes: 180 })).status).toBe(200)
    expect(saved).toEqual([{ bars: 'C:\\bars.csv', broker_offset_minutes: 180 }])
  })
})

describe('who may drive the engine', () => {
  const status: SimEngineStatus = { state: 'stopped', page_url: null, refusals: [], settings: null, bars_found: false, day: null, hidden: false }
  let starts = 0
  const fake: SimSupervisor = {
    status: () => Promise.resolve(status), start: () => { starts += 1; return Promise.resolve(status) }, stop: () => Promise.resolve(),
    heartbeat: () => undefined, saveSettings: () => Promise.resolve(status), days: () => Promise.resolve({ days: [], error: null }), playDay: () => Promise.resolve(status), savePacks: () => ({ ok: false, error: 'not here' }), layout: simLayout(DEFAULT_SIM_ROOT),
  }
  const app = new Hono()
  mountSimEngine(app, fake, () => Promise.resolve(null))
  const start = (site?: string): Promise<Response> => Promise.resolve(app.request(`${SIM_ENGINE_API}/start`, {
    method: 'POST', headers: site === undefined ? {} : { 'Sec-Fetch-Site': site },
  }))

  it('his own page, and a request that is not a browser’s', async () => {
    expect((await start('same-origin')).status).toBe(200)
    expect((await start()).status).toBe(200)
    expect(starts).toBe(2)
  })

  it('never a page on another site, nor the same site on another port', async () => {
    expect((await start('cross-site')).status).toBe(403)
    expect((await start('same-site')).status).toBe(403)
    expect(starts).toBe(2)
  })
})

/** data-integrity-reviewer, SIM-3b BLOCKER: his packs are written behind the same refusals as every other SIM write. */
describe('saving his packs', () => {
  it('is refused where a start would be — and writes nothing', () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-packs-work-'))
    try {
      const root = path.join(work, 'sim')
      const supervisor = createSimSupervisor({ root, workDataRoot: work, env: {}, client: 'none' })
      const answer = supervisor.savePacks('{"v":1,"packs":[]}')
      expect(answer).toMatchObject({ ok: false })
      expect(answer.ok ? '' : answer.error).toContain('inside his journal')
      expect(fs.existsSync(path.join(root, 'packs.json'))).toBe(false)
    } finally {
      fs.rmSync(work, { recursive: true, force: true })
    }
  })
})

/** A test's SIM page (SIM-3c): honoured under a test's journal only, and only on loopback, never his journal's port. */
describe('a test run’s simulator page', () => {
  const TEST = { HAMRAH_DATA_ROOT: e2eShardRoot(1), HAMRAH_SIM_CLIENT: 'none', HAMRAH_SIM_PAGE: 'http://127.0.0.1:5200' }

  it('is taken under a test’s journal', () => {
    expect(testSimPage(TEST)).toEqual({ client: 'none', page: 'http://127.0.0.1:5200' })
  })

  it('is never taken by his journal, whatever its environment says', () => {
    expect(testSimPage({ ...TEST, HAMRAH_DATA_ROOT: '' })).toEqual({ client: null, page: null })
    expect(testSimPage({ ...TEST, HAMRAH_DATA_ROOT: DEFAULT_DATA_ROOT })).toEqual({ client: null, page: null })
    expect(testSimPage({ ...TEST, HAMRAH_DATA_ROOT: path.join(os.tmpdir(), 'journal') })).toEqual({ client: null, page: null })
    expect(testSimPage({ HAMRAH_SIM_CLIENT: 'none', HAMRAH_SIM_PAGE: 'http://127.0.0.1:5200' })).toEqual({ client: null, page: null })
  })

  it('never frames another host, or his journal’s own port', () => {
    for (const page of ['http://example.com:5200', 'http://localhost:5200', 'http://127.0.0.1:8787', 'http://127.0.0.1:5200/x', 'javascript:alert(1)']) {
      expect(testSimPage({ ...TEST, HAMRAH_SIM_PAGE: page }).page, page).toBeNull()
    }
  })
})
/** UX-7 item 9 (D-841), data-integrity-reviewer: once per start, again while the SIM journal could not judge yet, never past the cap. */
describe('the hand-over of his definitions', () => {
  const input = { layout: simLayout(DEFAULT_SIM_ROOT), read: () => [], report: () => undefined }

  it('is made once when the SIM journal judged it, and concurrent reads share the one in flight', async () => {
    let posts = 0
    const handOver = createHandOver(input, () => { posts += 1; return Promise.resolve(true) })
    await Promise.all([handOver.once(8790), handOver.once(8790)])
    await handOver.once(8790)
    expect(posts).toBe(1)
  })

  it('is asked again while the SIM journal could not judge it — at most HAND_OVER_TRIES times — and afresh after an exit', async () => {
    let posts = 0
    const handOver = createHandOver(input, () => { posts += 1; return Promise.resolve(false) })
    for (let read = 0; read < HAND_OVER_TRIES + 3; read += 1) await handOver.once(8790)
    expect(posts).toBe(HAND_OVER_TRIES)
    handOver.reset()
    await handOver.once(8790)
    expect(posts).toBe(HAND_OVER_TRIES + 1)
  })
})
