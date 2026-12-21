import { beforeAll, describe, expect, it } from 'vitest'
import { createDatabase, type TestDb } from './harness'

let db: TestDb
let rahul: string, amit: string, priya: string, outsider: string
let group: { id: string; code: string }
let expenseId: string

beforeAll(async () => {
  db = await createDatabase()
  ;[rahul, amit, priya, outsider] = await Promise.all(['Rahul', 'Amit', 'Priya', 'Outsider'].map((n) => db.addUser(n)))
  group = await db.createGroup(rahul)
  await db.join(amit, group.code)
  await db.join(priya, group.code)
  expenseId = await db.addExpense(rahul, group.id, {
    payments: [{ user_id: rahul, amount: 3000 }],
    splits: [rahul, amit, priya].map((user_id) => ({ user_id, amount: 1000 })),
  })
})

const GROUP_TABLES = ['groups', 'group_members', 'expenses', 'expense_splits', 'expense_payments', 'settlements', 'activity_logs']

describe('unauthorized group access', () => {
  it('has RLS enabled on every public table', async () => {
    const { rows } = await db.raw.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(rows).toEqual([])
  })

  it('shows members the trip and outsiders nothing', async () => {
    for (const table of GROUP_TABLES.filter((t) => t !== 'settlements')) {
      expect(await db.as(amit, `select id from public.${table}`), `${table} as member`).not.toEqual([])
    }
    for (const table of GROUP_TABLES) {
      expect(await db.as(outsider, `select id from public.${table}`), `${table} as outsider`).toEqual([])
    }
    expect(await db.as(outsider, 'select * from public.get_group_balances($1)', [group.id])).toEqual([])
    expect(await db.as(outsider, 'select * from public.get_my_groups()')).toEqual([])
  })

  it('gives anonymous visitors no table or function at all', async () => {
    for (const table of [...GROUP_TABLES, 'profiles', 'notifications']) {
      await expect(db.as(null, `select id from public.${table}`), table).rejects.toThrow(/permission denied/)
    }
    const { rows } = await db.raw.query(
      `select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', oid, 'execute')`,
    )
    expect(rows).toEqual([])
  })

  it('refuses direct writes to membership and money tables', async () => {
    const attempts = [
      [`insert into public.group_members (group_id, user_id) values ($1, $2)`, [group.id, outsider]],
      [`update public.group_members set role = 'admin' where group_id = $1 and user_id = $2`, [group.id, amit]],
      [`delete from public.expenses where group_id = $1`, [group.id]],
      [`update public.expense_splits set owed_amount = 0 where user_id = $1`, [amit]],
      [`insert into public.settlements (group_id, paid_by, paid_to, amount, currency, payment_method, status, payment_date, created_by, idempotency_key)
        values ($1, $2, $3, 1000, 'INR', 'cash', 'completed', now(), $2, gen_random_uuid())`, [group.id, amit, rahul]],
      [`insert into public.notifications (user_id, title, type) values ($1, 'x', 'expense_added')`, [rahul]],
      [`delete from public.activity_logs where group_id = $1`, [group.id]],
      [`update public.groups set invite_code = 'AAAA' where id = $1`, [group.id]],
    ] as const
    for (const [sql, params] of attempts) {
      await expect(db.as(amit, sql, [...params]), sql).rejects.toThrow(/permission denied/)
    }
  })

  it('lets only admins change trip settings', async () => {
    const sql = `update public.groups set destination = 'North Goa' where id = $1 returning id`
    expect(await db.as(amit, sql, [group.id])).toEqual([])
    expect(await db.as(outsider, sql, [group.id])).toEqual([])
    expect(await db.as(rahul, sql, [group.id])).toHaveLength(1)
  })
})

describe('unauthorized expense modification', () => {
  const lines = () => ({ payments: [{ user_id: outsider, amount: 3000 }], splits: [{ user_id: outsider, amount: 3000 }] })

  it('stops outsiders from creating expenses', async () => {
    await expect(db.addExpense(outsider, group.id, lines())).rejects.toThrow(/not a member/)
  })
  it('stops members from putting non-members on an expense', async () => {
    await expect(db.addExpense(amit, group.id, lines())).rejects.toThrow(/current member/)
  })
  it('stops everyone but the creator from editing or deleting', async () => {
    await expect(db.as(amit, 'select public.delete_expense($1)', [expenseId])).rejects.toThrow(/Only the person who added/)
    await expect(db.as(outsider, 'select public.delete_expense($1)', [expenseId])).rejects.toThrow(/not found/)
    await expect(db.as(amit, `select public.update_expense($1, '{}', now())`, [expenseId])).rejects.toThrow(/Only the person who added/)
  })
})

describe('profiles and notifications', () => {
  it('limits profiles to trip mates and hides phone numbers', async () => {
    await db.as(rahul, `update public.profiles set phone = '+91 1' where id = $1`, [rahul])
    expect(await db.as(amit, 'select id from public.profiles')).toHaveLength(3)
    expect(await db.as(outsider, 'select id from public.profiles')).toEqual([{ id: outsider }])
    await expect(db.as(amit, 'select phone from public.profiles')).rejects.toThrow(/permission denied/)
    expect(await db.as(rahul, 'select phone from public.get_my_profile()')).toEqual([{ phone: '+91 1' }])
  })
  it('does not let users edit another profile or their own email', async () => {
    expect(await db.as(amit, `update public.profiles set full_name = 'Hacked' where id = $1 returning id`, [rahul])).toEqual([])
    await expect(db.as(amit, `update public.profiles set email = 'x@y.z' where id = $1`, [amit])).rejects.toThrow(/permission denied/)
  })
  it('notifies trip members other than the actor, and only them', async () => {
    const { rows } = await db.raw.query<{ user_id: string }>(`select user_id from public.notifications where type = 'expense_added'`)
    expect(rows.map((r) => r.user_id).sort()).toEqual([amit, priya].sort())
    expect(await db.as(outsider, 'select id from public.notifications')).toEqual([])
    expect(await db.as(amit, 'update public.notifications set is_read = true where user_id = $1 returning id', [priya])).toEqual([])
  })
})

describe('storage', () => {
  const upload = (user: string, bucket: string, name: string) =>
    db.as(user, 'insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)', [bucket, name, user])

  it('keeps receipts inside the trip', async () => {
    await upload(amit, 'receipts', `${group.id}/a.jpg`)
    expect(await db.as(priya, 'select id from storage.objects')).toHaveLength(1)
    expect(await db.as(outsider, 'select id from storage.objects')).toEqual([])
    await expect(upload(outsider, 'receipts', `${group.id}/b.jpg`)).rejects.toThrow(/row-level security/)
    await expect(upload(outsider, 'receipts', `not-a-uuid/b.jpg`)).rejects.toThrow(/row-level security/)
  })
  it('keeps avatars in the owner folder', async () => {
    await upload(amit, 'avatars', `${amit}/a.jpg`)
    await expect(upload(amit, 'avatars', `${priya}/a.jpg`)).rejects.toThrow(/row-level security/)
  })
})
