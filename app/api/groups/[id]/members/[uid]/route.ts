import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { bad, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  canUndo: z.boolean(),
});

type Params = { id: string; uid: string };

/**
 * Owner-only, not admin-only: handing out a permission is a different kind of
 * act from using one, so it stays with the person who owns the group.
 */
export const PATCH = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    const admin = supabaseAdmin();
    const owner = await requireOwner(user.id, params.id);

    // The owner's own undo access is implicit, so there is nothing to toggle
    // and a stored false here would be misleading.
    if (params.uid === user.id) {
      throw bad("is_owner", "You always have undo access");
    }

    const { data: updated, error } = await admin
      .from("group_members")
      .update({ can_undo: body.canUndo })
      .eq("group_id", params.id)
      .eq("user_id", params.uid)
      .select("user_id, display_name, can_undo")
      .maybeSingle();

    if (error) throw error;
    if (!updated) throw notFound("That member isn't in this group");

    await admin.from("attendance_log").insert({
      group_id: params.id,
      actor_id: user.id,
      actor_name: owner.display_name,
      action: body.canUndo ? "undo_granted" : "undo_revoked",
      new_status: updated.display_name,
    });

    return json({ member: updated });
  },
);
