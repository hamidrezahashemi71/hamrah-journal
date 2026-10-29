import { useRef, useState } from 'react'

import { openingBalanceWarning, type OpeningBalanceWarning as Warning } from '../../../../shared/reconcile/opening-balance-cards.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { announceRulesChanged } from '../../live-guard/api.ts'
import type { BlockOutcome } from '../../settings/categorySave.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import { SETTINGS_WORDS } from '../../settings/locale/index.ts'
import settings from '../../settings/Settings.module.css'
import { useAccountFields } from '../AccountFields.tsx'
import { readOpeningBalanceCards, updateAccount, type AccountInput } from '../api.ts'
import { ACCOUNTS_WORDS } from '../locale/index.ts'
import { OpeningBalanceWarning } from '../opening-balance/OpeningBalanceWarning.tsx'

/**
 * **Settings → «حساب» → the account itself** (UX-6B, owner's ruling 2026-10-29; D-820): its name, type, broker,
 * currency, opening date and balance, its MT5 number and its three thresholds — the editor that lived on `#/accounts`
 * until now, saved by the category's «ذخیره» through the same route. Creating, archiving and deleting stay there.
 *
 * **A changed opening balance still asks first** (D-357 (1), D-361): when `#balance` cards precede the first trade, the
 * warning names them and the save waits for «Save anyway» — «Back» returns to the boxes, everything typed still there.
 * An archived account's facts are not edited here (the accounts' own route never edited one).
 */
export function AccountFactsBlock({ account, onAccountChanged }: BlockProps) {
  const words = useWords(SETTINGS_WORDS)
  if (account === null) return null
  if (account.archived_at !== null) return <p className={settings.intro}>{words.archivedFacts}</p>
  return <Facts key={account.id} account={account} onAccountChanged={onAccountChanged} />
}

function Facts({ account, onAccountChanged }: { account: Account; onAccountChanged: () => void }) {
  const words = useWords(ACCOUNTS_WORDS).form
  const errorText = useErrorText()
  const { fields, texts, parse } = useAccountFields(account, 'none')
  const { dirty, markSaved } = useDirty(texts)
  const [pending, setPending] = useState<{ warning: Warning; input: AccountInput; sent: unknown; answer: (outcome: BlockOutcome) => void } | null>(null)
  const [busy, setBusy] = useState(false)
  // The opening balance as last written here: the `account` prop catches up only when the page's list is read again,
  // and a second change before that must still be judged against what is stored (D-361).
  const storedBalance = useRef(account.initial_balance_minor)

  async function write(input: AccountInput, sent: unknown): Promise<BlockOutcome> {
    try {
      await updateAccount(account.id, input)
      storedBalance.current = input.initial_balance_minor
      announceRulesChanged() // SURVIVE-1: the risk per trade and the daily loss limit are in «سازگاری قوانین»
      markSaved(sent)
      onAccountChanged()
      return { state: 'saved' }
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      return { state: 'failed', reason: errorText(cause, words.saveError) }
    }
  }

  useSettingsBlock('account-facts', {
    dirty,
    valid: true,
    save: async () => {
      const parsed = parse()
      if (!parsed.ok) return { state: 'refused' }
      const sent = texts
      if (parsed.input.initial_balance_minor !== storedBalance.current) {
        const warning = openingBalanceWarning(await readOpeningBalanceCards(account.id), storedBalance.current, parsed.input.initial_balance_minor)
        if (warning !== null) return new Promise<BlockOutcome>((answer) => { setPending({ warning, input: parsed.input, sent, answer }) })
      }
      return write(parsed.input, sent)
    },
  })

  return (
    <section className={settings.section} aria-label={account.name} data-account-facts>
      {fields}
      {pending !== null && (
        <OpeningBalanceWarning
          warning={pending.warning}
          currency={account.currency}
          busy={busy}
          onSave={() => {
            setBusy(true)
            void write(pending.input, pending.sent).then((outcome) => {
              setBusy(false)
              setPending(null)
              pending.answer(outcome)
            })
          }}
          onBack={() => {
            setPending(null)
            pending.answer({ state: 'cancelled' })
          }}
        />
      )}
    </section>
  )
}
