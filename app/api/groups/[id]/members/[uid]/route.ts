import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { bad, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z
  .object({
    canUndo: z.boolean().optional(),
    /**
     * "owner" is deliberately not accepted. A group has exactly one owner, and
     * handing that over is a different operation from promoting a helper —
     * it would need its own confirmation, not a toggle in a list.
     */
    role: z.enum(["admin", "member"]).optional(),
  })
  .refine((b) => b.canUndo !== undefined || b.role !== undefined, {
    message: "Nothing to change",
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

    const patch: Record<string, unknown> = {};
    if (body.canUndo !== undefined) patch.can_undo = body.canUndo;
    if (body.role !== undefined) patch.role = body.role;

    const { data: updated, error } = await admin
      .from("group_members")
      .update(patch)
      .eq("group_id", params.id)
      .eq("user_id", params.uid)
      // Never let this touch the owner's own row, whatever id was passed.
      .neq("role", "owner")
      .select("user_id, display_name, role, can_undo")
      .maybeSingle();

    if (error) throw error;
    if (!updated) throw notFound("That member isn't in this group");

    const action =
      body.role !== undefined
        ? body.role === "admin"
          ? "made_admin"
          : "removed_admin"
        : body.canUndo
          ? "undo_granted"
          : "undo_revoked";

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
