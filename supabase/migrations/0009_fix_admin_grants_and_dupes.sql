-- ============================================================================
-- Fix: the server could not read app_admins, and roll numbers could duplicate
-- ============================================================================
--
-- Safe to run more than once.

-- ------------------------------------------------------------------ grants --
-- 0001 ran `grant all on all tables in schema public to service_role`. That
-- grants against the tables that existed *at that moment* — it is a one-off,
-- not a standing rule. app_admins was created later in 0005, so it never got
-- the grant, and every server read of it failed with "permission denied".
--
-- requireAppAdmin() reads that table, so the failure surfaced as "Only an app
-- admin can mark non-teaching days" for everyone, including actual admins, and
-- the app-admin toggle could not write either.
--
-- Re-grant to catch up, then set a default so the next new table is covered
-- without anyone having to remember this.
grant all on all tables     in schema public to service_role;
grant all on all sequences  in schema public to service_role;

alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- app_admins keeps RLS on with no policies, so this grant changes nothing for
-- the browser: anon and authenticated still cannot see a single row.
revoke all on public.app_admins from anon, authenticated;

-- ------------------------------------------------------------------- admin --
-- Seed again in case the account did not exist yet when 0005 ran.
insert into public.app_admins (user_id)
select id from auth.users where email = 'cimohall5@gmail.com'
on conflict (user_id) do nothing;

-- ------------------------------------------------- duplicate roll numbers --
-- Approving a join request inserts a student row. That insert had no guard, so
-- a double-tap on Approve created the person twice; the membership then pointed
-- at whichever row was written last and the first was left orphaned.
--
-- Delete only the orphans: same group and roll number as a row we are keeping,
-- claimed by nobody, and carrying no attendance. Anything holding real data is
-- left alone even if it looks like a duplicate — a wrong delete here is
-- unrecoverable, a leftover duplicate is merely untidy.
with ranked as (
  select
    s.id,
    row_number() over (
      partition by s.group_id, lower(btrim(s.roll_no))
      order by
        (exists (select 1 from public.group_members m where m.student_id = s.id)) desc,
        (select count(*) from public.attendance a where a.student_id = s.id) desc,
        s.created_at asc
    ) as rn
  from public.students s
  where s.roll_no is not null and btrim(s.roll_no) <> ''
)
delete from public.students s
where s.id in (select id from ranked where rn > 1)
  and not exists (select 1 from public.group_members m where m.student_id = s.id)
  and not exists (select 1 from public.attendance   a where a.student_id = s.id);

-- Now make it impossible at the database level, whatever the app does. Scoped
-- to active students so a roll number freed up by a departing student can be
-- reused later.
create unique index if not exists students_group_roll_uniq
  on public.students (group_id, lower(btrim(roll_no)))
  where roll_no is not null and btrim(roll_no) <> '' and is_active;
