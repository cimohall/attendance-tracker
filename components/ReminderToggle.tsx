"use client";

import { useEffect, useState } from "react";

import { api, ApiClientError } from "@/lib/api-client";

/**
 * VAPID keys travel as base64url; PushManager wants raw bytes.
 *
 * Backed by an explicit ArrayBuffer rather than Uint8Array.from, because
 * BufferSource requires an ArrayBuffer specifically and the inferred
 * ArrayBufferLike (which also covers SharedArrayBuffer) is not accepted.
 */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);

  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

type State = "loading" | "unsupported" | "denied" | "on" | "off";

/**
 * Daily reminder opt-in.
 *
 * Permission is requested from the tap and not on page load — a notification
 * prompt that appears unasked is the fastest way to get blocked for good, and
 * the block is permanent per site.
 */
export function ReminderToggle({ groupId }: { groupId: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (
        typeof window === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setState("denied");
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }

      /**
       * serviceWorker.ready never rejects — if registration failed it simply
       * never settles, and the button would sit on its loading state forever
       * with nothing to show for it. Racing a timeout turns a silent hang into
       * something the reader can actually act on.
       */
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("The app's background worker didn't start. Reload and try again.")),
            10_000,
          ),
        ),
      ]);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
        ),
      });

      const json = sub.toJSON();
      await api.post("/api/push", {
        groupId,
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
      });
      setState("on");
    } catch (err) {
      // Show what actually went wrong where we know it — a generic message
      // here would hide the one detail that tells you what to do next.
      setError(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : "Could not turn reminders on",
      );
    }
    setBusy(false);
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe();
      await api.del("/api/push", {});
      setState("off");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not turn reminders off");
    }
    setBusy(false);
  }

  if (state === "loading") return null;

  return (
    <section className="a-fade-up mt-5 rounded-2xl border border-line bg-card p-4 shadow-card">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
        Daily reminder
      </h2>

      {state === "unsupported" ? (
        <p className="mt-2 text-sm text-muted">
          This browser can&apos;t do notifications. On an iPhone they work only after
          you add the app to the Home Screen.
        </p>
      ) : state === "denied" ? (
        <p className="mt-2 text-sm text-muted">
          Notifications are blocked for this site. Allow them in your browser&apos;s
          site settings, then come back.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            A nudge each evening if your attendance for the day isn&apos;t marked.
            Nothing is sent on Sundays or second Saturdays.
          </p>
          <button
            disabled={busy}
            onClick={state === "on" ? disable : enable}
            className={`pressable hover-lift mt-3 w-full rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50 ${
              state === "on"
                ? "border border-line text-muted"
                : "bg-primary text-primary-contrast"
            }`}
          >
            {busy ? "…" : state === "on" ? "Turn reminders off" : "Turn reminders on"}
          </button>
        </>
      )}

      {error && (
        <p className="mt-3 rounded-xl bg-rose-500/12 px-3 py-2 text-xs text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </section>
  );
}
