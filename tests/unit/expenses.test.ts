import { describe, expect, it } from 'vitest'
import { calculatePayments, calculateSplit } from '@/services/expenseCalculator'
import type { SplitType } from '@/types'

const split = (type: SplitType, amount: number, values: Record<string, string> = {}, people = ['a', 'b', 'c']) =>
  calculateSplit({ type, amount, currency: 'INR', participants: people, values })
const amounts = (r: ReturnType<typeof split>) => (r.ok ? r.lines.map((l) => l.amount) : r.error)

describe('equal split', () => {
  it('divides evenly and spreads the odd paise', () => {
    expect(amounts(split('equal', 300000))).toEqual([100000, 100000, 100000])
    expect(amounts(split('equal', 10000))).toEqual([3334, 3333, 3333])
  })
  it('needs an amount and a participant', () => {
    expect(amounts(split('equal', 0))).toMatch(/greater than zero/)
    expect(amounts(split('equal', -5))).toMatch(/greater than zero/)
    expect(amounts(split('equal', 100, {}, []))).toMatch(/at least one/)
  })
})

describe('exact split', () => {
  it('accepts unequal amounts that add up', () => {
    expect(amounts(split('exact', 10000, { a: '50.25', b: '49.75' }))).toEqual([5025, 4975, 0])
  })
  it('says how far off the total is', () => {
    expect(amounts(split('exact', 10000, { a: '90' }))).toBe('₹10 left to assign')
    expect(amounts(split('exact', 10000, { a: '100.50' }))).toBe('₹0.50 over the total')
    expect(amounts(split('exact', 10000, { a: '-1', b: '101' }))).toMatch(/valid amount/)
  })
})

describe('percentage split', () => {
  it('splits by percentage without losing a paisa', () => {
    expect(amounts(split('percentage', 100, { a: '33.33', b: '33.33', c: '33.34' }))).toEqual([33, 33, 34])
    expect(amounts(split('percentage', 200000, { a: '50', b: '30', c: '20' }))).toEqual([100000, 60000, 40000])
  })
  it('must total exactly 100', () => {
    expect(amounts(split('percentage', 100, { a: '33.3', b: '33.3', c: '33.3' }))).toBe('0.1% left to assign')
    expect(amounts(split('percentage', 100, { a: '101' }))).toBe('1% over 100%')
  })
})

describe('share split', () => {
  it('splits in proportion', () => {
    expect(amounts(split('shares', 60000, { a: '1', b: '2', c: '3' }))).toEqual([10000, 20000, 30000])
    expect(amounts(split('shares', 10000, { a: '1', b: '1.5', c: '0' }))).toEqual([4000, 6000, 0])
  })
  it('needs at least one share', () => expect(amounts(split('shares', 100, { a: '0' }))).toMatch(/at least one/))
})

describe('multiple payers', () => {
  it('accepts contributions that cover the total and drops empty ones', () => {
    expect(calculatePayments(10000, 'INR', { a: '60.50', b: '39.50', c: '' })).toEqual({
      ok: true, lines: [{ userId: 'a', amount: 6050 }, { userId: 'b', amount: 3950 }],
    })
  })
  it('explains gaps and overpayment', () => {
    expect(calculatePayments(10000, 'INR', { a: '60' })).toEqual({ ok: false, error: '₹40 still unpaid' })
    expect(calculatePayments(10000, 'INR', { a: '101' })).toEqual({ ok: false, error: '₹1 more than the total' })
    expect(calculatePayments(10000, 'INR', { a: '-1' }).ok).toBe(false)
  })
})
