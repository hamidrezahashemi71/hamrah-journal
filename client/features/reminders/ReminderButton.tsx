import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { BellIcon } from './BellIcon.tsx'
import { REMINDER_WORDS } from './locale/index.ts'
import { ReminderDialog } from './ReminderDialog.tsx'

/**
 * **«یادآور» on a card that offers it** (FIELD-1C) — which kinds is the registry's (`offersReminder`), so the list that
 * places this names none. A bell, named and titled in words, in the header's one corner of actions (D-362).
 */
export function ReminderButton({ card }: { card: Card }) {
  const words = useWords(REMINDER_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="ghost" aria-label={words.button} title={words.buttonHint} data-card-reminder onClick={() => { setOpen(true) }}>
        <BellIcon />
      </Button>
      {open && <ReminderDialog card={card} onClose={() => { setOpen(false) }} />}
    </>
  )
}
