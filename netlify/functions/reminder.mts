import type { Config } from "@netlify/functions";

/**
 * Scheduled trigger for the daily reminder.
 *
 * All this does is call the app's own endpoint with the shared secret. The
 * logic — who is unmarked, whether school is even open today — lives there,
 * where it sits next to the rest of the app and can be tested by hand.
 */
export default async () => {
  const secret = process.env.CRON_SECRET;
  const base = process.env.URL; // Netlify sets this to the site's primary URL

  if (!secret || !base) {
    console.error("reminder: CRON_SECRET or URL missing, skipping");
    return new Response("not configured", { status: 503 });
  }

  const res = await fetch(`${base}/api/cron/reminder`, {
    headers: { authorization: `Bearer ${secret}` },
  });

  const body = await res.text();
  console.log(`reminder: ${res.status} ${body}`);
  return new Response(body, { status: res.status });
};

export const config: Config = {
  schedule: "30 14 * * *", // 8:00 PM IST
};
