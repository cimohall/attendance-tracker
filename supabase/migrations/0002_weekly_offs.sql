-- ============================================================================
-- Weekly offs: every Sunday and every second Saturday
-- ============================================================================
--
-- These are a RULE, not rows. Inserting a class_days row for every Sunday
-- would mean thousands of records that have to be topped up every year and
-- can silently run out. A rule covers every past and future date for free.
--
-- Precedence, highest first:
--   1. An explicit class_days row (holiday / vacation / exam) → day off
--   2. Otherwise                                              → the weekly rule
--
-- Safe to run more than once.

-- An earlier draft of this file carried a per-day override column. It is gone
-- again, so drop it if that version was ever applied.
alter table public.class_days drop column if exists is_working;

-- ---------------------------------------------------------------------------
-- isodow: 1 = Monday … 6 = Saturday, 7 = Sunday.
-- The Saturdays of any month land on days 1-7, 8-14, 15-21, 22-28, 29-31, so
-- a Saturday whose day-of-month is 8..14 is exactly the second Saturday.
create or replace function public.is_weekly_off(d date)
returns boolean
language sql
immutable
parallel safe
as $$
  select extract(isodow from d) = 7
      or (extract(isodow from d) = 6 and extract(day from d) between 8 and 14);
$$;

-- One place that answers "is this a non-teaching day for this group?".
-- Both branches of student_stats call it, so the percentage and the unmarked
-- count can never drift apart.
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
      or public.is_weekly_off(d);
$$;

-- ---------------------------------------------------------------------------
-- student_stats, rebuilt on top of is_day_off().
--
--   1. A day off is excluded from the percentage even if somebody marked
--      attendance on it by mistake.
--   2. Leave never enters the denominator.
--   3. % = present / (present + absent) * 100
--
-- security_invoker = true is REQUIRED. Without it the view runs with the
-- owner's rights and bypasses RLS completely.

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
  -- session days this student has no record for at all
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

grant select on public.student_stats to authenticated;
