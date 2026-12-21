import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { discardQueued, enqueueExpense, listQueue, retryQueued, syncQueue, type QueuedExpense, type SendResult } from '@/services/offlineQueue'
import type { ExpensePayload } from '@/types'

const payload = { title: 'Taxi' } as ExpensePayload
const add = (id: string, userId = 'me') => enqueueExpense({ id, userId, groupId: 'g', payload, receipt: null })
const states = async () => (await listQueue('me')).map((i) => `${i.id}:${i.status}`)

/** Stands in for create_expense: one row per idempotency key. */
function fakeServer() {
  const rows = new Set<string>()
  return { rows, save: async (item: QueuedExpense): Promise<SendResult> => (rows.add(item.id), { ok: true }) }
}

beforeEach(async () => {
  for (const user of ['me', 'other']) for (const item of await listQueue(user)) await discardQueued(item.id)
})

describe('offline synchronization', () => {
  it('sends waiting expenses in order and empties the queue', async () => {
    const sent: string[] = []
    await add('1')
    await add('2')
    expect(await syncQueue('me', async (i) => (sent.push(i.id), { ok: true }))).toBe(2)
    expect(sent).toEqual(['1', '2'])
    expect(await states()).toEqual([])
  })

  it('shares one run between simultaneous triggers', async () => {
    const calls: string[] = []
    await add('1')
    const send = async (i: QueuedExpense): Promise<SendResult> => (calls.push(i.id), { ok: true })
    await Promise.all([syncQueue('me', send), syncQueue('me', send), syncQueue('me', send)])
    expect(calls).toEqual(['1'])
  })

  it('stores once when the reply is lost after the server saved', async () => {
    const server = fakeServer()
    await add('1')
    await syncQueue('me', async (i) => (await server.save(i), { ok: false, retryable: true, error: 'network' }))
    expect(await states()).toEqual(['1:pending'])
    await syncQueue('me', server.save)
    expect(server.rows.size).toBe(1)
    expect(await states()).toEqual([])
  })

  it('stops at a network error but steps past a rejected expense', async () => {
    await add('1')
    await add('2')
    await syncQueue('me', async () => ({ ok: false, retryable: true, error: 'network' }))
    expect(await states()).toEqual(['1:pending', '2:pending'])
    await syncQueue('me', async (i) => (i.id === '1' ? { ok: false, retryable: false, error: 'Trip completed' } : { ok: true }))
    expect(await states()).toEqual(['1:failed'])
    expect((await listQueue('me'))[0].error).toBe('Trip completed')
  })

  it('only resends a failed expense when asked', async () => {
    const server = fakeServer()
    await add('1')
    await syncQueue('me', async () => ({ ok: false, retryable: false, error: 'no' }))
    expect(await syncQueue('me', server.save)).toBe(0)
    await retryQueued('1')
    expect(await syncQueue('me', server.save)).toBe(1)
  })

  it("never sends another account's expenses", async () => {
    await add('1', 'other')
    expect(await syncQueue('me', fakeServer().save)).toBe(0)
    expect(await listQueue('other')).toHaveLength(1)
  })
})
