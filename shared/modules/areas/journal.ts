import type { ModuleManifest } from '../manifest.ts'

/**
 * **Journal** (core, §2): cards and the kind registry, accounts, tags, the day view, the read screen, card history,
 * attach, the note editor — and what a card is judged by: plays, plan closures and holds, the day's structure (the
 * 09:30 proposal's table is here because `day-context` writes it; it moves with `prep`'s conversion), the day's end,
 * mood and review, a trade's context answers and its entry trigger.
 */
export const manifest: ModuleManifest = {
  id: 'journal', kind: 'core', requires: [], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: [
    'accounts', 'cards', 'card_images', 'card_revisions', 'card_tags', 'tags', 'deleted_card_tickets',
    'setups', 'setup_checklist_items', 'ai_sources', 'session_notes',
    'plan_closures', 'plan_sweeps', 'plan_hand_holds', 'plan_condition_events',
    'day_moods', 'day_ends', 'day_pauses', 'day_reviews', 'day_review_snapshots', 'day_contexts', 'context_proposals',
    'trade_context_answers', 'entry_triggers',
  ],
  external: [],
}
