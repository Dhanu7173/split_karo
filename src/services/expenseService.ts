import { toAppError } from '@/lib/errors'
import { fetchAll, supabase, unwrap } from '@/lib/supabase'
import type { Expense, ExpensePayload } from '@/types'
import type { QueuedExpense, SendResult } from './offlineQueue'
import { uploadReceipt } from './storageService'

const COLUMNS = `*, payments:expense_payments(user_id, paid_amount), splits:expense_splits(user_id, owed_amount, percentage, shares)`

export type ExpenseSort = 'newest' | 'oldest' | 'highest' | 'lowest'
export interface ExpenseFilters {
  paidBy?: string
  addedBy?: string
  member?: string
  category?: string
  from?: string
  to?: string
  sort: ExpenseSort
}
export const EXPENSE_PAGE_SIZE = 25

export function listExpenses(groupId: string, filters: ExpenseFilters, page: number): Promise<Expense[]> {
  // Filtering an embedded table also trims what it returns, so filters use their own alias.
  let select = COLUMNS
  if (filters.paidBy) select += ', by_payer:expense_payments!inner(user_id)'
  if (filters.member) select += ', by_member:expense_splits!inner(user_id)'
  let query = supabase.from('expenses').select(select).eq('group_id', groupId)
  if (filters.paidBy) query = query.eq('by_payer.user_id', filters.paidBy)
  if (filters.member) query = query.eq('by_member.user_id', filters.member)
  if (filters.addedBy) query = query.eq('created_by', filters.addedBy)
  if (filters.category) query = query.eq('category', filters.category)
  if (filters.from) query = query.gte('expense_date', filters.from)
  if (filters.to) query = query.lte('expense_date', filters.to)

  const ascending = filters.sort === 'oldest' || filters.sort === 'lowest'
  query = filters.sort === 'highest' || filters.sort === 'lowest'
    ? query.order('amount', { ascending })
    : query.order('expense_date', { ascending }).order('created_at', { ascending })
  const start = page * EXPENSE_PAGE_SIZE
  return unwrap(query.order('id').range(start, start + EXPENSE_PAGE_SIZE - 1))
}

/** The whole ledger of a trip, for analytics and exports. */
export const listAllExpenses = (groupId: string) =>
  fetchAll<Expense>((from, to) =>
    supabase.from('expenses').select(COLUMNS).eq('group_id', groupId).order('expense_date').order('id').range(from, to))

export const listRecentExpenses = (limit = 6) =>
  unwrap<Expense[]>(supabase.from('expenses').select(COLUMNS).order('created_at', { ascending: false }).limit(limit))

export const getExpense = (id: string) => unwrap<Expense>(supabase.from('expenses').select(COLUMNS).eq('id', id).single())

export const createExpense = (groupId: string, idempotencyKey: string, expense: ExpensePayload) =>
  unwrap<string>(supabase.rpc('create_expense', { p_group_id: groupId, p_idempotency_key: idempotencyKey, p_expense: expense }))

export const updateExpense = (id: string, expense: ExpensePayload, expectedUpdatedAt: string) =>
  unwrap<null>(supabase.rpc('update_expense', { p_expense_id: id, p_expense: expense, p_expected_updated_at: expectedUpdatedAt }))

export const deleteExpense = (id: string) => unwrap<null>(supabase.rpc('delete_expense', { p_expense_id: id }))

/** Saves a new expense, uploading its receipt first. Safe to repeat with the same id. */
export async function saveNewExpense(item: Pick<QueuedExpense, 'id' | 'groupId' | 'payload' | 'receipt'>): Promise<string> {
  const receipt_url = item.receipt ? await uploadReceipt(item.groupId, item.id, item.receipt) : null
  return createExpense(item.groupId, item.id, { ...item.payload, receipt_url })
}

export async function sendQueuedExpense(item: QueuedExpense): Promise<SendResult> {
  try {
    await saveNewExpense(item)
    return { ok: true }
  } catch (e) {
    const error = toAppError(e)
    return { ok: false, retryable: error.retryable, error: error.message }
  }
}
