/**
 * Under the prep card «پرپ خودکار 09:30» (PREP-1, D-940 … D-942) — `FARSI_COPY_REVIEW.md` §115. Figures stay Latin (P1).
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
  done: 'Prep done: yes',
  notDone: (missing: string): string => `Prep done: not yet — ${missing}`,
  missing: { CONFIRM: '«Confirm prep» not pressed', CONTEXT: 'no structure called', PLANS: 'no #plan written' },
  saved: 'Prep confirmed.',
  failed: 'Not saved — try again.',
  /** A prep level's plan text (R1): the level, then the play's rules — the stop and target are set after the trigger. */
  plan: {
    level: (name: string, price: string, touches: string): string => `${name} ${price} ×${touches} — automatic prep 09:30`,
    PLAY_1: {
      entry: 'Entry: limit at the edge of the Key candle — after the trigger',
      stop: (atr1: string): string => `Stop: the candle before the Signal ∓ 1.0×ATR1 (ATR1 ${atr1})`,
      target: 'Target: 2R from E1',
    },
    PLAY_2: {
      entry: 'Entry: second touch + a reversal candle — after the trigger',
      stop: (atr5: string): string => `Stop: beyond the edge + 1.0×ATR5 (ATR5 ${atr5})`,
      target: 'Target: the opposite edge (PLAY-2)',
    },
    structural: (price: string): string => `Structural target: MM ${price}`,
  },
}

export default en
