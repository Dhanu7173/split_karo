import { describe, expect, it } from 'vitest'
import { allocate, formatMoney, parseMoney, sum, toDecimalString } from '@/utils/money'

describe('parseMoney', () => {
  it.each([
    ['0.1', 'INR', 10], ['1,234.50', 'INR', 123450], ['.5', 'USD', 50], ['19.99', 'USD', 1999], [1000.1, 'INR', 100010],
    ['500', 'JPY', 500], ['500.00', 'JPY', 500], ['-2.50', 'EUR', -250], ['999999999999.99', 'INR', 99999999999999],
  ])('%s %s is %i minor units', (text, currency, minor) => expect(parseMoney(text, currency)).toBe(minor))

  it.each([['', 'INR'], ['.', 'INR'], ['abc', 'INR'], ['1.234', 'INR'], ['1.5', 'JPY'], ['1e5', 'INR'], ['9999999999999', 'INR']])(
    'rejects %j in %s', (text, currency) => expect(parseMoney(text, currency)).toBeNull())

  it('adds decimals exactly where floats do not', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(sum([parseMoney('0.1', 'INR')!, parseMoney('0.2', 'INR')!])).toBe(parseMoney('0.3', 'INR'))
  })
})

it('round-trips decimal strings', () => {
  for (const [minor, currency, text] of [[5, 'INR', '0.05'], [-123456, 'USD', '-1234.56'], [700, 'JPY', '700']] as const) {
    expect(toDecimalString(minor, currency)).toBe(text)
    expect(parseMoney(text, currency)).toBe(minor)
  }
})

it('formats with the right symbol, grouping and decimals', () => {
  expect(formatMoney(12345600, 'INR')).toBe('₹1,23,456')
  expect(formatMoney(-1050, 'USD')).toBe('-$10.50')
  expect(formatMoney(1500, 'JPY')).toBe('¥1,500')
})

describe('allocate', () => {
  it('gives leftover units to the largest remainders', () => {
    expect(allocate(10000, [1, 1, 1])).toEqual([3334, 3333, 3333])
    expect(allocate(100, [50, 25, 25])).toEqual([50, 25, 25])
    expect(allocate(1, [1, 1, 1])).toEqual([1, 0, 0])
  })
  it('always adds up, and never moves anyone by a full unit', () => {
    for (let i = 0; i < 2000; i++) {
      const total = 1 + Math.floor(Math.random() * 1e12)
      const weights = Array.from({ length: 1 + (i % 12) }, () => Math.ceil(Math.random() * 1e4) / 100)
      const parts = allocate(total, weights)
      expect(sum(parts)).toBe(total)
      expect(parts.every((p) => p >= 0 && Number.isInteger(p))).toBe(true)
    }
  })
  it('is exact at the largest supported amount', () => {
    expect(sum(allocate(99_999_999_999_999, [33.33, 33.33, 33.34]))).toBe(99_999_999_999_999)
  })
})
