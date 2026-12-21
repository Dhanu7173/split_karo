import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const root = join(import.meta.dirname, '../..')

export async function createDatabase() {
  const db = new PGlite()
  await db.exec(readFileSync(join(root, 'tests/db/supabase-shim.sql'), 'utf8'))
  const dir = join(root, 'supabase/migrations')
  for (const file of readdirSync(dir).sort()) {
    await db.exec(readFileSync(join(dir, file), 'utf8'))
  }
  return new TestDb(db)
}

export interface Line {
  user_id: string
  amount: number | string
  percentage?: number
  shares?: number
}

export class TestDb {
  private users = 0
  constructor(readonly raw: PGlite) {}

  async addUser(name: string) {
    const { rows } = await this.raw.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
      [`${name.toLowerCase()}${++this.users}@example.test`, { full_name: name }],
    )
    return rows[0].id
  }

  async email(userId: string) {
    const { rows } = await this.raw.query<{ email: string }>('select email from public.profiles where id = $1', [userId])
    return rows[0].email
  }

  /** Runs one statement the way PostgREST does: as the given role with JWT claims. */
  async as<T = Record<string, unknown>>(userId: string | null, sql: string, params: unknown[] = []) {
    return this.raw.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [userId ? JSON.stringify({ sub: userId }) : ''])
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`)
      return (await tx.query<T>(sql, params)).rows
    })
  }

  async createGroup(userId: string, name = 'Goa') {
    const [row] = await this.as<{ id: string }>(userId, `select public.create_group($1, 'Goa', '', null, null, 'INR') as id`, [name])
    const { rows } = await this.raw.query<{ invite_code: string }>('select invite_code from public.groups where id = $1', [row.id])
    return { id: row.id, code: rows[0].invite_code }
  }

  join(userId: string, code: string) {
    return this.as(userId, 'select public.join_group($1)', [code])
  }

  async addExpense(userId: string, groupId: string, overrides: Record<string, unknown> & { payments: Line[]; splits: Line[] }, key: string = crypto.randomUUID()) {
    const [row] = await this.as<{ id: string }>(userId, 'select public.create_expense($1, $2, $3) as id', [groupId, key, expense(overrides)])
    return row.id
  }

  settle(userId: string, groupId: string, from: string, to: string, amount: number, key: string = crypto.randomUUID()) {
    return this.as<{ id: string }>(userId, `select public.record_settlement($1, $2, $3, $4, $5, 'INR', 'cash', '2026-12-20') as id`, [groupId, key, from, to, amount])
  }

  async nets(userId: string, groupId: string) {
    const rows = await this.as<{ user_id: string; net: string }>(userId, 'select user_id, net from public.get_group_balances($1)', [groupId])
    return Object.fromEntries(rows.map((r) => [r.user_id, Number(r.net)]))
  }
}

export function expense(overrides: Record<string, unknown>) {
  return { title: 'Dinner', description: '', amount: 3000, currency: 'INR', category: 'food', expense_date: '2026-12-20', split_type: 'equal', receipt_url: null, ...overrides }
}
