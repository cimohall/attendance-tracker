"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { STATUS_META, formatDate } from "@/lib/attendance";
import { useSession } from "@/lib/hooks/useSession";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { AdminGroup, AttStatus, AuditEntry } from "@/lib/types";

function ago(iso: string): string {
  const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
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

/**
 * App-admin view: every group and every change, across the whole app.
 *
 * Read only, deliberately. Acting on a group still needs to be an owner or
 * admin of that group — this account can watch everything but change nothing,
 * so it never becomes a way around the group's own rules.
 */
export default function AppAdminPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useSession();

  const [groups, setGroups] = useState<AdminGroup[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  const load = useCallback(async () => {
    if (!user) return;
    const supabase = supabaseBrowser();
    // Both views return nothing unless the account is an app admin, so there
    // is no separate "am I allowed" round trip.
    const [g, a] = await Promise.all([
      supabase.from("admin_groups").select("*").order("created_at"),
      supabase.from("admin_audit").select("*").order("at", { ascending: false }).limit(300),
    ]);
    setGroups((g.data ?? []) as AdminGroup[]);
    setAudit((a.data ?? []) as AuditEntry[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  if (authLoading || loading) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>
    );
  }

  if (!groups.length && !audit.length) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-muted">This page is for app admins only.</p>
          <Link href="/" className="mt-3 inline-block font-medium text-primary">
            Back
          </Link>
        </div>
      </main>
    );
  }

  const totals = groups.reduce(
    (t, g) => ({
      students: t.students + g.student_count,
      members: t.members + g.member_count,
      records: t.records + g.record_count,
    }),
    { students: 0, members: 0, records: 0 },
  );

  return (
    <main className="a-fade-up mx-auto w-full max-w-3xl px-4 pb-16 pt-5 sm:px-6">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
          >
            <span aria-hidden="true">←</span> Home
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">App admin</h1>
          <p className="text-sm text-muted">Read-only view of every group.</p>
        </div>
        <ThemeToggle />
      </header>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { n: groups.length, label: "Groups" },
          { n: totals.students, label: "Students" },
          { n: totals.members, label: "Joined" },
          { n: totals.records, label: "Records" },
        ].map((x) => (
          <div key={x.label} className="rounded-2xl border border-line bg-card py-3 text-center shadow-soft">
            <div className="text-2xl font-bold tabular-nums">{x.n}</div>
            <div className="text-[11px] text-muted">{x.label}</div>
          </div>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Groups</h2>
        <ul className="mt-2 space-y-1.5">
          {groups.map((g) => (
            <li
              key={g.id}
              className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 shadow-soft"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{g.name}</span>
                <span className="block text-xs text-muted">
                  {g.student_count} student{g.student_count === 1 ? "" : "s"} ·{" "}
                  {g.member_count} joined · {g.record_count} records
                </span>
              </span>
              <span className="shrink-0 text-[11px] text-muted">
                {new Date(g.created_at).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                })}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
          Everything that has happened
        </h2>
        {audit.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
            Nothing yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {audit.map((e) => (
              <li
                key={e.id}
                className="rounded-2xl border border-line bg-card px-4 py-3 text-sm shadow-soft"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p>
                      <span className="font-medium">{e.actor_name ?? "Someone"}</span>{" "}
                      {e.student_name ? (
                        <>
                          <span className="text-muted">set</span>{" "}
                          <span className="font-medium">{e.student_name}</span>
                          {e.date && <span className="text-muted"> · {formatDate(e.date)}</span>}
                        </>
                      ) : (
                        <span className="text-muted">{e.action.replace(/_/g, " ")}</span>
                      )}
                    </p>
                    {e.student_name && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Chip value={e.old_status} />
                        <span aria-hidden="true" className="text-muted">→</span>
                        <Chip value={e.new_status} />
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-muted">
                      {e.group_name} · {ago(e.at)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
