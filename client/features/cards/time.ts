/**
 * The clock time a card shows, read off the stored string rather than through `Date`.
 *
 * `occurred_at` records a local moment together with its offset — `2026-09-09T23:30:00+03:30` is
 * "half past eleven at night, where he was". The digits in that string are the time he actually
 * wrote, so the digits are what the journal shows.
 *
 * Converting through `Date` would re-render it in whatever zone the machine happens to be in
 * now. A card logged at 23:30 in Tehran and reopened from London would read 20:00 — a time that
 * never happened to him, on a row filed under a day that says otherwise. Ordering is a different
 * question and does go through real instants (D-026); display is about what he wrote.
 */

const CLOCK = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/

export function clockTime(occurredAt: string): string {
  const match = CLOCK.exec(occurredAt)
  if (match === null) return '--:--'
  return `${match[1] ?? ''}:${match[2] ?? ''}`
}
