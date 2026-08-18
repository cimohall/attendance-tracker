-- ============================================================================
-- Directory: every student, visible to any signed-in user
-- ============================================================================
--
-- Up to now a person could only read their own group. This opens a read-only
-- window across groups for TOTALS ONLY — names, roll numbers and percentages.
-- Day-by-day attendance is deliberately NOT exposed: who was in on which day
-- stays visible only to the people inside that group.
--
-- Why not just add a permissive policy to `students` / `groups`?
--   groups        holds join_code
--   group_members holds email addresses
--   attendance    holds updated_by / updated_by_name
--   attendance_log holds the full edit history
-- Opening those tables would leak all of that. Instead one view below is the
-- entire cross-group surface, and it lists its columns explicitly — a column
-- that isn't named there can never be reached through it.
--
-- The view is SECURITY DEFINER on purpose (no security_invoker), so it sees
-- past RLS. The column list is what does the access control. Writes are
-- unaffected: there are still no write grants or policies for `authenticated`.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- One canonical place for the percentage maths.
--
-- Both student_stats (in-group) and the directory (cross-group) call this, so
-- the two can never drift and show a student two different numbers.
create or replace function public.attendance_summary()
returns table (
  student_id      uuid,
  group_id        uuid,
  present         int,
  absent          int,
  leave_count     int,
  effective_total int,
  unmarked        int,
  pct             numeric
)
language sql
stable
security definer
set search_path = public
as $$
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
          and not public.is_day_off(s.group_id, a.date)
    group by s.id, s.group_id
  ),
  session_counts as (
    select a.group_id, count(distinct a.date)::int as session_days
    from public.attendance a
    where not public.is_day_off(a.group_id, a.date)
    group by a.group_id
  )
  select
    c.student_id,
    c.group_id,
    c.present,
    c.absent,
    c.leave_count,
    (c.present + c.absent) as effective_total,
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
$$;

-- student_stats keeps its old shape and stays scoped to your own groups.
create or replace view public.student_stats as
select * from public.attendance_summary()
where public.is_member(group_id);

-- ---------------------------------------------------------------------------
-- The directory surface. Every column here is deliberate.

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
where s.is_active;

-- ---------------------------------------------------------------------------
-- Signed-in users only. anon is never granted anything here, so the directory
-- is invisible without an account.
grant select on public.student_stats      to authenticated;
grant select on public.directory_students to authenticated;

revoke all on public.directory_students from anon;
