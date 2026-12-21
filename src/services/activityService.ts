import { supabase, unwrap } from '@/lib/supabase'
import type { ActivityLog, AppNotification } from '@/types'
import { formatMoney, toMinor } from '@/utils/money'

export const ACTIVITY_PAGE_SIZE = 30

export function listActivity(filter: { groupId?: string; entityId?: string }, page: number): Promise<ActivityLog[]> {
  let query = supabase.from('activity_logs').select('*, actor:profiles(full_name, avatar_url), group:groups(name)').order('created_at', { ascending: false }).order('id')
  if (filter.groupId) query = query.eq('group_id', filter.groupId)
  if (filter.entityId) query = query.eq('entity_id', filter.entityId)
  return unwrap(query.range(page * ACTIVITY_PAGE_SIZE, (page + 1) * ACTIVITY_PAGE_SIZE - 1))
}

/** What happened, to follow the actor's name: "added Dinner · ₹3,000". */
export function describeActivity(log: ActivityLog, nameOf: (id: string) => string): string {
  const m = log.metadata as Record<string, string & number>
  const money = () => formatMoney(toMinor(m.amount, m.currency), m.currency)
  const midSentence = (id: string) => (nameOf(id) === 'You' ? 'you' : nameOf(id))
  const payment = () => `${money()} from ${midSentence(m.paid_by)} to ${midSentence(m.paid_to)}`
  switch (log.action) {
    case 'group_created': return `created ${m.name}`
    case 'group_updated': return `updated the trip (${Object.keys((log.metadata.changes as object) ?? {}).map((k) => k.replace(/_/g, ' ')).join(', ')})`
    case 'member_joined': return 'joined the trip'
    case 'member_left': return 'left the trip'
    case 'member_invited': return 'sent an invitation'
    case 'member_deleted': return 'deleted their account'
    case 'member_removed': return `removed ${m.name}`
    case 'role_changed': return `made ${m.name} ${m.role === 'admin' ? 'an admin' : 'a member'}`
    case 'expense_created': return `added ${m.title} · ${money()}`
    case 'expense_deleted': return `deleted ${m.title} · ${money()}`
    case 'expense_updated': return `updated ${m.title}${describeChanges(log.metadata)}`
    case 'settlement_recorded': return `recorded ${payment()}`
    case 'settlement_completed': return `confirmed ${payment()}`
    case 'settlement_rejected': return `rejected ${payment()}`
    case 'settlement_cancelled': return `cancelled ${payment()}`
    default: return log.action.replace(/_/g, ' ')
  }
}

function describeChanges(after: Record<string, unknown>): string {
  const before = after.before as Record<string, unknown> | undefined
  if (!before) return ''
  if (before.amount !== after.amount || before.currency !== after.currency) {
    const text = (x: Record<string, unknown>) => formatMoney(toMinor(x.amount as number, x.currency as string), x.currency as string)
    return ` · ${text(before)} → ${text(after)}`
  }
  const labels: Record<string, string> = {
    title: 'title', description: 'description', category: 'category', expense_date: 'date', split_type: 'split', splits: 'split', payments: 'payer', receipt_url: 'receipt',
  }
  const changed = Object.keys(labels).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => labels[k])
  return changed.length ? ` · ${[...new Set(changed)].join(', ')}` : ''
}

export const listNotifications = (limit = 100) =>
  unwrap<AppNotification[]>(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit))

/** Marks one notification read, or all of them. */
export async function markNotificationsRead(id?: string) {
  const query = supabase.from('notifications').update({ is_read: true })
  await unwrap(id ? query.eq('id', id) : query.eq('is_read', false))
}
