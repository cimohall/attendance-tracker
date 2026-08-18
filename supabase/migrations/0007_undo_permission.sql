-- ============================================================================
-- Per-member undo permission, controlled by the group owner
-- ============================================================================
--
-- Everyone in a group can read its History. Undoing an entry from there is a
-- separate thing the owner hands out one member at a time.
--
-- Worth being precise about what this is: undo restores a previous value, and
-- any member whose edit_policy already lets them mark that student could set
-- the same value by hand from the calendar. So this governs the History
-- shortcut — who gets a one-tap reversal with the old value filled in — not
-- whether someone can change attendance at all. That question is still
-- answered by students.edit_policy, and always on the server.
--
-- Owners always have it, so the column only ever needs to describe members.
--
-- Safe to run more than once.

alter table public.group_members
  add column if not exists can_undo boolean not null default false;

comment on column public.group_members.can_undo is
  'Owner-granted: may undo entries from the group History. Owners always can.';
