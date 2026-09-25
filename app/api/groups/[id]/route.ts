import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { json } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  weeklyOff: z.enum(["sun", "sun_2nd_sat", "sat_sun", "none"]),
});

type Params = { id: string };

/**
 * Group settings the owner can change. Today that is only the weekly off,
 * which, like holidays, changes every student's percentage at once — so it is
 * owner-only and written to the group's History.
 */
export const PATCH = withAuth<z.infer<typeof Body>, Params>(Body, async ({ user, body, params }) => {
  const actor = await requireOwner(user.id, params.id);
  const admin = supabaseAdmin();

  const { data: group, error } = await admin
    .from("groups")
    .update({ weekly_off: body.weeklyOff })
    .eq("id", params.id)
    .select()
    .single();
  if (error) throw error;

  await admin.from("attendance_log").insert({
    group_id: params.id,
    actor_id: user.id,
    actor_name: actor.display_name,
    action: "weekly_off_set",
    new_status: body.weeklyOff,
  });

  return json({ group });
});
