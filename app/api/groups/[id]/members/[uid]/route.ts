import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { bad, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Roles are no longer settable. A group has an owner and members, and nothing
 * in between — the middle rank only ever existed to share holidays and joins,
 * and holidays moved above the group entirely.
 */
const Body = z.object({
  canUndo: z.boolean(),
});

type Params = { id: string; uid: string };

/**
 * Owner-only, not admin-only: granting a permission is a different kind of act
 * from using one. If admins could promote admins, one promotion would be
 * enough to lose control of the group.
 */
export const PATCH = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    const admin = supabaseAdmin();
    const owner = await requireOwner(user.id, params.id);

    if (params.uid === user.id) {
      throw bad("is_owner", "You can't change your own role or access");
    }

    const { data: updated, error } = await admin
      .from("group_members")
      .update({ can_undo: body.canUndo })
      .eq("group_id", params.id)
      .eq("user_id", params.uid)
      // Never let this touch the owner's own row, whatever id was passed.
      .neq("role", "owner")
      .select("user_id, display_name, role, can_undo")
      .maybeSingle();

    if (error) throw error;
    if (!updated) throw notFound("That member isn't in this group");

    const action = body.canUndo ? "undo_granted" : "undo_revoked";

    await admin.from("attendance_log").insert({
      group_id: params.id,
      actor_id: user.id,
      actor_name: owner.display_name,
      action,
      new_status: updated.display_name,
    });

    return json({ member: updated });
  },
);
