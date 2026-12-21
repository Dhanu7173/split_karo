import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type TestDb } from './harness'

let db: TestDb
let admin: string, friend: string, stranger: string
let group: { id: string; code: string }

beforeAll(async () => {
  db = await createDatabase()
})

// Fresh people and a fresh trip each time; RLS keeps the tests apart.
beforeEach(async () => {
  ;[admin, friend, stranger] = await Promise.all(['Admin', 'Friend', 'Stranger'].map((n) => db.addUser(n)))
  group = await db.createGroup(admin)
})

describe('group invitations', () => {
  it('rejects unknown codes and signed-out visitors', async () => {
    await expect(db.join(friend, 'NOPE')).rejects.toThrow(/invalid or has been reset/)
    await expect(db.as(friend, `select public.get_invite_preview('')`)).rejects.toThrow(/invalid/)
    await expect(db.as(null, 'select public.join_group($1)', [group.code])).rejects.toThrow(/permission denied/)
  })

  it('accepts a code however it is typed, once', async () => {
    const typed = group.code.toLowerCase().replace(/(.{4})/g, '$1-')
    await db.join(friend, typed)
    await db.join(friend, group.code)
    expect(await db.as(friend, 'select id from public.group_members where user_id = $1', [friend])).toHaveLength(1)
    const [me] = await db.as<{ my_role: string; member_count: number }>(friend, 'select my_role, member_count from public.get_my_groups()')
    expect(me).toEqual({ my_role: 'member', member_count: 2 })
  })

  it('stops an old link once an admin resets it', async () => {
    await db.join(friend, group.code)
    await expect(db.as(friend, 'select public.regenerate_invite_code($1)', [group.id])).rejects.toThrow(/Only an admin/)
    await db.as(admin, 'select public.regenerate_invite_code($1)', [group.id])
    await expect(db.join(stranger, group.code)).rejects.toThrow(/invalid/)
  })

  it('does not reveal whether an invited email has an account', async () => {
    const invite = (email: string) => db.as(admin, 'select public.invite_user($1, $2) as r', [group.id, email])
    expect(await invite(await db.email(friend))).toEqual(await invite('nobody@example.test'))
    await invite((await db.email(friend)).toUpperCase())
    const inbox = await db.as<{ link: string }>(friend, 'select link from public.notifications')
    expect(inbox).toEqual([{ link: `/join/${group.code}` }])
    expect(await db.as(friend, 'select id from public.groups')).toEqual([])
    await expect(db.as(stranger, 'select public.invite_user($1, $2)', [group.id, await db.email(friend)])).rejects.toThrow(/not a member/)
  })
})

describe('leaving and removal', () => {
  beforeEach(() => db.join(friend, group.code))

  const owe = () => db.addExpense(admin, group.id, { amount: 100, payments: [{ user_id: admin, amount: 100 }], splits: [{ user_id: friend, amount: 100 }] })

  it('blocks removal and leaving while money is outstanding', async () => {
    await owe()
    await expect(db.as(admin, 'select public.remove_member($1, $2)', [group.id, friend])).rejects.toThrow(/outstanding balance/)
    await expect(db.as(friend, 'select public.leave_group($1)', [group.id])).rejects.toThrow(/outstanding balance/)
    await db.settle(admin, group.id, friend, admin, 100)
    await db.as(admin, 'select public.remove_member($1, $2)', [group.id, friend])
    expect(await db.as(friend, 'select id from public.expenses')).toEqual([])
    await expect(db.join(friend, group.code)).rejects.toThrow(/invalid/)
  })

  it('locks expenses that involve someone who left', async () => {
    const id = await owe()
    await db.settle(admin, group.id, friend, admin, 100)
    await db.as(friend, 'select public.leave_group($1)', [group.id])
    await expect(db.as(admin, 'select public.delete_expense($1)', [id])).rejects.toThrow(/left the trip/)
  })

  it('always keeps an admin and protects the creator', async () => {
    await expect(db.as(admin, 'select public.leave_group($1)', [group.id])).rejects.toThrow(/at least one admin/)
    await expect(db.as(friend, 'select public.remove_member($1, $2)', [group.id, admin])).rejects.toThrow(/Only an admin/)
    await db.as(admin, `select public.set_member_role($1, $2, 'admin')`, [group.id, friend])
    await expect(db.as(friend, 'select public.remove_member($1, $2)', [group.id, admin])).rejects.toThrow(/created the trip/)
    await db.as(admin, 'select public.leave_group($1)', [group.id])
  })
})
