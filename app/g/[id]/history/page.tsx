"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { api, ApiClientError } from "@/lib/api-client";
import { STATUS_META, formatDate } from "@/lib/attendance";
import { useSession } from "@/lib/hooks/useSession";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { AttStatus, AuditEntry, Group } from "@/lib/types";

/** "5 min ago" reads faster than a timestamp when scanning recent changes. */
function ago(iso: string): string {
  const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const isStatus = (v: string | null): v is AttStatus =>
  v === "present" || v === "absent" || v === "leave";

function Chip({ value }: { value: string | null }) {
  if (!isStatus(value)) {
    return <span className="rounded-md bg-card-2 px-1.5 py-0.5 text-[11px] text-muted">blank</span>;
  }
  return (
    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_META[value].className}`}>
      {STATUS_META[value].label}
    </span>
  );
}

const ACTION_LABEL: Record<string, string> = {
  group_created: "created this group",
  member_approved: "approved a member",
  class_days_set: "marked non-teaching days",
  class_days_cleared: "cleared a day marker",
  policy_changed: "changed a privacy setting",
  bulk_change_warning: "was warned about bulk changes",
};

export default function HistoryPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();

  const [group, setGroup] = useState<Group | null>(null);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const [g, l, m] = await Promise.all([
      supabase.from("groups").select("*").eq("id", id).maybeSingle(),
      supabase
        .from("attendance_log")
        .select("*")
        .eq("group_id", id)
        .order("at", { ascending: false })
        .limit(200),
      user
        ? supabase
            .from("group_members")
            .select("role")
            .eq("group_id", id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    setGroup((g.data as Group) ?? null);
    setEntries((l.data ?? []) as AuditEntry[]);
    setIsOwner((m.data as { role?: string } | null)?.role === "owner");
    setLoading(false);
  }, [id, user]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Undo puts the value back to what it was before. Reversing a change that
   * created a record means deleting it, which is why the attendance API has a
   * DELETE — and both paths run the same permission check as normal marking,
   * so undo can never do something the person could not have done by hand.
   */
  async function undo(e: AuditEntry) {
    if (!e.student_id || !e.date) return;
    setBusy(e.id);
    setError(null);
    try {
      if (e.old_status == null) {
        await api.del("/api/attendance", {
          groupId: id,
          studentId: e.student_id,
          date: e.date,
        });
      } else {
        await api.post("/api/attendance", {
          groupId: id,
          studentId: e.student_id,
          date: e.date,
          status: e.old_status,
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not undo");
    }
    setBusy(null);
  }

  if (loading || !group) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>
    );
  }

  return (
    <main className="a-fade-up mx-auto w-full max-w-2xl px-4 pb-16 pt-5 sm:px-6">
      <Link
        href={`/g/${id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
      >
        <span aria-hidden="true">←</span> {group.name}
      </Link>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">History</h1>
      <p className="mt-1 text-sm text-muted">
        Every change, newest first. Nothing here can be edited or deleted.
        {!isOwner && " Only the group owner can undo."}
      </p>

      {entries.length === 0 ? (
        <p className="mt-5 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
          Nothing has happened yet.
        </p>
      ) : (
        <ul className="mt-5 space-y-1.5">
          {entries.map((e, i) => {
            // Only attendance rows carry enough to reverse, and undo is the
            // owner's call — everyone else reads the history without acting
            // on it.
            const canUndo = isOwner && !!e.student_id && !!e.date;
            return (
              <li
                key={e.id}
                style={{ animationDelay: `${Math.min(i * 16, 260)}ms` }}
                className="a-fade-up rounded-2xl border border-line bg-card px-4 py-3 shadow-soft"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    {e.student_id && e.date ? (
                      <>
                        <p className="text-sm">
                          <span className="font-medium">{e.actor_name ?? "Someone"}</span>{" "}
                          <span className="text-muted">set</span>{" "}
                          <span className="font-medium">{e.student_name}</span>
                          <span className="text-muted"> · {formatDate(e.date!)}</span>
                        </p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Chip value={e.old_status} />
                          <span aria-hidden="true" className="text-muted">→</span>
                          <Chip value={e.new_status} />
                        </p>
                      </>
                    ) : (
                      <p className="text-sm">
                        <span className="font-medium">{e.actor_name ?? "Someone"}</span>{" "}
                        <span className="text-muted">
                          {ACTION_LABEL[e.action] ?? e.action.replace(/_/g, " ")}
                        </span>
                        {e.new_status && (
                          <span className="text-muted"> — {e.new_status}</span>
                        )}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-muted">{ago(e.at)}</p>
                  </div>

                  {canUndo && (
                    <button
                      disabled={busy === e.id}
                      onClick={() => undo(e)}
                      className="pressable hover-lift shrink-0 rounded-xl border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      {busy === e.id ? "…" : "Undo"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="a-fade-up mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
