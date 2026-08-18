-- ============================================================================
-- Students supply their own roll number when they join
-- ============================================================================
--
-- Previously an admin typed the whole class into a roster and members were
-- linked to those rows afterwards. Now each person enters their own class
-- roll number at join time, so the number has to travel with the request
-- until an admin approves it and the student row is created.
--
-- Safe to run more than once.

alter table public.join_requests
  add column if not exists roll_no text;

comment on column public.join_requests.roll_no is
  'Class roll number the person entered themselves; copied onto their student row on approval.';
