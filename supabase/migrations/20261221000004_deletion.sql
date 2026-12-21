-- Account deletion and trip deletion.
--
-- Deleting an account erases the person but keeps the shared ledger, because
-- it is also their friends' record: the profile row stays as "Deleted user"
-- wherever expenses or payments still point at it.

alter table public.profiles add column deleted_at timestamptz;
grant select (deleted_at) on public.profiles to authenticated;
-- The profile must be able to outlive the login. A trigger replaces the cascade.
alter table public.profiles drop constraint profiles_id_fkey;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in
  ('member_joined','member_removed','expense_added','expense_updated','expense_deleted',
   'settlement_recorded','settlement_updated','group_invitation','trip_deleted'));

-- An access token outlives its account by up to an hour; refuse it meanwhile.
create or replace function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and deleted_at is null) then
    raise exception 'Please sign in first.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
alter policy "Update own profile" on public.profiles
  using (id = (select auth.uid()) and deleted_at is null) with check (id = (select auth.uid()));

create function private.is_deleted_member(p_group_id uuid, p_user_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.group_members m join public.profiles p on p.id = m.user_id
    where m.group_id = p_group_id and m.user_id = p_user_id and p.deleted_at is not null)
$$;

-- Trip deletion ------------------------------------------------------------
-- Files can only be removed through the Storage API, so the person who deleted
-- a trip keeps the right to clear out its receipts folder, and nothing else.
create table public.trip_purges (
  group_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index trip_purges_user_idx on public.trip_purges (user_id);
alter table public.trip_purges enable row level security;
revoke all on public.trip_purges from anon, authenticated;
grant select, delete on public.trip_purges to authenticated;
grant all on public.trip_purges to service_role;
create policy "Read own purges" on public.trip_purges for select to authenticated using (user_id = (select auth.uid()));
create policy "Finish own purges" on public.trip_purges for delete to authenticated using (user_id = (select auth.uid()));

create function private.may_purge(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_purges where group_id = p_group_id and user_id = (select auth.uid()))
$$;
create policy "TripSplit find receipts of deleted trip" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.may_purge(private.try_uuid((storage.foldername(name))[1])));
create policy "TripSplit clear receipts of deleted trip" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and private.may_purge(private.try_uuid((storage.foldername(name))[1])));

create function public.delete_group(p_group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
begin
  if not private.is_group_admin(p_group_id) then
    raise exception 'Only an admin can delete the trip.' using errcode = '42501';
  end if;
  -- Everyone loses the record of who owes what, so nothing may be open.
  if exists (select 1 from public.group_members where group_id = p_group_id and status = 'active' and user_id <> v_user) then
    if exists (select 1 from private.balances(array[p_group_id]) b where b.net <> 0) then
      raise exception 'Someone still owes money on this trip. Settle all balances before deleting it.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.settlements where group_id = p_group_id and status = 'pending') then
      raise exception 'A payment is still waiting for confirmation. Resolve it first.' using errcode = 'P0001';
    end if;
  end if;
  -- No group_id: rows that point at the trip disappear with it.
  insert into public.notifications (user_id, type, title, message)
    select user_id, 'trip_deleted', v_group.name, private.user_name(v_user) || ' deleted this trip'
    from public.group_members where group_id = p_group_id and status = 'active' and user_id <> v_user;
  insert into public.trip_purges (group_id, user_id) values (p_group_id, v_user);
  delete from public.groups where id = p_group_id;
end $$;

-- Account deletion ---------------------------------------------------------
-- Runs for deletions from the app and from the Supabase dashboard alike.
create function private.erase_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := old.id;
  v_name text := private.user_name(old.id);
  v_group uuid;
  v_payment public.settlements;
begin
  for v_group in
    select g.id from public.groups g join public.group_members m on m.group_id = g.id
    where m.user_id = v_id and m.status = 'active' order by g.id for update of g
  loop
    if not exists (select 1 from public.group_members where group_id = v_group and status = 'active' and user_id <> v_id) then
      delete from public.groups where id = v_group;
      continue;
    end if;
    -- Nobody is left to confirm these; the payer can record them again.
    for v_payment in
      update public.settlements set status = 'cancelled'
      where group_id = v_group and paid_to = v_id and status = 'pending' returning *
    loop
      perform private.log_activity(v_group, 'settlement_cancelled', 'settlement', v_payment.id, jsonb_build_object(
        'paid_by', v_payment.paid_by, 'paid_to', v_payment.paid_to, 'amount', v_payment.amount, 'currency', v_payment.currency));
    end loop;
    update public.group_members set status = 'left', role = 'member' where group_id = v_group and user_id = v_id;
    -- A trip always keeps an admin: the longest-standing member takes over.
    if not exists (select 1 from public.group_members where group_id = v_group and status = 'active' and role = 'admin') then
      update public.group_members set role = 'admin' where id = (
        select id from public.group_members where group_id = v_group and status = 'active' order by joined_at, id limit 1);
    end if;
    insert into public.activity_logs (group_id, user_id, action, entity_type, entity_id, metadata)
      values (v_group, v_id, 'member_deleted', 'member', v_id, '{}');
    insert into public.notifications (user_id, group_id, type, title, message, link)
      select m.user_id, v_group, 'member_removed', g.name, 'A member deleted their account', '/trips/' || v_group || '/members'
      from public.group_members m join public.groups g on g.id = m.group_id where m.group_id = v_group and m.status = 'active';
  end loop;

  -- Their name also sits in log entries and in notifications others received.
  update public.activity_logs set metadata = metadata || '{"name": "Deleted user"}'
    where entity_type = 'member' and entity_id = v_id and metadata ? 'name';
  delete from public.notifications where position(v_name in message) > 0
    and group_id in (select group_id from public.group_members where user_id = v_id);
  update public.groups set cover_image = null where position('/group-images/' || v_id || '/' in cover_image) > 0;
  delete from public.notifications where user_id = v_id;

  begin
    delete from public.profiles where id = v_id;
  exception when foreign_key_violation or restrict_violation then
    update public.profiles set full_name = 'Deleted user', email = '', avatar_url = null, phone = null, deleted_at = now()
      where id = v_id;
  end;
  return old;
end $$;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function private.erase_user();

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = private.require_user();
end $$;

-- Settling with a deleted account ------------------------------------------
-- Only two changes from the original: a deleted member may be the other side,
-- and a payment to one completes at once.
create or replace function public.record_settlement(
  p_group_id uuid, p_idempotency_key uuid, p_paid_by uuid, p_paid_to uuid, p_amount numeric, p_currency text,
  p_payment_method text, p_payment_date date, p_notes text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
  v_id uuid;
  v_exp int := private.currency_exponent(p_currency);
  v_debt numeric;
  v_credit numeric;
  v_status text;
begin
  if p_idempotency_key is null then
    raise exception 'Missing submission key.' using errcode = 'P0001';
  end if;
  select id into v_id from public.settlements where created_by = v_user and idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  if p_paid_by is null or p_paid_to is null or v_user not in (p_paid_by, p_paid_to) then
    raise exception 'You can only record payments you made or received.' using errcode = '42501';
  end if;
  if p_paid_by = p_paid_to then
    raise exception 'Choose two different people.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(array[p_paid_by, p_paid_to]) u
      where not private.is_active_member(p_group_id, u) and not private.is_deleted_member(p_group_id, u)) then
    raise exception 'Both people must be current members of the trip.' using errcode = 'P0001';
  end if;
  if v_exp is null or p_amount is null or p_amount <= 0 or p_amount = 'NaN' or p_amount <> round(p_amount, v_exp) then
    raise exception 'Enter a valid amount.' using errcode = 'P0001';
  end if;

  -- Cap at what is really outstanding, counting payments still awaiting
  -- confirmation. This is what stops one debt from being paid twice.
  select -coalesce((select b.net from private.balances(array[p_group_id]) b
                    where b.user_id = p_paid_by and b.currency = p_currency), 0)
         - coalesce((select sum(amount) from public.settlements where group_id = p_group_id
                     and paid_by = p_paid_by and currency = p_currency and status = 'pending'), 0),
         coalesce((select b.net from private.balances(array[p_group_id]) b
                   where b.user_id = p_paid_to and b.currency = p_currency), 0)
         - coalesce((select sum(amount) from public.settlements where group_id = p_group_id
                     and paid_to = p_paid_to and currency = p_currency and status = 'pending'), 0)
    into v_debt, v_credit;
  if least(v_debt, v_credit) <= 0 then
    raise exception 'Nothing is outstanding between these two people. This payment may already be recorded.' using errcode = 'P0001';
  end if;
  if p_amount > least(v_debt, v_credit) then
    raise exception 'That is more than the % outstanding.', private.money(least(v_debt, v_credit), p_currency) using errcode = 'P0001';
  end if;

  -- The receiver is the only one who can vouch that money arrived. When they
  -- record it, that is the confirmation; when the payer does, it waits.
  -- A deleted account can never confirm, so clearing a balance with one counts at once.
  v_status := case when v_user = p_paid_to or private.is_deleted_member(p_group_id, p_paid_to) then 'completed' else 'pending' end;
  insert into public.settlements (group_id, paid_by, paid_to, amount, currency, payment_method, status,
                                  payment_date, notes, created_by, idempotency_key)
  values (p_group_id, p_paid_by, p_paid_to, p_amount, p_currency, p_payment_method, v_status,
          coalesce(p_payment_date, current_date), btrim(coalesce(p_notes, '')), v_user, p_idempotency_key)
  returning id into v_id;

  perform private.log_activity(p_group_id, 'settlement_recorded', 'settlement', v_id, jsonb_build_object(
    'paid_by', p_paid_by, 'paid_to', p_paid_to, 'amount', p_amount, 'currency', p_currency, 'status', v_status));
  perform private.notify_group(p_group_id, 'settlement_recorded', v_group.name,
    private.user_name(p_paid_by) || ' paid ' || private.user_name(p_paid_to) || ' ' || private.money(p_amount, p_currency)
      || case when v_status = 'pending' then ' · awaiting confirmation' else '' end,
    '/trips/' || p_group_id || '/settlements');
  return v_id;
end $$;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.may_purge(uuid) to authenticated;
revoke execute on function public.delete_group(uuid), public.delete_my_account() from public, anon;
grant execute on function public.delete_group(uuid), public.delete_my_account() to authenticated;
