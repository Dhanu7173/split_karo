import { ArrowLeft } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · TripSplit` : 'TripSplit'
  }, [title])
}

export function Page({ title, back, actions, narrow, children }: { title: string; back?: string; actions?: ReactNode; narrow?: boolean; children: ReactNode }) {
  useTitle(title)
  return (
    <div className={cn('mx-auto w-full', narrow ? 'max-w-2xl' : 'max-w-5xl')}>
      <header className="mb-5 flex min-h-11 items-center gap-2">
        {back && <Link to={back} aria-label="Back" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-accent"><ArrowLeft className="size-5" /></Link>}
        <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {actions}
      </header>
      {children}
    </div>
  )
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-3', className)}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
