import { fetchAll, supabase, unwrap } from '@/lib/supabase'
import type { PaymentMethod, Settlement } from '@/types'

/** Payments in all my trips, newest first. */
export const listSettlements = () =>
  fetchAll<Settlement>((from, to) => supabase.from('settlements').select('*').order('created_at', { ascending: false }).order('id').range(from, to))

export interface SettlementInput {
  groupId: string
  idempotencyKey: string
  paidBy: string
  paidTo: string
  amount: string
  currency: string
  method: PaymentMethod
  date: string
  notes: string
}

export const recordSettlement = (s: SettlementInput) =>
  unwrap<string>(supabase.rpc('record_settlement', {
    p_group_id: s.groupId, p_idempotency_key: s.idempotencyKey, p_paid_by: s.paidBy, p_paid_to: s.paidTo,
    p_amount: s.amount, p_currency: s.currency, p_payment_method: s.method, p_payment_date: s.date, p_notes: s.notes,
  }))

export const respondSettlement = (id: string, action: 'confirm' | 'reject' | 'cancel') =>
  unwrap<null>(supabase.rpc('respond_settlement', { p_settlement_id: id, p_action: action }))
