"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { api, ApiClientError } from "@/lib/api-client";
import { WEEKLY_OFF_OPTIONS } from "@/lib/attendance";
import { useSession } from "@/lib/hooks/useSession";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MEMBER_COLUMNS, type Group, type GroupMember, type JoinRequest, type WeeklyOff } from "@/lib/types";

/** Switch with its purpose written above it, so neither the state nor what
 *  tapping will do has to be inferred from the control alone. */
function Toggle({
  label,
  on,
  busy,
  name,
  onToggle,
}: {
  label: string;
  on: boolean;
  busy: boolean;
  name: string;
  onToggle: () => void;
}) {
  return (
    <span className="flex flex-col items-center gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </span>
      <button
        role="switch"
        aria-checked={on}
        aria-label={`${label} for ${name}`}
        disabled={busy}
        onClick={onToggle}
        className={`pressable relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${
          on ? "bg-emerald-600" : "bg-line-strong"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-soft transition-[left] duration-200 ${
            on ? "left-[1.375rem]" : "left-0.5"
          }`}
        />
      </button>
    </span>
  );
}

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
      supabase.from("group_members").select(MEMBER_COLUMNS).eq("group_id", id),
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

  async function updateMember(m: GroupMember, patch: { canUndo?: boolean }) {
    setBusy(m.user_id);
    setError(null);
    try {
      await api.patch(`/api/groups/${id}/members/${m.user_id}`, patch);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "That didn't work");
    }
    setBusy(null);
  }

  async function setWeeklyOff(weeklyOff: WeeklyOff) {
    setBusy("weekly-off");
    setError(null);
    try {
      await api.patch(`/api/groups/${id}`, { weeklyOff });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "That didn't work");
    }
    setBusy(null);
  }

  const me = members.find((m) => m.user_id === user?.id);
  const isOwner = me?.role === "owner";

  if (!group) return <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>;
  if (!isOwner) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-muted">This page is for the group owner only.</p>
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
        <h2 id="weekly-off-title" className="text-xs font-semibold uppercase tracking-wide text-muted">
          Weekly off
        </h2>
        <div
          role="radiogroup"
          aria-labelledby="weekly-off-title"
          className="a-fade-up mt-2 grid gap-1.5 rounded-2xl border border-line bg-card p-2 shadow-card sm:grid-cols-2"
        >
          {WEEKLY_OFF_OPTIONS.map((o) => {
            const on = group.weekly_off === o.value;
            return (
              <button
                key={o.value}
                role="radio"
                aria-checked={on}
                disabled={busy === "weekly-off"}
                onClick={() => !on && setWeeklyOff(o.value)}
                className={`pressable-sm rounded-xl px-3 py-2.5 text-left text-sm font-medium disabled:opacity-60 ${
                  on ? "bg-primary text-primary-contrast shadow-soft" : "hover:bg-card-2"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted">
          These days never count towards anyone&apos;s percentage. Mark holidays and exams
          from the calendar. Every change shows up in History.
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

      {/* Permissions, not a people list — the roster lives on the dashboard. */}
      {isOwner && (
        <section className="mt-8">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Members
          </h2>
          <p className="mt-1 text-xs text-muted">
            <strong>Undo</strong> is the one-tap reversal in History. Everyone can
            read the History either way — this only decides who can put an old
            value back with a single tap.
          </p>

          <ul className="mt-2 space-y-1.5">
            {members.map((m) => {
              const isSelf = m.user_id === me?.user_id;
              return (
                <li
                  key={m.user_id}
                  className="a-fade-up flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm shadow-soft"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {m.display_name}
                      {isSelf && (
                        <span className="ml-1.5 rounded-md bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          YOU
                        </span>
                      )}
                    </span>
                    {/* Says the state outright, so nothing depends on reading
                        the switch. A label like "Can undo" on a button is
                        ambiguous — it could be the state or what tapping does. */}
                    <span className="mt-0.5 block text-[11px] text-muted">
                      {isSelf ? (
                        "Owner"
                      ) : (
                        <span className={m.can_undo ? "text-emerald-600" : ""}>
                          {m.can_undo ? "Can undo" : "Cannot undo"}
                        </span>
                      )}
                    </span>
                  </span>

                  {!isSelf && (
                    <Toggle
                      label="Undo"
                      on={m.can_undo}
                      busy={busy === m.user_id}
                      name={m.display_name}
                      onToggle={() => updateMember(m, { canUndo: !m.can_undo })}
                    />
                  )}
                </li>
              );
            })}
            {members.length === 1 && (
              <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-muted">
                Nobody else has joined yet.
              </p>
            )}
          </ul>
        </section>
      )}

      {error && (
        <p className="mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
