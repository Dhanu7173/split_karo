import { format, formatDistanceToNowStrict, isSameMonth, isSameYear, isToday, isYesterday, parseISO } from 'date-fns'

/** Today as YYYY-MM-DD in the user's own time zone. */
export const today = () => format(new Date(), 'yyyy-MM-dd')

export const formatDate = (iso: string) => format(parseISO(iso), 'd MMM yyyy')

export function formatDay(iso: string): string {
  const date = parseISO(iso)
  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'
  return format(date, isSameYear(date, new Date()) ? 'EEE, d MMM' : 'd MMM yyyy')
}

export function formatRange(start: string | null, end: string | null): string {
  if (!start && !end) return 'Dates not set'
  if (!start || !end || start === end) return formatDate((start ?? end)!)
  const a = parseISO(start)
  const b = parseISO(end)
  if (isSameMonth(a, b)) return `${format(a, 'd')} – ${format(b, 'd MMM yyyy')}`
  return `${format(a, isSameYear(a, b) ? 'd MMM' : 'd MMM yyyy')} – ${format(b, 'd MMM yyyy')}`
}

export const timeAgo = (iso: string) => formatDistanceToNowStrict(parseISO(iso), { addSuffix: true })
