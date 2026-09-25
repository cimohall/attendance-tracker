-- ============================================================================
-- Open Attenly to everyone, not just one school
-- ============================================================================
--
-- Attenly started inside one school, and three things were built for that:
--
--   1. The home-page leaderboard listed every student in every group. Inside
--      one school that was a feature; open to the public it means a stranger
--      can read other schools' names, roll numbers and percentages.
--   2. "Sunday + second Saturday" was hard-wired as the weekly off. Schools
--      and colleges differ, so each group now picks its own.
--   3. App admins could read every group's edit history, with student names.
--      The people running the app should not be able to browse children's
--      attendance in groups they are not part of.
--   4. Every member could read every other member's email address.
--
-- Holidays and exams move to the group owner in the API (see
-- app/api/class-days/route.ts); every change is still written to the group's
-- history, where all members can see it.
--
-- Safe to run more than once.

-- ------------------------------------------------------ 1. leaderboard ----
-- Same columns as before, but only for groups you belong to. The view still
-- runs with the owner's rights (so it can use attendance_summary()), so the
-- membership check has to live in the view itself.
create or replace view public.directory_students as
select
  s.id       as student_id,
  s.group_id,
  g.name     as group_name,
  s.name,
  s.roll_no,
  sm.present,
  sm.absent,
  sm.leave_count,
  sm.unmarked,
  sm.pct
from public.students s
join public.groups g on g.id = s.group_id
left join public.attendance_summary() sm on sm.student_id = s.id
where s.is_active
  and public.is_member(s.group_id);

-- ---------------------------------------------------- 2. weekly offs ----
alter table public.groups
  add column if not exists weekly_off text not null default 'sun'
  check (weekly_off in ('sun', 'sun_2nd_sat', 'sat_sun', 'none'));

-- Groups that already existed keep the rule they have been using all along.
-- The marker comment below makes this one-off: a second run finds it and skips.
do $$
begin
  if coalesce(obj_description('public.groups'::regclass), '') not like '%weekly_off backfilled%' then
    update public.groups set weekly_off = 'sun_2nd_sat';
    comment on table public.groups is 'weekly_off backfilled by 0010';
  end if;
end $$;

-- isodow: 1 = Monday … 6 = Saturday, 7 = Sunday. A Saturday on day 8..14 of
-- its month is exactly the second Saturday.
create or replace function public.is_weekly_off(rule text, d date)
returns boolean
language sql
immutable
parallel safe
as $$
  select case rule
    when 'none'        then false
    when 'sun'         then extract(isodow from d) = 7
    when 'sat_sun'     then extract(isodow from d) in (6, 7)
    when 'sun_2nd_sat' then extract(isodow from d) = 7
                         or (extract(isodow from d) = 6 and extract(day from d) between 8 and 14)
    else false
  end;
$$;

-- The one answer to "is this a non-teaching day for this group?". Everything
-- that computes a percentage goes through here, so nothing can disagree.
create or replace function public.is_day_off(g uuid, d date)
returns boolean
language sql
stable
parallel safe
set search_path = public
as $$
  select exists (
           select 1 from public.class_days c
            where c.group_id = g and c.date = d
         )
      or public.is_weekly_off(
           (select weekly_off from public.groups where id = g),
           d
         );
$$;

-- ------------------------------------------- 3. app-admin privacy ----
-- App admins keep the per-group totals (admin_groups: counts only) and the
-- list of people they can make admins (admin_people). The cross-group history
-- with student names is removed.
drop view if exists public.admin_audit;

-- ------------------------------------------- 4. members' email addresses ----
-- group_members holds each member's email, and group_members_read lets every
-- member read every row of their group. In a school class that was harmless;
-- in a group of strangers it hands everyone's email to anyone who joins.
--
-- The browser never shows another member's email, so it simply stops being
-- able to read that column. Every other column stays readable exactly as
-- before. The server uses service_role, which is unaffected, and the owner
-- still sees a requester's email through join_requests.
revoke select on public.group_members from authenticated;
grant select (group_id, user_id, display_name, student_id, role, joined_at, can_undo)
  on public.group_members to authenticated;
