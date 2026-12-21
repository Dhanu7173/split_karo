import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CONTACT_EMAIL, PublicPage } from '@/components/layout/PublicPage'

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3"><h2 className="text-xl font-semibold">{title}</h2>{children}</section>
)
const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>

export default function PrivacyPage() {
  return (
    <PublicPage title="Privacy policy">
      <div className="space-y-8 leading-relaxed">
        <p className="text-muted-foreground">Last updated 21 December 2026</p>
        <p>TripSplit helps friends split trip expenses. It has no ads and no analytics trackers, and your data is not sold.</p>
        <Part title="What we store">
          <List>
            <li><b>Your account:</b> name, email address and preferred currency. A phone number and photo if you add them. If you use Google, we receive your name, email and photo from Google.</li>
            <li><b>Your trips:</b> trip details, members, expenses, splits, payments you record, notes, and photos of receipts and trips.</li>
            <li><b>A history of changes</b> to each trip, so members can see who changed what.</li>
          </List>
          <p>TripSplit does not move money and never asks for card or bank details. Photos are resized before upload, which also removes the location stored in them.</p>
        </Part>
        <Part title="Who can see it">
          <List>
            <li>Members of a trip see that trip’s expenses, payments, receipts and history, and each other’s name, email and photo.</li>
            <li>Only you can see your phone number.</li>
            <li>Anyone with an invite link who signs in sees the trip’s name, destination, dates, cover photo, number of members and who created it.</li>
            <li>Profile and cover photos have long random addresses, and open for anyone who has the address. Receipts do not.</li>
          </List>
        </Part>
        <Part title="Where it is kept">
          <List>
            <li><b>Supabase</b> holds the database, files and sign-in, in Ireland (EU).</li>
            <li><b>Netlify</b> delivers the website.</li>
            <li><b>Google</b> is involved only if you choose to sign in with Google.</li>
          </List>
          <p>These providers handle technical data such as IP addresses to run and protect their services.</p>
        </Part>
        <Part title="On your device">
          <p>TripSplit keeps you signed in and stores a copy of your trips so it works offline. Signing out removes the copy. Expenses that have not synced yet stay on the device until they are sent or you discard them. There are no advertising cookies.</p>
        </Part>
        <Part title="How long we keep it">
          <p>We keep your data while you have an account. When you delete it, your name, email, phone number, photo and sign-in are erased. Expenses and payments you shared with others stay in their trips under “Deleted user”, because they are their records too. That includes notes and receipt photos. Remove anything private from them first.</p>
          <p>An admin can delete a whole trip once everyone is settled. Copies may remain in our providers’ backups and logs for a limited time.</p>
        </Part>
        <Part title="Your choices">
          <p>You can correct your details on your profile, export a trip’s expenses from its Analytics tab, and <Link to="/delete-account" className="font-medium text-primary underline underline-offset-4">delete your account</Link> at any time.</p>
          {CONTACT_EMAIL && <p>For anything else, including a request for your data, write to <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary underline underline-offset-4">{CONTACT_EMAIL}</a>.</p>}
        </Part>
      </div>
    </PublicPage>
  )
}
