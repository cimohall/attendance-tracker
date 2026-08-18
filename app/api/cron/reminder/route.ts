import "server-only";

import { NextResponse } from "next/server";
import webpush from "web-push";

import { isWeeklyOff, todayISO } from "@/lib/attendance";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Daily nudge for anyone whose attendance is not recorded yet.
 *
 * Called by Netlify's scheduler, not by a browser, so it authenticates with a
 * shared secret rather than a user session. Without CRON_SECRET set it refuses
 * to run at all — an open endpoint that sends push notifications to every user
 * is not something to leave lying around.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }

  const header = req.headers.get("authorization") ?? "";
  if (header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const today = todayISO();

  // Nobody wants a reminder about a day school is closed.
  if (isWeeklyOff(today)) {
    return NextResponse.json({ skipped: "weekly off", date: today });
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return NextResponse.json({ error: "VAPID keys not configured" }, { status: 503 });
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:noreply@example.com",
    publicKey,
    privateKey,
  );

  const admin = supabaseAdmin();

  const [{ data: subs }, { data: marked }, { data: offDays }] = await Promise.all([
    admin.from("push_subscriptions").select("*"),
    admin.from("attendance").select("student_id, group_id").eq("date", today),
    admin.from("class_days").select("group_id").eq("date", today),
  ]);

  const closed = new Set((offDays ?? []).map((d) => d.group_id));
  const markedStudents = new Set((marked ?? []).map((a) => a.student_id));

  // A subscription is tied to a user; the reminder is about their own row.
  const { data: members } = await admin
    .from("group_members")
    .select("user_id, group_id, student_id");
  const studentOf = new Map(
    (members ?? []).map((m) => [`${m.user_id}|${m.group_id}`, m.student_id]),
  );

  let sent = 0;
  let cleaned = 0;

  for (const sub of subs ?? []) {
    if (closed.has(sub.group_id)) continue;

    const studentId = studentOf.get(`${sub.user_id}|${sub.group_id}`);
    if (!studentId || markedStudents.has(studentId)) continue;

    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: "Attendance not marked",
          body: "Today isn't recorded yet. Tap to mark it.",
          url: `/g/${sub.group_id}`,
        }),
      );
      sent++;
    } catch (err) {
      // 404/410 means the browser threw the subscription away — so should we,
      // or the list fills with endpoints that can never be delivered to.
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from("push_subscriptions").delete().eq("user_id", sub.user_id);
        cleaned++;
      }
    }
  }

  return NextResponse.json({ date: today, sent, cleaned });
}
