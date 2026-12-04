/**
 * A #plan's rule that fired — SIG-A's condition engine (D-860) — `FARSI_COPY_REVIEW.md` §103. One calm line on the
 * plan's card and on the strip, never an alert (UI_DESIGN_SYSTEM §9 S5). Figures are Latin; the time is his clock's.
 */
const en = {
  invalidation: {
    M5_CLOSE_BEYOND: {
      LONG: (level: string, time: string): string => `Invalidated: M5 closed below ${level} · ${time}`,
      SHORT: (level: string, time: string): string => `Invalidated: M5 closed above ${level} · ${time}`,
    },
    TRADES_BEYOND: {
      LONG: (level: string, time: string): string => `Invalidated: traded below ${level} · ${time}`,
      SHORT: (level: string, time: string): string => `Invalidated: traded above ${level} · ${time}`,
    },
  },
  oneR: (price: string, time: string): string => `1R reached: ${price} · ${time}`,
  leg2: {
    LONG: (time: string): string => `Leg 2 condition: a fresh M5 buy signal · ${time}`,
    SHORT: (time: string): string => `Leg 2 condition: a fresh M5 sell signal · ${time}`,
  },
  exit: (time: string): string => `Exit time reached: ${time}`,
  /** PLAN-CANCEL-1A (D-1044), §138, APPROVED 2026-11-20: its structural cancel touched — the level it was judged against. */
  structural: (level: string, time: string): string => `Structural cancel: ${level} touched · ${time}`,
  /** Settings → «هشدارها»: this browser's, off by default. */
  sound: {
    title: 'Plan condition sound',
    // §150 row 12 (DESK-NOTIFY-1B, D-1137) — the speaker's tooltip; its name is `title`.
    on: 'On — a short tone when a plan’s rule fires. Press to turn it off.',
    off: 'Off. Press to turn it on.',
  },
}

export default en
