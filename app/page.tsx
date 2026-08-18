"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { api, ApiClientError } from "@/lib/api-client";
import { useSession } from "@/lib/hooks/useSession";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { DirectoryStudent, Group, JoinRequest } from "@/lib/types";

type Membership = { group_id: string; role: string; groups: Group };

const field =
  "w-full rounded-xl border border-line bg-card-2 px-4 py-3 outline-none transition placeholder:text-muted/70 focus:border-primary";

export default function HomePage() {
  const router = useRouter();
  const { user, loading } = useSession();

  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [pending, setPending] = useState<JoinRequest[]>([]);
  const [directory, setDirectory] = useState<DirectoryStudent[]>([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"pct" | "roll">("pct");
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [mode, setMode] = useState<"none" | "create" | "join">("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  const load = useCallback(async () => {
    if (!user) return;
    const supabase = supabaseBrowser();

    const [{ data: mem }, { data: reqs }, { data: dir }, { count: adminRows }] =
      await Promise.all([
        supabase.from("group_members").select("group_id, role, groups(*)").eq("user_id", user.id),
        supabase.from("join_requests").select("*").eq("user_id", user.id).eq("status", "pending"),
        // Cross-group and read-only — see directory_students.
        supabase.from("directory_students").select("*"),
        // Returns rows only for app admins, so this doubles as the check.
        supabase.from("admin_groups").select("id", { count: "exact", head: true }),
      ]);

    setMemberships((mem ?? []) as unknown as Membership[]);
    setPending((reqs ?? []) as JoinRequest[]);
    setDirectory((dir ?? []) as DirectoryStudent[]);
    setIsAppAdmin((adminRows ?? 0) > 0);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ group: Group }>("/api/groups", {
        name,
        displayName,
        rollNo,
        addMeAsStudent: true,
      });
      router.push(`/g/${res.group.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create the group");
      setBusy(false);
    }
  }

  async function joinGroup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ status: string; groupId?: string; groupName?: string }>(
        "/api/groups/join",
        { code, displayName, rollNo },
      );
      if (res.status === "already_member" && res.groupId) {
        router.push(`/g/${res.groupId}`);
        return;
      }
      setFlash(
        `Request sent to ${res.groupName ?? "the group"}. You'll get in once an admin approves it.`,
      );
      setMode("none");
      setCode("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join");
    }
    setBusy(false);
  }

  /**
   * Rank is worked out from the full list before any search filter, so a
   * student keeps the same position whether or not you are searching.
   * Students with no marked days yet sit at the bottom rather than at 0%.
   */
  const ranked = [...directory].sort((a, b) => {
    if (a.pct == null && b.pct == null) return a.name.localeCompare(b.name);
    if (a.pct == null) return 1;
    if (b.pct == null) return -1;
    if (b.pct !== a.pct) return b.pct - a.pct;
    return a.name.localeCompare(b.name);
  });
  const rankOf = new Map(ranked.map((s, i) => [s.student_id, i + 1]));

  const byRoll = [...directory].sort((a, b) => {
    const ra = Number(a.roll_no);
    const rb = Number(b.roll_no);
    const aNum = a.roll_no != null && a.roll_no !== "" && !Number.isNaN(ra);
    const bNum = b.roll_no != null && b.roll_no !== "" && !Number.isNaN(rb);
    if (aNum && bNum && ra !== rb) return ra - rb;
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    return a.name.localeCompare(b.name);
  });

  const board = (sortBy === "pct" ? ranked : byRoll).filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.group_name.toLowerCase().includes(q) ||
      (s.roll_no ?? "").toLowerCase().includes(q)
    );
  });

  if (loading || !user) {
    return <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>;
  }

  return (
    <main className="a-fade-up mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My Groups</h1>
          <p className="truncate text-sm text-muted">{user.email}</p>
        </div>
        {isAppAdmin && (
          <Link
            href="/admin"
            className="pressable hover-lift grid h-10 shrink-0 place-items-center rounded-xl border border-line bg-card px-3 text-sm text-muted shadow-soft hover:text-foreground"
          >
            Admin
          </Link>
        )}
        <ThemeToggle />
        <button
          onClick={async () => {
            await supabaseBrowser().auth.signOut();
            router.replace("/login");
          }}
          className="pressable hover-lift h-10 shrink-0 rounded-xl border border-line bg-card px-3 text-sm text-muted shadow-soft hover:text-foreground"
        >
          Log out
        </button>
      </header>

      {flash && (
        <p className="a-fade-up mt-5 rounded-xl bg-emerald-500/12 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
          {flash}
        </p>
      )}

      <div className="mt-6 space-y-3">
        {memberships.map((m) => (
          <Link
            key={m.group_id}
            href={`/g/${m.group_id}`}
            className="a-fade-up pressable-sm hover-lift flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft hover:border-line-strong"
          >
            {/* min-w-0 is what lets truncate actually engage — without it a
                flex child refuses to shrink below its content and a long group
                name pushes the row wider than the screen. */}
            <span className="min-w-0 flex-1 truncate font-semibold">{m.groups?.name}</span>
            <span className="flex shrink-0 items-center gap-2">
              {m.role !== "member" && (
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium capitalize text-primary">
                  {m.role}
                </span>
              )}
              <span aria-hidden className="text-muted">
                ›
              </span>
            </span>
          </Link>
        ))}

        {pending.map((p) => (
          <div
            key={p.id}
            className="rounded-2xl border border-dashed border-line-strong p-4 text-sm"
          >
            <span className="font-medium">Waiting for approval</span>
            <p className="mt-1 text-muted">
              This group shows up here once an admin approves you.
            </p>
          </div>
        ))}

        {!memberships.length && !pending.length && (
          <p className="rounded-2xl border border-dashed border-line-strong p-10 text-center text-sm text-muted">
            No groups yet. Create one, or join with a code.
          </p>
        )}
      </div>

      {mode === "none" && (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            onClick={() => {
              setMode("create");
              setError(null);
            }}
            className="pressable hover-lift rounded-2xl bg-primary py-3.5 font-semibold text-primary-contrast shadow-card hover:bg-primary-hover"
          >
            New group
          </button>
          <button
            onClick={() => {
              setMode("join");
              setError(null);
            }}
            className="pressable hover-lift rounded-2xl border border-line bg-card py-3.5 font-semibold shadow-soft hover:border-line-strong"
          >
            Join with code
          </button>
        </div>
      )}

      {mode !== "none" && (
        <form
          onSubmit={mode === "create" ? createGroup : joinGroup}
          className="a-pop mt-6 space-y-3 rounded-2xl border border-line bg-card p-4 shadow-card"
        >
          {mode === "create" ? (
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name (e.g. 12th C, or Physics batch)"
              className={field}
            />
          ) : (
            <input
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="JOIN CODE"
              className={`${field} text-center text-xl tracking-[0.3em]`}
            />
          )}
          <div className="grid grid-cols-[1fr_7.5rem] gap-3">
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className={field}
            />
            <input
              required
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              placeholder="Roll no."
              inputMode="numeric"
              className={`${field} text-center`}
            />
          </div>
          <p className="-mt-1 text-xs text-muted">
            Your own class roll number — it appears next to your name.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setMode("none")}
              className="pressable hover-lift rounded-xl border border-line py-3 font-medium hover:border-line-strong"
            >
              Cancel
            </button>
            <button
              disabled={busy}
              className="pressable rounded-xl bg-primary py-3 font-semibold text-primary-contrast hover:bg-primary-hover disabled:opacity-50"
            >
              {busy ? "Working…" : mode === "create" ? "Create" : "Send request"}
            </button>
          </div>
        </form>
      )}

      {/* ── leaderboard ──────────────────────────────────────────── */}
      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight">Leaderboard</h2>
          <span className="shrink-0 text-xs text-muted">{directory.length} students</span>
        </div>
        <p className="mt-0.5 text-sm text-muted">
          Everyone across all groups. Day-by-day stays inside each group.
        </p>

        <div className="mt-3 flex gap-1.5">
          {([
            ["pct", "By attendance"],
            ["roll", "By roll no."],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSortBy(key)}
              className={`pressable hover-tint rounded-lg px-3 py-1.5 text-xs font-semibold ${
                sortBy === key
                  ? "bg-primary text-primary-contrast shadow-soft"
                  : "bg-card-2 text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {directory.length > 6 && (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, roll number or group"
            className={`${field} mt-2.5`}
          />
        )}

        {directory.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
            No students yet.
          </p>
        ) : board.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
            Nothing matches &ldquo;{query}&rdquo;.
          </p>
        ) : (
          <ol className="mt-3 space-y-1.5">
            {board.map((s, i) => {
              const rank = rankOf.get(s.student_id) ?? 0;
              const top = s.pct != null && rank <= 3;
              return (
                <li
                  key={s.student_id}
                  style={{ animationDelay: `${Math.min(i * 18, 280)}ms` }}
                  className="a-fade-up flex items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2.5 shadow-soft"
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold tabular-nums ${
                      sortBy === "roll"
                        ? s.roll_no
                          ? "bg-primary-soft text-primary"
                          : "bg-card-2 text-muted"
                        : top
                          ? "bg-amber-400/20 text-amber-600"
                          : "bg-card-2 text-muted"
                    }`}
                  >
                    {sortBy === "roll" ? s.roll_no || "–" : s.pct == null ? "–" : rank}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.name}</span>
                    <span className="block truncate text-xs text-muted">{s.group_name}</span>
                  </span>

                  <span
                    className={`shrink-0 text-sm font-semibold tabular-nums ${
                      s.pct == null
                        ? "text-muted"
                        : s.pct >= 75
                          ? "text-emerald-600"
                          : "text-rose-600"
                    }`}
                  >
                    {s.pct == null ? "—" : `${s.pct}%`}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {error && (
        <p className="mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
