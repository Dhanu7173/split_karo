import { useQuery } from '@tanstack/react-query'
import { CalendarDays, MapPin, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Field } from '@/components/common/Field'
import { Page } from '@/components/common/Page'
import { QueryView } from '@/components/common/States'
import { TripCover } from '@/components/groups/TripCover'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTripMutation } from '@/hooks/useTrips'
import { getInvitePreview, joinGroup } from '@/services/groupService'
import { formatRange } from '@/utils/dates'

export default function JoinPage() {
  const { code } = useParams()
  return <Page title="Join a trip" back="/trips" narrow>{code ? <Invitation code={code} /> : <EnterCode />}</Page>
}

function EnterCode() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const code = text.replace(/[^0-9a-z]/gi, ''); if (code) void navigate(`/join/${code}`) }}>
      <Field label="Invite code" hint="Ask someone on the trip. It is on their Members tab.">{(p) => <Input {...p} autoFocus autoCapitalize="characters" autoComplete="off" placeholder="A1B2-C3D4-E5F6" className="h-14 font-mono text-xl tracking-wider md:text-xl" value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <Button type="submit" disabled={!text.trim()}>Find trip</Button>
    </form>
  )
}

function Invitation({ code }: { code: string }) {
  const navigate = useNavigate()
  const preview = useQuery({ queryKey: ['invite', code], queryFn: () => getInvitePreview(code), staleTime: 0, gcTime: 0 })
  const join = useTripMutation(() => joinGroup(code), { success: 'You are in', onSuccess: (id) => void navigate(`/trips/${id}`, { replace: true }) })
  const trip = preview.data
  return (
    <QueryView query={preview} rows={2}>
      {trip && (
        <div className="surface">
          <div className="h-40 overflow-hidden rounded-t-2xl"><TripCover id={trip.group_id} image={trip.cover_image} /></div>
          <div className="space-y-2 p-5">
            <p className="text-sm text-muted-foreground">{trip.invited_by}’s trip</p>
            <h2 className="text-2xl font-semibold">{trip.name}</h2>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {trip.destination && <span className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{trip.destination}</span>}
              <span className="flex items-center gap-1.5"><CalendarDays className="size-4" aria-hidden />{formatRange(trip.start_date, trip.end_date)}</span>
              <span className="flex items-center gap-1.5"><Users className="size-4" aria-hidden />{trip.member_count} {trip.member_count === 1 ? 'member' : 'members'}</span>
            </p>
          </div>
          <div className="perforated p-5">
            {trip.already_member ? <Button className="w-full" onClick={() => void navigate(`/trips/${trip.group_id}`, { replace: true })}>Open trip</Button>
              : trip.status === 'completed' ? <p className="text-center text-muted-foreground">This trip is completed and no longer accepts members.</p>
              : <Button className="w-full" disabled={join.isPending} onClick={() => join.mutate(undefined)}>{join.isPending ? 'Joining…' : 'Join trip'}</Button>}
          </div>
        </div>
      )}
    </QueryView>
  )
}
