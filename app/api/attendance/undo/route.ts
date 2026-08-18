import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { getStudentInGroup, requireCanEdit, requireMember } from "@/lib/api/guards";
import { bad, forbidden, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { AttStatus, Attendance, AuditEntry } from "@/lib/types";

const Body = z.object({
  groupId: z.uuid(),
  logId: z.number().int().positive(),
});

/**
 * Undo one History entry.
 *
 * The client sends only the entry's id — the server reads the old value from
 * the audit log itself and applies it. Letting the client say what to restore
 * would mean trusting it about what used to be true, which is exactly the
 * thing the log exists to settle.
 *
 * Two permissions have to pass, and they are different questions:
 *   can_undo (or owner)  — may this person use History's undo at all
 *   requireCanEdit       — may they change THIS student's attendance
 *
 * The second is the real boundary. A student who set their policy to only_me
 * stays protected even from a member the owner granted undo to.
 */
export const POST = withAuth(Body, async ({ user, body }) => {
  const admin = supabaseAdmin();
  const member = await requireMember(user.id, body.groupId);

  if (member.role !== "owner" && !member.can_undo) {
    throw forbidden("no_undo_permission", "The group owner has not given you undo access");
  }

  const { data: entry } = await admin
    .from("attendance_log")
    .select("*")
    .eq("id", body.logId)
    .eq("group_id", body.groupId)
    .maybeSingle<AuditEntry>();

  if (!entry) throw notFound("That history entry doesn't exist");
  if (!entry.student_id || !entry.date) {
    throw bad("not_undoable", "This kind of change can't be undone");
  }

  const student = await getStudentInGroup(entry.student_id, body.groupId);
  await requireCanEdit(member, student);

  const { data: current } = await admin
    .from("attendance")
    .select("*")
    .eq("student_id", entry.student_id)
    .eq("date", entry.date)
    .maybeSingle<Attendance>();

  // A null old_status means the entry created the record, so reversing it
  // removes the row rather than writing some other value over it.
  if (entry.old_status == null) {
    if (current) {
      const { error } = await admin
        .from("attendance")
        .delete()
        .eq("student_id", entry.student_id)
        .eq("date", entry.date);
      if (error) throw error;
    }
  } else {
    const { error } = await admin.from("attendance").upsert(
      {
        group_id: body.groupId,
        student_id: entry.student_id,
        date: entry.date,
        status: entry.old_status as AttStatus,
        updated_by: user.id,
        updated_by_name: member.display_name,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id,date" },
    );
    if (error) throw error;
  }

  // The undo is itself logged, so History never loses the fact it happened.
  await admin.from("attendance_log").insert({
    group_id: body.groupId,
    student_id: entry.student_id,
    student_name: student.name,
    date: entry.date,
    old_status: current?.status ?? null,
    new_status: entry.old_status,
    actor_id: user.id,
    actor_name: member.display_name,
    action: "undo",
  });

  return json({ ok: true, restored: entry.old_status });
});
