import type { GroupMember, Student } from "./types";

/**
 * Client-side mirror of `lib/api/guards.ts`. This only decides what the UI
 * offers — the server re-checks every write, so a wrong answer here can never
 * become a wrong write.
 *
 * `allowlist` deliberately returns false: the actual list lives server-side,
 * so the UI stays on the safe side and shows "Suggest" instead. Worst case a
 * permitted editor sees one extra tap, never an edit that silently fails.
 */
export function canEditStudent(
  me: GroupMember | null,
  student: Student,
  members: GroupMember[],
): boolean {
  if (!me) return false;
  if (me.student_id === student.id) return true;

  // Nobody has claimed this roster entry, so somebody has to keep it updated.
  const claimed = members.some((m) => m.student_id === student.id);
  if (!claimed) return true;

  switch (student.edit_policy) {
    case "everyone":
      return true;
    case "admins":
      return me.role === "owner" || me.role === "admin";
    case "allowlist":
    case "only_me":
      return false;
  }
}
