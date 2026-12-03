import type { IndicatorItem } from '../../../../shared/chart-indicator/status.ts'

/** The locale's names for the items it knows, by the indicator's own keys (§157 rows 24–27) — never the list of items. */
export type ItemTable = Readonly<Record<string, string>>

/** An item's name and its choices' names: the locale's where it has them, else the indicator's own words. */
export interface ItemWords {
  readonly label: string
  readonly choice: (value: string) => string
}

/**
 * **What a declared item is called** (CHART-1, the plan's §2.2; D-1134) — the indicator declares its switches with an
 * English label; the journal's words name the ones it knows (`item.<key>`, a choice `item.<key>_<value>`) and leave any
 * other as the indicator says it — so a later indicator's new switch is shown, in its own words, with no change here.
 */
export function itemWordsOf(table: ItemTable, item: Pick<IndicatorItem, 'key' | 'label'>): ItemWords {
  return {
    label: table[item.key] ?? item.label,
    choice: (value) => table[`${item.key}_${value}`] ?? value,
  }
}
