-- Namuun production hardening, staged; apply only after inspecting actual schema.
-- Run after supabase/schema.sql tables exist. Never re-run the legacy bootstrap afterward.
-- No identities, credentials or personal data are seeded here.
begin;

create schema if not exists namuun_private;
revoke all on schema namuun_private from public, anon, authenticated;
grant usage on schema namuun_private to authenticated, service_role;

create table if not exists namuun_private.staff_access (
  email text primary key check(email = lower(btrim(email)) and length(email) between 3 and 254),
  full_name text not null check(length(btrim(full_name)) between 1 and 120),
  role text not null check(role in ('super_admin','admin','psychologist')),
  is_active boolean not null default true,
  user_id uuid unique references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One protected center owner. Any ownership transfer must be reviewed by the DB owner.
create unique index if not exists namuun_one_owner on namuun_private.staff_access(role) where role='super_admin';
create table if not exists namuun_private.staff_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table namuun_private.staff_access enable row level security;
alter table namuun_private.staff_audit enable row level security;
revoke all on namuun_private.staff_access, namuun_private.staff_audit from public, anon, authenticated;

alter table public.psychologists add column if not exists email text;
alter table public.psychologists add column if not exists bio text not null default '';
alter table public.psychologists add column if not exists photo_url text;
create unique index if not exists psychologists_email_unique on public.psychologists(lower(email)) where email is not null;

create table if not exists public.psychologist_services (
  psychologist_id uuid not null references public.psychologists(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  primary key(psychologist_id, service_id)
);

alter table public.bookings add column if not exists mode text not null default 'onsite';
alter table public.bookings add column if not exists timezone text not null default 'Asia/Ulaanbaatar';
alter table public.bookings add column if not exists location text;
alter table public.bookings add column if not exists booking_email text;
alter table public.bookings add column if not exists price_snapshot numeric(12,2);
alter table public.bookings add column if not exists request_key text;
create unique index if not exists bookings_request_key_unique on public.bookings(request_key) where request_key is not null;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.bookings'::regclass and conname='namuun_booking_mode_valid') then
    alter table public.bookings add constraint namuun_booking_mode_valid check(mode in ('onsite','online'));
  end if;
end $$;

-- Only a real Google OAuth session with a verified Google identity may enroll.
-- App config must disable all other login providers, email/password and anonymous sign-in.
create or replace function namuun_private.google_email()
returns text language sql stable security definer set search_path = pg_catalog
as $$
  select lower(u.email)
  from auth.users u
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false
    and exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method'='oauth')
    and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google'
      and lower(i.identity_data->>'email')=lower(u.email)
      and lower(i.identity_data->>'email_verified')='true')
    and exists(select 1 from auth.sessions s where s.user_id=u.id and s.id::text=auth.jwt()->>'session_id')
  limit 1
$$;

-- Roles are read live on every request, never from user-editable metadata.
-- MFA is enforced here, so a frontend bypass cannot disclose real data.
create or replace function namuun_private.staff_role()
returns text language sql stable security definer set search_path = pg_catalog
as $$
  select a.role from namuun_private.staff_access a
  join public.profiles p on p.id=a.user_id and p.role=a.role and p.is_active
  where a.user_id=auth.uid() and a.is_active and a.email=namuun_private.google_email()
    and auth.jwt()->>'aal'='aal2'
    and exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status::text='verified')
  limit 1
$$;
create or replace function namuun_private.is_admin()
returns boolean language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(namuun_private.staff_role() in ('super_admin','admin'),false) $$;
create or replace function namuun_private.owns_psychologist(p_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(namuun_private.staff_role()='psychologist',false) and
exists(select 1 from public.psychologists p where p.id=p_id and p.profile_id=auth.uid()) $$;
create or replace function namuun_private.can_manage_psychologist(p_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$ select namuun_private.is_admin() or namuun_private.owns_psychologist(p_id) $$;

-- Drop old permissive write policies and any previous named policies on these
-- workspace tables. Direct private-data writes then fail; mutations use RPCs.
do $$ declare r record; t text; begin
  foreach t in array array['profiles','psychologists','services','working_hours','availability_exceptions','psychologist_services','clients','bookings','booking_events','notification_jobs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    for r in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy %I on public.%I',r.policyname,t);
    end loop;
    execute format('create policy namuun_active_staff on public.%I as restrictive for select to authenticated using ((select namuun_private.staff_role()) is not null)',t);
  end loop;
end $$;

create policy profiles_staff_read on public.profiles for select to authenticated using(id=auth.uid() or (select namuun_private.is_admin()));
create policy psychologist_staff_read on public.psychologists for select to authenticated using((select namuun_private.is_admin()) or namuun_private.owns_psychologist(id));
create policy service_staff_read on public.services for select to authenticated using(is_active or (select namuun_private.is_admin()));
create policy working_hours_staff_read on public.working_hours for select to authenticated using(namuun_private.can_manage_psychologist(psychologist_id));
create policy exceptions_staff_read on public.availability_exceptions for select to authenticated using(namuun_private.can_manage_psychologist(psychologist_id));
create policy psychologist_services_staff_read on public.psychologist_services for select to authenticated using(namuun_private.can_manage_psychologist(psychologist_id));
create policy booking_staff_read on public.bookings for select to authenticated using(namuun_private.can_manage_psychologist(psychologist_id));
create policy clients_staff_read on public.clients for select to authenticated using((select namuun_private.is_admin()) or exists(
  select 1 from public.bookings b where b.client_id=clients.id and namuun_private.owns_psychologist(b.psychologist_id)));
create policy events_staff_read on public.booking_events for select to authenticated using((select namuun_private.is_admin()) or exists(
  select 1 from public.bookings b where b.id=booking_id and namuun_private.owns_psychologist(b.psychologist_id)));
create policy notifications_staff_read on public.notification_jobs for select to authenticated using((select namuun_private.is_admin()));

-- Existing public helpers are no longer needed. Disable their invocation (including anon).
revoke all on function public.current_user_role(), public.is_admin(), public.is_own_psychologist(uuid) from public, anon, authenticated;

create or replace function namuun_private.claim_staff_access()
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare e text; a namuun_private.staff_access%rowtype; p public.profiles%rowtype;
begin
  e:=namuun_private.google_email();
  if e is null then raise exception 'Verified Google sign-in required' using errcode='42501'; end if;
  select * into a from namuun_private.staff_access where email=e for update;
  if not found or not a.is_active or (a.user_id is not null and a.user_id<>auth.uid())
    then raise exception 'Staff access not authorized' using errcode='42501'; end if;
  if a.user_id is null then
    update namuun_private.staff_access set user_id=auth.uid(),updated_at=now() where email=e;
    insert into namuun_private.staff_audit(actor_id,event_type,target_id) values(auth.uid(),'staff_enrolled',auth.uid());
  end if;
  -- Do not silently re-enable a profile that was disabled independently.
  if exists(select 1 from public.profiles where id=auth.uid() and not is_active)
    then raise exception 'Staff profile disabled' using errcode='42501'; end if;
  insert into public.profiles(id,full_name,role,is_active)
    values(auth.uid(),a.full_name,a.role,true)
    on conflict(id) do update set full_name=excluded.full_name,role=excluded.role,updated_at=now()
    returning * into p;
  if a.role='psychologist' then
    update public.psychologists set profile_id=auth.uid() where lower(email)=e and (profile_id is null or profile_id=auth.uid());
    -- If not already linked, a separate admin must assign a practitioner record before any records become visible.
  end if;
  return jsonb_build_object('id',p.id,'full_name',p.full_name,'role',p.role,'is_active',p.is_active);
end $$;

create or replace function namuun_private.staff_access_manage(p_action text,p_email text,p_full_name text,p_role text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare e text:=lower(btrim(coalesce(p_email,''))); a namuun_private.staff_access%rowtype;
begin
  if namuun_private.staff_role() is distinct from 'super_admin'
    then raise exception 'Owner access required' using errcode='42501'; end if;
  if length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email'; end if;
  select * into a from namuun_private.staff_access where email=e for update;
  if p_action='add' then
    if p_role not in ('admin','psychologist') or p_role is null or length(btrim(coalesce(p_full_name,''))) not between 1 and 120 then raise exception 'Invalid staff role or name'; end if;
    if found then raise exception 'This email already has an access record'; end if;
    insert into namuun_private.staff_access(email,full_name,role) values(e,btrim(p_full_name),p_role) returning * into a;
  elsif p_action in ('enable','disable') then
    if not found then raise exception 'Staff record not found'; end if;
    if a.role='super_admin' or a.user_id=auth.uid() then raise exception 'Protected owner cannot be changed'; end if;
    update namuun_private.staff_access set is_active=p_action='enable',updated_at=now() where email=e returning * into a;
    if a.user_id is not null then
      update public.profiles set is_active=a.is_active,updated_at=now() where id=a.user_id;
    end if;
  else raise exception 'Invalid action'; end if;
  insert into namuun_private.staff_audit(actor_id,event_type,target_id,details)
    values(auth.uid(),'staff_'||p_action,a.user_id,jsonb_build_object('role',a.role));
  return jsonb_build_object('email',a.email,'id',a.user_id,'full_name',a.full_name,'role',a.role,'is_active',a.is_active,'created_at',a.created_at);
end $$;

create or replace function namuun_private.staff_access_list()
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$ begin
  if namuun_private.staff_role() is distinct from 'super_admin'
    then raise exception 'Owner access required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email',email,'id',user_id,'full_name',full_name,'role',role,'is_active',is_active,'created_at',created_at) order by created_at) from namuun_private.staff_access),'[]'::jsonb);
end $$;

create or replace function namuun_private.staff_audit_list()
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$ begin
  if namuun_private.staff_role() is distinct from 'super_admin'
    then raise exception 'Owner access required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select * from namuun_private.staff_audit order by created_at desc limit 500)t),'[]'::jsonb);
end $$;

-- Booking validation runs under a lock on the practitioner row shared by schedule writes.
-- Using Ulaanbaatar for office working hours; recipient timezone is independent metadata.
create or replace function namuun_private.check_slot(p_psychologist uuid,p_service uuid,p_start timestamptz,p_end timestamptz,p_skip uuid default null)
returns void language plpgsql security definer set search_path=pg_catalog
as $$
declare local_start timestamp:=p_start at time zone 'Asia/Ulaanbaatar'; local_end timestamp:=p_end at time zone 'Asia/Ulaanbaatar';
begin
  perform 1 from public.psychologists where id=p_psychologist and is_available for update;
  if not found then raise exception 'Psychologist unavailable'; end if;
  if not exists(select 1 from public.psychologist_services where psychologist_id=p_psychologist and service_id=p_service)
    then raise exception 'Service not assigned to psychologist'; end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_end<=p_start or local_start::date<>local_end::date
    then raise exception 'Invalid appointment time'; end if;
  if not exists(select 1 from public.working_hours h where h.psychologist_id=p_psychologist and h.is_active
    and h.weekday=extract(dow from local_start) and h.start_time<=local_start::time and h.end_time>=local_end::time)
    then raise exception 'Outside working hours'; end if;
  if exists(select 1 from public.availability_exceptions x where x.psychologist_id=p_psychologist and tstzrange(x.start_at,x.end_at,'[)') && tstzrange(p_start,p_end,'[)'))
    then raise exception 'Blocked time'; end if;
  with expired as (update public.bookings set status='expired',updated_at=now()
    where psychologist_id=p_psychologist and status='pending' and hold_expires_at<=now() and id is distinct from p_skip returning id)
    insert into public.booking_events(booking_id,event_type) select id,'expired' from expired;
  if exists(select 1 from public.bookings b where b.psychologist_id=p_psychologist and b.status in ('pending','confirmed') and b.id is distinct from p_skip
    and tstzrange(b.start_at,b.end_at,'[)') && tstzrange(p_start,p_end,'[)'))
    then raise exception 'Appointment conflicts with existing booking' using errcode='23P01'; end if;
end $$;

create or replace function namuun_private.booking_context(p_mode text,p_timezone text,p_location text,p_email text)
returns void language plpgsql security definer set search_path=pg_catalog
as $$ begin
  if p_mode is null or p_mode not in ('onsite','online') then raise exception 'Invalid appointment mode'; end if;
  if p_timezone is null or not exists(select 1 from pg_timezone_names where name=p_timezone) then raise exception 'Invalid IANA timezone'; end if;
  if p_mode='online' and (length(btrim(coalesce(p_location,''))) not between 1 and 160 or p_email is null or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
    then raise exception 'Online appointment requires location and valid email'; end if;
  if p_email is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Invalid email'; end if;
end $$;

create or replace function namuun_private.booking_manage(p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare b public.bookings%rowtype; q uuid; sid uuid; c uuid; start_t timestamptz; end_t timestamptz; s public.services%rowtype;
 mode_t text; zone_t text; loc_t text; email_t text; st text; name_t text; phone_t text; original_q uuid; original_id uuid;
begin
  if namuun_private.staff_role() is null then raise exception 'Staff MFA required' using errcode='42501'; end if;
  if p_action='create' then
    q:=(p_payload->>'psychologist_id')::uuid; sid:=(p_payload->>'service_id')::uuid;
    if not namuun_private.can_manage_psychologist(q) then raise exception 'Not assigned' using errcode='42501'; end if;
    if coalesce(p_payload->>'start_at','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Explicit timezone offset required'; end if;
    start_t:=(p_payload->>'start_at')::timestamptz;
    if start_t<now()-interval '1 minute' or start_t>now()+interval '1 year' then raise exception 'Time outside booking window'; end if;
    select * into s from public.services where id=sid and is_active for share;
    if not found then raise exception 'Service unavailable'; end if;
    end_t:=start_t+make_interval(mins=>s.duration_minutes);
    perform namuun_private.check_slot(q,sid,start_t,end_t);
    c:=nullif(p_payload->>'client_id','')::uuid;
    email_t:=nullif(lower(btrim(p_payload->>'email')),'');
    if c is not null then
      if not exists(select 1 from public.clients cl where cl.id=c and (namuun_private.is_admin() or exists(select 1 from public.bookings cb where cb.client_id=c and namuun_private.owns_psychologist(cb.psychologist_id))))
        then raise exception 'Client unavailable' using errcode='42501'; end if;
      if email_t is null then select email into email_t from public.clients where id=c; end if;
    else
      name_t:=btrim(coalesce(p_payload->>'full_name','')); phone_t:=btrim(coalesce(p_payload->>'phone',''));
      if length(name_t) not between 1 and 120 or length(phone_t) not between 6 and 40 then raise exception 'Invalid client contact'; end if;
      insert into public.clients(full_name,phone,email)values(name_t,phone_t,email_t)returning id into c;
    end if;
    mode_t:=coalesce(p_payload->>'mode','onsite');zone_t:=coalesce(p_payload->>'timezone','Asia/Ulaanbaatar');loc_t:=nullif(btrim(p_payload->>'location'),'');
    perform namuun_private.booking_context(mode_t,zone_t,loc_t,email_t);
    st:=coalesce(p_payload->>'status','confirmed');if st not in('pending','confirmed') then raise exception 'Invalid starting status'; end if;
    insert into public.bookings(client_id,psychologist_id,service_id,start_at,end_at,status,hold_expires_at,source,mode,timezone,location,booking_email,price_snapshot)
      values(c,q,sid,start_t,end_t,st,case when st='pending' then now()+interval '2 hours' end,'admin',mode_t,zone_t,case when mode_t='online' then loc_t end,email_t,s.price)
      returning * into b;
  elsif p_action in ('reschedule','confirm','cancel','complete') then
    -- Locate and authorize target before taking mutation locks. Lock practitioner rows
    -- in UUID order, then booking row, matching other calendar operations.
    select * into b from public.bookings where id=(p_payload->>'id')::uuid;
    if not found or not namuun_private.can_manage_psychologist(b.psychologist_id) then raise exception 'Booking unavailable' using errcode='42501'; end if;
    original_q:=b.psychologist_id;original_id:=b.id;
    q:=coalesce(nullif(p_payload->>'psychologist_id','')::uuid,b.psychologist_id);
    if not namuun_private.can_manage_psychologist(q) then raise exception 'Not assigned' using errcode='42501'; end if;
    perform 1 from public.psychologists where id in (b.psychologist_id,q) order by id for update;
    select * into b from public.bookings where id=original_id for update;
    if b.psychologist_id is distinct from original_q then raise exception 'Booking assignment changed; reload and retry'; end if;
    if not namuun_private.can_manage_psychologist(b.psychologist_id) then raise exception 'Booking unavailable' using errcode='42501'; end if;
    if b.status not in ('pending','confirmed') then raise exception 'Booking is no longer editable'; end if;
    if p_action in ('reschedule','confirm') and b.status='pending' and b.hold_expires_at<=now() then raise exception 'Booking hold expired'; end if;
    if p_action='confirm' and b.status<>'pending' then raise exception 'Booking already confirmed'; end if;
    if p_action='complete' and (b.status<>'confirmed' or b.start_at>now()) then raise exception 'Only started confirmed bookings may complete'; end if;
    if p_action='reschedule' then
      -- Avoid moving a booking that another actor rescheduled before we acquired both locks.
      if b.psychologist_id<>q and not namuun_private.is_admin() then raise exception 'Cannot transfer assignment' using errcode='42501'; end if;
      sid:=coalesce(nullif(p_payload->>'service_id','')::uuid,b.service_id);
      start_t:=b.start_at;
      if p_payload ? 'start_at' then
        if coalesce(p_payload->>'start_at','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Explicit timezone offset required'; end if;
        start_t:=(p_payload->>'start_at')::timestamptz;
      end if;
      if start_t<now()-interval '1 minute' or start_t>now()+interval '1 year' then raise exception 'Time outside booking window'; end if;
      select * into s from public.services where id=sid and is_active for share;
      if not found then raise exception 'Service unavailable'; end if;
      end_t:=start_t+make_interval(mins=>s.duration_minutes);
      perform namuun_private.check_slot(q,sid,start_t,end_t,b.id);
      mode_t:=coalesce(p_payload->>'mode',b.mode);zone_t:=coalesce(p_payload->>'timezone',b.timezone);
      loc_t:=case when p_payload ? 'location' then nullif(btrim(p_payload->>'location'),'') else b.location end;
      email_t:=case when p_payload ? 'email' then nullif(lower(btrim(p_payload->>'email')),'') else b.booking_email end;
      perform namuun_private.booking_context(mode_t,zone_t,loc_t,email_t);
      update public.bookings set psychologist_id=q,service_id=sid,start_at=start_t,end_at=end_t,mode=mode_t,timezone=zone_t,location=case when mode_t='online' then loc_t end,booking_email=email_t,price_snapshot=case when sid=b.service_id then b.price_snapshot else s.price end,updated_at=now() where id=b.id returning * into b;
    else
      if p_action='confirm' then
        if b.start_at<now()-interval '1 minute' then raise exception 'Appointment time passed'; end if;
        perform namuun_private.check_slot(b.psychologist_id,b.service_id,b.start_at,b.end_at,b.id);
      end if;
      st:=case p_action when 'confirm' then 'confirmed' when 'cancel' then 'cancelled' else 'completed' end;
      update public.bookings set status=st,hold_expires_at=null,updated_at=now() where id=b.id returning * into b;
    end if;
  else raise exception 'Unknown booking action'; end if;
  insert into public.booking_events(booking_id,actor_id,event_type)values(b.id,auth.uid(),p_action);
  insert into namuun_private.staff_audit(actor_id,event_type,target_id)values(auth.uid(),'booking_'||p_action,b.id);
  -- Queue only; delivery remains OFF until an approved email transport is deployed.
  if p_action in ('confirm','cancel') and b.booking_email is not null then
    update public.notification_jobs set status='failed',error_message='Superseded by booking status' where booking_id=b.id and status='queued' and type='appointment_reminder';
    insert into public.notification_jobs(booking_id,recipient,type)values(b.id,b.booking_email,case when p_action='confirm' then 'booking_confirmed' else 'booking_cancelled' end);
  end if;
  return to_jsonb(b);
end $$;
-- Names/photos/bios are admin-managed, not a grant of login rights.
-- Practitioner may edit their own schedule only; owner grants staff access separately.
create or replace function namuun_private.psychologist_manage(p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare q uuid:=nullif(p_payload->>'id','')::uuid; p public.psychologists%rowtype; e text; h jsonb; s uuid; i uuid; st timestamptz; en timestamptz;
  new_name text; new_bio text; new_photo text; new_specialties text[]; linked_id uuid;
begin
  if namuun_private.staff_role() is null then raise exception 'Staff MFA required' using errcode='42501'; end if;
  if p_action in ('save','disable','enable','set_services') and not namuun_private.is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
  if q is not null then
    if not namuun_private.can_manage_psychologist(q) then raise exception 'Not assigned' using errcode='42501'; end if;
    select * into p from public.psychologists where id=q for update;
    if not found then raise exception 'Psychologist not found'; end if;
  elsif p_action<>'save' then raise exception 'Psychologist id required'; end if;
  if p_action='save' then
    new_name:=btrim(coalesce(p_payload->>'display_name',p.display_name,''));
    new_bio:=coalesce(p_payload->>'bio',p.bio,'');
    new_photo:=case when p_payload?'photo_url' then nullif(btrim(p_payload->>'photo_url'),'') else p.photo_url end;
    e:=case when p_payload?'email' then nullif(lower(btrim(p_payload->>'email')),'') else p.email end;
    new_specialties:=case when p_payload?'specialties' then array(select jsonb_array_elements_text(p_payload->'specialties')) else coalesce(p.specialties,array[]::text[]) end;
    if length(new_name) not between 1 and 120 or length(new_bio)>2000 or cardinality(new_specialties)>20 or exists(select 1 from unnest(new_specialties) n where length(n)>120)
      then raise exception 'Invalid psychologist data'; end if;
    if e is not null and (length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Invalid email'; end if;
    if new_photo is not null and (length(new_photo)>1000 or new_photo !~ '^https://[^[:space:]]+$') then raise exception 'Photo URL must be HTTPS'; end if;
    select a.user_id into linked_id from namuun_private.staff_access a where a.email=e and a.role='psychologist' and a.is_active;
    if q is null then
      insert into public.psychologists(display_name,specialties,email,bio,photo_url,profile_id)values(new_name,new_specialties,e,new_bio,new_photo,linked_id)returning * into p;
      q:=p.id;
    else
      -- A practitioner is not silently relinked to a different identity.
      if p.profile_id is not null and (e is distinct from p.email or linked_id is distinct from p.profile_id) then
        raise exception 'Linked practitioner email cannot be reassigned; owner must review';
      end if;
      update public.psychologists set display_name=new_name,specialties=new_specialties,email=e,bio=new_bio,photo_url=new_photo,profile_id=coalesce(profile_id,linked_id) where id=q returning * into p;
    end if;
  elsif p_action in ('disable','enable') then
    if p_action='disable' and exists(select 1 from public.bookings where psychologist_id=q and status in('pending','confirmed') and end_at>now() and (hold_expires_at is null or hold_expires_at>now())) then
      raise exception 'Resolve future bookings before disabling';
    end if;
    update public.psychologists set is_available=p_action='enable' where id=q;
  elsif p_action='set_hours' then
    if jsonb_typeof(p_payload->'hours') is distinct from 'array' or jsonb_array_length(p_payload->'hours')>35 then raise exception 'Invalid working hours'; end if;
    delete from public.working_hours where psychologist_id=q;
    for h in select value from jsonb_array_elements(p_payload->'hours') loop
      if coalesce((h->>'weekday')::int,-1) not between 0 and 6 or (h->>'start_time')::time >= (h->>'end_time')::time then raise exception 'Invalid working hours'; end if;
      if exists(select 1 from public.working_hours w where w.psychologist_id=q and w.weekday=(h->>'weekday')::int and w.is_active and coalesce((h->>'is_active')::boolean,true)
      and w.start_time<(h->>'end_time')::time and w.end_time>(h->>'start_time')::time) then raise exception 'Working hours overlap'; end if;
      insert into public.working_hours(psychologist_id,weekday,start_time,end_time,is_active)
      values(q,(h->>'weekday')::smallint,(h->>'start_time')::time,(h->>'end_time')::time,coalesce((h->>'is_active')::boolean,true));
    end loop;
    if exists(select 1 from public.bookings b where b.psychologist_id=q and b.status in('pending','confirmed') and b.end_at>now() and (b.hold_expires_at is null or b.hold_expires_at>now())
      and not exists(select 1 from public.working_hours w where w.psychologist_id=q and w.is_active and w.weekday=extract(dow from b.start_at at time zone 'Asia/Ulaanbaatar')
       and w.start_time<=(b.start_at at time zone 'Asia/Ulaanbaatar')::time and w.end_time>=(b.end_at at time zone 'Asia/Ulaanbaatar')::time))
       then raise exception 'Working hours would invalidate an existing appointment'; end if;
  elsif p_action='add_exception' then
    if coalesce(p_payload->>'start_at','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(p_payload->>'end_at','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Explicit timezone offset required'; end if;
    st:=(p_payload->>'start_at')::timestamptz;en:=(p_payload->>'end_at')::timestamptz;
    if st is null or en is null or not isfinite(st) or not isfinite(en) or en<=st or en-st>interval '1 year' or length(coalesce(p_payload->>'reason',''))>200 then raise exception 'Invalid exception'; end if;
    if exists(select 1 from public.bookings b where b.psychologist_id=q and b.status in ('pending','confirmed') and (hold_expires_at is null or hold_expires_at>now()) and tstzrange(b.start_at,b.end_at,'[)') && tstzrange(st,en,'[)')) then raise exception 'Exception conflicts with booking'; end if;
    insert into public.availability_exceptions(psychologist_id,start_at,end_at,reason)values(q,st,en,coalesce(p_payload->>'reason',''))returning id into i;
  elsif p_action='remove_exception' then
    delete from public.availability_exceptions where psychologist_id=q and id=(p_payload->>'exception_id')::uuid returning id into i;
    if not found then raise exception 'Exception not found'; end if;
  elsif p_action='set_services' then
    if jsonb_typeof(p_payload->'service_ids') is distinct from 'array' or jsonb_array_length(p_payload->'service_ids')>100 then raise exception 'Invalid services'; end if;
    if exists(select 1 from public.bookings b where b.psychologist_id=q and b.status in('pending','confirmed') and b.end_at>now() and (hold_expires_at is null or hold_expires_at>now())
      and not ((p_payload->'service_ids') ? b.service_id::text)) then raise exception 'Resolve future bookings before removing a service'; end if;
    delete from public.psychologist_services where psychologist_id=q;
    for s in select value::uuid from jsonb_array_elements_text(p_payload->'service_ids') loop
      if not exists(select 1 from public.services where id=s and is_active) then raise exception 'Service unavailable'; end if;
      insert into public.psychologist_services(psychologist_id,service_id)values(q,s)on conflict do nothing;
    end loop;
  else raise exception 'Unknown psychologist action'; end if;
  insert into namuun_private.staff_audit(actor_id,event_type,target_id)values(auth.uid(),'psychologist_'||p_action,q);
  return jsonb_build_object('id',q,'exception_id',i);
end $$;

create or replace function namuun_private.workspace_record_manage(p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare i uuid:=nullif(p_payload->>'id','')::uuid; n text; x text; e text; duration integer; val numeric(12,2); active boolean;
begin
 if not namuun_private.is_admin() then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_action='client_save' then
   n:=btrim(coalesce(p_payload->>'full_name',''));x:=btrim(coalesce(p_payload->>'phone',''));e:=nullif(lower(btrim(p_payload->>'email')),'');
   if length(n) not between 1 and 120 or length(x) not between 6 and 40 then raise exception 'Invalid client contact'; end if;
   if e is not null and (length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Invalid email';end if;
   if i is null then insert into public.clients(full_name,phone,email)values(n,x,e)returning id into i;
   else update public.clients set full_name=n,phone=x,email=e,updated_at=now() where id=i returning id into i; end if;
 elsif p_action='service_save' then
   n:=btrim(coalesce(p_payload->>'name',''));x:=coalesce(p_payload->>'description','');duration:=(p_payload->>'duration_minutes')::integer;val:=(p_payload->>'price')::numeric;active:=coalesce((p_payload->>'is_active')::boolean,true);
   if length(n) not between 1 and 120 or length(x)>2000 or duration is null or duration not between 15 and 240 or val is null or val<0 or val='NaN'::numeric then raise exception 'Invalid service'; end if;
   if i is null then insert into public.services(name,description,duration_minutes,price,is_active)values(n,x,duration,val,active)returning id into i;
   else update public.services set name=n,description=x,duration_minutes=duration,price=val,is_active=active where id=i returning id into i;end if;
 elsif p_action='notification_retry' then
   -- No send: retry only known transient failures, never superseded jobs.
   update public.notification_jobs set status='queued',scheduled_at=now(),error_message=null where id=i and status='failed' and error_message is distinct from 'Superseded by booking status' returning id into i;
 else raise exception 'Unknown record action'; end if;
 if i is null then raise exception 'Record not found or no longer eligible'; end if;
 insert into namuun_private.staff_audit(actor_id,event_type,target_id)values(auth.uid(),p_action,i);
 return jsonb_build_object('id',i);
end $$;

-- Worker/Edge Function ONLY. Authenticate Turnstile, enforce rate limits and
-- validate allowed public form payload before invoking. Service-role key never
-- in browser/Vite/GitHub source. Return an opaque receipt, not client info.
create or replace function namuun_private.booking_intake(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare b public.bookings%rowtype; s public.services%rowtype; q uuid; c uuid; start_t timestamptz; end_t timestamptz;
  name_t text:=btrim(coalesce(p_payload->>'full_name','')); phone_t text:=btrim(coalesce(p_payload->>'phone',''));email_t text:=nullif(lower(btrim(p_payload->>'email')),'');
  mode_t text:=coalesce(p_payload->>'mode','onsite');zone_t text:=coalesce(p_payload->>'timezone','Asia/Ulaanbaatar');loc_t text:=nullif(btrim(p_payload->>'location'),'');k text:=p_payload->>'request_key';
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Server credentials required' using errcode='42501'; end if;
  if k is null or length(k) not between 16 and 120 or k !~ '^[A-Za-z0-9_-]+$' then raise exception 'Invalid request key'; end if;
  perform pg_advisory_xact_lock(hashtextextended(k,1479140050));
  select * into b from public.bookings where request_key=k;
  if found then return jsonb_build_object('id',b.id,'status',b.status,'start_at',b.start_at,'duplicate',true);end if;
  if length(name_t) not between 1 and 120 or length(phone_t) not between 6 and 40 then raise exception 'Invalid client contact'; end if;
  perform namuun_private.booking_context(mode_t,zone_t,loc_t,email_t);
  if coalesce(p_payload->>'start_at','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'Explicit timezone offset required'; end if;
  start_t:=(p_payload->>'start_at')::timestamptz;
  if start_t<now() or start_t>now()+interval '1 year' then raise exception 'Time outside booking window';end if;
  if nullif(p_payload->>'service_id','') is not null then select * into s from public.services where id=(p_payload->>'service_id')::uuid and is_active for share;
  else
    -- Existing public form sends exact localized service caption. Ambiguity fails closed.
    if (select count(*) from public.services where is_active and name=p_payload->>'service_name')<>1 then raise exception 'Service unavailable';end if;
    select * into s from public.services where is_active and name=p_payload->>'service_name' for share;
  end if;
  if not found then raise exception 'Service unavailable';end if;
  end_t:=start_t+make_interval(mins=>s.duration_minutes);
  -- Select an available assigned practitioner, respecting schedule and exceptions,
  -- and lock their record before booking. Retry a different practitioner on a race.
  for q in select ps.psychologist_id from public.psychologist_services ps join public.psychologists p on p.id=ps.psychologist_id
    where ps.service_id=s.id and p.is_available and (nullif(p_payload->>'psychologist_id','') is null or p.id=(p_payload->>'psychologist_id')::uuid) order by ps.psychologist_id
  loop
    begin
      perform namuun_private.check_slot(q,s.id,start_t,end_t);
      insert into public.clients(full_name,phone,email)values(name_t,phone_t,email_t)returning id into c;
      insert into public.bookings(client_id,psychologist_id,service_id,start_at,end_at,status,hold_expires_at,source,mode,timezone,location,booking_email,price_snapshot,request_key)
      values(c,q,s.id,start_t,end_t,'pending',now()+interval '2 hours','website',mode_t,zone_t,case when mode_t='online' then loc_t end,email_t,s.price,k)returning * into b;
      insert into public.booking_events(booking_id,event_type)values(b.id,'website_requested');
      -- No email send worker configured. The existing website Telegram flow is separate.
      return jsonb_build_object('id',b.id,'status',b.status,'start_at',b.start_at,'duplicate',false);
    exception when exclusion_violation or raise_exception then
      -- No client or booking from a failed attempt survives this subtransaction.
      continue;
    end;
  end loop;
  raise exception 'Requested time is unavailable' using errcode='23P01';
end $$;

-- Explicitly scoped exposed SECURITY INVOKER entrypoints; all privileged logic
-- lives in the non-exposed private schema and independently checks auth.
create or replace function public.claim_staff_access() returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.claim_staff_access()$$;
create or replace function public.staff_access_manage(p_action text,p_email text,p_full_name text default null,p_role text default null) returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.staff_access_manage(p_action,p_email,p_full_name,p_role)$$;
create or replace function public.staff_access_list() returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.staff_access_list()$$;
create or replace function public.staff_audit_list() returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.staff_audit_list()$$;
create or replace function public.booking_manage(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.booking_manage(p_action,p_payload)$$;
create or replace function public.psychologist_manage(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.psychologist_manage(p_action,p_payload)$$;
create or replace function public.workspace_record_manage(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.workspace_record_manage(p_action,p_payload)$$;
create or replace function public.booking_intake(p_payload jsonb) returns jsonb language sql security invoker set search_path=pg_catalog as $$select namuun_private.booking_intake(p_payload)$$;

revoke all on all functions in schema namuun_private from public, anon, authenticated, service_role;
grant execute on function namuun_private.staff_role(),namuun_private.is_admin(),namuun_private.owns_psychologist(uuid),namuun_private.can_manage_psychologist(uuid) to authenticated;
grant execute on function namuun_private.claim_staff_access(),namuun_private.staff_access_manage(text,text,text,text),namuun_private.staff_access_list(),namuun_private.staff_audit_list(),
  namuun_private.booking_manage(text,jsonb),namuun_private.psychologist_manage(text,jsonb),namuun_private.workspace_record_manage(text,jsonb) to authenticated;
grant execute on function namuun_private.booking_intake(jsonb) to service_role;
revoke all on function public.claim_staff_access(),public.staff_access_manage(text,text,text,text),public.staff_access_list(),public.staff_audit_list(),
  public.booking_manage(text,jsonb),public.psychologist_manage(text,jsonb),public.workspace_record_manage(text,jsonb),public.booking_intake(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.claim_staff_access(),public.staff_access_manage(text,text,text,text),public.staff_access_list(),public.staff_audit_list(),
  public.booking_manage(text,jsonb),public.psychologist_manage(text,jsonb),public.workspace_record_manage(text,jsonb) to authenticated;
grant execute on function public.booking_intake(jsonb) to service_role;

commit;
