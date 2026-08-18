import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireMember } from "@/lib/api/guards";
import { forbidden, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Correction } from "@/lib/types";

const Body = z.object({ action: z.enum(["accept", "reject"]) });
type Params = { id: string };

/** Only the student the attendance belongs to can accept or reject. */
export const POST = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    const admin = supabaseAdmin();

    const { data: correction } = await admin
      .from("corrections")
      .select("*")
      .eq("id", params.id)
      .maybeSingle<Correction>();
    if (!correction) throw notFound("Request not found");
    if (correction.status !== "pending") throw notFound("This request has already been resolved");

    const member = await requireMember(user.id, correction.group_id);
    if (member.student_id !== correction.student_id) {
      throw forbidden("not_self", "Only that student can accept this");
    }

    await admin
      .from("corrections")
      .update({
        status: body.action === "accept" ? "accepted" : "rejected",
        resolved_at: new Date().toISOString(),
      })
      .eq("id", params.id);

    if (body.action === "accept") {
      const { data: existing } = await admin
        .from("attendance")
        .select("status")
        .eq("student_id", correction.student_id)
        .eq("date", correction.date)
        .maybeSingle();

      await admin.from("attendance").upsert(
        {
          group_id: correction.group_id,
          student_id: correction.student_id,
          date: correction.date,
          status: correction.suggested_status,
          updated_by: user.id,
          updated_by_name: member.display_name,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "student_id,date" },
      );

      await admin.from("attendance_log").insert({
        group_id: correction.group_id,
        student_id: correction.student_id,
        date: correction.date,
        old_status: existing?.status ?? null,
        new_status: correction.suggested_status,
        actor_id: user.id,
        actor_name: member.display_name,
        action: "correction_accepted",
      });
    }

    return json({ status: body.action });
  },
);
