import { useNavigate } from 'react-router-dom'
import { Page } from '@/components/common/Page'
import { ListSkeleton } from '@/components/common/States'
import { TripForm } from '@/components/groups/TripForm'
import { useProfile } from '@/hooks/useTrips'
import { invalidateTripData } from '@/lib/queryClient'
import { createGroup } from '@/services/groupService'

export default function CreateTripPage() {
  const navigate = useNavigate()
  const { data: profile, isPending, fetchStatus } = useProfile()
  return (
    <Page title="New trip" back="/trips" narrow>
      {isPending && fetchStatus === 'fetching' ? <ListSkeleton /> : (
        <TripForm submitLabel="Create trip"
          initial={{ name: '', destination: '', description: '', start_date: null, end_date: null, currency: profile?.preferred_currency ?? 'INR', cover_image: null }}
          onSubmit={async (input) => {
            const id = await createGroup(input)
            invalidateTripData()
            await navigate(`/trips/${id}/members`, { replace: true })
          }} />
      )}
    </Page>
  )
}
