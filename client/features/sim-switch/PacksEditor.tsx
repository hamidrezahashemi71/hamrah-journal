import { useEffect, useState } from 'react'

import type { SimPacks } from '../../../shared/sim/packs.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { readSimDays, readSimPacks, saveSimPacks } from './api.ts'
import { MonthGrid } from './MonthGrid.tsx'
import { addPackDay, packName, packsText, removePackDay } from './packsList.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import picker from './DayPicker.module.css'
import styles from './SimShell.module.css'

/**
 * **His packs, as lists** (SIM-3d, owner's ruling 2026-10-27, D-760 — replacing SIM-3b's JSON field: no terminal, no
 * JSON for him). Each pack: its days, each with ×, and «+ روز», which opens the bar file's own month — only a day the
 * file holds can be added. Every press is saved at once; a save the server refuses says why, and the list on screen
 * stays as he made it (UX rule 4). `packs.json` is the storage alone. No pack is created, renamed or removed here (D-755).
 */
export function PacksEditor() {
  const words = useWords(SIM_SWITCH_WORDS)
  const [packs, setPacks] = useState<SimPacks | null>(null)
  const [days, setDays] = useState<readonly string[] | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    readSimPacks().then((read) => { if (live) { setPacks(read.packs); setSaid(read.error) } }, () => undefined)
    readSimDays().then((read) => { if (live) setDays(read.days) }, () => undefined)
    return () => { live = false }
  }, [])

  const save = (next: SimPacks): void => {
    setPacks(next)
    setSaid(null) // the line speaks of this save, never of the one before it
    setBusy(true)
    saveSimPacks(packsText(next))
      .then((read) => { setSaid(read.error ?? words.form.packsSaved) }, (cause: unknown) => { setSaid(cause instanceof Error ? cause.message : String(cause)) })
      .finally(() => { setBusy(false) })
  }

  return (
    <div className={styles.row} data-sim-packs>
      <span className={picker.label}>{words.form.packs}</span>
      <span className={styles.note}>{words.form.packsHint}</span>
      {packs?.packs.map((pack) => (
        <div key={pack.id} className={picker.pack} data-sim-pack-edit={pack.id}>
          <span className={picker.packName} dir="auto">{packName(pack, words.day.packNames)}</span>
          {pack.days.map((day) => (
            <span key={day} className={picker.chip} title={jalaliDayLabel(day)} data-sim-pack-edit-day={day}>
              <bdi dir="ltr">{day}</bdi>
              <button type="button" className={picker.remove} aria-label={words.form.packsRemove(day)} disabled={busy}
                data-sim-pack-remove={day} onClick={() => { save(removePackDay(packs, pack.id, day)) }}>
                ×
              </button>
            </span>
          ))}
          <Button size="sm" variant="ghost" aria-expanded={adding === pack.id} disabled={days === null} data-sim-pack-add={pack.id}
            onClick={() => { setAdding(adding === pack.id ? null : pack.id) }}>
            {words.form.packsAdd}
          </Button>
          {adding === pack.id && days !== null ? (
            <MonthGrid days={days} start={pack.days.at(-1) ?? null} pressed={(day) => pack.days.includes(day)} disabled={busy}
              onPick={(day) => { save(addPackDay(packs, pack.id, day)) }} />
          ) : null}
        </div>
      ))}
      {said === null ? null : <span className={styles.note} role="status" dir="auto">{said}</span>}
    </div>
  )
}
