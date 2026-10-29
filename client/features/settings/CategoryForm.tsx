import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import type { CategoryId } from './categories.ts'
import { canSave, saveInOrder, type BlockOutcome, type BlockStatus } from './categorySave.ts'
import { BLOCKS, type BlockId } from './registry.ts'
import { SETTINGS_WORDS } from './locale/index.ts'
import styles from './SettingsCategories.module.css'

/**
 * **One «ذخیره» for a category** (UX-6B, D-819). Each block whose `save` is `category` (`registry.ts`) registers here
 * with `useSettingsBlock`: whether it holds an edit, whether that edit can be sent, and how to send it — through the
 * route it always used. The button is live only when something is dirty and nothing dirty is invalid; a press, `Enter`
 * in one of their boxes or `Ctrl+Enter` writes them in the pane's order (`categorySave.ts`), and the outcome is one
 * toast. Blocks that save themselves — a secret, a list's rows — keep their own `<form>`s and dialogs, and
 * every key pressed in them stays theirs. Their unsaved boxes are not this save's, so the leave question does not count
 * them — as before UX-6B, a half-typed tag or chat id is not guarded.
 *
 * No `<form>` here: a block's own form (a tag being added, a setup's dialog) would be nested in it, and its submit
 * would bubble into this one.
 */
export interface BlockProps {
  /** The account the page is on, for a block that is one account's; null when there is none. */
  readonly account: Account | null
  /** A block that changed the account itself (its name) asks the page to read the accounts again. */
  readonly onAccountChanged: () => void
  /** A restore replaced the journal: the shell reads its lists and accounts again (the backup block's). */
  readonly onRestored: () => void
}

interface Registry {
  readonly report: (id: BlockId, status: BlockStatus, save: () => Promise<BlockOutcome>) => void
  readonly drop: (id: BlockId) => void
}

const CategoryContext = createContext<Registry | null>(null)

/** For a block that saves through its category: report its state on every change; drop out when it goes. */
export function useSettingsBlock(id: BlockId, { dirty, valid, save }: { dirty: boolean; valid: boolean; save: () => Promise<BlockOutcome> }): void {
  const registry = use(CategoryContext)
  const latest = useRef(save)
  useEffect(() => { latest.current = save })
  useEffect(() => { registry?.report(id, { dirty, valid }, () => latest.current()) }, [registry, id, dirty, valid])
  useEffect(() => () => { registry?.drop(id) }, [registry, id])
}

/**
 * **Is this different from what was last saved?** The block's values, compared as JSON with the copy taken at load or
 * at the last save. `markSaved` takes the values that were sent — not the ones on screen when the answer came back, so
 * a box typed into during the save stays dirty.
 */
export function useDirty<T>(current: T): { readonly dirty: boolean; readonly markSaved: (sent: T) => void } {
  const [baseline, setBaseline] = useState(() => JSON.stringify(current))
  const markSaved = useCallback((sent: T) => { setBaseline(JSON.stringify(sent)) }, [])
  return { dirty: JSON.stringify(current) !== baseline, markSaved }
}

/** The text boxes whose `Enter` means «ذخیره» — not a textarea (a new line), not a box inside a block's own form. */
const ENTER_SAVES = /^(text|number|date|time|search|tel|url|email|password)$/

export function CategoryForm({ category, order, onDirty, children }: {
  category: CategoryId
  /** The category's blocks in the pane's order — the order a save writes them. */
  order: readonly BlockId[]
  /** The page's leave guard reads this. */
  onDirty: (dirty: boolean) => void
  children: ReactNode
}) {
  const words = useWords(SETTINGS_WORDS).save
  const common = useWords(COMMON_WORDS)
  const language = useLanguage()
  const say = useToast()
  const [statuses, setStatuses] = useState<Partial<Record<BlockId, BlockStatus>>>({})
  const savers = useRef(new Map<BlockId, () => Promise<BlockOutcome>>())
  const [saving, setSaving] = useState(false)
  // Set at the press, before any render: a second press in the same frame finds it and does nothing (two runs would
  // write twice, and could ask the opening-balance question twice).
  const running = useRef(false)

  const registry = useMemo<Registry>(() => ({
    report: (id, status, save) => {
      savers.current.set(id, save)
      setStatuses((current) => (current[id]?.dirty === status.dirty && current[id]?.valid === status.valid ? current : { ...current, [id]: status }))
    },
    drop: (id) => {
      savers.current.delete(id)
      setStatuses((current) => { const rest = { ...current }; delete rest[id]; return rest })
    },
  }), [])

  const listed = order.flatMap((id) => { const status = statuses[id]; return status === undefined ? [] : [{ id, ...status }] })
  const dirty = listed.some((one) => one.dirty)
  const live = canSave(listed) && !saving
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])
  const hasSave = order.some((id) => BLOCKS[id].save === 'category')

  async function save(): Promise<void> {
    if (!live || running.current) return
    running.current = true
    setSaving(true)
    const outcome = await saveInOrder(listed.map((one) => ({ id: one.id, dirty: one.dirty, save: savers.current.get(one.id) ?? (() => Promise.resolve<BlockOutcome>({ state: 'saved' })) })))
    running.current = false
    setSaving(false)
    const key = `settings-${category}`
    const titleOf = (id: BlockId): string => BLOCKS[id].labels(language)[0] ?? ''
    if (outcome.state === 'saved') say({ key, tone: 'success', text: words.saved })
    if (outcome.state === 'failed' || outcome.state === 'refused') {
      const reason = outcome.reason === null || outcome.reason === '' ? common.somethingWrong : outcome.reason
      const said = outcome.state === 'failed' ? words.failed(titleOf(outcome.at), reason) : words.refused(titleOf(outcome.at))
      // What went through before it is said too: that part of the category is saved, and needs no second press.
      const before = outcome.saved.map(titleOf).join(language === 'fa' ? '، ' : ', ')
      say({ key, tone: 'error', text: outcome.saved.length === 0 ? said : `${said} ${words.savedBefore(before)}` })
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing) return
    const target = event.target
    // A key inside a block's own form or dialog (a setup being edited, a tag being added) is that form's, Ctrl+Enter too.
    if (target instanceof Element && target.closest('dialog, form') !== null) return
    const typed = target instanceof HTMLInputElement && ENTER_SAVES.test(target.type)
    if (!event.ctrlKey && !typed) return
    event.preventDefault()
    void save()
  }

  return (
    <CategoryContext value={registry}>
      <div className={styles.blocks} onKeyDown={onKeyDown} data-category-form={category}>
        {children}
        {hasSave && (
          <div className={styles.footer}>
            <Button variant="primary" disabled={!live} data-settings-save onClick={() => { void save() }}>
              {saving ? words.saving : words.save}
            </Button>
          </div>
        )}
      </div>
    </CategoryContext>
  )
}
