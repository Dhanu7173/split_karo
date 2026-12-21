import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTitle } from '@/components/common/Page'
import { Logo } from './AppLayout'

export const CONTACT_EMAIL = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim()

/** Pages anyone can open, signed in or not. */
export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title)
  return (
    <div className="mx-auto max-w-2xl px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-20">
      <Link to="/" className="inline-block"><Logo /></Link>
      <main className="mt-10"><h1 className="mb-6 text-3xl font-semibold tracking-tight">{title}</h1>{children}</main>
    </div>
  )
}
