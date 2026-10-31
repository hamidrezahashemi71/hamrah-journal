import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import { durationText } from '../../cards/kinds/trade/stops/stopLines.ts'
import type en from './locale/en.ts'
import type { CheckSay } from './rows.ts'

/**
 * **What a checklist row says** (TERM-1 item 3): `rows.ts`' decision in his words. Pure. A ticket is said by its
 * number alone, as the cards say it; money in the account's currency; an age as the alerts say one.
 */
type CheckWords = Words<typeof en>

const number = (ticket: string): string => ticket.replace(/^[A-Z]+:/, '')

export function checkText(say: CheckSay, words: CheckWords, currency: string, provingMinor: number): ReactNode {
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const ago = (seconds: number): string => durationText(seconds, words.units)
  switch (say.row) {
    case 'account': {
      if (say.is === 'unread') return words.account.unread
      if (say.is === 'unbound') return words.account.unbound(String(say.login))
      if (say.is === 'other') return words.account.other(String(say.login), say.bound, say.asked)
      if (say.is === 'currency') return words.account.currency(say.terminal, say.journal)
      return words.account.ok(String(say.login), say.server, say.currency, say.name)
    }
    case 'algo':
      return words.algo[say.is]
    case 'recorder':
      return say.is === 'answering' ? words.recorder.answering(ago(say.seconds)) : say.is === 'silent' ? words.recorder.silent(ago(say.seconds)) : words.recorder[say.is]
    case 'executor':
      return say.is === 'ok' ? words.executor.ok(say.version, say.mode) : say.is === 'stale' ? words.executor.stale(ago(say.seconds)) : words.executor[say.is]
    case 'positions':
      return words.positions(String(say.positions), String(say.orders))
    case 'instrument':
      return instrumentText(say, words, money, provingMinor)
  }
}

function instrumentText(say: Extract<CheckSay, { row: 'instrument' }>, words: CheckWords, money: (minor: number) => string, provingMinor: number): ReactNode {
  const said = words.instrument
  if (say.is === 'confirmed') {
    const proof = said.provenance(String(say.login), number(say.ticket))
    return say.fromWork ? sentence(said.confirmed(say.symbol), ' — ', said.fromWork, ' · ', proof) : sentence(said.confirmed(say.symbol), ' — ', proof)
  }
  if (say.is === 'by-terminal') return said.byTerminal(say.symbol)
  if (say.is === 'question') {
    const { question } = say
    return sentence(said.mismatch(question.symbol), ' ', said.unproved(number(question.ticket), question.predicted_minor.map(money).join(said.or), money(question.paid_minor)))
  }
  const waiting = say.symbol === null ? said.waitingNone : said.waiting(say.symbol)
  const refusal = say.refused
  const refused = refusal === null ? [] : [' ', refusal.source === 'work' ? said.refusedFromWork[refusal.reason] : said.refused[refusal.reason](String(refusal.from_login))]
  return sentence(waiting, ' — ', said.firstTrade(money(provingMinor)), ...refused)
}
