"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { api, ApiClientError } from "@/lib/api-client";
import { useSession } from "@/lib/hooks/useSession";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Group, GroupMember, JoinRequest } from "@/lib/types";

export default function AdminPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();

  const [group, setGroup] = useState<Group | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const [g, r, m] = await Promise.all([
      supabase.from("groups").select("*").eq("id", id).maybeSingle(),
      supabase.from("join_requests").select("*").eq("group_id", id).eq("status", "pending"),
      supabase.from("group_members").select("*").eq("group_id", id),
    ]);
    setGroup((g.data as Group) ?? null);
    setRequests((r.data ?? []) as JoinRequest[]);
    setMembers((m.data ?? []) as GroupMember[]);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(req: JoinRequest, action: "approve" | "reject") {
    setBusy(req.user_id);
    setError(null);
    try {
      await api.post(`/api/groups/${id}/requests/${req.user_id}`, {
        action,
        createStudent: true,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "That didn't work");
    }
    setBusy(null);
  }

  const me = members.find((m) => m.user_id === user?.id);
  const isAdmin = me?.role === "owner" || me?.role === "admin";

  if (!group) return <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>;
  if (!isAdmin) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-muted">This page is for admins only.</p>
          <Link href={`/g/${id}`} className="mt-3 inline-block font-medium text-primary">
            Back
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="a-fade-up mx-auto w-full max-w-2xl px-4 pb-16 pt-5 sm:px-6">
      <Link
        href={`/g/${id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
      >
        <span aria-hidden>←</span> {group.name}
      </Link>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Admin</h1>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Join code</h2>
        <div className="a-fade-up a-d1 mt-2 flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-card">
          <span className="flex-1 text-2xl font-bold tracking-[0.3em]">{group.join_code}</span>
          <button
            onClick={() => {
              void navigator.clipboard.writeText(group.join_code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="pressable hover-lift shrink-0 rounded-xl border border-line px-3 py-2 text-sm font-medium hover:border-line-strong"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          Sharing this code is safe — it can&apos;t let anyone straight in. Every
          request lands here for your approval first.
        </p>
      </section>

      <section className="mt-8">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
          Pending requests {requests.length > 0 && `(${requests.length})`}
        </h2>
        <div className="mt-2 space-y-2">
          {requests.map((r) => (
            <div key={r.id} className="a-fade-up hover-lift rounded-2xl border border-line bg-card p-4 shadow-soft">
              <p className="font-medium">{r.display_name}</p>
              <p className="text-sm text-muted">{r.email}</p>
              {r.note && <p className="mt-1 text-sm">{r.note}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  disabled={busy === r.user_id}
                  onClick={() => resolve(r, "reject")}
                  className="pressable rounded-xl border border-line py-2.5 text-sm font-medium hover:border-line-strong disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  disabled={busy === r.user_id}
                  onClick={() => resolve(r, "approve")}
                  className="pressable rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Approve
                </button>
              </div>
            </div>
          ))}
          {!requests.length && (
            <p className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
              No pending requests
            </p>
          )}
        </div>
      </section>

      {error && (
        <p className="mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
