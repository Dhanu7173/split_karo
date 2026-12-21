import { fetchAll, supabase, unwrap } from '@/lib/supabase'
import type { Balance, GroupMember, GroupRole, GroupSummary, InvitePreview } from '@/types'
import { toMinor } from '@/utils/money'
import { clearDeletedTripFiles } from './storageService'

export interface GroupInput {
  name: string
  destination: string
  description: string
  start_date: string | null
  end_date: string | null
  currency: string
  cover_image: string | null
}

export const listGroups = () => unwrap<GroupSummary[]>(supabase.rpc('get_my_groups'))

/** Members of all my trips, former ones included so history keeps its names. */
export const listMembers = () =>
  fetchAll<GroupMember>((from, to) =>
    supabase.from('group_members').select('*, profile:profiles!inner(id, full_name, email, avatar_url, deleted_at)').order('joined_at').order('id').range(from, to))

type BalanceRow = Record<'group_id' | 'user_id' | 'currency', string> &
  Record<'total_paid' | 'total_share' | 'settled_out' | 'settled_in' | 'net', number>

/** Balances for everyone in all my trips, computed in SQL. */
export async function listBalances(): Promise<Balance[]> {
  const rows = await fetchAll<BalanceRow>((from, to) =>
    supabase.rpc('get_group_balances').order('group_id').order('user_id').order('currency').range(from, to))
  return rows.map((r) => ({
    groupId: r.group_id,
    userId: r.user_id,
    currency: r.currency,
    totalPaid: toMinor(r.total_paid, r.currency),
    totalShare: toMinor(r.total_share, r.currency),
    settledOut: toMinor(r.settled_out, r.currency),
    settledIn: toMinor(r.settled_in, r.currency),
    net: toMinor(r.net, r.currency),
  }))
}

export const createGroup = (g: GroupInput) =>
  unwrap<string>(supabase.rpc('create_group', {
    p_name: g.name, p_destination: g.destination, p_description: g.description, p_start_date: g.start_date,
    p_end_date: g.end_date, p_currency: g.currency, p_cover_image: g.cover_image,
  }))

export async function updateGroup(id: string, changes: Partial<GroupInput> & { status?: 'active' | 'completed' }) {
  // RLS turns a forbidden update into "0 rows"; .single() makes that an error.
  await unwrap(supabase.from('groups').update(changes).eq('id', id).select('id').single())
}

export const regenerateInviteCode = (groupId: string) => unwrap<string>(supabase.rpc('regenerate_invite_code', { p_group_id: groupId }))
export const getInvitePreview = (code: string) => unwrap<InvitePreview>(supabase.rpc('get_invite_preview', { p_code: code }))
export const joinGroup = (code: string) => unwrap<string>(supabase.rpc('join_group', { p_code: code }))
export const inviteUser = (groupId: string, email: string) => unwrap<null>(supabase.rpc('invite_user', { p_group_id: groupId, p_email: email }))
export const leaveGroup = (groupId: string) => unwrap<null>(supabase.rpc('leave_group', { p_group_id: groupId }))
export const removeMember = (groupId: string, userId: string) =>
  unwrap<null>(supabase.rpc('remove_member', { p_group_id: groupId, p_user_id: userId }))
export const setMemberRole = (groupId: string, userId: string, role: GroupRole) =>
  unwrap<null>(supabase.rpc('set_member_role', { p_group_id: groupId, p_user_id: userId, p_role: role }))

/** Deletes the trip for everyone, then its receipt files. */
export async function deleteGroup(groupId: string) {
  await unwrap(supabase.rpc('delete_group', { p_group_id: groupId }))
  await clearDeletedTripFiles()
}

export const formatInviteCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-')
export const inviteLink = (code: string) => `${window.location.origin}/join/${code}`
