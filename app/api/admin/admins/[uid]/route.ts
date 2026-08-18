import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireAppAdmin } from "@/lib/api/guards";
import { bad, json, notFound } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  isAdmin: z.boolean(),
});

type Params = { uid: string };

/**
 * Grants or revokes app admin.
 *
 * App admins are the only people who can mark holidays and exams, so this is
 * the one control that decides whose numbers can be changed wholesale. It is
 * restricted to existing app admins, which makes the list self-perpetuating by
 * design: there is no path in from outside it.
 */
export const PATCH = withAuth<z.infer<typeof Body>, Params>(
  Body,
  async ({ user, body, params }) => {
    await requireAppAdmin(user.id);
    const admin = supabaseAdmin();

    /**
     * Removing yourself is refused rather than merely discouraged. There is no
     * screen anywhere that can add an app admin back — only a query run against
     * the database — so a mis-tap here would lock the app out of its own
     * highest permission.
     */
    if (params.uid === user.id) {
      throw bad("is_self", "You can't remove your own app admin access");
    }

    if (body.isAdmin) {
      // The person has to exist as a real member first, which is also what
      // makes them recognisable in the picker.
      const { data: member } = await admin
        .from("group_members")
        .select("display_name")
        .eq("user_id", params.uid)
        .limit(1)
        .maybeSingle();

      if (!member) throw notFound("That person hasn't joined any group yet");

      const { error } = await admin
        .from("app_admins")
        .upsert({ user_id: params.uid }, { onConflict: "user_id" });
      if (error) throw error;
    } else {
      const { error } = await admin.from("app_admins").delete().eq("user_id", params.uid);
      if (error) throw error;
    }

    return json({ userId: params.uid, isAppAdmin: body.isAdmin });
  },
);
