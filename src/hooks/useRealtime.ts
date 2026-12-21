import { useEffect } from 'react'
import { toast } from 'sonner'
import { invalidateTripData, queryClient } from '@/lib/queryClient'
import { supabase } from '@/lib/supabase'
import type { AppNotification } from '@/types'

/**
 * One subscription for the whole app. Every change to a trip writes an
 * activity_logs row in the same transaction, and RLS decides who receives it,
 * so that one table is enough to know when anything needs refetching.
 */
export function useRealtime(userId: string, onOpen: (link: string) => void) {
  useEffect(() => {
    let connectedBefore = false
    const channel = supabase
      .channel(`trips:${userId}:${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_logs' }, invalidateTripData)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        const n = row as AppNotification
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
        // Someone who lost access stops receiving activity, so refresh from here too.
        if (n.type === 'member_removed' || n.type === 'trip_deleted') invalidateTripData()
        toast(n.title, { description: n.message, action: n.link ? { label: 'View', onClick: () => onOpen(n.link!) } : undefined })
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        // Changes made while disconnected were missed.
        if (connectedBefore) {
          invalidateTripData()
          void queryClient.invalidateQueries({ queryKey: ['notifications'] })
        }
        connectedBefore = true
      })
    return () => void supabase.removeChannel(channel)
  }, [userId, onOpen])
}
