import * as Collapsible from '@radix-ui/react-collapsible'
import { useDirection } from '@radix-ui/react-direction'
import { Children, useRef, type CSSProperties, type DragEvent, type ReactNode } from 'react'

import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import { CardOverflowContext, useActionFit } from './cardOverflow.tsx'
import styles from './CardShell.module.css'

/**
 * The row every card is drawn in. Three columns: the time, the entry, and the balance rail.
 *
 * **It never branches on the kind.** It is handed a `KindChip` and renders what it declares — the
 * kind's name and its accent token. That is why a fifth card kind needs no change here, and why
 * `switch (kind)` is a lint error outside the registry (ARCHITECTURE.md §3).
 *
 * The `balance` slot is the signature of the design: it is passed only for cards that actually
 * moved the balance, so the rail reprints the number exactly where it changed and stays empty
 * everywhere else — the way a bank statement's balance column reads. It makes the
 * derived-never-stored model (D-003) visible on the page.
 */
/**
 * What the shell reads of a kind (D-541; UX-11 item 5, D-1040): its id — an attribute for the specs, never a branch —
 * its name, already in the language in force (the registry's `kindChipOf`), and its accent. Never the hashtag: that is
 * the exports' token. The day's review, which is no card kind, hands its own.
 */
export interface KindChip {
  readonly id: string
  readonly name: string
  readonly accent: CardKindDefinition['accent']
}

interface CardShellProps {
  kind: KindChip
  /** The clock time as the user wrote it, e.g. '23:30'. */
  time: string
  /** The full instant behind it, so `<time>` is machine-readable and not just a string. */
  dateTime?: string
  /**
   * The instant's date, shown under the time — passed only when it differs from the day this row
   * is filed under.
   *
   * Almost always absent, which is the point: a row whose date disagrees with its tab is either
   * the New York close (correct, and worth being able to see) or a mistake (which was invisible
   * and therefore permanent until it could be seen). Ordering is by instant, so a date nothing
   * displays is a row sorted by a value the reader cannot check.
   */
  dateNote?: ReactNode
  /**
   * A second clock under the time — the broker's own stamp on a card a deal filled (day 23A). Built by the
   * kind and placed here, like `dateNote`; the shell neither reads nor formats it.
   */
  stamp?: ReactNode
  meta?: ReactNode
  amount?: ReactNode
  balance?: ReactNode
  actions?: ReactNode
  /**
   * The card's screenshots, under its text.
   *
   * Threaded like `actions` and `dateNote`: built by the list, placed by the kind (D-040). The
   * shell does not know whether this kind has images — `hasImages` on the definition is what
   * decides, and the list reads it (D-051).
   */
  media?: ReactNode
  /**
   * **Folding** (14c, D-208). Absent, the row is drawn exactly as before; present, a chevron in the header folds
   * the text and screenshots away and leaves the header and `summary` — the line that still says what the card is.
   */
  fold?: CardFold | undefined
  /**
   * **His marks on a card** (FIELD-1D, D-595): its ★, its tags' chips and the «…» menu that sets them. Built by the list,
   * placed by the kind — `actions`' threading (D-040) — and drawn the same on a folded card, since the header stays.
   */
  marks?: CardMarks | undefined
  /**
   * **A card that no longer acts** (UX-8 A6, D-980) — an explicit variant, decided by the kind (a #plan he let go of or
   * marked missed), never by the shell: its words and its hashtag step down one ink, by tokens only. Absent is `active`.
   */
  tone?: 'active' | 'inactive' | undefined
  /**
   * **The row's ground** (UX-11 items 16 and 17, D-1065) — an explicit variant, decided by the kind's View, never by the
   * shell: `plain` (absent) as every card; `breathing` — between the page and the hover ground over 3.5 s, held at the
   * hover ground under reduced motion; `profit` / `loss` — the theme's own, mixed at 10 % (`--ground-profit` /
   * `--ground-loss`). Never the only channel: the View says the same in words (law 1). `data-ground` names it.
   */
  ground?: CardGround | undefined
  children: ReactNode
}

export type CardGround = 'plain' | 'breathing' | 'profit' | 'loss'

/** What a card's header carries of his own marks: the star before the hashtag, the chips after the meta, the menu before the chevron. */
export interface CardMarks {
  star: ReactNode
  chips: ReactNode
  menu: ReactNode
  /**
   * **The kind chip as the card's drag handle** (LIVE-1 AMENDMENT A) — present on a card he may draw under an older one.
   * The chip is the one part of a header that is always there and never squeezed (D-762), and nothing else on the card
   * becomes draggable, so his text stays selectable (D-136). The keyboard's way is the «…» menu.
   */
  drag?: ChipDrag | undefined
}

export interface ChipDrag {
  onDragStart: (event: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
}

/**
 * Whether a row is folded, and what stays when it is. **Built by the list, placed by the kind** — `actions`'
 * threading (D-040) — and the shell still never asks which kind it has.
 *
 * `shown` is an explicit variant (rule 12; UX-11 item 15, D-1064): `open` — everything; `folded` — the header and its
 * `summary`; `compact` — «فشرده», ONE row: the time, the kind and the kind's own one figure (`amount`), with the row's
 * controls — no meta, no tags, no ★, no summary, no second clock or date, no balance rail.
 */
export interface CardFold {
  shown: 'open' | 'folded' | 'compact'
  onOpenChange: (open: boolean) => void
  /** Shown only while folded, under the header: the kind's own first line (`CardKindUi.Summary`). */
  summary: ReactNode
  /** The chevron's accessible name, which says what a press will do. */
  label: string
}

export function CardShell({ kind, time, dateTime, dateNote, stamp, meta, amount, balance, actions, media, fold, marks, tone = 'active', ground = 'plain', children }: CardShellProps) {
  // A row with nothing under its header has nothing to fold, so it offers no chevron (absence over a no-op).
  const folding = fold !== undefined && (Children.toArray(children).length > 0 || media !== undefined) ? fold : null
  // «فشرده» is the row's whole look, whether or not it has anything to fold (D-1064).
  const compact = fold?.shown === 'compact'
  const header = useRef<HTMLDivElement>(null)
  const chip = useRef<HTMLSpanElement>(null)
  const slot = useRef<HTMLSpanElement>(null)
  // Only a card with a «…» menu can send an action there; without one, every action stays inline.
  const overflow = useActionFit({ header, chip, slot }, actions !== undefined && marks?.menu !== undefined)
  const body = (
    <>
      {children}
      {media}
    </>
  )

  const entry = (
    <div className={styles.entry}>
      {/*
        **One fixed corner for the actions** (UX-1 item 1, D-362): the header is `[hashtag · meta] [amount] [actions ·
        chevron]`, the last group pinned to the row's inline-end edge — on a rail row the header runs across the rail
        (CSS), so that edge is the same on every card. The lead truncates rather than pushing; the chevron's place is
        kept even on a row with nothing to fold, so Delete never moves by its width.

        **The actions take no width** (WRAP-3-LIVE item 3, D-762): their slot is absolute, anchored at the menu's edge,
        and reaches toward the chip only as far as the chip — what does not fit is in «…» (`cardOverflow.tsx`). So the
        kind chip and the time are never squeezed, at rest or on hover.
      */}
      <div className={styles.header} ref={header} data-card-header>{/* the specs measure «فشرده»'s one row by it (D-1064) */}
        <span className={styles.lead}>
          {/*
            The kind's name, no «#» (UX-11 item 5, D-1040, superseding "a hashtag, never translated"): Latin in English,
            his Farsi word in Farsi — so `<bdi dir="auto">`, which takes the direction of the name itself.
          */}
          {!compact && marks?.star}
          <span
            className={styles.hashtag}
            ref={chip}
            data-card-chip={kind.id}
            {...(marks?.drag === undefined ? {} : { draggable: true, onDragStart: marks.drag.onDragStart, onDragEnd: marks.drag.onDragEnd, 'data-card-drag': '' })}
          >
            <bdi dir="auto">{kind.name}</bdi>
          </span>
          {!compact && meta !== undefined && <span className={styles.meta}>{meta}</span>}
          {!compact && marks?.chips}
        </span>
        {amount !== undefined && <span className={styles.amount}>{amount}</span>}
        <span className={styles.trailing}>
          {actions !== undefined && <span className={styles.actions} ref={slot} data-card-actions>{actions}</span>}
          {/* After the actions, before the chevron: on every card, so Edit and Delete move by its width alike (D-362). */}
          <CardOverflowContext value={overflow}>{marks?.menu}</CardOverflowContext>
          {/*
            A real <button> (Radix renders one), which is what keeps a press on it from opening the card:
            `OWN_CLICK_SELECTOR` ignores every button (D-208). The header around it still opens the card.
          */}
          {folding !== null ? (
            <Collapsible.Trigger className={styles.fold} aria-label={folding.label} title={folding.label}>
              <Chevron open={folding.shown === 'open'} />
            </Collapsible.Trigger>
          ) : (
            <span className={styles.foldPlace} aria-hidden="true" />
          )}
        </span>
      </div>
      {folding !== null ? (
        <>
          {folding.shown === 'folded' && folding.summary}
          {/* Unmounted while folded, so a folded card fetches no screenshots; Radix still animates it (D-210). */}
          <Collapsible.Content className={styles.panel}>{body}</Collapsible.Content>
        </>
      ) : (
        body
      )}
    </div>
  )

  return (
    <article
      // A row with no balance gives the rail's width back to its text (11d, the owner's ruling). Beside
      // TradingView the window is narrow, and an empty ruled column cost most of a note's line length.
      // Decided by the slot, never the kind: whichever card is handed a balance keeps the rail.
      className={`${styles.row} ${balance === undefined || compact ? styles.noRail : ''} ${tone === 'inactive' ? styles.inactive : ''}`}
      data-tone={tone === 'inactive' ? 'inactive' : undefined}
      data-density={compact ? 'compact' : undefined}
      data-ground={ground === 'plain' ? undefined : ground}
      // The registry names a token; this resolves it. A guard test proves every kind's accent
      // is really defined in tokens.css, so a new kind cannot ship with an undefined colour. An inactive card's is faint.
      style={{ '--kind-accent': tone === 'inactive' ? 'var(--text-faint)' : `var(--${kind.accent})` } as CSSProperties}
    >
      <div className={styles.when}>
        <time className={`${styles.time} tabular`} dateTime={dateTime}>
          {time}
        </time>
        {!compact && dateNote !== undefined && (
          <span className={`${styles.dateNote} tabular`} dir="ltr">
            {dateNote}
          </span>
        )}
        {!compact && stamp}
      </div>

      {folding !== null ? (
        <Collapsible.Root open={folding.shown === 'open'} onOpenChange={folding.onOpenChange} asChild>
          {entry}
        </Collapsible.Root>
      ) : (
        entry
      )}

      {balance !== undefined && !compact && <div className={`${styles.rail} tabular`}>{balance}</div>}
    </article>
  )
}

/**
 * Down while open; while folded, pointing the way the line runs — so from Radix's `useDirection()`, the one value
 * `<html dir>` comes from, exactly as `Arrow` does (D-145). A glyph rather than a rotation, so no stylesheet has to
 * know which side is which. Hidden from assistive tech: the button's name and `aria-expanded` already say it.
 */
function Chevron({ open }: { open: boolean }) {
  const rtl = useDirection() === 'rtl'
  return <span aria-hidden="true">{open ? '▾' : rtl ? '◂' : '▸'}</span>
}
