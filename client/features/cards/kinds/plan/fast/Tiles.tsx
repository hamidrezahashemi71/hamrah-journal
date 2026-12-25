import { useId } from 'react'

import styles from './FastPlan.module.css'

/** One tile: what it stands for, and its words — a symbol or a play in Latin letters says so with `dir`. */
export interface Tile {
  readonly value: string
  readonly label: string
  readonly dir?: 'ltr'
  /** A figure beside the words, Latin — the time a quick expiry writes. */
  readonly note?: string
}

/**
 * **One choice as tiles** (FAST-PLAN-1, D-1213; his brief: "an attractive custom radio group") — a radio group whose choice is a
 * press, so a press can also be the step to the next slide. The tile chosen wears its filled ring and the raised ground,
 * never colour alone (law 1); one tile of a group is in the Tab order, and the slides' ↑ / ↓ walk them all (`FastPlan`).
 *
 * `asks` marks the group the slide opens on: its tile takes the focus.
 */
export function Tiles({ name, label, tiles, value, asks = false, error, onChoose }: {
  readonly name: string
  readonly label: string
  readonly tiles: readonly Tile[]
  readonly value: string | null
  readonly asks?: boolean
  readonly error?: string | undefined
  readonly onChoose: (value: string) => void
}) {
  const id = useId()
  const home = tiles.some((tile) => tile.value === value) ? value : (tiles[0]?.value ?? null)
  return (
    <div className={styles.group}>
      <span className={styles.label} id={id}>{label}</span>
      <div className={styles.tiles} role="radiogroup" aria-labelledby={id} data-tiles={name} data-value={value ?? ''} data-asks={asks ? '' : undefined}>
        {tiles.map((tile) => (
          <button
            key={tile.value} type="button" role="radio" className={styles.tile} aria-checked={tile.value === value}
            tabIndex={tile.value === home ? 0 : -1} data-tile={tile.value} onClick={() => { onChoose(tile.value) }}
          >
            <span className={styles.ring} aria-hidden="true" />
            <bdi dir={tile.dir ?? 'auto'}>{tile.label}</bdi>
            {tile.note !== undefined && <span className={styles.note}><bdi dir="ltr">{tile.note}</bdi></span>}
          </button>
        ))}
      </div>
      {error !== undefined && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
