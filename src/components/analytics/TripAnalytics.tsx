import { format, parseISO } from 'date-fns'
import { ChartNoAxesColumn, Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { OptionSelect } from '@/components/common/Field'
import { Money } from '@/components/common/Money'
import { EmptyState, QueryView } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useLedger } from '@/hooks/useExpenses'
import { useNames, useSettlements } from '@/hooks/useTrips'
import { currencyDecimals } from '@/lib/currencies'
import { analyse, currenciesByUse } from '@/services/analyticsService'
import { expensesCsv, groupSummaryCsv, memberReportCsv } from '@/services/reportService'
import type { Expense, GroupMember, GroupSummary } from '@/types'
import { formatDate } from '@/utils/dates'
import { downloadCsv } from '@/utils/download'
import { formatMoney, toMinor } from '@/utils/money'

const AXIS = { fontSize: 12, fill: 'var(--muted-foreground)' }

export function TripAnalytics({ group, members }: { group: GroupSummary; members: GroupMember[] }) {
  const ledger = useLedger(group.id)
  const expenses = ledger.data ?? []
  return (
    <QueryView query={ledger}>
      {expenses.length ? <Report group={group} members={members} expenses={expenses} /> : <EmptyState icon={ChartNoAxesColumn} title="Nothing to analyse yet">Charts and exports appear after the first expense.</EmptyState>}
    </QueryView>
  )
}

function Report({ group, members, expenses }: { group: GroupSummary; members: GroupMember[]; expenses: Expense[] }) {
  const { nameOf, fullNameOf } = useNames()
  const settlements = useSettlements().data?.filter((s) => s.group_id === group.id) ?? []
  const currencies = currenciesByUse(expenses)
  const [chosen, setChosen] = useState(currencies[0])
  const currency = currencies.includes(chosen) ? chosen : currencies[0]
  const a = analyse(expenses, currency)
  const unit = 10 ** currencyDecimals(currency)
  // Recharts receives minor units; every label goes through these formatters.
  const full = (v: unknown) => formatMoney(Number(v), currency)
  const compact = (v: unknown) => formatMoney(Number(v), currency, { compact: true })
  const tooltip = { cursor: { fill: 'var(--muted)' }, contentStyle: { borderRadius: 12, border: '1px solid var(--border)', fontSize: 14 }, itemStyle: { color: 'var(--foreground)' } }
  const people = a.byMember.map((m) => ({ ...m, name: nameOf(m.userId).split(' ')[0] }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        {currencies.length > 1 && <div className="w-56"><OptionSelect aria-label="Currency" value={currency} onChange={setChosen} options={currencies.map((c) => ({ value: c, label: `Expenses in ${c}` }))} /></div>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" className="ml-auto"><Download /> Export</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => downloadCsv(`${group.name} expenses`, expensesCsv(expenses, fullNameOf))}>All expenses (CSV)</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => downloadCsv(`${group.name} summary`, groupSummaryCsv(group.name, expenses, settlements, fullNameOf))}>Trip summary (CSV)</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Member report (CSV)</DropdownMenuLabel>
            {members.map((m) => <DropdownMenuItem key={m.id} onSelect={() => downloadCsv(`${group.name} ${m.profile.full_name}`, memberReportCsv(group.name, m.user_id, expenses, settlements, fullNameOf))}>{nameOf(m.user_id)}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <dl className="surface grid sm:grid-cols-3 sm:divide-x max-sm:divide-y">
        <div className="p-5"><dt className="text-sm text-muted-foreground">Total spent</dt><dd className="mt-1 font-display text-3xl font-semibold"><Money amount={a.total} currency={currency} /></dd><dd className="text-sm text-muted-foreground">{a.count} {a.count === 1 ? 'expense' : 'expenses'}</dd></div>
        <div className="p-5"><dt className="text-sm text-muted-foreground">Average per day</dt><dd className="mt-1 font-display text-3xl font-semibold"><Money amount={a.averagePerDay} currency={currency} /></dd><dd className="text-sm text-muted-foreground">over {a.days} {a.days === 1 ? 'day' : 'days'}</dd></div>
        {a.highest && <div className="min-w-0 p-5"><dt className="text-sm text-muted-foreground">Highest expense</dt><dd className="mt-1 font-display text-3xl font-semibold"><Money amount={toMinor(a.highest.amount, currency)} currency={currency} /></dd><dd className="truncate text-sm"><Link className="text-primary hover:underline" to={`/trips/${group.id}/expenses/${a.highest.id}`}>{a.highest.title}</Link></dd></div>}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Chart title="By category" height={a.byCategory.length * 44 + 8} table={[['Category', 'Amount'], ...a.byCategory.map((c) => [c.label, full(c.amount)])]}>
          <BarChart data={a.byCategory} layout="vertical" margin={{ left: 0, right: 64, top: 0, bottom: 0 }} accessibilityLayer>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="label" width={112} tickLine={false} axisLine={false} tick={{ ...AXIS, fontSize: 13 }} />
            <Tooltip {...tooltip} formatter={(v) => [full(v), 'Spent']} />
            <Bar dataKey="amount" fill="var(--chart-1)" barSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false}>
              <LabelList dataKey="amount" position="right" formatter={compact} style={{ fontSize: 12, fontWeight: 600, fill: 'var(--foreground)' }} />
            </Bar>
          </BarChart>
        </Chart>
        <Chart title="By member" height={Math.max(200, people.length * 64 + 48)} table={[['Member', 'Paid', 'Share'], ...a.byMember.map((m) => [nameOf(m.userId), full(m.paid), full(m.share)])]}>
          <BarChart data={people} layout="vertical" barGap={2} margin={{ left: 0, right: 64, top: 0, bottom: 0 }} accessibilityLayer>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={84} tickLine={false} axisLine={false} tick={{ ...AXIS, fontSize: 13 }} />
            <Tooltip {...tooltip} formatter={(v, name) => [full(v), name]} />
            <Legend itemSorter={null} verticalAlign="top" align="left" height={32} iconType="circle" iconSize={9} formatter={(text) => <span className="text-sm text-foreground">{text}</span>} />
            {([['paid', 'Paid', 'var(--chart-1)'], ['share', 'Own share', 'var(--chart-2)']] as const).map(([key, name, fill]) => (
              <Bar key={key} dataKey={key} name={name} fill={fill} barSize={14} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                <LabelList dataKey={key} position="right" formatter={compact} style={{ fontSize: 12, fill: 'var(--foreground)' }} />
              </Bar>
            ))}
          </BarChart>
        </Chart>
      </div>
      <Chart title="By date" height={240} table={[['Date', 'Amount'], ...a.byDate.map((d) => [formatDate(d.date), full(d.amount)])]}>
        <BarChart data={a.byDate} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="date" tickFormatter={(d: string) => format(parseISO(d), 'd MMM')} tickLine={false} axisLine={false} tick={AXIS} minTickGap={16} />
          <YAxis width={56} tickFormatter={compact} tickLine={false} axisLine={false} tick={AXIS} allowDecimals={unit === 1} />
          <Tooltip {...tooltip} labelFormatter={(d) => formatDate(String(d))} formatter={(v) => [full(v), 'Spent']} />
          <Bar dataKey="amount" fill="var(--chart-1)" maxBarSize={36} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </Chart>
    </div>
  )
}

/** A chart with the same figures available as a table. */
function Chart({ title, height, table, children }: { title: string; height: number; table: string[][]; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false)
  const [head, ...rows] = table
  return (
    <section className="surface min-w-0 p-5">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><Button variant="ghost" size="sm" onClick={() => setAsTable((t) => !t)}>{asTable ? 'Show chart' : 'Show table'}</Button></div>
      {asTable ? (
        <table className="money w-full text-sm">
          <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={`pb-2 font-medium text-muted-foreground ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r[0]} className="border-t">{r.map((c, i) => <td key={i} className={`py-2 ${i ? 'text-right font-semibold' : ''}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      ) : <div style={{ height }}><ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer></div>}
    </section>
  )
}
