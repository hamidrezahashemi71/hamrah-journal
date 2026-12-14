import * as Collapsible from '@radix-ui/react-collapsible'
import { useDirection } from '@radix-ui/react-direction'
import { Children, useRef, type CSSProperties } from 'react'

import { CardOverflowContext, useActionFit } from './cardOverflow.tsx'
import styles from './CardShell.module.css'
import type { CardShellProps } from './cardShellTypes.ts'
import { useGlanceFit } from './useGlanceFit.ts'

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
export function CardShell({ kind, sign, time, dateTime, dateNote, stamp, meta, amount, glance, balance, actions, media, fold, marks, tone = 'active', ground = 'plain', children }: CardShellProps) {
  // A row with nothing under its header has nothing to fold, so it offers no chevron (absence over a no-op).
  const folding = fold !== undefined && (Children.toArray(children).length > 0 || media !== undefined) ? fold : null
  // «فشرده» is the row's whole look, whether or not it has anything to fold (D-1064).
  const compact = fold?.shown === 'compact'
  const header = useRef<HTMLDivElement>(null)
  const chip = useRef<HTMLSpanElement>(null)
  const slot = useRef<HTMLSpanElement>(null)
  const lead = useRef<HTMLSpanElement>(null)
  const glanceBox = useRef<HTMLDivElement>(null)
  // Only a card with a «…» menu can send an action there; without one, every action stays inline.
  const overflow = useActionFit({ header, chip, slot }, actions !== undefined && marks?.menu !== undefined)
  const glancing = glance !== undefined && folding?.shown === 'folded'
  const place = useGlanceFit({ header, lead, glance: glanceBox }, glancing)
  const figures = glancing ? <div className={styles.glance} data-card-glance={place} ref={glanceBox}>{glance}</div> : null
  const body = (
    <>
      {children}
      {media}
    </>
  )

  const entry = (
    <div className={styles.entry}>
      {/*
        **One fixed corner for the actions** (UX-1 item 1, D-362): the header is `[hashtag · meta] [glance] [amount] [actions ·
        chevron]`, the last group pinned to the row's inline-end edge — on a rail row the header runs across the rail
        (CSS), so that edge is the same on every card. The lead truncates rather than pushing; the chevron's place is
        kept even on a row with nothing to fold, so Delete never moves by its width.

        **The actions take no width** (WRAP-3-LIVE item 3, D-762): their slot is absolute, anchored at the menu's edge,
        and reaches toward the chip only as far as the chip — what does not fit is in «…» (`cardOverflow.tsx`). So the
        kind chip and the time are never squeezed, at rest or on hover.
      */}
      <div className={styles.header} ref={header} data-card-header data-glance={glancing ? place : undefined}>{/* the specs measure «فشرده»'s one row by it (D-1064) */}
        <span className={styles.lead} ref={lead}>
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
            <bdi dir="auto">{kind.name}</bdi>{sign}{compact && fold.mark /* in the chip, which the actions never cover (D-762) */}
          </span>
          {!compact && meta !== undefined && <span className={styles.meta}>{meta}</span>}
          {!compact && marks?.chips}
        </span>
        {place === 'row' && figures}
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
          {folding.shown === 'folded' && <>{folding.summary}{place === 'under' && figures}{folding.lines}</>}
          {/* Unmounted while folded, so a folded card fetches no screenshots; Radix still animates it (D-210). */}
          <Collapsible.Content className={styles.panel}>{body}</Collapsible.Content>
        </>
      ) : (
        body
      )}
    </div>
  )

  const clock = <time className={`${styles.time} tabular`} dateTime={dateTime}>{time}</time>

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
        {marks?.moved === undefined ? clock : <span className={styles.clock}>{clock}{marks.moved}</span>}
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
