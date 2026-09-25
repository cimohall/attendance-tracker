import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { requireOwner } from "@/lib/api/guards";
import { bad, json } from "@/lib/api/http";
import { supabaseAdmin } from "@/lib/supabase/admin";

const MAX_RANGE_DAYS = 120;

const Body = z.object({
  groupId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date().nullish(),
  type: z.enum(["holiday", "vacation", "exam", "no_class"]),
  label: z.string().trim().max(80).nullish(),
});

function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/**
 * Marks non-teaching days for a group (holidays, exams).
 *
 * Group owner only.
 *
 * This is the one write that changes every student's denominator at once, so it
 * stays with one person, and every change is written to the group's History,
 * where all members can see who marked which days.
 *
 * (It used to be app admins only, when Attenly served a single school. Now that
 * any class can run its own group, only that group's owner knows its calendar.)
 */
export const POST = withAuth(Body, async ({ user, body }) => {
  const admin = supabaseAdmin();
  const actor = await requireOwner(user.id, body.groupId);

  const to = body.to ?? body.from;
  if (to < body.from) throw bad("bad_range", "The end date is before the start date");

  const dates = datesBetween(body.from, to);
  if (dates.length > MAX_RANGE_DAYS) {
    throw bad("range_too_long", `You can mark at most ${MAX_RANGE_DAYS} days at once`);
  }

  const { error } = await admin.from("class_days").upsert(
    dates.map((date) => ({
      group_id: body.groupId,
      date,
      type: body.type,
      label: body.label ?? null,
      created_by: user.id,
      created_by_name: actor.display_name,
    })),
    { onConflict: "group_id,date" },
  );
  if (error) throw error;

  await admin.from("attendance_log").insert({
    group_id: body.groupId,
    date: body.from,
    actor_id: user.id,
    actor_name: actor.display_name,
    action: "class_days_set",
    new_status: `${body.type} × ${dates.length} days${body.label ? ` (${body.label})` : ""}`,
  });

  return json({ count: dates.length, dates });
});

const DeleteBody = z.object({
  groupId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date().nullish(),
});

export const DELETE = withAuth(DeleteBody, async ({ user, body }) => {
  const admin = supabaseAdmin();
  const actor = await requireOwner(user.id, body.groupId);

  const to = body.to ?? body.from;
  const { error } = await admin
    .from("class_days")
    .delete()
    .eq("group_id", body.groupId)
    .gte("date", body.from)
    .lte("date", to);
  if (error) throw error;

  await admin.from("attendance_log").insert({
    group_id: body.groupId,
    date: body.from,
    actor_id: user.id,
    actor_name: actor.display_name,
    action: "class_days_cleared",
  });

  return json({ ok: true });
});
