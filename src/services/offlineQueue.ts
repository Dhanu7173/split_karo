import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ExpensePayload } from '@/types'

export type QueueStatus = 'pending' | 'syncing' | 'failed'

export interface QueuedExpense {
  /** Also the idempotency key, so the server stores a retried item once. */
  id: string
  userId: string
  groupId: string
  payload: ExpensePayload
  receipt: Blob | null
  status: QueueStatus
  error: string | null
  createdAt: number
}

interface QueueDb extends DBSchema {
  expenses: { key: string; value: QueuedExpense; indexes: { userId: string } }
}

let dbPromise: Promise<IDBPDatabase<QueueDb>> | null = null
function db() {
  dbPromise ??= openDB<QueueDb>('tripsplit-queue', 1, {
    upgrade(database) {
      database.createObjectStore('expenses', { keyPath: 'id' }).createIndex('userId', 'userId')
    },
  })
  return dbPromise
}

const listeners = new Set<() => void>()
export function subscribeToQueue(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const changed = () => listeners.forEach((l) => l())

export async function listQueue(userId: string): Promise<QueuedExpense[]> {
  const items = await (await db()).getAllFromIndex('expenses', 'userId', userId)
  return items.sort((a, b) => a.createdAt - b.createdAt)
}

export async function enqueueExpense(item: Pick<QueuedExpense, 'id' | 'userId' | 'groupId' | 'payload' | 'receipt'>) {
  await (await db()).put('expenses', { ...item, status: 'pending', error: null, createdAt: Date.now() })
  changed()
}

export async function discardQueued(id: string) {
  await (await db()).delete('expenses', id)
  changed()
}

export async function retryQueued(id: string) {
  await patch(id, { status: 'pending', error: null })
}

async function patch(id: string, changes: Partial<QueuedExpense>) {
  const tx = (await db()).transaction('expenses', 'readwrite')
  const item = await tx.store.get(id)
  // Discarded meanwhile: do not bring it back.
  if (item) await tx.store.put({ ...item, ...changes })
  await tx.done
  changed()
}

export type SendResult = { ok: true } | { ok: false; retryable: boolean; error: string }

let running: Promise<number> | null = null

/**
 * Sends everything that is waiting, oldest first, and returns how many were
 * saved. Two layers prevent duplicates: a lock so only one tab syncs at a
 * time, and the idempotency key in case a reply is lost after the server saved.
 */
export function syncQueue(userId: string, send: (item: QueuedExpense) => Promise<SendResult>): Promise<number> {
  running ??= withLock(() => drain(userId, send)).finally(() => {
    running = null
  })
  return running
}

function withLock(work: () => Promise<number>): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('tripsplit-sync', work) as Promise<number>
  }
  return work()
}

async function drain(userId: string, send: (item: QueuedExpense) => Promise<SendResult>): Promise<number> {
  let saved = 0
  // 'syncing' here means an earlier run was cut off; it is safe to resend.
  for (const item of (await listQueue(userId)).filter((i) => i.status !== 'failed')) {
    await patch(item.id, { status: 'syncing' })
    const result = await send(item)
    if (result.ok) {
      await discardQueued(item.id)
      saved += 1
    } else if (result.retryable) {
      await patch(item.id, { status: 'pending' })
      break
    } else {
      await patch(item.id, { status: 'failed', error: result.error })
    }
  }
  return saved
}
