import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireMember } from "@/lib/api/guards";
import { forbidden, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Student } from "@/lib/types";

const Body = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  rollNo: z.string().trim().max(20).nullish(),
  isActive: z.boolean().optional(),
  /** Yourself only — "who can change my attendance" */
  editPolicy: z.enum(["everyone", "allowlist", "admins", "only_me"]).optional(),
  /** Used with editPolicy = allowlist: which user ids get permission */
  editors: z.array(z.uuid()).max(200).optional(),
});

type Params = { id: string };

export const PATCH = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    const admin = supabaseAdmin();

    const { data: student } = await admin
      .from("students")
      .select("*")
      .eq("id", params.id)
      .maybeSingle<Student>();
    if (!student) throw notFound("Student not found");

    const member = await requireMember(user.id, student.group_id);
    const isSelf = member.student_id === student.id;
    const isAdmin = member.role === "owner" || member.role === "admin";

    // Only you can change your own privacy setting — not even an admin.
    if ((body.editPolicy || body.editors) && !isSelf) {
      throw forbidden(
        "not_self",
        "Only the student this attendance belongs to can change that setting",
      );
    }
    if ((body.name || body.rollNo !== undefined || body.isActive !== undefined) && !isSelf && !isAdmin) {
      throw forbidden("not_admin", "Only an admin or the student can change the roster");
    }

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.rollNo !== undefined) patch.roll_no = body.rollNo;
    if (body.isActive !== undefined) patch.is_active = body.isActive;
    if (body.editPolicy !== undefined) patch.edit_policy = body.editPolicy;

    if (Object.keys(patch).length) {
      const { error } = await admin.from("students").update(patch).eq("id", student.id);
      if (error) throw error;
    }

    if (body.editors) {
      await admin.from("student_editors").delete().eq("student_id", student.id);
      if (body.editors.length) {
        await admin.from("student_editors").insert(
          body.editors.map((uid) => ({
            group_id: student.group_id,
            student_id: student.id,
            user_id: uid,
          })),
        );
      }
    }

    if (body.editPolicy) {
      await admin.from("attendance_log").insert({
        group_id: student.group_id,
        student_id: student.id,
        student_name: student.name,
        actor_id: user.id,
        actor_name: member.display_name,
        action: "edit_policy_changed",
        old_status: student.edit_policy,
        new_status: body.editPolicy,
      });
    }

    return json({ ok: true });
  },
);
