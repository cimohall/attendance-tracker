import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireMember } from "@/lib/api/guards";
import { json } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  groupId: z.uuid(),
  endpoint: z.url(),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});

/**
 * Stores a browser's push subscription so the daily reminder can reach it.
 *
 * Keyed by user, not by device: one reminder per person is the point, and a
 * second device simply replaces the first rather than doubling the nudge.
 */
export const POST = withAuth(Body, async ({ user, body }) => {
  await requireMember(user.id, body.groupId);

  const { error } = await supabaseAdmin().from("push_subscriptions").upsert(
    {
      user_id: user.id,
      group_id: body.groupId,
      endpoint: body.endpoint,
      p256dh: body.p256dh,
      auth: body.auth,
    },
    { onConflict: "user_id" },
  );
  if (error) throw error;

  return json({ ok: true });
});

const DeleteBody = z.object({});

export const DELETE = withAuth(DeleteBody, async ({ user }) => {
  const { error } = await supabaseAdmin()
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);
  if (error) throw error;

  return json({ ok: true });
});
