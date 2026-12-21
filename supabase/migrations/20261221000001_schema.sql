-- TripSplit schema: tables, constraints, indexes, housekeeping triggers.

create schema if not exists private;
comment on schema private is 'Helpers used by RLS policies and RPCs. Not exposed through the API.';

-- Decimal places for each supported currency; null means unsupported.
-- Keep in sync with src/lib/currencies.ts (a test compares the two).
create function private.currency_exponent(p_currency text)
returns int language sql immutable set search_path = '' as $$
  select case
    when p_currency in ('INR','USD','EUR','GBP','AED','AUD','CAD','CHF','SGD','THB','MYR','IDR','LKR','NPR') then 2
    when p_currency in ('JPY','VND','KRW') then 0
  end
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 80),
  email text not null,
  avatar_url text check (char_length(avatar_url) <= 1000),
  phone text check (char_length(phone) <= 24),
  preferred_currency text not null default 'INR' check (private.currency_exponent(preferred_currency) is not null),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  destination text not null default '' check (char_length(destination) <= 120),
  description text not null default '' check (char_length(description) <= 1000),
  cover_image text check (char_length(cover_image) <= 1000),
  start_date date,
  end_date date,
  currency text not null default 'INR' check (private.currency_exponent(currency) is not null),
  invite_code text not null unique
    default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_by uuid not null references public.profiles (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id, status);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (private.currency_exponent(currency) is not null),
  category text not null check (category in
    ('food','accommodation','transport','fuel','shopping','activities','tickets','groceries','drinks','other')),
  -- Main payer (largest contribution). expense_payments is the source of truth.
  paid_by uuid not null references public.profiles (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  expense_date date not null,
  split_type text not null check (split_type in ('equal', 'exact', 'percentage', 'shares')),
  receipt_url text check (char_length(receipt_url) <= 300),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, idempotency_key)
);
comment on column public.expenses.receipt_url is 'Object path in the private "receipts" bucket, read through signed URLs.';
create index expenses_group_date_idx on public.expenses (group_id, expense_date desc, created_at desc);
create index expenses_group_amount_idx on public.expenses (group_id, amount desc);
create index expenses_created_at_idx on public.expenses (created_at desc);
create index expenses_paid_by_idx on public.expenses (paid_by);

create table public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  owed_amount numeric(14, 2) not null check (owed_amount >= 0),
  percentage numeric(7, 4) check (percentage >= 0 and percentage <= 100),
  shares numeric(10, 2) check (shares >= 0),
  created_at timestamptz not null default now(),
  unique (expense_id, user_id)
);
create index expense_splits_user_idx on public.expense_splits (user_id);

create table public.expense_payments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  paid_amount numeric(14, 2) not null check (paid_amount > 0),
  created_at timestamptz not null default now(),
  unique (expense_id, user_id)
);
create index expense_payments_user_idx on public.expense_payments (user_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  paid_by uuid not null references public.profiles (id) on delete restrict,
  paid_to uuid not null references public.profiles (id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (private.currency_exponent(currency) is not null),
  payment_method text not null check (payment_method in ('cash', 'online')),
  status text not null default 'pending' check (status in ('pending', 'completed', 'rejected', 'cancelled')),
  payment_date date not null,
  notes text not null default '' check (char_length(notes) <= 500),
  created_by uuid not null references public.profiles (id) on delete restrict,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_by <> paid_to),
  unique (created_by, idempotency_key)
);
create index settlements_group_idx on public.settlements (group_id, created_at desc);
create index settlements_paid_by_idx on public.settlements (paid_by);
create index settlements_paid_to_idx on public.settlements (paid_to);
-- Backstop against recording the same payment twice while one awaits confirmation.
create unique index settlements_one_identical_pending_idx
  on public.settlements (group_id, paid_by, paid_to, currency, amount) where status = 'pending';

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  title text not null,
  message text not null default '',
  type text not null check (type in
    ('member_joined','member_removed','expense_added','expense_updated','expense_deleted',
     'settlement_recorded','settlement_updated','group_invitation')),
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where not is_read;

-- Append-only audit trail. entity_id has no foreign key so history outlives deleted rows.
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null check (entity_type in ('group', 'member', 'expense', 'settlement')),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_group_idx on public.activity_logs (group_id, created_at desc);
create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_entity_idx on public.activity_logs (entity_id, created_at desc);

-- updated_at ---------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger groups_touch before update on public.groups for each row execute function private.touch_updated_at();
create trigger expenses_touch before update on public.expenses for each row execute function private.touch_updated_at();
create trigger settlements_touch before update on public.settlements for each row execute function private.touch_updated_at();

-- Profile rows follow auth.users -------------------------------------------
create function private.display_name(p_meta jsonb, p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(
    nullif(btrim(p_meta ->> 'full_name'), ''),
    nullif(btrim(p_meta ->> 'name'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'Traveller'), 80)
$$;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    private.display_name(new.raw_user_meta_data, new.email),
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'), 1000)
  )
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- Accounts created before this migration.
insert into public.profiles (id, full_name, email)
select id, private.display_name(raw_user_meta_data, email), coalesce(email, '') from auth.users
on conflict (id) do nothing;
