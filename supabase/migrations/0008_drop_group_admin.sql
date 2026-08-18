-- ============================================================================
-- Drop the group-admin role, and let app admins be managed from the app
-- ============================================================================
--
-- Group admin existed so holidays and joins were not blocked on one person.
-- Holidays moved to app admins, which left the role with nothing but approving
-- joins — not enough to justify a second rank inside every group. Anyone
-- currently holding it becomes a plain member.
--
-- The enum value stays: dropping a value from a Postgres enum means rebuilding
-- the type and every column using it, which is a lot of risk to remove a word
-- nothing will write again.
--
-- Safe to run more than once.

update public.group_members set role = 'member' where role = 'admin';

-- ---------------------------------------------------------------------------
-- Who an app admin can choose from.
--
-- Lists people who have actually joined a group, rather than every row in
-- auth.users — you can only sensibly hand this power to someone you recognise,
-- and a raw account list is both longer and less recognisable.
--
-- Returns nothing at all unless the caller is already an app admin.
create or replace view public.admin_people as
select
  m.user_id,
  min(m.display_name)                as display_name,
  min(m.email)                       as email,
  count(distinct m.group_id)::int    as group_count,
  exists (select 1 from public.app_admins a where a.user_id = m.user_id) as is_app_admin
from public.group_members m
where public.is_app_admin()
group by m.user_id;

grant select on public.admin_people to authenticated;
revoke all on public.admin_people from anon;
