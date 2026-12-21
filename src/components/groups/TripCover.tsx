import { hash } from '@/components/common/UserAvatar'
import { cn } from '@/lib/utils'

const SKIES = [
  ['#0f4c45', '#2f8f7f', '#f7b23b'], ['#23406e', '#5b87bd', '#f6c9a8'], ['#7a2f14', '#d0703c', '#fbd9a0'], ['#4a3268', '#9c6fae', '#f7c4b0'], ['#1d5a6b', '#63aeb5', '#f4e3b2'],
]

/** The trip's photo, or a small landscape generated from its id. */
export function TripCover({ id, image, className }: { id: string; image: string | null; className?: string }) {
  if (image) return <img src={image} alt="" loading="lazy" className={cn('size-full object-cover', className)} />
  const h = hash(id)
  const [near, far, sun] = SKIES[h % SKIES.length]
  return (
    <svg viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice" aria-hidden className={cn('size-full', className)}>
      <rect width="400" height="160" fill={far} opacity=".45" />
      <circle cx={90 + (h % 220)} cy="62" r="26" fill={sun} />
      <path d={`M0 ${100 + (h % 12)} Q80 ${60 + (h % 25)} 170 96 T400 ${78 + (h % 20)} V160 H0Z`} fill={far} />
      <path d={`M0 134 Q120 ${92 + (h % 18)} 230 128 T400 ${112 + (h % 16)} V160 H0Z`} fill={near} />
    </svg>
  )
}
