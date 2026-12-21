import { useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { useUser } from '@/contexts/AuthContext'
import { errorMessage } from '@/lib/errors'
import { invalidateTripData } from '@/lib/queryClient'
import { getMyProfile } from '@/services/profileService'
import { listBalances, listGroups, listMembers } from '@/services/groupService'
import { listNotifications } from '@/services/activityService'
import { listSettlements } from '@/services/settlementService'

// These cover all of the user's trips in one request each. Screens for a
// single trip filter them, so moving between trips needs no new requests and
// the add-expense form works offline for every trip.
export const useProfile = () => useQuery({ queryKey: ['profile'], queryFn: getMyProfile, staleTime: 300_000 })
export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: listGroups })
export const useMembers = () => useQuery({ queryKey: ['members'], queryFn: listMembers })
/** Refetches on arrival: a split must not miss someone who joined a moment ago. */
export const useFreshMembers = () => useQuery({ queryKey: ['members'], queryFn: listMembers, refetchOnMount: 'always' })
export const useBalances = () => useQuery({ queryKey: ['balances'], queryFn: listBalances })
export const useSettlements = () => useQuery({ queryKey: ['settlements'], queryFn: listSettlements })
export const useNotifications = () => useQuery({ queryKey: ['notifications'], queryFn: () => listNotifications() })

/** Resolves user ids to names; the signed-in user reads as "You". */
export function useNames() {
  const { id: me } = useUser()
  const { data: members } = useMembers()
  const profiles = useMemo(() => new Map(members?.map((m) => [m.user_id, m.profile])), [members])
  const profileOf = useCallback((id: string) => profiles.get(id), [profiles])
  const fullNameOf = useCallback((id: string) => profiles.get(id)?.full_name ?? 'Former member', [profiles])
  const nameOf = useCallback((id: string) => (id === me ? 'You' : fullNameOf(id)), [me, fullNameOf])
  return { nameOf, fullNameOf, profileOf }
}

export function useTrip(groupId: string) {
  const { id: me } = useUser()
  const groups = useGroups()
  const members = useMembers()
  const balances = useBalances()
  const settlements = useSettlements()
  return useMemo(() => {
    const all = members.data?.filter((m) => m.group_id === groupId) ?? []
    const tripBalances = balances.data?.filter((b) => b.groupId === groupId) ?? []
    const queries = [groups, members, balances, settlements]
    return {
      group: groups.data?.find((g) => g.id === groupId),
      activeMembers: all.filter((m) => m.status === 'active'),
      members: all,
      /** Members to show with a balance: current ones, and former ones with money still open. */
      balanceMembers: all.filter((m) => m.status === 'active' || tripBalances.some((b) => b.userId === m.user_id && b.net !== 0)),
      balances: tripBalances,
      myBalances: tripBalances.filter((b) => b.userId === me),
      settlements: settlements.data?.filter((s) => s.group_id === groupId) ?? [],
      isLoading: queries.some((q) => q.isPending && q.fetchStatus !== 'paused'),
      isOfflineMiss: queries.some((q) => q.isPending && q.fetchStatus === 'paused'),
      error: queries.find((q) => q.error && !q.data)?.error ?? null,
      refetch: () => queries.forEach((q) => void q.refetch()),
    }
  }, [groups, members, balances, settlements, groupId, me])
}

/** A write that refreshes trip data and reports the outcome in a toast. */
export function useTripMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
  options: { success?: string; onSuccess?: (result: TResult, input: TInput) => void } = {},
) {
  return useMutation({
    mutationFn,
    // Fail at once when offline instead of silently waiting for a connection.
    networkMode: 'always',
    onSuccess: (result, input) => {
      invalidateTripData()
      if (options.success) toast.success(options.success)
      options.onSuccess?.(result, input)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}
