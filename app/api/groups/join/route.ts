import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { forbidden, json, notFound } from "@/lib/api/http";
import { checkRate, recordEvent } from "@/lib/api/rate";
import { normalizeJoinCode } from "@/lib/code";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  code: z.string().trim().min(4).max(12),
  displayName: z.string().trim().min(1).max(60),
  /** The person's own class roll number — nobody types it for them. */
  rollNo: z.string().trim().min(1).max(20),
  note: z.string().max(200).nullish(),
});

/**
 * A join code only creates a PENDING request — never a membership.
 *
 * This is the whole answer to a leaked code: whoever has it can reach this
 * endpoint and nothing further — no group data opens up for them until an
 * admin approves.
 */
export const POST = withAuth(Body, async ({ user, body }) => {
  // Stops someone brute-forcing their way to a valid code
  await checkRate(
    user.id,
    "join_attempt",
    10,
    3600,
    "Too many wrong codes. Try again in an hour.",
  );
  await recordEvent(user.id, "join_attempt");

  const admin = supabaseAdmin();
  const code = normalizeJoinCode(body.code);

  const { data: group } = await admin
    .from("groups")
    .select("id, name, allowed_email_domain")
    .eq("join_code", code)
    .maybeSingle();

  if (!group) throw notFound("No group found for that code");

  if (group.allowed_email_domain) {
    const domain = user.email.split("@")[1]?.toLowerCase();
    if (domain !== group.allowed_email_domain.toLowerCase()) {
      throw forbidden(
        "wrong_domain",
        `This group only accepts @${group.allowed_email_domain} email addresses`,
      );
    }
  }

  const { data: already } = await admin
    .from("group_members")
    .select("group_id")
    .eq("group_id", group.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (already) return json({ status: "already_member", groupId: group.id });

  const { data: request, error } = await admin
    .from("join_requests")
    .upsert(
      {
        group_id: group.id,
        user_id: user.id,
        email: user.email,
        display_name: body.displayName,
        roll_no: body.rollNo,
        note: body.note ?? null,
        status: "pending",
        requested_at: new Date().toISOString(),
        resolved_by: null,
        resolved_at: null,
      },
      { onConflict: "group_id,user_id" },
    )
    .select()
    .single();

  if (error) throw error;

  return json({ status: "pending", groupName: group.name, request }, 201);
});
