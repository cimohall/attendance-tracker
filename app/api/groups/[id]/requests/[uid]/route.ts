import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireAdmin } from "@/lib/api/guards";
import { json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  action: z.enum(["approve", "reject"]),
  /** Link to an existing student row instead of making a new one */
  studentId: z.uuid().nullish(),
  /** Create the student row from what the person entered */
  createStudent: z.boolean().default(true),
});

type Params = { id: string; uid: string };

export const POST = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    const admin = supabaseAdmin();
    const actor = await requireAdmin(user.id, params.id);

    const { data: request } = await admin
      .from("join_requests")
      .select("*")
      .eq("group_id", params.id)
      .eq("user_id", params.uid)
      .maybeSingle();

    if (!request) throw notFound("Request not found");

    if (body.action === "reject") {
      await admin
        .from("join_requests")
        .update({
          status: "rejected",
          resolved_by: user.id,
          resolved_at: new Date().toISOString(),
        })
        .eq("group_id", params.id)
        .eq("user_id", params.uid);

      return json({ status: "rejected" });
    }

    // Approve — this is the one place a membership is ever created
    let studentId = body.studentId ?? null;
    if (!studentId && body.createStudent) {
      const { data: student } = await admin
        .from("students")
        .insert({
          group_id: params.id,
          name: request.display_name,
          roll_no: request.roll_no ?? null,
        })
        .select()
        .single();
      studentId = student?.id ?? null;
    }

    await admin.from("group_members").upsert(
      {
        group_id: params.id,
        user_id: params.uid,
        display_name: request.display_name,
        email: request.email,
        student_id: studentId,
        role: "member",
      },
      { onConflict: "group_id,user_id" },
    );

    await admin
      .from("join_requests")
      .update({
        status: "approved",
        resolved_by: user.id,
        resolved_at: new Date().toISOString(),
      })
      .eq("group_id", params.id)
      .eq("user_id", params.uid);

    await admin.from("attendance_log").insert({
      group_id: params.id,
      actor_id: user.id,
      actor_name: actor.display_name,
      action: "member_approved",
      new_status: request.display_name,
    });

    return json({ status: "approved", studentId });
  },
);
