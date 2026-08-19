import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { bad, json, notFound } from "@/lib/api/http";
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
    const actor = await requireOwner(user.id, params.id);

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

    // Approve — this is the one place a membership is ever created.
    //
    // It has to be safe to press twice. It was not: the insert below ran every
    // time, so a double-tap added the person to the roster a second time and
    // the upsert then repointed the membership at the new row, orphaning the
    // first. Reuse whatever this member is already linked to before creating.
    let studentId = body.studentId ?? null;

    if (!studentId) {
      const { data: already } = await admin
        .from("group_members")
        .select("student_id")
        .eq("group_id", params.id)
        .eq("user_id", params.uid)
        .maybeSingle();
      studentId = already?.student_id ?? null;
    }

    if (!studentId && body.createStudent) {
      const { data: student, error } = await admin
        .from("students")
        .insert({
          group_id: params.id,
          name: request.display_name,
          roll_no: request.roll_no ?? null,
        })
        .select()
        .single();

      // Roll numbers are unique per group. Hitting that means this roll is
      // already someone else's — say so, rather than quietly folding two
      // people's attendance into one row.
      if (error?.code === "23505") {
        throw bad(
          "roll_taken",
          `Roll number ${request.roll_no} is already on this roster. Ask them to pick the right one, or link this person to the existing student.`,
        );
      }
      if (error) throw error;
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
