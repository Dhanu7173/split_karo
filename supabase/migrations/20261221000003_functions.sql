-- RPCs for everything that involves membership or money.
--
-- Errors meant for people use errcode P0001 (rule) or 42501 (not allowed);
-- the frontend shows their message as is.
-- Functions that depend on balances lock the group row first, so two members
-- acting at once cannot both pass the same check.

-- Internal helpers ---------------------------------------------------------
create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.lock_group(p_group_id uuid) returns public.groups
language plpgsql set search_path = '' as $$
declare v_group public.groups;
begin
  -- Same message for "missing" and "not yours", so ids cannot be probed.
  if not private.is_group_member(p_group_id) then
    raise exception 'Trip not found, or you are not a member of it.' using errcode = '42501';
  end if;
  select * into v_group from public.groups where id = p_group_id for update;
  -- Membership may have changed while waiting for the lock.
  if not private.is_group_member(p_group_id) then
    raise exception 'Trip not found, or you are not a member of it.' using errcode = '42501';
  end if;
  return v_group;
end $$;

create function private.user_name(p_user_id uuid) returns text
language sql stable set search_path = '' as $$
  select full_name from public.profiles where id = p_user_id
$$;

create function private.money(p_amount numeric, p_currency text) returns text
language sql immutable set search_path = '' as $$
  select p_currency || ' ' || btrim(to_char(p_amount,
    case when private.currency_exponent(p_currency) = 0 then 'FM999,999,999,990' else 'FM999,999,999,990.00' end))
$$;

create function private.log_activity(
  p_group_id uuid, p_action text, p_entity_type text, p_entity_id uuid, p_metadata jsonb default '{}'
) returns void language sql set search_path = '' as $$
  insert into public.activity_logs (group_id, user_id, action, entity_type, entity_id, metadata)
  values (p_group_id, auth.uid(), p_action, p_entity_type, p_entity_id, p_metadata)
$$;

-- Active members except the actor. Nobody outside the trip is ever notified.
create function private.notify_group(
  p_group_id uuid, p_type text, p_title text, p_message text, p_link text
) returns void language sql set search_path = '' as $$
  insert into public.notifications (user_id, group_id, type, title, message, link)
  select user_id, p_group_id, p_type, p_title, p_message, p_link
  from public.group_members
  where group_id = p_group_id and status = 'active' and user_id is distinct from auth.uid()
$$;

create function private.is_active_member(p_group_id uuid, p_user_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and status = 'active')
$$;

-- Net = paid - share + settlements sent - settlements received.
-- Balances stay separate per currency; nothing is ever converted.
create function private.balances(p_group_ids uuid[])
returns table (group_id uuid, user_id uuid, currency text, total_paid numeric, total_share numeric,
               settled_out numeric, settled_in numeric, net numeric)
language sql stable set search_path = '' as $$
  with entries as (
    select e.group_id, p.user_id, e.currency, p.paid_amount as paid, 0::numeric as share, 0::numeric as s_out, 0::numeric as s_in
      from public.expenses e join public.expense_payments p on p.expense_id = e.id where e.group_id = any (p_group_ids)
    union all
    select e.group_id, s.user_id, e.currency, 0, s.owed_amount, 0, 0
      from public.expenses e join public.expense_splits s on s.expense_id = e.id where e.group_id = any (p_group_ids)
    union all
    select t.group_id, t.paid_by, t.currency, 0, 0, t.amount, 0
      from public.settlements t where t.group_id = any (p_group_ids) and t.status = 'completed'
    union all
    select t.group_id, t.paid_to, t.currency, 0, 0, 0, t.amount
      from public.settlements t where t.group_id = any (p_group_ids) and t.status = 'completed'
  )
  select group_id, user_id, currency, sum(paid), sum(share), sum(s_out), sum(s_in),
         sum(paid) - sum(share) + sum(s_out) - sum(s_in)
  from entries group by group_id, user_id, currency
$$;

create function private.assert_settled(p_group_id uuid, p_user_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from private.balances(array[p_group_id]) b where b.user_id = p_user_id and b.net <> 0) then
    raise exception 'There is still an outstanding balance. Settle up before leaving the trip.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.settlements where group_id = p_group_id and status = 'pending'
             and p_user_id in (paid_by, paid_to)) then
    raise exception 'A payment is still waiting for confirmation. Resolve it first.' using errcode = 'P0001';
  end if;
end $$;

-- Profile ------------------------------------------------------------------
create function public.get_my_profile() returns public.profiles
language sql stable security definer set search_path = '' as $$
  select * from public.profiles where id = auth.uid()
$$;

-- Groups and membership ----------------------------------------------------
create function public.create_group(
  p_name text, p_destination text, p_description text, p_start_date date, p_end_date date,
  p_currency text, p_cover_image text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_id uuid;
begin
  insert into public.groups (name, destination, description, start_date, end_date, currency, cover_image, created_by)
  values (btrim(p_name), btrim(coalesce(p_destination, '')), btrim(coalesce(p_description, '')),
          p_start_date, p_end_date, p_currency, p_cover_image, v_user)
  returning id into v_id;
  insert into public.group_members (group_id, user_id, role) values (v_id, v_user, 'admin');
  perform private.log_activity(v_id, 'group_created', 'group', v_id, jsonb_build_object('name', btrim(p_name)));
  return v_id;
end $$;

create function private.log_group_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_changes jsonb;
begin
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}')
    into v_changes
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at', 'invite_code');
  if new.invite_code <> old.invite_code then
    v_changes := v_changes || '{"invite_code": "reset"}';
  end if;
  if v_changes <> '{}' then
    perform private.log_activity(new.id, 'group_updated', 'group', new.id,
      jsonb_build_object('name', new.name, 'changes', v_changes));
  end if;
  return new;
end $$;
create trigger groups_audit after update on public.groups
  for each row execute function private.log_group_update();

create function public.regenerate_invite_code(p_group_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  perform private.require_user();
  if not private.is_group_admin(p_group_id) then
    raise exception 'Only an admin can reset the invite link.' using errcode = '42501';
  end if;
  update public.groups set invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
    where id = p_group_id returning invite_code into v_code;
  return v_code;
end $$;

create function private.normalize_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'))
$$;

create function public.get_invite_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  perform private.require_user();
  select jsonb_build_object(
      'group_id', g.id, 'name', g.name, 'destination', g.destination, 'cover_image', g.cover_image,
      'start_date', g.start_date, 'end_date', g.end_date, 'status', g.status,
      'invited_by', private.user_name(g.created_by),
      'member_count', (select count(*) from public.group_members m where m.group_id = g.id and m.status = 'active'),
      'already_member', private.is_group_member(g.id))
    into v_result
    from public.groups g where g.invite_code = private.normalize_code(p_code);
  if v_result is null then
    raise exception 'This invite link is invalid or has been reset.' using errcode = 'P0001';
  end if;
  return v_result;
end $$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups where invite_code = private.normalize_code(p_code) for update;
  if not found then
    raise exception 'This invite link is invalid or has been reset.' using errcode = 'P0001';
  end if;
  if private.is_active_member(v_group.id, v_user) then
    return v_group.id;
  end if;
  if v_group.status <> 'active' then
    raise exception 'This trip is completed and no longer accepts members.' using errcode = 'P0001';
  end if;
  insert into public.group_members (group_id, user_id, role) values (v_group.id, v_user, 'member')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  perform private.log_activity(v_group.id, 'member_joined', 'member', v_user,
    jsonb_build_object('name', private.user_name(v_user)));
  perform private.notify_group(v_group.id, 'member_joined', v_group.name,
    private.user_name(v_user) || ' joined the trip', '/trips/' || v_group.id || '/members');
  return v_group.id;
end $$;

-- Sends an in-app invitation if that address has an account. Always returns
-- nothing, so it cannot be used to find out who is registered.
create function public.invite_user(p_group_id uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
  v_target uuid;
begin
  if (select count(*) from public.activity_logs where user_id = v_user and action = 'member_invited'
      and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many invitations for now. Share the invite link instead.' using errcode = 'P0001';
  end if;
  perform private.log_activity(p_group_id, 'member_invited', 'member', null, '{}');
  select id into v_target from public.profiles where lower(email) = lower(btrim(p_email)) limit 1;
  if v_target is null or private.is_active_member(p_group_id, v_target) then
    return;
  end if;
  -- Replace any earlier unread invitation instead of stacking them up.
  delete from public.notifications
    where user_id = v_target and group_id = p_group_id and type = 'group_invitation' and not is_read;
  insert into public.notifications (user_id, group_id, type, title, message, link)
  values (v_target, p_group_id, 'group_invitation', v_group.name,
    private.user_name(v_user) || ' invited you to join this trip', '/join/' || v_group.invite_code);
end $$;

create function private.assert_other_admin(p_group_id uuid, p_user_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members
      where group_id = p_group_id and status = 'active' and role = 'admin' and user_id <> p_user_id) then
    raise exception 'The trip needs at least one admin. Make someone else an admin first.' using errcode = 'P0001';
  end if;
end $$;

create function public.set_member_role(p_group_id uuid, p_user_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  perform private.lock_group(p_group_id);
  if not private.is_group_admin(p_group_id) then
    raise exception 'Only an admin can change roles.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('admin', 'member') then
    raise exception 'Unknown role.' using errcode = 'P0001';
  end if;
  if p_role = 'member' then
    perform private.assert_other_admin(p_group_id, p_user_id);
  end if;
  update public.group_members set role = p_role
    where group_id = p_group_id and user_id = p_user_id and status = 'active';
  if not found then
    raise exception 'That person is not in this trip.' using errcode = 'P0001';
  end if;
  perform private.log_activity(p_group_id, 'role_changed', 'member', p_user_id,
    jsonb_build_object('name', private.user_name(p_user_id), 'role', p_role));
end $$;

create function public.remove_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
begin
  if not private.is_group_admin(p_group_id) then
    raise exception 'Only an admin can remove members.' using errcode = '42501';
  end if;
  if p_user_id = v_user then
    raise exception 'Use "Leave trip" to remove yourself.' using errcode = 'P0001';
  end if;
  if p_user_id = v_group.created_by then
    raise exception 'The person who created the trip cannot be removed.' using errcode = 'P0001';
  end if;
  if not private.is_active_member(p_group_id, p_user_id) then
    raise exception 'That person is not in this trip.' using errcode = 'P0001';
  end if;
  perform private.assert_settled(p_group_id, p_user_id);
  -- Notified while still a member, so they learn why the trip disappeared.
  perform private.notify_group(p_group_id, 'member_removed', v_group.name,
    private.user_name(p_user_id) || ' was removed from the trip', null);
  update public.group_members set status = 'removed', role = 'member'
    where group_id = p_group_id and user_id = p_user_id;
  -- They have seen the old code, so it must stop working.
  update public.groups set invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
    where id = p_group_id;
  perform private.log_activity(p_group_id, 'member_removed', 'member', p_user_id,
    jsonb_build_object('name', private.user_name(p_user_id)));
end $$;

create function public.leave_group(p_group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
begin
  perform private.assert_settled(p_group_id, v_user);
  perform private.assert_other_admin(p_group_id, v_user);
  update public.group_members set status = 'left', role = 'member'
    where group_id = p_group_id and user_id = v_user;
  perform private.log_activity(p_group_id, 'member_left', 'member', v_user,
    jsonb_build_object('name', private.user_name(v_user)));
  perform private.notify_group(p_group_id, 'member_removed', v_group.name,
    private.user_name(v_user) || ' left the trip', null);
end $$;

-- Expenses -----------------------------------------------------------------
-- Payload: { title, description, amount, currency, category, expense_date, split_type, receipt_url,
--            payments: [{user_id, amount}], splits: [{user_id, amount, percentage?, shares?}] }
-- The client computes the split for its preview; this re-checks all of it.
create function private.validate_expense(p_group_id uuid, p jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_amount numeric := (p ->> 'amount')::numeric;
  v_exp int := private.currency_exponent(p ->> 'currency');
  v_type text := p ->> 'split_type';
  v_unit numeric;
  v_total_shares numeric;
begin
  if v_exp is null then
    raise exception 'That currency is not supported.' using errcode = 'P0001';
  end if;
  v_unit := power(10::numeric, -v_exp);
  if v_amount is null or v_amount <= 0 or v_amount >= 1000000000000 or v_amount = 'NaN' then
    raise exception 'Enter an amount greater than zero.' using errcode = 'P0001';
  end if;
  if v_type is null or v_type not in ('equal', 'exact', 'percentage', 'shares') then
    raise exception 'Choose how to split this expense.' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'payments'), '') <> 'array' or jsonb_array_length(p -> 'payments') = 0 then
    raise exception 'Choose who paid.' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'splits'), '') <> 'array' or jsonb_array_length(p -> 'splits') = 0 then
    raise exception 'Choose at least one participant.' using errcode = 'P0001';
  end if;
  if p ->> 'receipt_url' is not null and p ->> 'receipt_url' !~ ('^' || p_group_id || '/[0-9A-Za-z._-]+$') then
    raise exception 'The receipt does not belong to this trip.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from (
      select (x ->> 'user_id')::uuid as uid from jsonb_array_elements(p -> 'payments') x
      union select (x ->> 'user_id')::uuid from jsonb_array_elements(p -> 'splits') x) u
    where u.uid is null or not private.is_active_member(p_group_id, u.uid)
  ) then
    raise exception 'Everyone on the expense must be a current member of the trip.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from (
      select (x ->> 'amount')::numeric as a from jsonb_array_elements(p -> 'payments') x
      union all select (x ->> 'amount')::numeric from jsonb_array_elements(p -> 'splits') x
      union all select v_amount) a
    where a.a is null or a.a < 0 or a.a = 'NaN' or a.a <> round(a.a, v_exp)
  ) then
    raise exception 'Amounts must be positive and use the right number of decimals for the currency.' using errcode = 'P0001';
  end if;

  if (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(p -> 'payments') x) <> v_amount then
    raise exception 'The amounts paid must add up to the total.' using errcode = 'P0001';
  end if;
  if (select sum((x ->> 'amount')::numeric) from jsonb_array_elements(p -> 'splits') x) <> v_amount then
    raise exception 'The split must add up to the total.' using errcode = 'P0001';
  end if;

  -- The stored percentages or shares must explain the stored amounts to within
  -- one minor unit, which is all that rounding can move.
  if v_type = 'equal' and (
    select max((x ->> 'amount')::numeric) - min((x ->> 'amount')::numeric)
    from jsonb_array_elements(p -> 'splits') x) > v_unit then
    raise exception 'An equal split must give everyone the same share.' using errcode = 'P0001';
  end if;
  if v_type = 'percentage' then
    if (select sum((x ->> 'percentage')::numeric) from jsonb_array_elements(p -> 'splits') x) is distinct from 100 then
      raise exception 'Percentages must add up to 100.' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'splits') x
      where x ->> 'percentage' is null
        or abs((x ->> 'amount')::numeric - v_amount * (x ->> 'percentage')::numeric / 100) >= v_unit) then
      raise exception 'The split does not match its percentages.' using errcode = 'P0001';
    end if;
  end if;
  if v_type = 'shares' then
    select sum((x ->> 'shares')::numeric) into v_total_shares from jsonb_array_elements(p -> 'splits') x;
    if coalesce(v_total_shares, 0) <= 0 or exists (select 1 from jsonb_array_elements(p -> 'splits') x
      where x ->> 'shares' is null
        or abs((x ->> 'amount')::numeric - v_amount * (x ->> 'shares')::numeric / v_total_shares) >= v_unit) then
      raise exception 'The split does not match its shares.' using errcode = 'P0001';
    end if;
  end if;
end $$;

create function private.write_expense_lines(p_expense_id uuid, p jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.expense_payments where expense_id = p_expense_id;
  delete from public.expense_splits where expense_id = p_expense_id;
  insert into public.expense_payments (expense_id, user_id, paid_amount)
    select p_expense_id, (x ->> 'user_id')::uuid, (x ->> 'amount')::numeric
    from jsonb_array_elements(p -> 'payments') x where (x ->> 'amount')::numeric > 0;
  insert into public.expense_splits (expense_id, user_id, owed_amount, percentage, shares)
    select p_expense_id, (x ->> 'user_id')::uuid, (x ->> 'amount')::numeric,
      case when p ->> 'split_type' = 'percentage' then (x ->> 'percentage')::numeric end,
      case when p ->> 'split_type' = 'shares' then (x ->> 'shares')::numeric end
    from jsonb_array_elements(p -> 'splits') x;
exception when unique_violation then
  raise exception 'The same person is listed twice.' using errcode = 'P0001';
end $$;

create function private.main_payer(p jsonb) returns uuid
language sql immutable set search_path = '' as $$
  select (x ->> 'user_id')::uuid from jsonb_array_elements(p -> 'payments') with ordinality t(x, n)
  order by (x ->> 'amount')::numeric desc, n limit 1
$$;

create function private.expense_snapshot(p_expense_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'title', e.title, 'description', e.description, 'amount', e.amount, 'currency', e.currency,
    'category', e.category, 'expense_date', e.expense_date, 'split_type', e.split_type, 'receipt_url', e.receipt_url,
    'payments', (select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'amount', p.paid_amount) order by p.user_id)
                 from public.expense_payments p where p.expense_id = e.id),
    'splits', (select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'amount', s.owed_amount,
                 'percentage', s.percentage, 'shares', s.shares) order by s.user_id)
               from public.expense_splits s where s.expense_id = e.id))
  from public.expenses e where e.id = p_expense_id
$$;

create function private.assert_group_open(p_group public.groups) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_group.status <> 'active' then
    raise exception 'This trip is completed. An admin can reopen it to change expenses.' using errcode = 'P0001';
  end if;
end $$;

create function public.create_expense(p_group_id uuid, p_idempotency_key uuid, p_expense jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups := private.lock_group(p_group_id);
  v_id uuid;
begin
  if p_idempotency_key is null then
    raise exception 'Missing submission key.' using errcode = 'P0001';
  end if;
  -- A retry of something already saved returns the saved row. The group lock
  -- makes simultaneous retries take turns.
  select id into v_id from public.expenses where created_by = v_user and idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  perform private.assert_group_open(v_group);
  perform private.validate_expense(p_group_id, p_expense);

  insert into public.expenses (group_id, title, description, amount, currency, category, paid_by, created_by,
                               expense_date, split_type, receipt_url, idempotency_key)
  values (p_group_id, btrim(p_expense ->> 'title'), btrim(coalesce(p_expense ->> 'description', '')),
          (p_expense ->> 'amount')::numeric, p_expense ->> 'currency', p_expense ->> 'category',
          private.main_payer(p_expense), v_user, (p_expense ->> 'expense_date')::date,
          p_expense ->> 'split_type', p_expense ->> 'receipt_url', p_idempotency_key)
  returning id into v_id;
  perform private.write_expense_lines(v_id, p_expense);

  perform private.log_activity(p_group_id, 'expense_created', 'expense', v_id, private.expense_snapshot(v_id));
  perform private.notify_group(p_group_id, 'expense_added', v_group.name,
    private.user_name(v_user) || ' added "' || btrim(p_expense ->> 'title') || '" · '
      || private.money((p_expense ->> 'amount')::numeric, p_expense ->> 'currency'),
    '/trips/' || p_group_id || '/expenses/' || v_id);
  return v_id;
end $$;

-- Loads an expense the caller may change, with its group locked.
create function private.lock_own_expense(p_expense_id uuid) returns public.expenses
language plpgsql set search_path = '' as $$
declare
  v_expense public.expenses;
  v_group public.groups;
begin
  select * into v_expense from public.expenses where id = p_expense_id;
  if not found or not private.is_group_member(v_expense.group_id) then
    raise exception 'Expense not found. It may have been deleted.' using errcode = '42501';
  end if;
  v_group := private.lock_group(v_expense.group_id);
  select * into v_expense from public.expenses where id = p_expense_id for update;
  if not found then
    raise exception 'Expense not found. It may have been deleted.' using errcode = '42501';
  end if;
  if v_expense.created_by <> auth.uid() then
    raise exception 'Only the person who added this expense can change it.' using errcode = '42501';
  end if;
  perform private.assert_group_open(v_group);
  -- People leave with a zero balance; changing their old expenses would reopen it.
  if exists (
    select 1 from (
      select user_id from public.expense_payments where expense_id = p_expense_id
      union select user_id from public.expense_splits where expense_id = p_expense_id) u
    where not private.is_active_member(v_expense.group_id, u.user_id)
  ) then
    raise exception 'Someone on this expense has left the trip, so it is locked.' using errcode = 'P0001';
  end if;
  return v_expense;
end $$;

create function public.update_expense(p_expense_id uuid, p_expense jsonb, p_expected_updated_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_old public.expenses := private.lock_own_expense(p_expense_id);
  v_before jsonb := private.expense_snapshot(p_expense_id);
begin
  if v_old.updated_at is distinct from p_expected_updated_at then
    raise exception 'This expense changed since you opened it. Reload and try again.' using errcode = 'P0001';
  end if;
  perform private.validate_expense(v_old.group_id, p_expense);
  update public.expenses set
    title = btrim(p_expense ->> 'title'), description = btrim(coalesce(p_expense ->> 'description', '')),
    amount = (p_expense ->> 'amount')::numeric, currency = p_expense ->> 'currency',
    category = p_expense ->> 'category', paid_by = private.main_payer(p_expense),
    expense_date = (p_expense ->> 'expense_date')::date, split_type = p_expense ->> 'split_type',
    receipt_url = p_expense ->> 'receipt_url'
  where id = p_expense_id;
  perform private.write_expense_lines(p_expense_id, p_expense);

  perform private.log_activity(v_old.group_id, 'expense_updated', 'expense', p_expense_id,
    private.expense_snapshot(p_expense_id) || jsonb_build_object('before', v_before));
  perform private.notify_group(v_old.group_id, 'expense_updated',
    (select name from public.groups where id = v_old.group_id),
    private.user_name(v_user) || ' updated "' || btrim(p_expense ->> 'title') || '" · '
      || private.money((p_expense ->> 'amount')::numeric, p_expense ->> 'currency'),
    '/trips/' || v_old.group_id || '/expenses/' || p_expense_id);
end $$;

create function public.delete_expense(p_expense_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_old public.expenses := private.lock_own_expense(p_expense_id);
begin
  perform private.log_activity(v_old.group_id, 'expense_deleted', 'expense', p_expense_id,
    private.expense_snapshot(p_expense_id));
  delete from public.expenses where id = p_expense_id;
  perform private.notify_group(v_old.group_id, 'expense_deleted',
    (select name from public.groups where id = v_old.group_id),
    private.user_name(v_user) || ' deleted "' || v_old.title || '" · ' || private.money(v_old.amount, v_old.currency),
    '/trips/' || v_old.group_id || '/expenses');
end $$;

-- Settlements --------------------------------------------------------------
create function public.record_settlement(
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
  if not private.is_active_member(p_group_id, p_paid_by) or not private.is_active_member(p_group_id, p_paid_to) then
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
  v_status := case when v_user = p_paid_to then 'completed' else 'pending' end;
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

create function public.respond_settlement(p_settlement_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_row public.settlements;
  v_group public.groups;
  v_status text;
begin
  select * into v_row from public.settlements where id = p_settlement_id;
  if not found or not private.is_group_member(v_row.group_id) then
    raise exception 'Payment not found.' using errcode = '42501';
  end if;
  v_group := private.lock_group(v_row.group_id);
  select * into v_row from public.settlements where id = p_settlement_id for update;
  v_status := case p_action when 'confirm' then 'completed' when 'reject' then 'rejected' when 'cancel' then 'cancelled' end;
  if v_status is null then
    raise exception 'Unknown action.' using errcode = 'P0001';
  end if;
  if p_action in ('confirm', 'reject') and v_user <> v_row.paid_to then
    raise exception 'Only the person receiving the money can confirm it.' using errcode = '42501';
  end if;
  if p_action = 'cancel' and v_user <> v_row.created_by then
    raise exception 'Only the person who recorded this payment can cancel it.' using errcode = '42501';
  end if;
  if v_row.status = v_status then
    return;
  end if;
  if v_row.status <> 'pending' then
    raise exception 'This payment is already %.', v_row.status using errcode = 'P0001';
  end if;
  update public.settlements set status = v_status where id = p_settlement_id;
  perform private.log_activity(v_row.group_id, 'settlement_' || v_status, 'settlement', p_settlement_id, jsonb_build_object(
    'paid_by', v_row.paid_by, 'paid_to', v_row.paid_to, 'amount', v_row.amount, 'currency', v_row.currency));
  perform private.notify_group(v_row.group_id, 'settlement_updated', v_group.name,
    'Payment of ' || private.money(v_row.amount, v_row.currency) || ' from ' || private.user_name(v_row.paid_by)
      || ' to ' || private.user_name(v_row.paid_to) || ' was ' || case v_status when 'completed' then 'confirmed' else v_status end,
    '/trips/' || v_row.group_id || '/settlements');
end $$;

-- Read models --------------------------------------------------------------
create function public.get_group_balances(p_group_id uuid default null)
returns table (group_id uuid, user_id uuid, currency text, total_paid numeric, total_share numeric,
               settled_out numeric, settled_in numeric, net numeric)
language sql stable security definer set search_path = '' as $$
  select * from private.balances(array(
    select m.group_id from public.group_members m
    where m.user_id = auth.uid() and m.status = 'active' and (p_group_id is null or m.group_id = p_group_id)))
$$;

create function public.get_my_groups()
returns table (id uuid, name text, destination text, description text, cover_image text, start_date date, end_date date,
               currency text, invite_code text, created_by uuid, status text, created_at timestamptz, updated_at timestamptz,
               my_role text, member_count int, totals jsonb)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.destination, g.description, g.cover_image, g.start_date, g.end_date,
    g.currency, g.invite_code, g.created_by, g.status, g.created_at, g.updated_at, m.role,
    (select count(*)::int from public.group_members x where x.group_id = g.id and x.status = 'active'),
    coalesce((select jsonb_object_agg(t.currency, t.total) from
      (select e.currency, sum(e.amount) as total from public.expenses e where e.group_id = g.id group by e.currency) t), '{}')
  from public.group_members m join public.groups g on g.id = m.group_id
  where m.user_id = auth.uid() and m.status = 'active'
  order by g.status, g.start_date desc nulls last, g.created_at desc
$$;

-- Execute rights: signed-in users only, and only the functions listed here.
revoke execute on all functions in schema private from public, anon;
do $$
declare v_fn text;
begin
  foreach v_fn in array array[
    'get_my_profile()', 'create_group(text,text,text,date,date,text,text)', 'regenerate_invite_code(uuid)',
    'get_invite_preview(text)', 'join_group(text)', 'invite_user(uuid,text)', 'set_member_role(uuid,uuid,text)',
    'remove_member(uuid,uuid)', 'leave_group(uuid)', 'create_expense(uuid,uuid,jsonb)',
    'update_expense(uuid,jsonb,timestamptz)', 'delete_expense(uuid)',
    'record_settlement(uuid,uuid,uuid,uuid,numeric,text,text,date,text)', 'respond_settlement(uuid,text)',
    'get_group_balances(uuid)', 'get_my_groups()'] loop
    execute format('revoke execute on function public.%s from public, anon', v_fn);
    execute format('grant execute on function public.%s to authenticated', v_fn);
  end loop;
end $$;
