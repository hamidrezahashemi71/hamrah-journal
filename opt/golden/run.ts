import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { openDb } from '../../server/db/connection.ts'
import { dataPathsOf } from '../../server/db/paths.ts'
import { composeJournal } from '../../server/start/journal.ts'
import { FIXTURE, readFixtureFacts } from '../fixture/facts.ts'
import { DEAD_CONNECTOR_URL, OPT_OUT, optServerEnv, REPO_ROOT, runFolders } from '../lib/harness.ts'
import { copyFixtureInto, freeOptPort, newRunRoot, startOptServer } from '../lib/server-process.ts'

/**
 * **OPT-0 §7(b) — golden files, byte-compared** — on a fresh copy of the fixture, on the frozen clock:
 *
 * - the 30-card day's package (`POST /api/day-review/accounts/:id/export`): `day.md`, `trades.csv` and a manifest of
 *   every file in the folder (path, bytes, sha256);
 * - every analytics CSV (`server/analytics/export-cli.ts`, read-only, under the same preload);
 * - the newest backup after the start's own daily pass and the manual route: its `journal.json` and a manifest;
 * - the registered route inventory, in order (`composeJournal`'s app, as `server/start/routes.integration.test.ts` reads it).
 *
 *     node opt/golden/run.ts           writes opt/out/golden/          (the baseline — at a slice's base commit)
 *     node opt/golden/run.ts --check   writes opt/out/golden-check/ and byte-compares it with the baseline; exit 1 on a difference
 */
const CHECK = process.argv.includes('--check')
const OUT = path.join(OPT_OUT, CHECK ? 'golden-check' : 'golden')
const FROZEN_CLOCK = pathToFileURL(path.join(REPO_ROOT, 'opt', 'lib', 'frozen-clock.ts')).href

function walkFiles(root: string, base = root, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path.join(root, entry.name)
    if (entry.isDirectory()) walkFiles(child, base, found)
    else found.push(path.relative(base, child).split(path.sep).join('/'))
  }
  return found
}

function manifestOf(folder: string): string {
  return `${walkFiles(folder).map((file) => {
    const bytes = fs.readFileSync(path.join(folder, file))
    return `${file}\t${String(bytes.length)}\t${crypto.createHash('sha256').update(bytes).digest('hex')}`
  }).join('\n')}\n`
}

/** With `HAMRAH_DATA_ROOT` set, a journal exports beside it — `<data root>/exports` (`resolveExportRoot`) — never to his folder. */
const exportsOf = (root: string): string => path.join(runFolders(root).journal, 'exports')

/** A run root written into a file would differ on every run: say `<run>` instead. */
const portable = (text: string, root: string): string => text.split(root).join('<run>').split(root.split(path.sep).join('/')).join('<run>')

function write(name: string, content: string | Buffer): void {
  const file = path.join(OUT, name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

async function analytics(root: string, accountId: string): Promise<string> {
  const env = optServerEnv({ root, port: await freeOptPort(), frozenAt: FIXTURE.frozenAt }, process.env)
  const child = spawn(process.execPath, ['--import', FROZEN_CLOCK, path.join(REPO_ROOT, 'server', 'analytics', 'export-cli.ts'), '--account', accountId], { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let output = ''
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString() })
  child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString() })
  const code = await new Promise<number>((resolve) => { child.on('exit', (exit) => { resolve(exit ?? 1) }) })
  const folder = /written: (.+)/.exec(output)?.[1]?.trim()
  if (code !== 0 || folder === undefined) throw new Error(`analytics export failed (${String(code)}):\n${output}`)
  return folder
}

async function produce(): Promise<void> {
  const facts = readFixtureFacts()
  const root = newRunRoot(CHECK ? 'golden-check' : 'golden')
  copyFixtureInto(root)
  const folders = runFolders(root)
  fs.rmSync(OUT, { recursive: true, force: true })
  const server = await startOptServer({ root, frozenAt: FIXTURE.frozenAt })
  try {
    const answer = await fetch(`${server.url}/api/day-review/accounts/${facts.accountId}/export`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: FIXTURE.day, to: FIXTURE.day }),
    })
    if (!answer.ok) throw new Error(`the day export answered ${String(answer.status)}: ${await answer.text()}`)
    const dayFiles = walkFiles(exportsOf(root))
    const dayMd = dayFiles.find((file) => file.endsWith('/day.md') || file === 'day.md')
    if (dayMd === undefined) throw new Error(`no day.md under ${exportsOf(root)}: ${JSON.stringify(await answer.json())}`)
    const packageFolder = path.join(exportsOf(root), path.dirname(dayMd))
    write('day/day.md', portable(fs.readFileSync(path.join(packageFolder, 'day.md'), 'utf8'), root))
    if (fs.existsSync(path.join(packageFolder, 'trades.csv'))) write('day/trades.csv', portable(fs.readFileSync(path.join(packageFolder, 'trades.csv'), 'utf8'), root))
    write('day/package.manifest.txt', manifestOf(packageFolder))

    const backup = await fetch(`${server.url}/api/backups`, { method: 'POST' })
    if (!backup.ok) throw new Error(`the backup answered ${String(backup.status)}: ${await backup.text()}`)
    const backups = dataPathsOf(folders.journal).backupsRoot
    const newest = fs.readdirSync(backups).filter((name) => name.startsWith('backup-')).sort().at(-1)
    if (newest === undefined) throw new Error(`no backup under ${backups}`)
    write('backup/folder-name.txt', `${newest}\n`)
    write('backup/journal.json', fs.readFileSync(path.join(backups, newest, 'journal.json')))
    write('backup/manifest.txt', manifestOf(path.join(backups, newest)))
  } finally {
    await server.stop()
  }

  const analyticsFolder = await analytics(root, facts.accountId)
  for (const file of walkFiles(analyticsFolder)) write(`analytics/${file}`, portable(fs.readFileSync(path.join(analyticsFolder, file), 'utf8'), root))

  const db = openDb(dataPathsOf(folders.journal).dbFile)
  try {
    const paths = { dataRoot: folders.journal, ...dataPathsOf(folders.journal), exportRoot: exportsOf(root) }
    const { app } = await composeJournal({
      db, instance: 'WORK', identity: { root: null, commit: null, build: null }, connectorUrl: DEAD_CONNECTOR_URL, clientRoot: null, clientUrl: 'http://127.0.0.1:5173',
      env: optServerEnv({ root, port: await freeOptPort() }, process.env), paths, startLoop: () => undefined,
    })
    write('routes.txt', `${app.routes.map((route) => `${route.method} ${route.path}`).join('\n')}\n`)
  } finally {
    db.close()
  }
  fs.rmSync(root, { recursive: true, force: true })
}

function compare(): number {
  const baseline = path.join(OPT_OUT, 'golden')
  const expected = walkFiles(baseline)
  const actual = walkFiles(OUT)
  let differences = 0
  for (const file of [...new Set([...expected, ...actual])].sort()) {
    const a = path.join(baseline, file)
    const b = path.join(OUT, file)
    if (!fs.existsSync(a) || !fs.existsSync(b)) {
      differences += 1
      console.log(`  ${file}: ${fs.existsSync(a) ? 'missing now' : 'new'}`)
      continue
    }
    const left = fs.readFileSync(a)
    const right = fs.readFileSync(b)
    if (left.equals(right)) continue
    differences += 1
    const l = left.toString('utf8').split('\n')
    const r = right.toString('utf8').split('\n')
    const line = l.findIndex((text, index) => text !== r[index])
    console.log(`  ${file}: differs at line ${String(line + 1)}\n    was: ${(l[line] ?? '').slice(0, 160)}\n    now: ${(r[line] ?? '').slice(0, 160)}`)
  }
  console.log(differences === 0 ? `golden: ${String(expected.length)} files byte-identical` : `golden: ${String(differences)} file(s) differ`)
  return differences === 0 ? 0 : 1
}

await produce()
if (CHECK) process.exitCode = compare()
else console.log(`golden: ${String(walkFiles(OUT).length)} files → ${path.relative(REPO_ROOT, OUT)}`)
