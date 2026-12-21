import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

const TINTS = ['bg-[#d5e8e3] text-[#0f4c45]', 'bg-[#fbe5bd] text-[#5c3b00]', 'bg-[#f6d9cb] text-[#7a2d0a]', 'bg-[#d9e2f2] text-[#233e6b]', 'bg-[#e8dcef] text-[#55306b]']
export const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

export function UserAvatar({ id = '', name, url, className }: { id?: string; name: string; url?: string | null; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')
  return (
    <Avatar className={cn('size-10', className)}>
      {url && <AvatarImage src={url} alt="" className="object-cover" referrerPolicy="no-referrer" />}
      <AvatarFallback className={cn('text-[0.8em] font-semibold', TINTS[hash(id || name) % TINTS.length])} aria-hidden>{initials}</AvatarFallback>
    </Avatar>
  )
}
