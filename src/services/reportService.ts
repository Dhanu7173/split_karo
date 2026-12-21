import type { Expense, Settlement } from '@/types'
import { toDecimalString, toMinor } from '@/utils/money'
import { analyse, currenciesByUse } from './analyticsService'
import { calculateBalances } from './balanceCalculator'
import { categoryLabel } from '@/lib/categories'

export type NameOf = (userId: string) => string

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(value: string | number): string {
  let text = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n')

const amount = (value: number, currency: string) => toDecimalString(toMinor(value, currency), currency)

export function expensesCsv(expenses: Expense[], nameOf: NameOf): string {
  return toCsv([
    ['Date', 'Title', 'Category', 'Amount', 'Currency', 'Paid by', 'Added by', 'Split', 'Participants', 'Description'],
    ...expenses.map((e) => [
      e.expense_date,
      e.title,
      categoryLabel(e.category),
      amount(e.amount, e.currency),
      e.currency,
      e.payments.map((p) => (e.payments.length > 1 ? `${nameOf(p.user_id)} (${amount(p.paid_amount, e.currency)})` : nameOf(p.user_id))).join('; '),
      nameOf(e.created_by),
      e.split_type,
      e.splits.map((s) => `${nameOf(s.user_id)} (${amount(s.owed_amount, e.currency)})`).join('; '),
      e.description,
    ]),
  ])
}

export function groupSummaryCsv(groupName: string, expenses: Expense[], settlements: Settlement[], nameOf: NameOf): string {
  const rows: (string | number)[][] = [['Trip', groupName]]
  const balances = calculateBalances(expenses, settlements)
  for (const currency of currenciesByUse(expenses)) {
    const a = analyse(expenses, currency)
    const money = (minor: number) => toDecimalString(minor, currency)
    rows.push(
      [], ['Currency', currency], ['Total spent', money(a.total)], ['Expenses', a.count], ['Average per day', money(a.averagePerDay)],
      [], ['Category', 'Amount'], ...a.byCategory.map((c) => [c.label, money(c.amount)]),
      [], ['Member', 'Paid', 'Share', 'Payments sent', 'Payments received', 'Net balance'],
      ...balances.filter((b) => b.currency === currency).map((b) =>
        [nameOf(b.userId), money(b.totalPaid), money(b.totalShare), money(b.settledOut), money(b.settledIn), money(b.net)]),
    )
  }
  return toCsv(rows)
}

export function memberReportCsv(groupName: string, userId: string, expenses: Expense[], settlements: Settlement[], nameOf: NameOf): string {
  const rows: (string | number)[][] = [
    ['Trip', groupName], ['Member', nameOf(userId)], [],
    ['Date', 'Entry', 'Currency', 'Paid', 'Share'],
  ]
  for (const e of expenses) {
    const paid = e.payments.find((p) => p.user_id === userId)
    const share = e.splits.find((s) => s.user_id === userId)
    if (paid || share) {
      rows.push([e.expense_date, e.title, e.currency, amount(paid?.paid_amount ?? 0, e.currency), amount(share?.owed_amount ?? 0, e.currency)])
    }
  }
  rows.push([], ['Date', 'Payment', 'Currency', 'Amount'])
  for (const s of settlements) {
    if (s.status !== 'completed' || (s.paid_by !== userId && s.paid_to !== userId)) continue
    const label = s.paid_by === userId ? `Paid ${nameOf(s.paid_to)}` : `Received from ${nameOf(s.paid_by)}`
    rows.push([s.payment_date, label, s.currency, amount(s.amount, s.currency)])
  }
  rows.push([], ['Currency', 'Paid', 'Share', 'Net balance'])
  for (const b of calculateBalances(expenses, settlements).filter((x) => x.userId === userId)) {
    rows.push([b.currency, toDecimalString(b.totalPaid, b.currency), toDecimalString(b.totalShare, b.currency), toDecimalString(b.net, b.currency)])
  }
  return toCsv(rows)
}
