import { supabase, unwrap } from '@/lib/supabase'
import type { GroupSummary, Profile } from '@/types'
import { deleteGroup } from './groupService'
import { discardQueued, listQueue } from './offlineQueue'
import { emptyFolder } from './storageService'

export const getMyProfile = () => unwrap<Profile>(supabase.rpc('get_my_profile'))

export async function updateProfile(id: string, changes: Partial<Pick<Profile, 'full_name' | 'phone' | 'preferred_currency' | 'avatar_url'>>) {
  await unwrap(supabase.from('profiles').update(changes).eq('id', id))
}

/** Permanent. Files go first, while this account may still remove them. */
export async function deleteAccount(userId: string, groups: GroupSummary[]) {
  for (const group of groups.filter((g) => g.member_count === 1)) await deleteGroup(group.id)
  await emptyFolder('avatars', userId)
  await emptyFolder('group-images', userId)
  await unwrap(supabase.rpc('delete_my_account'))
  for (const item of await listQueue(userId)) await discardQueued(item.id)
}
