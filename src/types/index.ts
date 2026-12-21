// Rows as PostgREST returns them. NUMERIC columns arrive as JSON numbers with
// at most two decimals; convert them with toMinor() before doing any maths.

export type ISODate = string
export type GroupStatus = 'active' | 'completed'
export type GroupRole = 'admin' | 'member'
export type SplitType = 'equal' | 'exact' | 'percentage' | 'shares'
export type SettlementStatus = 'pending' | 'completed' | 'rejected' | 'cancelled'
export type PaymentMethod = 'cash' | 'online'

export interface Profile {
  id: string
  full_name: string
  email: string
  avatar_url: string | null
  phone: string | null
  preferred_currency: string
  created_at: string
  updated_at: string
}

export type PersonSummary = Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_url'> & { deleted_at: string | null }

export interface GroupSummary {
  id: string
  name: string
  destination: string
  description: string
  cover_image: string | null
  start_date: ISODate | null
  end_date: ISODate | null
  currency: string
  invite_code: string
  created_by: string
  status: GroupStatus
  created_at: string
  updated_at: string
  my_role: GroupRole
  member_count: number
  /** Total spent, by currency code. */
  totals: Record<string, number>
}

export interface GroupMember {
  id: string
  group_id: string
  user_id: string
  role: GroupRole
  status: 'active' | 'left' | 'removed'
  joined_at: string
  profile: PersonSummary
}

export interface ExpensePayment {
  user_id: string
  paid_amount: number
}

export interface ExpenseSplit {
  user_id: string
  owed_amount: number
  percentage: number | null
  shares: number | null
}

export interface Expense {
  id: string
  group_id: string
  title: string
  description: string
  amount: number
  currency: string
  category: string
  paid_by: string
  created_by: string
  expense_date: ISODate
  split_type: SplitType
  receipt_url: string | null
  created_at: string
  updated_at: string
  payments: ExpensePayment[]
  splits: ExpenseSplit[]
}

export interface Settlement {
  id: string
  group_id: string
  paid_by: string
  paid_to: string
  amount: number
  currency: string
  payment_method: PaymentMethod
  status: SettlementStatus
  payment_date: ISODate
  notes: string
  created_by: string
  created_at: string
  updated_at: string
}

export interface AppNotification {
  id: string
  group_id: string | null
  title: string
  message: string
  type: string
  link: string | null
  is_read: boolean
  created_at: string
}

export interface ActivityLog {
  id: string
  group_id: string
  user_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, unknown>
  created_at: string
  actor: { full_name: string; avatar_url: string | null } | null
  group: { name: string } | null
}

export interface InvitePreview {
  group_id: string
  name: string
  destination: string
  cover_image: string | null
  start_date: ISODate | null
  end_date: ISODate | null
  status: GroupStatus
  invited_by: string
  member_count: number
  already_member: boolean
}

/** One person's position in one trip and one currency, in minor units. */
export interface Balance {
  groupId: string
  userId: string
  currency: string
  totalPaid: number
  totalShare: number
  settledOut: number
  settledIn: number
  /** Positive: others owe this person. Negative: this person owes. */
  net: number
}

/** Body of the create_expense / update_expense RPCs. Amounts are decimal strings. */
export interface ExpensePayload {
  title: string
  description: string
  amount: string
  currency: string
  category: string
  expense_date: ISODate
  split_type: SplitType
  receipt_url: string | null
  payments: { user_id: string; amount: string }[]
  splits: { user_id: string; amount: string; percentage?: number; shares?: number }[]
}
