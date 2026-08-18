import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { canEditStudent, getStudentInGroup, requireMember } from "@/lib/api/guards";
import { bad, json } from "@/lib/api/http";
import { checkRate, recordEvent } from "@/lib/api/rate";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  groupId: z.uuid(),
  studentId: z.uuid(),
  date: z.iso.date(),
  suggestedStatus: z.enum(["present", "absent", "leave"]),
  reason: z.string().trim().max(200).nullish(),
});

/**
 * For when you spot a mistake but don't have permission. The request goes to
 * that student, who accepts or rejects it in one tap.
 */
export const POST = withAuth(Body, async ({ user, body }) => {
  const admin = supabaseAdmin();
  const member = await requireMember(user.id, body.groupId);
  const student = await getStudentInGroup(body.studentId, body.groupId);

  // If you already have permission there's no point suggesting — just edit
  if (await canEditStudent(member, student)) {
    throw bad("can_edit_directly", "You can change this yourself — no need to suggest");
  }

  await checkRate(user.id, "correction", 30, 3600, "Too many requests. Try again later.");

  const { data, error } = await admin
    .from("corrections")
    .insert({
      group_id: body.groupId,
      student_id: body.studentId,
      date: body.date,
      suggested_status: body.suggestedStatus,
      reason: body.reason ?? null,
      requested_by: user.id,
      requested_by_name: member.display_name,
    })
    .select()
    .single();

  if (error) throw error;
  await recordEvent(user.id, "correction");

  return json({ correction: data }, 201);
});
