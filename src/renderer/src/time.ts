const DAY = 86_400_000

function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Group label for the notes list, by recency. */
export function groupOf(t: number, now = Date.now()): string {
  const today = startOfDay(now)
  if (t >= today) return 'Today'
  if (t >= today - DAY) return 'Yesterday'
  if (t >= today - 6 * DAY) return 'This week'
  if (t >= today - 29 * DAY) return 'This month'
  return 'Earlier'
}

/** Short time shown on each note: "3:42 PM", "Tue", "Mar 4", "Mar 4, 2024". */
export function shortTime(t: number, now = Date.now()): string {
  const d = new Date(t)
  const today = startOfDay(now)
  if (t >= today) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (t >= today - 6 * DAY) return d.toLocaleDateString(undefined, { weekday: 'short' })
  if (d.getFullYear() === new Date(now).getFullYear())
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
