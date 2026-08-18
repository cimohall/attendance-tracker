-- ============================================================================
-- App admin: one account that can read every group's audit trail
-- ============================================================================
--
-- Group owners already see their own group's history. This is the level above
-- that: an account which can look across every group, including ones it is
-- not a member of.
--
-- It is READ ONLY by design. An app admin can see what happened everywhere,
-- but cannot mark attendance, approve joins, or change anything — those still
-- require being an owner or admin of that specific group. Being able to watch
-- is a much smaller power than being able to act, and keeping them separate
-- means this account cannot quietly become a way around the group rules.
--
-- Safe to run more than once.

create table if not exists public.app_admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;
-- No policies at all, on purpose: the client can never read or write this
-- table. Only SECURITY DEFINER functions and the server ever touch it, so
-- nobody can discover who the admins are, or add themselves.

-- Seed the first admin. Change the address here if the owner account changes.
insert into public.app_admins (user_id)
select id from auth.users where email = 'cimohall5@gmail.com'
on conflict (user_id) do nothing;

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Both views return zero rows for everyone who is not an app admin, so the
-- same query is safe to run from any account — no separate code path, and no
-- way to tell from the client whether the table even has rows.

create or replace view public.admin_groups as
select
  g.id,
  g.name,
  g.created_at,
  (select count(*) from public.group_members m where m.group_id = g.id)::int as member_count,
  (select count(*) from public.students     s where s.group_id = g.id)::int as student_count,
  (select count(*) from public.attendance   a where a.group_id = g.id)::int as record_count
from public.groups g
where public.is_app_admin();

create or replace view public.admin_audit as
select
  l.id,
  l.group_id,
  g.name as group_name,
  l.student_name,
  l.date,
  l.old_status,
  l.new_status,
  l.actor_name,
  l.action,
  l.at
from public.attendance_log l
join public.groups g on g.id = l.group_id
where public.is_app_admin();

grant select on public.admin_groups to authenticated;
grant select on public.admin_audit  to authenticated;

revoke all on public.admin_groups from anon;
revoke all on public.admin_audit  from anon;
