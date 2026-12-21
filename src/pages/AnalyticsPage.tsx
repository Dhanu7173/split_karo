import { ChartNoAxesColumn } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { TripAnalytics } from '@/components/analytics/TripAnalytics'
import { OptionSelect } from '@/components/common/Field'
import { Page } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { useGroups, useMembers } from '@/hooks/useTrips'

export default function AnalyticsPage() {
  const groups = useGroups()
  const { data: members = [] } = useMembers()
  const [params, setParams] = useSearchParams()
  const group = groups.data?.find((g) => g.id === params.get('trip')) ?? groups.data?.[0]
  return (
    <Page title="Analytics" actions={group && <div className="w-44 sm:w-60"><OptionSelect aria-label="Trip" value={group.id} onChange={(id) => setParams({ trip: id }, { replace: true })} options={groups.data!.map((g) => ({ value: g.id, label: g.name }))} /></div>}>
      <QueryView query={groups}>
        {group ? <TripAnalytics key={group.id} group={group} members={members.filter((m) => m.group_id === group.id)} /> : <EmptyState icon={ChartNoAxesColumn} title="No trips yet">Analytics cover one trip at a time.</EmptyState>}
      </QueryView>
    </Page>
  )
}
