-- ============================================================================
-- Attendance Tracker — initial schema
-- ============================================================================
-- SECURITY MODEL (padhna zaroori hai isse chhedne se pehle):
--
--   Client sirf READ kar sakta hai, wo bhi RLS ke through.
--   Har table pe SELECT policy hai, par INSERT/UPDATE/DELETE policy EK BHI NAHI.
--   Postgres me "koi policy nahi" ka matlab hai "deny" — to anon/authenticated
--   role se koi write ho hi nahi sakta, chahe koi anon key nikaal ke apna
--   client hi kyun na bana le.
--
--   Saare writes Next.js API se hote hain jo service_role key use karta hai,
--   aur service_role RLS bypass karta hai — par sirf authorization ke baad.
-- ============================================================================

-- Ye file ek baar chalne ke liye hai. Agar beech me error aaye aur dobara
-- chalana pade, to pehle ye do lines uncomment karke chalao (SAARA DATA
-- MIT JAYEGA — sirf setup ke waqt use karna):
--
--   drop schema public cascade;
--   create schema public;
--   grant usage on schema public to anon, authenticated, service_role;
--   alter default privileges in schema public
--     grant all on tables to anon, authenticated, service_role;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums ----
create type att_status  as enum ('present', 'absent', 'leave');
create type day_type    as enum ('holiday', 'vacation', 'exam', 'no_class');
create type edit_policy as enum ('everyone', 'allowlist', 'admins', 'only_me');
create type member_role as enum ('owner', 'admin', 'member');
create type req_status  as enum ('pending', 'approved', 'rejected');
create type corr_status as enum ('pending', 'accepted', 'rejected');

-- --------------------------------------------------------------- groups ----
create table public.groups (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 1 and 80),
  join_code            text not null unique,
  target_pct           numeric(5, 2) not null default 75
                         check (target_pct > 0 and target_pct <= 100),
  leave_rule           text not null default 'exclude'
                         check (leave_rule in ('exclude', 'present', 'absent')),
  allowed_email_domain text,
  reminder_hour_utc    smallint check (reminder_hour_utc between 0 and 23),
  created_by           uuid not null references auth.users (id),
  created_at           timestamptz not null default now()
);

-- -------------------------------------------------------------- students ----
-- Class ka roster. Ye group_members se ALAG hai: roster me 60 naam ho sakte
-- hain jabki app sirf 20 logon ne install ki ho.
create table public.students (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  roll_no     text,
  is_active   boolean not null default true,
  edit_policy edit_policy not null default 'everyone',
  created_at  timestamptz not null default now()
);
create index students_group_idx on public.students (group_id);

-- --------------------------------------------------------- group_members ----
-- Jinke pas asli app access hai. student_id se wo roster ke apne naam se
-- judte hain — tabhi unki row "You" ban ke top pe pin hoti hai.
create table public.group_members (
  group_id     uuid not null references public.groups (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  email        text,
  student_id   uuid references public.students (id) on delete set null,
  role         member_role not null default 'member',
  joined_at    timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- --------------------------------------------------------- join_requests ----
-- Perimeter gate. Code jaanne se sirf yahan tak pahuncha ja sakta hai —
-- approve hone tak group ka koi data nahi dikhta.
create table public.join_requests (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  email        text not null,
  display_name text not null,
  status       req_status not null default 'pending',
  note         text,
  requested_at timestamptz not null default now(),
  resolved_by  uuid references auth.users (id),
  resolved_at  timestamptz,
  unique (group_id, user_id)
);
create index join_requests_group_status_idx
  on public.join_requests (group_id, status);

-- ------------------------------------------------------- student_editors ----
-- edit_policy = 'allowlist' ke liye. group_id yahan jaan-boojh ke duplicate
-- hai taaki RLS policy ko students table pe join na karna pade.
create table public.student_editors (
  group_id   uuid not null references public.groups (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  primary key (student_id, user_id)
);

-- ------------------------------------------------------------ attendance ----
create table public.attendance (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups (id) on delete cascade,
  student_id      uuid not null references public.students (id) on delete cascade,
  date            date not null,
  status          att_status not null,
  note            text,
  updated_by      uuid not null references auth.users (id),
  updated_by_name text not null,
  updated_at      timestamptz not null default now(),
  unique (student_id, date)
);
create index attendance_group_date_idx on public.attendance (group_id, date);

-- ------------------------------------------------------------ class_days ----
-- Poore group ke liye non-teaching din (summer vacation, exam, holiday).
-- Ye har student ke % calculation pe bhaari padta hai — dekho student_stats.
create table public.class_days (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups (id) on delete cascade,
  date            date not null,
  type            day_type not null,
  label           text,
  created_by      uuid references auth.users (id),
  created_by_name text,
  created_at      timestamptz not null default now(),
  unique (group_id, date)
);

-- -------------------------------------------------------- attendance_log ----
-- Append-only. Koi UPDATE/DELETE policy nahi hai, to client kisi bhi tareeke
-- se history mita nahi sakta. Point-in-time restore isi se chalta hai.
create table public.attendance_log (
  id          bigserial primary key,
  group_id    uuid not null references public.groups (id) on delete cascade,
  student_id  uuid,
  student_name text,
  date        date,
  old_status  text,
  new_status  text,
  actor_id    uuid,
  actor_name  text,
  action      text not null,
  at          timestamptz not null default now()
);
create index attendance_log_group_at_idx on public.attendance_log (group_id, at desc);

-- ----------------------------------------------------------- corrections ----
-- Jab kisi ke pas permission na ho par galti dikhe.
create table public.corrections (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid not null references public.groups (id) on delete cascade,
  student_id        uuid not null references public.students (id) on delete cascade,
  date              date not null,
  suggested_status  att_status not null,
  reason            text,
  requested_by      uuid not null references auth.users (id),
  requested_by_name text not null,
  status            corr_status not null default 'pending',
  created_at        timestamptz not null default now(),
  resolved_at       timestamptz
);
create index corrections_student_status_idx
  on public.corrections (student_id, status);

-- ---------------------------------------------------- rate_events (server) --
-- Rate limiting + vandalism guard. Client ko ye kabhi nahi dikhta.
create table public.rate_events (
  id      bigserial primary key,
  user_id uuid not null,
  kind    text not null,
  at      timestamptz not null default now()
);
create index rate_events_lookup_idx on public.rate_events (user_id, kind, at desc);

-- ---------------------------------------------------- push_subscriptions ----
create table public.push_subscriptions (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- ======================================================== helper functions ==
-- SECURITY DEFINER zaroori hai: ye group_members ko RLS bypass karke padhta
-- hai, warna group_members ki apni policy khud ko hi call karke infinite
-- recursion me chali jaati.
-- search_path pin karna bhi zaroori hai (SECURITY DEFINER ka standard hardening).

create or replace function public.is_member(g uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = auth.uid()
  );
$$;

create or replace function public.is_group_admin(g uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = g
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

-- ==================================================================== RLS ==
alter table public.groups             enable row level security;
alter table public.students           enable row level security;
alter table public.group_members      enable row level security;
alter table public.join_requests      enable row level security;
alter table public.student_editors    enable row level security;
alter table public.attendance         enable row level security;
alter table public.class_days         enable row level security;
alter table public.attendance_log     enable row level security;
alter table public.corrections        enable row level security;
alter table public.rate_events        enable row level security;
alter table public.push_subscriptions enable row level security;

-- Sirf SELECT policies. Koi write policy jaan-boojh ke nahi hai.

create policy groups_read on public.groups
  for select to authenticated using (public.is_member(id));

create policy students_read on public.students
  for select to authenticated using (public.is_member(group_id));

create policy group_members_read on public.group_members
  for select to authenticated using (public.is_member(group_id));

create policy student_editors_read on public.student_editors
  for select to authenticated using (public.is_member(group_id));

create policy attendance_read on public.attendance
  for select to authenticated using (public.is_member(group_id));

create policy class_days_read on public.class_days
  for select to authenticated using (public.is_member(group_id));

create policy attendance_log_read on public.attendance_log
  for select to authenticated using (public.is_member(group_id));

create policy corrections_read on public.corrections
  for select to authenticated using (public.is_member(group_id));

-- Apni pending request khud dekh sakte ho (taaki "waiting for approval"
-- screen chal sake), aur admin apne group ki saari requests dekh sakta hai.
create policy join_requests_read on public.join_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_group_admin(group_id));

create policy push_subscriptions_read on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

-- rate_events: koi policy nahi = client ke liye poori tarah invisible.

-- ========================================================= stats view ======
-- Attendance % ke teen rules, ek jagah:
--
--   1. Session date = jis din kam se kam ek attendance likhi gayi ho AUR
--      us din koi class_days marker na ho.
--   2. class_days sab pe bhaari — vacation/exam wale din har student ke
--      denominator se nikal jaate hain, chahe kisi ne galti se present
--      mark kar diya ho.
--   3. Leave denominator me nahi aata.
--
--   % = present / (present + absent) * 100
--
-- security_invoker = true ZAROORI hai. Iske bina view apne owner ke rights
-- se chalta hai aur RLS ko poori tarah bypass kar deta hai.

create or replace view public.student_stats
with (security_invoker = true) as
with counted as (
  select
    s.id       as student_id,
    s.group_id as group_id,
    count(*) filter (where a.status = 'present')::int as present,
    count(*) filter (where a.status = 'absent')::int  as absent,
    count(*) filter (where a.status = 'leave')::int   as leave_count
  from public.students s
  left join public.attendance a
         on a.student_id = s.id
        and not exists (
              select 1 from public.class_days c
              where c.group_id = s.group_id and c.date = a.date
            )
  group by s.id, s.group_id
),
session_counts as (
  select a.group_id, count(distinct a.date)::int as session_days
  from public.attendance a
  where not exists (
    select 1 from public.class_days c
    where c.group_id = a.group_id and c.date = a.date
  )
  group by a.group_id
)
select
  c.student_id,
  c.group_id,
  c.present,
  c.absent,
  c.leave_count,
  (c.present + c.absent) as effective_total,
  -- jin session days pe is student ka koi record hi nahi hai
  greatest(
    coalesce(sc.session_days, 0) - (c.present + c.absent + c.leave_count),
    0
  ) as unmarked,
  case
    when (c.present + c.absent) = 0 then null
    else round(c.present::numeric * 100 / (c.present + c.absent), 2)
  end as pct
from counted c
left join session_counts sc on sc.group_id = c.group_id;

-- ================================================================ grants ==
-- Ye block jaan-boojh ke explicit hai (Supabase settings me "Automatically
-- expose new tables" OFF hai). Fayda ye hai ki writes ab DO layers se blocked
-- hain: RLS me koi write policy nahi hai, AUR authenticated ko INSERT/UPDATE/
-- DELETE ka grant hi nahi hai. Ek layer galti se khul bhi jaye to doosri
-- pakad legi.
--
-- rate_events yahan jaan-boojh ke nahi hai — wo poori tarah server-only hai.

grant usage on schema public to anon, authenticated, service_role;

grant select on public.groups             to authenticated;
grant select on public.students           to authenticated;
grant select on public.group_members      to authenticated;
grant select on public.join_requests      to authenticated;
grant select on public.student_editors    to authenticated;
grant select on public.attendance         to authenticated;
grant select on public.class_days         to authenticated;
grant select on public.attendance_log     to authenticated;
grant select on public.corrections        to authenticated;
grant select on public.push_subscriptions to authenticated;

-- View pe grant. security_invoker ke saath underlying tables ki RLS phir bhi
-- lagti hai, to ye sirf "view dikh sakta hai" hai — "sabka data dikh sakta
-- hai" nahi.
grant select on public.student_stats to authenticated;

-- Backend (service_role) ko poora access — ye RLS bypass karta hai, par
-- sirf server pe chalta hai aur wahan har request authorize hoti hai.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- =========================================================== realtime ======
-- Ek banda mark kare to baaki sabki screen turant update ho.
alter publication supabase_realtime add table public.attendance;
alter publication supabase_realtime add table public.students;
alter publication supabase_realtime add table public.class_days;
