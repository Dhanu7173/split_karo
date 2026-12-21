import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type TestDb } from './harness'

let db: TestDb
let asha: string, bilal: string, chen: string
let group: { id: string; code: string }

beforeAll(async () => {
  db = await createDatabase()
})
beforeEach(async () => {
  ;[asha, bilal, chen] = await Promise.all(['Asha', 'Bilal', 'Chen'].map((n) => db.addUser(n)))
  group = await db.createGroup(asha)
  await db.join(bilal, group.code)
  await db.join(chen, group.code)
})

/** Asha pays 300 for all three. */
const lunch = () => db.addExpense(asha, group.id, { amount: 300, payments: [{ user_id: asha, amount: 300 }], splits: [asha, bilal, chen].map((user_id) => ({ user_id, amount: 100 })) })
const deleteTrip = (user: string) => db.as(user, 'select public.delete_group($1)', [group.id])
const deleteAccount = (user: string) => db.as(user, 'select public.delete_my_account()')
const profile = async (id: string) => (await db.raw.query<Record<string, unknown>>('select * from public.profiles where id = $1', [id])).rows[0]
const count = async (table: string) => (await db.raw.query<{ n: number }>(`select count(*)::int n from public.${table} where group_id = $1`, [group.id])).rows[0].n

describe('deleting a trip', () => {
  it('is for admins, once everyone is settled', async () => {
    await lunch()
    await expect(deleteTrip(bilal)).rejects.toThrow(/Only an admin/)
    await expect(deleteTrip(await db.addUser('Outsider'))).rejects.toThrow(/not a member/)
    await expect(deleteTrip(asha)).rejects.toThrow(/still owes money/)
    await db.settle(asha, group.id, bilal, asha, 100)
    await db.settle(asha, group.id, chen, asha, 100)
    await deleteTrip(asha)
    for (const t of ['expenses', 'settlements', 'group_members', 'activity_logs', 'notifications']) expect(await count(t), t).toBe(0)
    expect(await db.as(bilal, 'select type, group_id from public.notifications')).toEqual([{ type: 'trip_deleted', group_id: null }])
  })

  it('lets a lone member delete at any time', async () => {
    const solo = await db.createGroup(bilal, 'Solo')
    await db.as(bilal, 'select public.delete_group($1)', [solo.id])
    expect(await db.as(bilal, 'select id from public.groups where id = $1', [solo.id])).toEqual([])
  })

  it('lets only the person who deleted it clear the receipts', async () => {
    await db.raw.query(`insert into storage.objects (bucket_id, name, owner_id) values ('receipts', $1, $2)`, [`${group.id}/a.jpg`, bilal])
    await deleteTrip(asha)
    const files = `from storage.objects where bucket_id = 'receipts' returning id`
    expect(await db.as(bilal, `delete ${files}`)).toEqual([])
    expect(await db.as(bilal, 'select * from public.trip_purges')).toEqual([])
    expect(await db.as(asha, `delete ${files}`)).toHaveLength(1)
  })
})

describe('deleting an account', () => {
  it('erases the person but keeps balances for the others', async () => {
    await lunch()
    const before = await db.nets(bilal, group.id)
    await db.as(asha, `update public.profiles set phone = '+91 99' where id = $1`, [asha])
    await deleteAccount(asha)
    expect(await profile(asha)).toMatchObject({ full_name: 'Deleted user', email: '', phone: null, avatar_url: null })
    expect(await db.nets(bilal, group.id)).toEqual(before)
    const { rows } = await db.raw.query(`select 1 from public.notifications where group_id = $1 and message like '%Asha%'
      union all select 1 from public.activity_logs where group_id = $1 and metadata::text like '%Asha%'
      union all select 1 from auth.users where id = $2`, [group.id, asha])
    expect(rows).toEqual([])
  })

  it('removes the profile completely when nothing refers to it', async () => {
    const loner = await db.addUser('Loner')
    const trip = await db.createGroup(loner, 'Mine')
    await deleteAccount(loner)
    expect(await profile(loner)).toBeUndefined()
    expect((await db.raw.query('select 1 from public.groups where id = $1', [trip.id])).rows).toEqual([])
  })

  it('hands the trip to the longest-standing member', async () => {
    await deleteAccount(asha)
    const { rows } = await db.raw.query(`select user_id from public.group_members where group_id = $1 and role = 'admin'`, [group.id])
    expect(rows).toEqual([{ user_id: bilal }])
  })

  it('stops a still-valid token from doing anything', async () => {
    await lunch()
    await deleteAccount(asha)
    await expect(db.createGroup(asha)).rejects.toThrow(/sign in/)
    await expect(db.join(asha, group.code)).rejects.toThrow(/sign in/)
    await expect(deleteAccount(asha)).rejects.toThrow(/sign in/)
    expect(await db.as(asha, `update public.profiles set full_name = 'Back' where id = $1 returning id`, [asha])).toEqual([])
    expect(await db.as(asha, 'select id from public.expenses')).toEqual([])
  })

  it('lets a debtor clear what they owed the deleted person', async () => {
    await lunch()
    await db.settle(bilal, group.id, bilal, asha, 100)
    await deleteAccount(asha)
    // The unconfirmed payment was cancelled, so it can be recorded again.
    await db.settle(bilal, group.id, bilal, asha, 100)
    expect((await db.nets(bilal, group.id))[bilal]).toBe(0)
    await expect(db.settle(bilal, group.id, bilal, asha, 1)).rejects.toThrow(/Nothing is outstanding/)
    await db.as(bilal, 'select public.leave_group($1)', [group.id]).catch((e: Error) => expect(e.message).toMatch(/at least one admin/))
  })

  it('lets a creditor clear what the deleted person owed', async () => {
    await lunch()
    await deleteAccount(bilal)
    await expect(db.settle(chen, group.id, bilal, asha, 100)).rejects.toThrow(/you made or received/)
    await db.settle(asha, group.id, bilal, asha, 100)
    expect((await db.nets(asha, group.id))[bilal]).toBe(0)
  })

  it('still refuses payments with someone who merely left', async () => {
    await db.as(chen, 'select public.leave_group($1)', [group.id])
    await lunch().catch(() => undefined)
    await expect(db.settle(asha, group.id, chen, asha, 10)).rejects.toThrow(/current members/)
  })
})
