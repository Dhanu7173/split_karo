-- Row Level Security, privileges, storage and realtime.
--
-- Model: clients may READ what the policies allow. The only direct writes are
-- a user's own profile, an admin's trip settings, and a user's own
-- notifications. Everything that touches membership or money goes through the
-- SECURITY DEFINER functions in the next migration, because rules such as
-- "splits add up to the amount" span several rows and cannot be a policy.

-- SECURITY DEFINER so policies on group_members do not recurse into themselves.
create function private.is_group_member(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = (select auth.uid()) and status = 'active')
$$;

create function private.is_group_admin(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = (select auth.uid()) and status = 'active' and role = 'admin')
$$;

create function private.can_view_expense(p_expense_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.expenses e
    join public.group_members m on m.group_id = e.group_id
    where e.id = p_expense_id and m.user_id = (select auth.uid()) and m.status = 'active')
$$;

-- Former members stay visible to the trip so history keeps its names.
create function private.shares_group_with(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members me
    join public.group_members other on other.group_id = me.group_id
    where me.user_id = (select auth.uid()) and me.status = 'active' and other.user_id = p_user_id)
$$;

-- Storage paths are untrusted text, so a bad uuid must be null rather than an error.
create function private.try_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return p_text::uuid;
exception when invalid_text_representation then
  return null;
end $$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.expense_payments enable row level security;
alter table public.settlements enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- Privileges: start from nothing, then grant exactly what the app uses.
revoke all on public.profiles, public.groups, public.group_members, public.expenses,
  public.expense_splits, public.expense_payments, public.settlements,
  public.notifications, public.activity_logs from anon, authenticated;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function
  private.is_group_member(uuid), private.is_group_admin(uuid), private.can_view_expense(uuid),
  private.shares_group_with(uuid), private.try_uuid(text), private.currency_exponent(text)
  to authenticated;
-- Server-side jobs write rows directly and still evaluate the currency checks.
grant usage on schema private to service_role;
grant execute on function private.currency_exponent(text) to service_role;

-- phone is left out: trip members can read each other's profile row, but not
-- the phone number. Owners read theirs through get_my_profile().
grant select (id, full_name, email, avatar_url, preferred_currency, created_at, updated_at)
  on public.profiles to authenticated;
grant update (full_name, avatar_url, phone, preferred_currency) on public.profiles to authenticated;
grant select on public.groups, public.group_members, public.expenses, public.expense_splits,
  public.expense_payments, public.settlements, public.notifications, public.activity_logs to authenticated;
grant update (name, destination, description, cover_image, start_date, end_date, currency, status)
  on public.groups to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;

grant all on public.profiles, public.groups, public.group_members, public.expenses,
  public.expense_splits, public.expense_payments, public.settlements,
  public.notifications, public.activity_logs to service_role;

-- Policies -----------------------------------------------------------------
create policy "Read own profile and trip mates" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_group_with(id));
create policy "Update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Members read their groups" on public.groups for select to authenticated
  using (private.is_group_member(id));
create policy "Admins update group settings" on public.groups for update to authenticated
  using (private.is_group_admin(id)) with check (private.is_group_admin(id));

create policy "Members read the member list" on public.group_members for select to authenticated
  using (private.is_group_member(group_id));

create policy "Members read group expenses" on public.expenses for select to authenticated
  using (private.is_group_member(group_id));
create policy "Members read expense splits" on public.expense_splits for select to authenticated
  using (private.can_view_expense(expense_id));
create policy "Members read expense payments" on public.expense_payments for select to authenticated
  using (private.can_view_expense(expense_id));

create policy "Members read settlements" on public.settlements for select to authenticated
  using (private.is_group_member(group_id));

create policy "Read own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Mark own notifications" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Delete own notifications" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Members read activity" on public.activity_logs for select to authenticated
  using (private.is_group_member(group_id));

-- Storage ------------------------------------------------------------------
-- avatars and group-images are public-read under random file names, so an
-- invitee can see a cover before joining. receipts is private.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('group-images', 'group-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- avatars/{user_id}/{file}, group-images/{user_id}/{file}, receipts/{group_id}/{file}
create policy "TripSplit upload own images" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'group-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "TripSplit read own images" on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'group-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "TripSplit delete own images" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'group-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "TripSplit members upload receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts'
    and private.is_group_member(private.try_uuid((storage.foldername(name))[1])));
create policy "TripSplit members read receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts'
    and private.is_group_member(private.try_uuid((storage.foldername(name))[1])));
create policy "TripSplit uploader deletes receipts" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and owner_id = (select auth.uid())::text
    and private.is_group_member(private.try_uuid((storage.foldername(name))[1])));

-- Realtime -----------------------------------------------------------------
-- Every change to a trip writes one activity_logs row in the same transaction,
-- so clients follow that table (RLS applies) instead of five. It also covers
-- deletes, which postgres_changes cannot filter by RLS.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;
alter publication supabase_realtime add table public.activity_logs, public.notifications;
