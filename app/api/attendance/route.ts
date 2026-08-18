import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { getStudentInGroup, requireCanEdit, requireMember } from "@/lib/api/guards";
import { json } from "@/lib/api/http";
import { checkRate, guardOverwrite, recordEvent } from "@/lib/api/rate";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Attendance } from "@/lib/types";

const Body = z.object({
  groupId: z.uuid(),
  studentId: z.uuid(),
  date: z.iso.date(),
  status: z.enum(["present", "absent", "leave"]),
  note: z.string().max(200).nullish(),
  confirmBulk: z.boolean().optional(),
});

export const POST = withAuth(Body, async ({ user, body }) => {
  const admin = supabaseAdmin();

  // 1. Caller is an approved member
  const member = await requireMember(user.id, body.groupId);

  // 2. Student belongs to this same group
  const student = await getStudentInGroup(body.studentId, body.groupId);

  // 3. Their edit_policy allows it
  await requireCanEdit(member, student);

  // 4. Rate limit + vandalism guard
  await checkRate(user.id, "attendance", 400, 60, "Slow down — try again in a minute");

  const { data: existing } = await admin
    .from("attendance")
    .select("*")
    .eq("student_id", body.studentId)
    .eq("date", body.date)
    .maybeSingle<Attendance>();

  const isOverwriteOfOther =
    !!existing &&
    existing.status !== body.status &&
    member.student_id !== student.id;

  if (isOverwriteOfOther) {
    await guardOverwrite(
      user.id,
      body.groupId,
      member.display_name,
      body.confirmBulk ?? false,
    );
  }

  // 5. Write + audit log
  const { data: saved, error } = await admin
    .from("attendance")
    .upsert(
      {
        group_id: body.groupId,
        student_id: body.studentId,
        date: body.date,
        status: body.status,
        note: body.note ?? null,
        updated_by: user.id,
        updated_by_name: member.display_name,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id,date" },
    )
    .select()
    .single();

  if (error) throw error;

  await admin.from("attendance_log").insert({
    group_id: body.groupId,
    student_id: student.id,
    student_name: student.name,
    date: body.date,
    old_status: existing?.status ?? null,
    new_status: body.status,
    actor_id: user.id,
    actor_name: member.display_name,
    action: existing ? "update" : "create",
  });

  await recordEvent(user.id, "attendance");
  if (isOverwriteOfOther) await recordEvent(user.id, "overwrite");

  return json({ attendance: saved });
});

const DeleteBody = z.object({
  groupId: z.uuid(),
  studentId: z.uuid(),
  date: z.iso.date(),
});

/**
 * Clears one record. Undo needs this: reversing a change that first created a
 * record means removing it, not writing some other status over it.
 *
 * Same permission gate as marking — if you may not set someone's attendance,
 * you may not delete it either.
 */
export const DELETE = withAuth(DeleteBody, async ({ user, body }) => {
  const admin = supabaseAdmin();

  const member = await requireMember(user.id, body.groupId);
  const student = await getStudentInGroup(body.studentId, body.groupId);
  await requireCanEdit(member, student);

  const { data: existing } = await admin
    .from("attendance")
    .select("*")
    .eq("student_id", body.studentId)
    .eq("date", body.date)
    .maybeSingle<Attendance>();

  if (!existing) return json({ ok: true });

  const { error } = await admin
    .from("attendance")
    .delete()
    .eq("student_id", body.studentId)
    .eq("date", body.date);
  if (error) throw error;

  await admin.from("attendance_log").insert({
    group_id: body.groupId,
    student_id: student.id,
    student_name: student.name,
    date: body.date,
    old_status: existing.status,
    new_status: null,
    actor_id: user.id,
    actor_name: member.display_name,
    action: "delete",
  });

  return json({ ok: true });
});
