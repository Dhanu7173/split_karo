import { TripAnalytics } from '@/components/analytics/TripAnalytics'
import { useTripContext } from './TripLayout'

export default function TripAnalyticsPage() {
  const { group, members } = useTripContext()
  return <TripAnalytics group={group} members={members} />
}
