import { useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { NoInstrumentLine, NoInstrumentScope } from '../../terminal/index.ts'
import { useSettingsBlock, type BlockProps } from '../CategoryForm.tsx'
import settings from '../Settings.module.css'
import { readFrames, saveFrame } from './api.ts'
import { SYMBOL_RISK_WORDS } from './locale/index.ts'
import { framesToSend, rowChanged, textsOf, type FrameTexts, type SymbolRow } from './symbolRiskRows.ts'
import { SymbolRiskRows } from './SymbolRiskRows.tsx'

/**
 * **Settings → «حساب» → «ریسک هر نماد»** (RISK-FRAME-1, D-1207; the plan's §2.7): one row per instrument of the picked
 * account — his risk per trade and his daily loss cap for the symbol, each empty for "none from this symbol". Saved by the
 * category's one «ذخیره»: each changed row through its own `PUT …/risk-frame`, in the order shown, stopping at the first that
 * fails; the block reads the rows again after a save whatever its outcome, so a row written before a failure shows as
 * written, and every box keeps what he typed. No instrument: the one root-cause line (`NoInstrumentLine`), no new words.
 */
export function SymbolRiskBlock({ account }: BlockProps) {
  return account === null ? null : <SymbolRisk key={account.id} account={account} />
}

function SymbolRisk({ account }: { readonly account: Account }) {
  const words = useWords(SYMBOL_RISK_WORDS)
  const instruments = useResource((signal) => readFrames(account.id, signal), [account.id])
  if (instruments.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return instruments.data === null ? null : <Loaded account={account} instruments={instruments.data} reread={instruments.reload} />
}

function Loaded({ account, instruments, reread }: { readonly account: Account; readonly instruments: readonly Instrument[]; readonly reread: () => void }) {
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const [typed, setTyped] = useState<Readonly<Record<string, FrameTexts>>>(() => Object.fromEntries(instruments.map((row) => [row.symbol, textsOf(row)])))
  const rows: SymbolRow[] = instruments.map((row) => ({ symbol: row.symbol, stored: row, texts: typed[row.symbol] ?? textsOf(row) }))
  const accountBp = account.risk_pct_max_bp
  const sending = framesToSend(rows, accountBp)

  useSettingsBlock('symbol-risk', {
    dirty: rows.some((row) => rowChanged(row.texts, row.stored)),
    valid: sending !== null,
    save: async () => {
      if (sending === null) return { state: 'refused' }
      try {
        for (const { symbol, frame } of sending) await saveFrame(account.id, symbol, frame)
        return { state: 'saved' }
      } catch (cause: unknown) {
        // Nothing typed is cleared; what was written before the failure is read back below.
        return { state: 'failed', reason: errorText(cause, common.somethingWrong) }
      } finally {
        // Read again whatever the outcome: a row written before a failure shows as written (each write announced itself).
        reread()
      }
    },
  })

  return (
    <SymbolRiskRows rows={rows} accountBp={accountBp} onType={(symbol, texts) => { setTyped((now) => ({ ...now, [symbol]: texts })) }}>
      <NoInstrumentScope accountId={account.id} instruments={instruments}>
        <NoInstrumentLine place="settings" />
      </NoInstrumentScope>
    </SymbolRiskRows>
  )
}
