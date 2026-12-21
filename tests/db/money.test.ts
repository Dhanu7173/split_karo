import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CURRENCIES } from '@/lib/currencies'
import { calculateSplit } from '@/services/expenseCalculator'
import { calculateBalances } from '@/services/balanceCalculator'
import type { Expense, Settlement } from '@/types'
import { createDatabase, expense, type TestDb } from './harness'

let db: TestDb
let rahul: string, amit: string, priya: string
let group: { id: string; code: string }

beforeAll(async () => {
  db = await createDatabase()
})

// Fresh people and a fresh trip each time; RLS keeps the tests apart.
beforeEach(async () => {
  ;[rahul, amit, priya] = await Promise.all(['Rahul', 'Amit', 'Priya'].map((n) => db.addUser(n)))
  group = await db.createGroup(rahul)
  await db.join(amit, group.code)
  await db.join(priya, group.code)
})

const dinner = (payer = rahul) =>
  db.addExpense(payer, group.id, {
    payments: [{ user_id: payer, amount: 3000 }],
    splits: [rahul, amit, priya].map((user_id) => ({ user_id, amount: 1000 })),
  })

describe('balances', () => {
  it('matches the worked example: Rahul pays 3000 for three', async () => {
    await dinner()
    expect(await db.nets(amit, group.id)).toEqual({ [rahul]: 2000, [amit]: -1000, [priya]: -1000 })
  })

  it('handles several payers and keeps the main one on the expense', async () => {
    const id = await db.addExpense(amit, group.id, {
      amount: '100.01',
      payments: [{ user_id: rahul, amount: '40.01' }, { user_id: amit, amount: '60.00' }],
      splits: [{ user_id: rahul, amount: '33.34' }, { user_id: amit, amount: '33.34' }, { user_id: priya, amount: '33.33' }],
    })
    expect(await db.nets(amit, group.id)).toEqual({ [rahul]: 6.67, [amit]: 26.66, [priya]: -33.33 })
    const [row] = await db.as<{ paid_by: string }>(rahul, 'select paid_by from public.expenses where id = $1', [id])
    expect(row.paid_by).toBe(amit)
  })

  it('agrees with the TypeScript calculator', async () => {
    const people = [rahul, amit, priya]
    for (const [amount, type, values] of [
      [10000, 'equal', {}],
      [99999, 'shares', { [rahul]: '1', [amit]: '2', [priya]: '4' }],
      [77777, 'percentage', { [rahul]: '33.33', [amit]: '33.33', [priya]: '33.34' }],
    ] as const) {
      const splits = calculateSplit({ type, amount, currency: 'INR', participants: people, values })
      if (!splits.ok) throw new Error(splits.error)
      await db.addExpense(amit, group.id, {
        amount: amount / 100,
        split_type: type,
        payments: [{ user_id: priya, amount: amount / 100 }],
        splits: splits.lines.map((l) => ({ user_id: l.userId, amount: l.amount / 100, percentage: l.percentage, shares: l.shares })),
      })
    }
    await db.settle(priya, group.id, amit, priya, 50.5)
    const expenses = await db.as<Expense>(rahul, `select e.*,
      (select json_agg(p) from public.expense_payments p where p.expense_id = e.id) payments,
      (select json_agg(s) from public.expense_splits s where s.expense_id = e.id) splits from public.expenses e`)
    const settlements = await db.as<Settlement>(rahul, 'select * from public.settlements')
    const local = Object.fromEntries(calculateBalances(expenses, settlements).map((b) => [b.userId, b.net / 100]))
    expect(local).toEqual(await db.nets(rahul, group.id))
  })
})

describe('expense rules', () => {
  const reject = (overrides: Record<string, unknown>, message: RegExp) =>
    expect(db.addExpense(rahul, group.id, {
      amount: 100,
      payments: [{ user_id: rahul, amount: 100 }],
      splits: [{ user_id: rahul, amount: 50 }, { user_id: amit, amount: 50 }],
      ...overrides,
    })).rejects.toThrow(message)

  it('rejects totals that do not add up', async () => {
    await reject({ splits: [{ user_id: amit, amount: 99.99 }] }, /split must add up/)
    await reject({ payments: [{ user_id: amit, amount: 101 }] }, /amounts paid must add up/)
    await reject({ splits: [{ user_id: rahul, amount: 150 }, { user_id: amit, amount: -50 }], split_type: 'exact' }, /must be positive/)
    await reject({ amount: -100 }, /greater than zero/)
    await reject({ amount: 'NaN' }, /greater than zero/)
  })
  it('rejects splits that do not follow their method', async () => {
    await reject({ splits: [{ user_id: rahul, amount: 90 }, { user_id: amit, amount: 10 }] }, /same share/)
    await reject({ split_type: 'percentage', splits: [{ user_id: rahul, amount: 50, percentage: 50 }, { user_id: amit, amount: 50, percentage: 49 }] }, /add up to 100/)
    await reject({ split_type: 'shares', splits: [{ user_id: rahul, amount: 50, shares: 1 }, { user_id: amit, amount: 50, shares: 3 }] }, /does not match its shares/)
  })
  it('rejects fractional yen, duplicate people and foreign receipts', async () => {
    await reject({ currency: 'JPY', splits: [{ user_id: rahul, amount: 50.5 }, { user_id: amit, amount: 49.5 }] }, /number of decimals/)
    await reject({ splits: [{ user_id: amit, amount: 50 }, { user_id: amit, amount: 50 }] }, /listed twice/)
    await reject({ receipt_url: `${crypto.randomUUID()}/a.jpg` }, /receipt does not belong/)
  })
  it('knows the same currencies as the frontend', async () => {
    for (const c of CURRENCIES) {
      const { rows } = await db.raw.query('select private.currency_exponent($1) as e', [c.code])
      expect(rows, c.code).toEqual([{ e: c.decimals }])
    }
  })
})

describe('duplicate submission', () => {
  it('returns the first expense when the same key is sent again', async () => {
    const key = crypto.randomUUID()
    const body = { payments: [{ user_id: rahul, amount: 3000 }], splits: [{ user_id: amit, amount: 3000 }] }
    const first = await db.addExpense(rahul, group.id, body, key)
    expect(await db.addExpense(rahul, group.id, body, key)).toBe(first)
    expect(await db.as(rahul, 'select id from public.expenses')).toHaveLength(1)
  })
})

describe('editing', () => {
  const change = () => expense({ amount: 600, payments: [{ user_id: rahul, amount: 600 }], splits: [{ user_id: amit, amount: 600 }] })

  it('replaces lines, logs before and after, and detects stale edits', async () => {
    const id = await dinner()
    const [{ updated_at }] = await db.as<{ updated_at: string }>(rahul, 'select updated_at::text from public.expenses where id = $1', [id])
    await db.as(rahul, 'select public.update_expense($1, $2, $3)', [id, change(), updated_at])
    expect(await db.nets(rahul, group.id)).toEqual({ [rahul]: 600, [amit]: -600 })
    await expect(db.as(rahul, 'select public.update_expense($1, $2, $3)', [id, change(), updated_at])).rejects.toThrow(/changed since/)
    const [log] = await db.as<{ metadata: { amount: number; before: { amount: number } } }>(amit, `select metadata from public.activity_logs where action = 'expense_updated'`)
    expect([Number(log.metadata.before.amount), Number(log.metadata.amount)]).toEqual([3000, 600])
  })
  it('keeps a full record of deleted expenses', async () => {
    const id = await dinner()
    await db.as(rahul, 'select public.delete_expense($1)', [id])
    expect(await db.nets(rahul, group.id)).toEqual({})
    const [log] = await db.as<{ metadata: { splits: unknown[] } }>(amit, `select metadata from public.activity_logs where action = 'expense_deleted'`)
    expect(log.metadata.splits).toHaveLength(3)
  })
  it('freezes completed trips', async () => {
    await db.as(rahul, `update public.groups set status = 'completed' where id = $1`, [group.id])
    await expect(dinner()).rejects.toThrow(/completed/)
  })
})

describe('settlements', () => {
  const respond = (user: string, id: string, action: string) => db.as(user, 'select public.respond_settlement($1, $2)', [id, action])
  beforeEach(async () => { await dinner() })

  it('changes balances only once the receiver confirms', async () => {
    const [{ id }] = await db.settle(amit, group.id, amit, rahul, 1000)
    expect((await db.nets(amit, group.id))[amit]).toBe(-1000)
    await expect(respond(amit, id, 'confirm')).rejects.toThrow(/Only the person receiving/)
    await expect(respond(priya, id, 'confirm')).rejects.toThrow(/Only the person receiving/)
    await respond(rahul, id, 'confirm')
    await respond(rahul, id, 'confirm')
    expect(await db.nets(amit, group.id)).toEqual({ [rahul]: 1000, [amit]: 0, [priya]: -1000 })
    await expect(respond(amit, id, 'cancel')).rejects.toThrow(/already completed/)
  })
  it('refuses to record the same debt twice, pending or paid', async () => {
    const key = crypto.randomUUID()
    const [{ id }] = await db.settle(amit, group.id, amit, rahul, 1000, key)
    expect(await db.settle(amit, group.id, amit, rahul, 1000, key)).toEqual([{ id }])
    await expect(db.settle(amit, group.id, amit, rahul, 1000)).rejects.toThrow(/already be recorded/)
    await expect(db.settle(rahul, group.id, amit, rahul, 1000)).rejects.toThrow(/already be recorded/)
    await respond(rahul, id, 'confirm')
    await expect(db.settle(amit, group.id, amit, rahul, 1)).rejects.toThrow(/Nothing is outstanding/)
  })
  it('allows a new attempt after rejection, and part payments up to the debt', async () => {
    const [{ id }] = await db.settle(amit, group.id, amit, rahul, 1000)
    await respond(rahul, id, 'reject')
    await db.settle(amit, group.id, amit, rahul, 400)
    await expect(db.settle(amit, group.id, amit, rahul, 700)).rejects.toThrow(/more than the INR 600.00/)
  })
  it('only lets the two people involved record a payment', async () => {
    await expect(db.settle(priya, group.id, amit, rahul, 1000)).rejects.toThrow(/you made or received/)
  })
})
