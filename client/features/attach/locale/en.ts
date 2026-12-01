import type { ReactNode } from 'react'

import type { AttachRefusal } from '../../../../shared/attach/rules.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'

/** One card drawn under an older one (LIVE-1 AMENDMENT A) — `FARSI_COPY_REVIEW.md` §110, APPROVED 2026-11-03. */
const words = {
  /**
   * The «…» menu's section: the older cards this one may go under, ticked where it is — folded until pressed. «older», not
   * «above», since the day can be drawn newest first (UX-10A item 2, §129).
   */
  menuTitle: 'Under an older card',
  menuNone: 'No older card to go under',
  /** `HH:MM #kind — its first words`. */
  /** UX-11 item 4 (D-1041): a row of the list — its time, its kind and its reference (`11:55 · Plan · P-NKA0D`). */
  option: (time: string, kind: string, ref: string | null): ReactNode =>
    ref === null ? sentence(ltr(time), ' · ', kind) : sentence(ltr(time), ' · ', kind, ' · ', ltr(ref)),
  /** A card made under this one, from its own menu (UX-12 item 7, D-1115; §154, PROPOSED) — the kind's noun from the registry's words. */
  under: (kind: string): string => `${kind} under this card`,
  /** The right-click menu's name. */
  underMenu: 'Make a card under this one',
  detach: 'Detach from its parent card',
  attached: 'Drawn under the older card',
  detached: (seconds: number): ReactNode => `Detached · ${String(seconds)} s`,
  undo: 'Undo',
  dismiss: 'Close',
  saveError: 'Not saved',
  refused: {
    SELF: 'A card is never drawn under itself.',
    PLACED_BY_LINK: 'A live card stays under its own trade.',
    DELETED: 'That card is in the bin.',
    OTHER_ACCOUNT: 'Only under a card of the same account.',
    OTHER_DAY: 'Only under a card of the same day.',
    NOT_ABOVE: 'Only onto a card older than it.',
    CYCLE: 'That card is itself under this one.',
    LINK_ELSEWHERE: 'This trade already answers another plan.',
    LINK_NOT_HIS: 'That link is set by the sync, not by a drag.',
  } satisfies Record<AttachRefusal, string>,
}

export default words
