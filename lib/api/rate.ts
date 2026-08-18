import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { ApiError, tooMany } from "./http";

async function countSince(userId: string, kind: string, seconds: number) {
  const since = new Date(Date.now() - seconds * 1000).toISOString();
  const { count } = await supabaseAdmin()
    .from("rate_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", kind)
    .gte("at", since);
  return count ?? 0;
}

export async function recordEvent(userId: string, kind: string) {
  await supabaseAdmin().from("rate_events").insert({ user_id: userId, kind });
}

/** Generic per-user limit. Over the limit means 429. */
export async function checkRate(
  userId: string,
  kind: string,
  limit: number,
  windowSec: number,
  message: string,
) {
  if ((await countSince(userId, kind, windowSec)) >= limit) {
    throw tooMany(message);
  }
}

/**
 * Vandalism guard.
 *
 * The tuning is the whole job here. A naive counter would be wrong: marking a
 * whole class for one day is already 60 writes and that is completely normal.
 * So we count ONLY what actually looks like vandalism — overwriting SOMEONE
 * ELSE'S record that was ALREADY filled in.
 *
 * Filling blanks, changing your own record, or marking a fresh day for the
 * whole class will never trip this.
 */
export async function guardOverwrite(
  userId: string,
  groupId: string,
  actorName: string,
  confirmed: boolean,
) {
  const lastHour = await countSince(userId, "overwrite", 3600);
  if (lastHour >= 100) {
    throw tooMany(
      "You've changed a lot of records. Try again later — the admins have been notified.",
    );
  }

  const last10Min = await countSince(userId, "overwrite", 600);
  if (last10Min >= 30 && !confirmed) {
    await supabaseAdmin().from("attendance_log").insert({
      group_id: groupId,
      actor_id: userId,
      actor_name: actorName,
      action: "bulk_change_warning",
      new_status: `${last10Min} records in 10 min`,
    });
    throw new ApiError(
      409,
      "confirm_bulk",
      `You've changed ${last10Min} people's existing records in the last 10 minutes. Are you sure?`,
    );
  }
}
