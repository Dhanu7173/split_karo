import type { SplitType } from '@/types'
import { allocate, formatMoney, parseMoney, sum, type Minor } from '@/utils/money'

export interface SplitInput {
  type: SplitType
  amount: Minor
  currency: string
  participants: string[]
  /** Raw text per person: an amount, a percentage or a number of shares. */
  values: Record<string, string | undefined>
}

export interface SplitLine {
  userId: string
  amount: Minor
  percentage?: number
  shares?: number
}

export type CalculationResult<T> = { ok: true; lines: T[] } | { ok: false; error: string }

const fail = (error: string) => ({ ok: false as const, error })

/** Reads a non-negative number with a limited number of decimals, scaled to an integer. */
function parseScaled(text: string | undefined, decimals: number): number | null {
  const match = /^(\d*)(?:\.(\d*))?$/.exec((text ?? '').trim() || '0')
  if (!match || (match[2] ?? '').length > decimals) return null
  return Number((match[1] || '0') + (match[2] ?? '').padEnd(decimals, '0'))
}

/** Works out what each participant owes. The lines always add up to `amount`. */
export function calculateSplit({ type, amount, currency, participants, values }: SplitInput): CalculationResult<SplitLine> {
  if (!Number.isSafeInteger(amount) || amount <= 0) return fail('Enter an amount greater than zero')
  if (participants.length === 0) return fail('Choose at least one participant')

  switch (type) {
    case 'equal': {
      const parts = allocate(amount, participants.map(() => 1))
      return { ok: true, lines: participants.map((userId, i) => ({ userId, amount: parts[i] })) }
    }
    case 'exact': {
      const parts = participants.map((id) => parseMoney(values[id]?.trim() || '0', currency))
      if (parts.some((p) => p === null || p < 0)) return fail('Enter a valid amount for each person')
      const difference = amount - sum(parts as Minor[])
      if (difference > 0) return fail(`${formatMoney(difference, currency)} left to assign`)
      if (difference < 0) return fail(`${formatMoney(-difference, currency)} over the total`)
      return { ok: true, lines: participants.map((userId, i) => ({ userId, amount: parts[i]! })) }
    }
    case 'percentage': {
      const scaled = participants.map((id) => parseScaled(values[id], 4))
      if (scaled.some((p) => p === null)) return fail('Enter a valid percentage for each person')
      const total = sum(scaled as number[])
      if (total !== 1_000_000) {
        const gap = Math.abs(1_000_000 - total) / 10_000
        return fail(total < 1_000_000 ? `${gap}% left to assign` : `${gap}% over 100%`)
      }
      const percentages = (scaled as number[]).map((p) => p / 10_000)
      const parts = allocate(amount, percentages)
      return { ok: true, lines: participants.map((userId, i) => ({ userId, amount: parts[i], percentage: percentages[i] })) }
    }
    case 'shares': {
      const scaled = participants.map((id) => parseScaled(values[id], 2))
      if (scaled.some((s) => s === null)) return fail('Enter a valid number of shares for each person')
      if (sum(scaled as number[]) <= 0) return fail('Give at least one person a share')
      const shares = (scaled as number[]).map((s) => s / 100)
      const parts = allocate(amount, shares)
      return { ok: true, lines: participants.map((userId, i) => ({ userId, amount: parts[i], shares: shares[i] })) }
    }
  }
}

export interface PaymentLine {
  userId: string
  amount: Minor
}

/** Checks that several payers together cover the whole amount. */
export function calculatePayments(amount: Minor, currency: string, values: Record<string, string | undefined>): CalculationResult<PaymentLine> {
  const lines: PaymentLine[] = []
  for (const [userId, text] of Object.entries(values)) {
    if (!text?.trim()) continue
    const paid = parseMoney(text, currency)
    if (paid === null || paid < 0) return fail('Enter a valid amount for each payer')
    if (paid > 0) lines.push({ userId, amount: paid })
  }
  if (lines.length === 0) return fail('Enter how much each person paid')
  const difference = amount - sum(lines.map((l) => l.amount))
  if (difference > 0) return fail(`${formatMoney(difference, currency)} still unpaid`)
  if (difference < 0) return fail(`${formatMoney(-difference, currency)} more than the total`)
  return { ok: true, lines }
}
