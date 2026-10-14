/**
 * The plan's order strip (WRAP-1 item 4b) — `FARSI_COPY_REVIEW.md` §60, APPROVED 2026-10-14 («سفارش برای متاتریدر»). The order types, `SL`, `TP` and every figure
 * are MetaTrader's and stay Latin in both languages (`orderStrip.ts`).
 */
const en = {
  legend: 'Order for MetaTrader',
  copyPiece: (value: string): string => `Copy ${value}`,
  copyAll: 'Copy all',
  copied: 'Copied',
  failed: 'Not copied — the text is selected: press Ctrl+C.',
}

export default en
