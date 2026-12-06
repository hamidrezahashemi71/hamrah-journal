import { useCallback, useEffect, useId, useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { readLastAccount } from '../../app/landing.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { routeToHash } from '../../app/routes.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Dialog, Field, Select, Toolbar } from '../../design/index.ts'
import { listAccounts } from '../accounts/api.ts'
import { DAY_RULES_WORDS } from '../day-rules/locale/index.ts'
import { useSimEngine } from '../sim-switch/useSimEngine.ts'
import { BLOCK_VIEWS, CategoryExtras } from './blockViews.tsx'
import { CATEGORY_IDS, type CategoryId } from './categories.ts'
import { CategoryForm } from './CategoryForm.tsx'
import { CategoryIcon } from './CategoryIcon.tsx'
import { useSettingsLists } from './lists.ts'
import { SETTINGS_WORDS } from './locale/index.ts'
import { BLOCKS, blocksOf, type BlockEntry, type BlockId } from './registry.ts'
import { settingsAccountOf, SettingsUnknownAccount } from './settingsAccount.tsx'
import { searchSettings } from './settingsSearch.ts'
import { useLeaveGuard } from './useLeaveGuard.ts'
import styles from './SettingsCategories.module.css'

/**
 * **Settings, by category** (UX-6B, owner's item 7; `UI_DESIGN_SYSTEM.md` §4; D-819) — `#/settings/<category>`. A nav at
 * the inline-start (right in Farsi) with a search box over it, and the category's pane beside it. Every setting the
 * journal has is in exactly one block of one category (`registry.ts`, held by its test); a category whose blocks save
 * through it has one «ذخیره» (`CategoryForm`), and leaving it with an edit asks first (`useLeaveGuard`).
 *
 * The account a category's blocks are about is the page's, from `?account=` — else the one he was on last — and the
 * picker over the pane changes it as any move does, so the same question guards it. Archived accounts follow the open
 * ones, marked, as the day rules' picker always listed them: a finished challenge may still be given its firm's rules.
 * An address naming none of his accounts is said in a per-account category, and no block is about any account
 * (`settingsAccountOf`, D-1171) — it fell back to the first open one.
 *
 * The lists the shell read for every page are read again on arriving (`lists.ts`): a row's count of the cards naming it
 * is what a setup's edit and a source's delete decide by, and a card saved since then would not be in it.
 */
export function SettingsCategories({ category, accountId, onRestored }: { category: CategoryId; accountId: string | null; onRestored: () => void }) {
  const words = useWords(SETTINGS_WORDS)
  const rules = useWords(DAY_RULES_WORDS).settings
  const language = useLanguage()
  const { reload } = useSettingsLists()
  useEffect(() => { reload() }, [reload])
  const accounts = useResource((signal) => listAccounts(signal), [])
  const engine = useSimEngine()
  const [query, setQuery] = useState('')
  const [dirty, setDirty] = useState(false)
  const guard = useLeaveGuard(dirty)
  const headingId = useId()

  const settled = accounts.data !== null || accounts.error !== null
  const all = accounts.data ?? []
  const open = all.filter((one) => one.archived_at === null)
  const listed = [...open, ...all.filter((one) => one.archived_at !== null)]
  const chosen = settingsAccountOf(accounts.data, accountId, readLastAccount(() => window.localStorage))
  const account: Account | null = chosen === 'unknown' ? null : chosen

  // The simulator's engine is his journal window's; on the simulator's own page its blocks have nothing to set.
  const shown = (_id: BlockId, entry: BlockEntry): boolean => entry.where !== 'journal-window' || engine !== null
  const categories = CATEGORY_IDS.filter((one) => blocksOf(one).some((id) => shown(id, BLOCKS[id])))
  const found = searchSettings(query, language, shown)
  const order = blocksOf(category).filter((id) => shown(id, BLOCKS[id]))
  const perAccount = order.some((id) => BLOCK_VIEWS[id].perAccount)
  const hrefOf = (to: CategoryId): string => routeToHash({ name: 'settings', category: to, accountId: account?.id ?? null })
  const onDirty = useCallback((next: boolean) => { setDirty(next) }, [])

  return (
    <div className={styles.page}>
      <Toolbar title={words.title} />
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label={words.categories.label} data-settings-nav>
          <input
            type="search"
            className={styles.search}
            dir="auto"
            aria-label={words.search.label}
            placeholder={words.search.label}
            value={query}
            data-settings-search
            onChange={(event) => { setQuery(event.target.value) }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || found.first === null) return
              event.preventDefault()
              navigate({ name: 'settings', category: found.first, accountId: account?.id ?? null })
            }}
          />
          <ul className={styles.items}>
            {categories.map((one) => (
              <li key={one}>
                <a
                  className={styles.item}
                  href={hrefOf(one)}
                  aria-current={one === category ? 'page' : undefined}
                  data-settings-category={one}
                  data-dim={found.categories !== null && !found.categories.has(one) ? '' : undefined}
                >
                  <CategoryIcon category={one} />
                  <span>{words.categories[one]}</span>
                </a>
              </li>
            ))}
          </ul>
          {found.categories?.size === 0 && <p className={styles.empty} role="status" data-settings-search-empty>{words.search.empty}</p>}
        </nav>

        <section className={styles.pane} aria-labelledby={headingId} data-settings-pane={category}>
          <h2 className={styles.heading} id={headingId}>{words.categories[category]}</h2>
          {perAccount && chosen === 'unknown' && <SettingsUnknownAccount />}
          {perAccount && accounts.data !== null && chosen === null && <p className={styles.intro}>{rules.noAccount}</p>}
          {perAccount && account !== null && (
            <Field label={rules.account}>
              {({ id }) => (
                <Select id={id} value={account.id} data-settings-account
                  onChange={(event) => { navigate({ name: 'settings', category, accountId: event.target.value }) }}>
                  {listed.map((one) => <option key={one.id} value={one.id}>{one.archived_at === null ? one.name : rules.archived(one.name)}</option>)}
                </Select>
              )}
            </Field>
          )}
          {/*
            Drawn once the accounts are read, so its key is the account it will keep: keyed while the list was still on its
            way, it was drawn for no account and drawn again for the first one — and a dialog opened in between (a setup's
            edit) went with the first drawing (e2e, a loaded machine).
          */}
          {settled && <CategoryForm key={`${category}:${account?.id ?? ''}`} category={category} order={order} onDirty={onDirty}>
            <CategoryExtras category={category} account={account} />
            {order.map((id) => {
              const View = BLOCK_VIEWS[id].View
              return (
                <div key={id} className={styles.block} data-settings-block={id} data-match={found.blocks?.has(id) === true ? '' : undefined}>
                  <View account={account} onAccountChanged={accounts.reload} onRestored={() => { onRestored(); accounts.reload() }} />
                </div>
              )
            })}
          </CategoryForm>}
        </section>
      </div>

      {guard.asking && (
        <Dialog
          open
          title={words.leave.title}
          closeButton="none"
          onClose={guard.stay}
          footer={
            <>
              <Button variant="secondary" data-leave="stay" onClick={guard.stay}>{words.leave.stay}</Button>
              <Button variant="danger" data-leave="go" onClick={guard.leave}>{words.leave.leave}</Button>
            </>
          }
        >
          {null}
        </Dialog>
      )}
    </div>
  )
}
