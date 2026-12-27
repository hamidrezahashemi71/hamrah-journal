import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * **What the `scan` module can reach — read from its source** (SCAN-1 commit 4, D-1194; the plan's §6 and H7): no delete of
 * any kind, no fetch of its own (the connector's readers only), no SQL of its own (core's repository only, and
 * the switches' two writers and the plan folder's four the only ones it calls), no timer, no `'LIVE'` spelled for a status (the schema's own name is imported,
 * finding 5) — and exactly these imports, so a secret store, a picture, the executor's writers, the client or another
 * module is never one edit away. A new import is added here on purpose, or the test says no.
 *
 * Red-proofed against this file alone: a delete in `server/scan/`.
 */
const FOLDER = path.join(import.meta.dirname)
const sources = readdirSync(FOLDER).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')).sort()
const textOf = (name: string): string => readFileSync(path.join(FOLDER, name), 'utf8')
const importsOf = (text: string): { names: string[]; from: string }[] =>
  [...text.matchAll(/^import\s+(?:type\s+)?(\{[^}]*\}|\w+)(?:\s*,\s*\{[^}]*\})?\s+from\s+'([^']+)'/gm)].map((match) => ({
    names: (match[1] ?? '').replace(/[{}]/g, '').split(',').map((one) => one.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0] ?? '').filter((one) => one !== ''),
    from: match[2] ?? '',
  }))

/** Every import of the module from outside it — the whole of what it reaches. */
const ALLOWED = new Set([
  '@hono/zod-validator', 'hono', 'node:fs', 'node:path', 'zod',
  '../../shared/broker-clock.ts', '../../shared/broker-day.ts', '../../shared/day-context/alignment.ts', '../../shared/day-pause/rule.ts', '../../shared/instrument-definition.ts', '../../shared/live-guard/status.ts',
  '../../shared/market-closed.ts', '../../shared/modules/areas/scan.ts', '../../shared/news/news-alerts.ts', '../../shared/plan-cancel.ts',
  '../../shared/price.ts', '../../shared/quote.ts', '../../shared/scan/bars-csv.ts', '../../shared/scan/bars.ts', '../../shared/scan/consent.ts', '../../shared/scan/door-consent.ts', '../../shared/scan/doors.ts',
  '../../shared/scan/facts.ts', '../../shared/scan/format-doc.ts', '../../shared/scan/inbox.ts', '../../shared/scan/outside-text.ts',
  '../../shared/scan/plan-block.ts', '../../shared/scan/plan-block-refusal.ts', '../../shared/scan/plan-block-seed.ts', '../../shared/scan/schema.ts', '../../shared/scan/state.ts',
  '../../shared/scan/switch.ts', '../../shared/scan/units.ts', '../../shared/schemas/account.ts', '../../shared/schemas/card.ts',
  '../../shared/schemas/executor-order.ts', '../../shared/schemas/live.ts', '../../shared/schemas/plan-inbox.ts', '../../shared/schemas/plan-parts.ts', '../../shared/schemas/primitives.ts', '../../shared/schemas/scan-account.ts',
  '../../shared/schemas/setup.ts', '../../shared/schemas/telegram-settings.ts',
  '../db/connection.ts', '../db/e2e-root.ts', '../db/paths.ts',
  '../domain/day-export/trade-rows.ts', '../domain/day-review/facts.ts', '../domain/day-review/input.ts',
  '../export/journal-folder.ts',
  '../http/account-broker-day.ts', '../http/day-review-input.ts', '../http/day-rules-today.ts',
  '../live/app-language.ts', '../live/calendar-source.ts', '../live/guard-listener.ts', '../live/last-positions.ts', '../live/news-day.ts', '../live/news.ts',
  '../plan-lapse/pass.ts',
  '../repository/accounts.ts', '../repository/card-refs.ts', '../repository/cards.ts', '../repository/context-proposals.ts', '../repository/day-contexts.ts',
  '../repository/executor-orders.ts', '../repository/instruments.ts', '../repository/latest-symbol.ts', '../repository/open-plans.ts',
  '../repository/plan-door-accounts.ts', '../repository/plan-inbox.ts', '../repository/prep.ts', '../repository/scan-accounts.ts', '../repository/setup-history.ts', '../repository/setups.ts',
  '../repository/signal-plans.ts', '../repository/signals.ts',
  '../sim/instance.ts', '../terminal/bars-source.ts', '../terminal/quote-source.ts',
])
/**
 * **The one emptying it does**: its own `.tmp`, by the handle `openTemporary` opened and checked to be that very plain file
 * (review note 5, D-1194) — truncating at the open (`O_TRUNC`) would empty whatever the name held before the check. Exactly
 * once, in `files.ts`; any other truncate, by a name or a handle, is a delete.
 */
const OWN_TMP_EMPTIED = 'await handle.truncate(0)'
/** A repository function it calls is a read, but for the switches' own writers and those of the plan folder's rows (D-1270). */
const READ_NAME = /^(get|list|is|refsOf|positionRefsOf|accountBoundTo|daySymbolFor|plansOfSignals|setScanSwitch$|setDoorSwitch$|offererOf$|recordInboxRow$|replaceInboxRow$|stampInboxRow$|lapseInboxRow$|dismissInboxRow$)/

describe('the scan module reaches', () => {
  it('its sources are there to read', () => {
    expect(sources).toEqual(expect.arrayContaining(['ended.ts', 'enabled.ts', 'files.ts', 'index.ts', 'listener.ts', 'look.ts', 'read.ts', 'routes.ts', 'symbols.ts', 'window.ts']))
  })

  it('no delete, no fetch, no SQL, no timer, no status spelled LIVE', () => {
    for (const name of sources) {
      const code = textOf(name).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '') // the code, not its prose
      if (name === 'files.ts') expect(code.split(OWN_TMP_EMPTIED), 'files.ts empties its own .tmp by the handle, once').toHaveLength(2)
      expect(name === 'files.ts' ? code.replace(OWN_TMP_EMPTIED, '') : code, `${name}: a delete`).not.toMatch(/\b(?:unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync|truncate|truncateSync)\s*\(|\brimraf\b|\.rm\b/)
      expect(code, `${name}: a fetch`).not.toMatch(/\bfetch\s*\(/)
      expect(code, `${name}: SQL of its own`).not.toMatch(/\.prepare\s*\(|\.exec\s*\(\s*['"`]|\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b/)
      expect(code, `${name}: a timer`).not.toMatch(/\bset(?:Interval|Timeout|Immediate)\s*\(/)
      expect(code, `${name}: 'LIVE' spelled`).not.toMatch(/['"`]LIVE['"`]/)
    }
  }, 60_000)

  it('exactly the imports it was given — and of the repository, reads and the switches’ writers alone', () => {
    for (const name of sources) {
      for (const { names, from } of importsOf(textOf(name))) {
        if (from.startsWith('./')) continue
        expect(ALLOWED.has(from), `${name} imports ${from}`).toBe(true)
        if (from.startsWith('../repository/')) for (const one of names) expect(one, `${name} takes ${one} from ${from}`).toMatch(READ_NAME)
      }
    }
  }, 60_000)
})
