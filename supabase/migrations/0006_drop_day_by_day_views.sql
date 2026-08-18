-- ============================================================================
-- Close the day-by-day leak
-- ============================================================================
--
-- An earlier draft of 0004 created directory_attendance and directory_class_days
-- so a student page could show anyone's calendar. That page is gone: who was in
-- on which day should only be visible inside the group.
--
-- Removing them from 0004 was not enough — the views were already created in
-- the database, and editing a migration file never un-runs it. Until these are
-- dropped, any signed-in person can query day-by-day attendance for every
-- group, whether or not they are a member of it.
--
-- The cross-group surface is now directory_students alone: names, roll numbers,
-- group name and totals. Nothing per-day.
--
-- Safe to run more than once.

drop view if exists public.directory_attendance;
drop view if exists public.directory_class_days;

-- Also grant the new objects to service_role, which 0001's
-- "grant all on all tables" could not cover because it only applied to tables
-- that existed when it ran. Nothing in the app depends on this — the browser
-- reads as `authenticated` — but it keeps the server able to inspect them.
grant select on public.directory_students to service_role;
grant select on public.admin_groups       to service_role;
grant select on public.admin_audit        to service_role;
grant select on public.student_stats      to service_role;
