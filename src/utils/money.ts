import { currencyDecimals } from '@/lib/currencies'

/**
 * Money in the frontend is always an integer count of minor units (paise,
 * cents), so sums are exact. Convert at the edges: `toMinor` for values from
 * the database or an input, `toDecimalString` for values going back.
 */
export type Minor = number

const MAX_MINOR = 99_999_999_999_999

/** Parses user input or a NUMERIC value. Returns null if it is not a valid amount for the currency. */
export function parseMoney(input: string | number, currency: string): Minor | null {
  const decimals = currencyDecimals(currency)
  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(String(input).replace(/[,\s]/g, ''))
  if (!match || (!match[2] && !match[3])) return null
  const fraction = (match[3] ?? '').replace(/0+$/, '')
  if (fraction.length > decimals) return null
  const minor = Number((match[2] || '0') + fraction.padEnd(decimals, '0'))
  if (minor > MAX_MINOR) return null
  return match[1] && minor ? -minor : minor
}

/** For trusted database values; throws instead of silently miscounting. */
export function toMinor(value: string | number, currency: string): Minor {
  const minor = parseMoney(value, currency)
  if (minor === null) throw new Error(`Invalid ${currency} amount: ${value}`)
  return minor
}

export function toDecimalString(minor: Minor, currency: string): string {
  const decimals = currencyDecimals(currency)
  const digits = String(Math.abs(minor)).padStart(decimals + 1, '0')
  const text = decimals ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits
  return minor < 0 ? `-${text}` : text
}

const formatters = new Map<string, Intl.NumberFormat>()

export function formatMoney(minor: Minor, currency: string, options: { compact?: boolean } = {}): string {
  const key = `${currency}${options.compact ? ':c' : ''}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      ...(options.compact
        ? { notation: 'compact', maximumFractionDigits: 1 }
        : { minimumFractionDigits: currencyDecimals(currency), maximumFractionDigits: currencyDecimals(currency) }),
    })
    formatters.set(key, formatter)
  }
  // Number is only for display here; amounts stay far below 2^53.
  const text = formatter.format(minor / 10 ** currencyDecimals(currency))
  return options.compact ? text : text.replace(/\.00$/, '')
}

/**
 * Divides `total` in proportion to `weights` so the parts add up exactly.
 * Leftover units go to the largest remainders, ties to the earlier entry.
 */
export function allocate(total: Minor, weights: number[]): Minor[] {
  // Weights may carry up to 4 decimals (percentages); scale them to integers.
  const scaled = weights.map((w) => BigInt(Math.round(w * 10_000)))
  const sum = scaled.reduce((a, b) => a + b, 0n)
  if (sum <= 0n) throw new Error('Weights must add up to more than zero')
  const parts = scaled.map((w, index) => {
    const product = BigInt(total) * w
    return { index, value: Number(product / sum), remainder: product % sum }
  })
  let left = total - parts.reduce((a, p) => a + p.value, 0)
  for (const part of [...parts].sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1))) {
    if (left <= 0) break
    part.value += 1
    left -= 1
  }
  return parts.map((p) => p.value)
}

export const sum = (values: Minor[]): Minor => values.reduce((a, b) => a + b, 0)
