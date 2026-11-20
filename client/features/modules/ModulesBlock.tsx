import type { AreaId } from '../../../shared/modules/manifest.ts'
import { MANIFESTS } from '../../../shared/modules/registry.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useResource } from '../../app/useResource.ts'
import { readExecutorVersion } from './api.ts'
import type en from './locale/en.ts'
import { MODULES_WORDS } from './locale/index.ts'
import { rowsOf, type AreaRow, type ExecutorRead, type Need, type Seen } from './rows.ts'
import styles from './Modules.module.css'

/**
 * **Settings → «افزونه‌ها»** (MOD-1, D-1058; `UI_DESIGN_SYSTEM.md` §4 «Settings category page»): every area of the app
 * from the module registry — what it contacts off this computer, the program it needs, the version the journal sees —
 * one compact row each, nothing to set. The one read is the executor EA's heartbeat for the page's account (his
 * plan-mode Q2), on open; never on a timer. What each cell says is `rows.ts`'s; this only says it.
 */
export function ModulesBlock({ account }: { readonly account: Pick<Account, 'id'> | null }) {
  const accountId = account?.id ?? null
  const read = useResource((signal) => (accountId === null ? Promise.resolve(null) : readExecutorVersion(accountId, signal)), [accountId])
  const executor: ExecutorRead = accountId === null ? { state: 'no-account' }
    : read.error !== null ? { state: 'failed' }
      : read.data === null ? { state: 'reading' }
        : { state: 'read', login: read.data.login, version: read.data.version }
  return <ModulesTable rows={rowsOf(MANIFESTS, executor)} />
}

type ModulesWords = Words<typeof en>

/** The table itself — no read of its own, so a static render can hold every state (D-034). */
export function ModulesTable({ rows }: { readonly rows: readonly AreaRow[] }) {
  const words = useWords(MODULES_WORDS)
  const notes: Partial<Readonly<Record<AreaId, string>>> = words.notes
  return (
    <div className={styles.block} data-modules>
      <p className={styles.intro}>{words.intro}</p>
      <div className={styles.frame}>
        <table className={styles.table} aria-label={words.title}>
          <thead>
            <tr>
              <th scope="col">{words.columns.area}</th>
              <th scope="col">{words.columns.contacts}</th>
              <th scope="col">{words.columns.needs}</th>
              <th scope="col">{words.columns.seen}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-module={row.id}>
                <th scope="row">{words.areas[row.id].name}</th>
                <td data-cell="contacts">
                  {row.hosts.length === 0
                    ? <span className={styles.quiet}>{words.nothing}</span>
                    : row.hosts.map((host) => <bdi key={host} dir="ltr" className={styles.line}>{host}</bdi>)}
                  {notes[row.id] !== undefined && <span className={styles.note}>{notes[row.id]}</span>}
                </td>
                <td data-cell="needs">
                  {row.needs.length === 0 ? <span className={styles.quiet}>{words.none}</span> : row.needs.map((need) => <NeedLine key={need.artifact} need={need} words={words} />)}
                </td>
                <td data-cell="seen">
                  {row.needs.length === 0
                    ? <span className={styles.quiet}>{words.none}</span>
                    : row.needs.map((need) => <span key={need.artifact} className={styles.line} data-seen={need.seen.state}>{seenText(need.seen, words)}</span>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function NeedLine({ need, words }: { need: Need; words: ModulesWords }) {
  return (
    <span className={styles.line} data-need={need.artifact}>
      <bdi dir="ltr">{need.name}</bdi>
      {need.minimum !== null && <> {words.minimum(need.minimum)}</>}
    </span>
  )
}

function seenText(seen: Seen, words: ModulesWords) {
  if (seen.state === 'version') return words.seen.version(seen.version, String(seen.login))
  if (seen.state === 'not-running') return words.seen.notRunning(String(seen.login))
  const said: Readonly<Record<Exclude<Seen['state'], 'version' | 'not-running'>, string>> = {
    'no-login': words.seen.noLogin, 'no-account': words.seen.noAccount, reading: words.seen.reading,
    failed: words.seen.failed, 'reports-none': words.seen.reportsNone, 'not-read': words.seen.notRead,
  }
  return said[seen.state]
}
