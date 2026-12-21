import { expect, it } from 'vitest'
import { analyse, currenciesByUse } from '@/services/analyticsService'
import { csvCell, expensesCsv } from '@/services/reportService'
import type { Expense } from '@/types'

const make = (over: Partial<Expense>): Expense => ({
  id: 'e', group_id: 'g', title: 'Lunch', description: '', amount: 100, currency: 'INR', category: 'food', paid_by: 'a', created_by: 'a',
  expense_date: '2026-12-01', split_type: 'equal', receipt_url: null, created_at: '', updated_at: '',
  payments: [{ user_id: 'a', paid_amount: 100 }],
  splits: [{ user_id: 'a', owed_amount: 50, percentage: null, shares: null }, { user_id: 'b', owed_amount: 50, percentage: null, shares: null }],
  ...over,
})

it('summarises one currency at a time', () => {
  const expenses = [make({}), make({ expense_date: '2026-12-04', category: 'fuel', amount: 100 }), make({ currency: 'USD' })]
  expect(currenciesByUse(expenses)).toEqual(['INR', 'USD'])
  const a = analyse(expenses, 'INR')
  expect(a).toMatchObject({ total: 20000, count: 2, days: 4, averagePerDay: 5000 })
  expect(a.byMember).toEqual([{ userId: 'a', paid: 20000, share: 10000 }, { userId: 'b', paid: 0, share: 10000 }])
  expect(analyse([], 'INR')).toMatchObject({ total: 0, averagePerDay: 0, highest: null })
})

it('exports CSV that is quoted and safe to open in a spreadsheet', () => {
  expect(csvCell('a "b", c')).toBe('"a ""b"", c"')
  expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
  expect(csvCell('-12.50')).toBe('-12.50')
  expect(expensesCsv([make({ title: '@cmd' })], (id) => id.toUpperCase()).split('\r\n')[1]).toBe(
    "2026-12-01,'@cmd,Food,100.00,INR,A,A,equal,A (50.00); B (50.00),")
})
