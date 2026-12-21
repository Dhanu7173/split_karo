import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useOnline } from '@/hooks/useOnline'
import { invalidateTripData } from '@/lib/queryClient'
import { sendQueuedExpense } from '@/services/expenseService'
import { listQueue, retryQueued, subscribeToQueue, syncQueue, type QueuedExpense } from '@/services/offlineQueue'
import { useUser } from './AuthContext'

const SyncContext = createContext<{ items: QueuedExpense[]; sync: () => void; retry: (id: string) => Promise<void> } | null>(null)
const RETRY_EVERY_MS = 30_000

export function SyncProvider({ children }: { children: ReactNode }) {
  const user = useUser()
  const online = useOnline()
  const [items, setItems] = useState<QueuedExpense[]>([])

  useEffect(() => {
    let current = true
    const load = () => void listQueue(user.id).then((list) => current && setItems(list)).catch(console.error)
    load()
    const unsubscribe = subscribeToQueue(load)
    return () => {
      current = false
      unsubscribe()
    }
  }, [user.id])

  const sync = useCallback(() => {
    if (!navigator.onLine) return
    syncQueue(user.id, sendQueuedExpense)
      .then((saved) => {
        if (!saved) return
        toast.success(saved === 1 ? 'Saved expense synced' : `${saved} saved expenses synced`)
        invalidateTripData()
      })
      .catch(console.error)
  }, [user.id])

  const waiting = items.some((i) => i.status !== 'failed')
  useEffect(() => {
    if (!online || !waiting) return
    sync()
    const timer = setInterval(sync, RETRY_EVERY_MS)
    return () => clearInterval(timer)
  }, [online, waiting, sync])

  const value = useMemo(() => ({
    items,
    sync,
    retry: async (id: string) => {
      await retryQueued(id)
      sync()
    },
  }), [items, sync])
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

export function useSync() {
  const context = useContext(SyncContext)
  if (!context) throw new Error('useSync must be used inside SyncProvider')
  return context
}
