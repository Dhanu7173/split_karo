import { supabase, unwrap } from '@/lib/supabase'
import type { Profile } from '@/types'

export const getMyProfile = () => unwrap<Profile>(supabase.rpc('get_my_profile'))

export async function updateProfile(id: string, changes: Partial<Pick<Profile, 'full_name' | 'phone' | 'preferred_currency' | 'avatar_url'>>) {
  await unwrap(supabase.from('profiles').update(changes).eq('id', id))
}
