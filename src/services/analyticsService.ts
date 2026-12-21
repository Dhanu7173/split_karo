import { differenceInCalendarDays, parseISO } from 'date-fns'
import { categoryLabel } from '@/lib/categories'
import type { Expense } from '@/types'
import { toMinor, type Minor } from '@/utils/money'

export interface Analytics {
  currency: string
  total: Minor
  count: number
  days: number
  averagePerDay: Minor
  highest: Expense | null
  byCategory: { key: string; label: string; amount: Minor }[]
  byDate: { date: string; amount: Minor }[]
  /** What each person put in, and the share of the spending that was theirs. */
  byMember: { userId: string; paid: Minor; share: Minor }[]
}

export function currenciesByUse(expenses: Pick<Expense, 'currency'>[]): string[] {
  const counts = new Map<string, number>()
  for (const e of expenses) counts.set(e.currency, (counts.get(e.currency) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
}

export function analyse(all: Expense[], currency: string): Analytics {
  const expenses = all.filter((e) => e.currency === currency)
  const categories = new Map<string, Minor>()
  const dates = new Map<string, Minor>()
  const members = new Map<string, { paid: Minor; share: Minor }>()
  const member = (id: string) => {
    if (!members.has(id)) members.set(id, { paid: 0, share: 0 })
    return members.get(id)!
  }
  let total = 0
  let highest: Expense | null = null

  for (const e of expenses) {
    const amount = toMinor(e.amount, currency)
    total += amount
    if (!highest || amount > toMinor(highest.amount, currency)) highest = e
    categories.set(e.category, (categories.get(e.category) ?? 0) + amount)
    dates.set(e.expense_date, (dates.get(e.expense_date) ?? 0) + amount)
    for (const p of e.payments) member(p.user_id).paid += toMinor(p.paid_amount, currency)
    for (const s of e.splits) member(s.user_id).share += toMinor(s.owed_amount, currency)
  }

  const byDate = [...dates].map(([date, amount]) => ({ date, amount })).sort((a, b) => a.date.localeCompare(b.date))
  const days = byDate.length ? differenceInCalendarDays(parseISO(byDate[byDate.length - 1].date), parseISO(byDate[0].date)) + 1 : 0
  return {
    currency,
    total,
    count: expenses.length,
    days,
    averagePerDay: days ? Math.round(total / days) : 0,
    highest,
    byCategory: [...categories].map(([key, amount]) => ({ key, label: categoryLabel(key), amount })).sort((a, b) => b.amount - a.amount),
    byDate,
    byMember: [...members].map(([userId, m]) => ({ userId, ...m })).sort((a, b) => b.paid - a.paid),
  }
}
