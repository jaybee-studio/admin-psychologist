-- Namuun Management System — initial database schema
-- Run in Supabase SQL Editor. Review policies before production use.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null check (role in ('super_admin','admin','psychologist')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.psychologists (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  display_name text not null,
  specialties text[] not null default '{}',
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  duration_minutes integer not null check (duration_minutes between 15 and 240),
  price numeric(12,2) not null default 0 check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.working_hours (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.psychologists(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  check (end_time > start_time),
  unique (psychologist_id, weekday, start_time, end_time)
);

create table if not exists public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.psychologists(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text not null default '',
  check (end_at > start_at)
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  psychologist_id uuid not null references public.psychologists(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending','confirmed','completed','cancelled','expired')),
  hold_expires_at timestamptz,
  source text not null default 'website',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  -- Prevent overlapping pending/confirmed appointments for one psychologist.
  exclude using gist (
    psychologist_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status in ('pending','confirmed'))
);

create table if not exists public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete cascade,
  recipient text not null,
  type text not null check (type in ('booking_received','booking_confirmed','booking_cancelled','appointment_reminder')),
  status text not null default 'queued' check (status in ('queued','processing','sent','failed')),
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists bookings_start_at_idx on public.bookings(start_at);
create index if not exists bookings_status_idx on public.bookings(status);
create index if not exists bookings_psychologist_start_idx on public.bookings(psychologist_id,start_at);
create index if not exists booking_events_booking_idx on public.booking_events(booking_id,created_at desc);
create index if not exists notification_jobs_queue_idx on public.notification_jobs(status,scheduled_at);

-- Security-definer helpers avoid recursive RLS checks on profiles.
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles
  where id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('super_admin','admin'), false);
$$;

create or replace function public.is_own_psychologist(target_psychologist uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.psychologists p
    where p.id = target_psychologist and p.profile_id = auth.uid()
  );
$$;

alter table public.profiles enable row level security;
alter table public.psychologists enable row level security;
alter table public.services enable row level security;
alter table public.working_hours enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.clients enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.notification_jobs enable row level security;

drop policy if exists "profiles self or admin read" on public.profiles;
create policy "profiles self or admin read" on public.profiles
for select to authenticated using (id = auth.uid() or public.is_admin());

drop policy if exists "admins manage profiles" on public.profiles;
create policy "admins manage profiles" on public.profiles
for all to authenticated using (public.current_user_role() = 'super_admin')
with check (public.current_user_role() = 'super_admin');

drop policy if exists "admins manage psychologists" on public.psychologists;
create policy "admins manage psychologists" on public.psychologists
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "psychologist reads own record" on public.psychologists;
create policy "psychologist reads own record" on public.psychologists
for select to authenticated using (profile_id = auth.uid());

drop policy if exists "authenticated read active services" on public.services;
create policy "authenticated read active services" on public.services
for select to authenticated using (is_active or public.is_admin());

drop policy if exists "admins manage services" on public.services;
create policy "admins manage services" on public.services
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "staff read working hours" on public.working_hours;
create policy "staff read working hours" on public.working_hours
for select to authenticated using (public.is_admin() or public.is_own_psychologist(psychologist_id));

drop policy if exists "staff manage working hours" on public.working_hours;
create policy "staff manage working hours" on public.working_hours
for all to authenticated using (public.is_admin() or public.is_own_psychologist(psychologist_id))
with check (public.is_admin() or public.is_own_psychologist(psychologist_id));

drop policy if exists "staff read availability exceptions" on public.availability_exceptions;
create policy "staff read availability exceptions" on public.availability_exceptions
for select to authenticated using (public.is_admin() or public.is_own_psychologist(psychologist_id));

drop policy if exists "staff manage availability exceptions" on public.availability_exceptions;
create policy "staff manage availability exceptions" on public.availability_exceptions
for all to authenticated using (public.is_admin() or public.is_own_psychologist(psychologist_id))
with check (public.is_admin() or public.is_own_psychologist(psychologist_id));

drop policy if exists "admin or assigned psychologist read clients" on public.clients;
create policy "admin or assigned psychologist read clients" on public.clients
for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.bookings b
    where b.client_id = clients.id and public.is_own_psychologist(b.psychologist_id)
  )
);

drop policy if exists "admins manage clients" on public.clients;
create policy "admins manage clients" on public.clients
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin or assigned psychologist read bookings" on public.bookings;
create policy "admin or assigned psychologist read bookings" on public.bookings
for select to authenticated using (public.is_admin() or public.is_own_psychologist(psychologist_id));

drop policy if exists "admins update bookings" on public.bookings;
create policy "admins update bookings" on public.bookings
for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins read booking events" on public.booking_events;
create policy "admins read booking events" on public.booking_events
for select to authenticated using (public.is_admin() or exists (
  select 1 from public.bookings b
  where b.id = booking_id and public.is_own_psychologist(b.psychologist_id)
));

drop policy if exists "admins read notifications" on public.notification_jobs;
create policy "admins read notifications" on public.notification_jobs
for select to authenticated using (public.is_admin());

-- Public website writes must go through a server-side Edge Function.
-- Do not add anon INSERT policies to clients or bookings.


-- Bootstrap the initial Namuun administrator after creating the Supabase Auth user.
-- Auth email is internal only; the login screen accepts the username "Namuun".
insert into public.profiles (id, full_name, role, is_active)
select id, 'Namuun', 'super_admin', true
from auth.users
where lower(email) = lower('namuun-admin@namuun.local')
on conflict (id) do update
set full_name = excluded.full_name,
    role = 'super_admin',
    is_active = true;
