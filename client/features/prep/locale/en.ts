import { APPROX_LABELS } from '../../../../shared/plan-lines/approx.ts'

/**
 * Under the prep card «پرپ خودکار 09:30» (PREP-1, D-940 … D-942) — `FARSI_COPY_REVIEW.md` §115; its plan text since
 * UX-8 (§121). Figures stay Latin (P1).
 */
const en = {
  /** SIG-A's 09:30 row of record, beside the indicator's reading in the card. */
  record: (label: string, ratio: string, move: string): string => `SIG-A: ${label} · ${ratio} · ${move} ATR`,
  noRecord: 'SIG-A: no reading of this day yet',
  labels: { UP: 'trend up', DOWN: 'trend down', RANGE: 'range', UNKNOWN: 'unknown' },
  /** The spec's sentence, his words: the same formula on the same bars cannot differ. */
  differ: 'The indicator’s figures differ — one of them is wrong',
  differBy: (delta: string): string => `(ratio ${delta} apart)`,
  /** Whose trend the four buttons follow (R2). */
  side: (trend: string, from: string): string => `Plans follow: ${trend} (${from})`,
  from: { CALL: 'your call', PROPOSAL: 'SIG-A', INDICATOR: 'the indicator' },
  confirm: 'Confirm prep',
  confirming: 'Saving…',
  confirmed: (time: string): string => `Prep confirmed at ${time}`,
  saved: 'Prep confirmed.',
  failed: 'Not saved — try again.',
  /** A prep level's plan text (R1): the level, then the play's rules — the stop and target are set after the trigger. */
  plan: {
    level: (name: string, price: string, touches: string): string => `${name} ${price} ×${touches} — automatic prep 09:30`,
    /**
     * UX-8 A1 (D-977, §121): the approximate figures in the TEXT, in the shape of his hand-written cards of 2026-11-09 —
     * the boxes stay empty until the trigger. The entry and stop labels are `APPROX_LABELS`', which the chart reads back.
     */
    entry: (price: string, how: string): string => `${APPROX_LABELS.entry.en} ${price} — ${how}`,
    how: { PLAY_1: 'limit at the edge of the Key candle, after the trigger', PLAY_2: 'second touch + a reversal candle, after the trigger' },
    stopTrend: (price: string, sign: string, atr5: string, atr1: string): string =>
      `${APPROX_LABELS.stop.en} ${price} (edge ${sign} 1.0×ATR5 ${atr5}) — final: the candle before the Signal ${sign} 1.0×ATR1 (${atr1})`,
    stopRange: (price: string, sign: string, atr5: string): string => `${APPROX_LABELS.stop.en} ${price} (edge ${sign} 1.0×ATR5 ${atr5})`,
    target: (sign: string, price: string): string => `Target ≈ entry ${sign} 2R → ${price}`,
    structuralMM: (price: string): string => `Structural target: ${price} (MM)`,
    structuralEdge: (price: string, kind: string): string => `Structural target: ${price} (opposite edge ${kind})`,
    /** UX-8 A4: a trend day's level behind the 09:30 close — the owner's words. */
    behind: { LONG: 'If price comes back here the up structure is void — PLAY-2', SHORT: 'If price comes back here the down structure is void — PLAY-2' },
  },
}

export default en
