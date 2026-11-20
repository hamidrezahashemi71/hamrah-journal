import * as Menu from '@radix-ui/react-dropdown-menu'
import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
// The card «…»'s own list (D-595), as the toolbar's theme menu reuses it (D-1023): the app's menus read as one family.
import menu from '../../design/HeaderMenu.module.css'
import { Button, Tooltip, useToast } from '../../design/index.ts'
import { MISSED_PLAN_WORDS } from '../missed-plan/locale/index.ts'
import { markMissedAndRead, MissedButton } from '../missed-plan/MissedPlan.tsx'
import { expirePlan, withdrawPlan } from './api.ts'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'
import styles from './PlanClosure.module.css'

/**
 * **How he ends an open plan — one control** (UX-11 items 1 + 8, the owner's rulings of 2026-11-19; D-1029): «کنار گذاشتم»
 * is its one press, as the button it replaces was; its ▾ offers «منقضی شد» (its time ran out — a state of its own, so
 * «آمار» can tell it from a decision) and «از دست رفت» (unchanged: the stamp and the hypothetical outcome — only its place
 * moved). Each is reversible from the plan's own line, so none asks a confirmation (rule 6); a refusal is the server's
 * sentence in a toast (D-818).
 *
 * **In the body's offer row**, where «از دست رفت» stood, not in the header: the header's «…» presses an overflowed
 * action's hidden button (`cardOverflow.tsx`), which cannot open a menu. Not a shelf piece — one caller (the theme menu's
 * reason, D-1023). A plan holding a MetaTrader ticket is closed by the broker's own state (D-359): it keeps «از دست رفت»
 * alone, as before.
 */
export function ClosureControl({ card, onChanged }: { card: Pick<Card, 'id' | 'mt5_ticket'>; onChanged: () => void }) {
  const words = useWords(PLAN_CLOSURE_WORDS)
  const missed = useWords(MISSED_PLAN_WORDS)
  const say = useToast()
  const [busy, setBusy] = useState(false)

  if (card.mt5_ticket !== null) return <MissedButton cardId={card.id} onChanged={onChanged} />

  const press = async (write: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await write()
      onChanged()
    } catch (cause) {
      say({ key: `plan-closure-${card.id}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className={styles.control} data-plan-closure-control>
      <Button size="sm" variant="ghost" disabled={busy} data-plan-withdraw onClick={() => { void press(() => withdrawPlan(card.id)) }}>{words.withdraw}</Button>
      <Menu.Root modal={false}>
        <Tooltip text={words.more}>
          <Menu.Trigger asChild>
            <Button size="sm" variant="ghost" disabled={busy} aria-label={words.more} data-plan-closure-more>
              <span aria-hidden="true">▾</span>
            </Button>
          </Menu.Trigger>
        </Tooltip>
        <Menu.Portal>
          {/* React bubbles a portal's clicks up the component tree: `data-own-click` keeps a press here from also reading the
              card it sits in (`cardClick.ts`) — as the card «…»'s own menu has it. Without it «منقضی شد» and «از دست رفت»
              opened the read screen over the plan (the gate of 2026-11-20, green3 and withdraw-plan). */}
          <Menu.Content className={menu.content} align="start" sideOffset={4} collisionPadding={8} data-plan-closure-menu data-own-click>
            <Menu.Item className={menu.item} data-plan-expire onSelect={() => { void press(() => expirePlan(card.id)) }}>{words.expire}</Menu.Item>
            <Menu.Item className={menu.item} data-missed-mark onSelect={() => { void press(() => markMissedAndRead(card.id)) }}>{missed.mark}</Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </span>
  )
}
