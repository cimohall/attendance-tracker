-- ============================================================================
-- Remove app admins: each group is controlled only by the person who made it
-- ============================================================================
--
-- App admins were a level above every group, from when Attenly served one
-- school. Open to everyone, there is no reason for anyone to sit above a
-- group: its owner approves members, sets the weekly off, and marks holidays
-- and exams. So the role, its table and its views go.
--
-- Nothing in the app reads these any more (the /admin page and its API were
-- removed in the same change), so the order against the deploy does not matter.
--
-- Safe to run more than once.

drop view if exists public.admin_people;
drop view if exists public.admin_groups;
drop view if exists public.admin_audit;   -- already gone after 0010; harmless if so
drop function if exists public.is_app_admin();
drop table if exists public.app_admins;
