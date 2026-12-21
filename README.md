# TripSplit

A mobile-first PWA for splitting trip expenses with friends. React + TypeScript on the front, Supabase behind it, deployed on Netlify.

## Set up

Needs Node 22+ and the Supabase CLI.

```sh
npm install
cp .env.example .env          # fill in the project URL and publishable key

supabase login
supabase link --project-ref ttsatnnoexupsxsyunvo
supabase db push              # creates tables, policies, functions and buckets

npm run dev
```

| Variable | What it is |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key. Safe in the browser; Row Level Security protects the data |
| `VITE_CONTACT_EMAIL` | Contact address shown publicly on `/privacy` and `/delete-account` |

Never put the `service_role` / `sb_secret_` key in this app. Nothing here needs it.

## Deploy to Netlify

`netlify.toml` holds the build command, SPA redirect, security headers and the two variables above. Import the repository in Netlify, or run `npx netlify-cli deploy --build --prod`.

Then, in the Supabase dashboard:

1. **Authentication > URL Configuration**: set Site URL to the Netlify URL, and add `https://YOUR-SITE.netlify.app/**` and `http://localhost:5173/**` as redirect URLs. Confirmation, password reset and Google links depend on this.
2. **Authentication > Emails > SMTP**: connect an email provider. The built-in sender is only meant for trying things out and allows a few emails an hour.
3. **Authentication > Providers > Google** (optional): add a client ID and secret. The "Continue with Google" button appears once this is on.

`supabase/config.toml` is for local development. Do not `supabase config push` it over the hosted settings.

## Tests

```sh
npm test           # everything
npm run test:unit  # money, splits, debts, offline queue, reports
npm run test:db    # the real migrations in PGlite: RLS, invitations, expenses, settlements
npm run typecheck && npm run lint
```

The database tests need no Docker or network.

## How it works

**Money.** Amounts are integer minor units in TypeScript and `NUMERIC` in Postgres, never floats. Remainders go to the largest fractions, so splits always add up. Currencies are kept apart and never converted.

**Writes.** Clients can read what RLS allows, but expenses, payments and membership change only through the functions in `supabase/migrations/*_functions.sql`. Each one checks the caller, validates the whole payload again, writes the audit log and sends notifications in one transaction.

**Balances.** Net = paid − share + payments sent − payments received, computed in SQL for screens and in `balanceCalculator.ts` for reports. A test checks that the two agree.

**Settlements.** A payment recorded by the payer stays pending until the receiver confirms it. One recorded by the receiver counts at once, because they are the person who can confirm it. Payments cannot exceed what is outstanding, pending ones included, so a debt cannot be paid twice.

**Realtime.** Every change writes an `activity_logs` row in the same transaction. Clients subscribe to that table and refetch.

**Offline.** The service worker caches only the app shell. Trip data and the pending-expense queue live in IndexedDB; the trip data is wiped on sign-out. Each new expense carries an idempotency key, so resending one never creates a duplicate.

### Rules worth knowing

- Only the person who added an expense can edit or delete it; admins cannot.
- Expenses are frozen once a trip is completed, or once someone on the expense has left.
- Leaving or removing someone requires a zero balance and no pending payment. Removal also resets the invite link.
- Only an admin can delete a trip, and only once every balance is zero. Someone alone on a trip can delete it at any time.
- Deleting an account erases the person but keeps shared expenses under "Deleted user". Others can clear a balance with a deleted account without confirmation. Deleting a user in the Supabase dashboard does the same, apart from their image files.
- Phone numbers are visible only to their owner.
- Avatars and trip covers are readable by anyone with their random URL. Receipts are private to the trip.

## Layout

```
src/components   UI by feature; ui/ is shadcn
src/services     business logic and Supabase calls, no React
src/hooks        TanStack Query hooks, realtime, online status
src/contexts     auth session, offline sync
src/pages, src/routes
supabase/migrations   schema, security, functions
tests/unit, tests/db
```
