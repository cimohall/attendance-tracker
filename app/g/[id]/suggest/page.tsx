"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { api, ApiClientError } from "@/lib/api-client";
import { STATUS_META, formatDate, todayISO } from "@/lib/attendance";
import { useGroupData } from "@/lib/hooks/useGroupData";
import { useSession } from "@/lib/hooks/useSession";
import type { AttStatus } from "@/lib/types";

function SuggestForm() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const { user } = useSession();

  const studentId = search.get("student") ?? "";
  const date = search.get("date") ?? todayISO();

  const { group, students, loading } = useGroupData(id, date, user?.id);
  const student = students.find((s) => s.id === studentId);

  const [status, setStatus] = useState<AttStatus>("present");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/corrections", {
        groupId: id,
        studentId,
        date,
        suggestedStatus: status,
        reason: reason || null,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not send");
    }
    setBusy(false);
  }

  if (loading || !group) return <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>;

  return (
    <main className="a-fade-up mx-auto w-full max-w-2xl px-4 pb-16 pt-5 sm:px-6">
      <Link
        href={`/g/${id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
      >
        <span aria-hidden>←</span> {group.name}
      </Link>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Suggest a correction</h1>
      <p className="mt-1 text-sm text-muted">
        {student?.name} · {formatDate(date)}
      </p>

      {done ? (
        <div className="a-pop mt-6 rounded-3xl border border-emerald-500/25 bg-emerald-500/10 p-6 text-center shadow-card">
          <p className="font-medium text-emerald-700">Request sent</p>
          <p className="mt-1 text-sm text-muted">
            Once {student?.name} accepts, the attendance updates automatically.
          </p>
          <Link href={`/g/${id}`} className="mt-4 inline-block font-medium text-primary">
            Back
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(["present", "absent", "leave"] as AttStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`pressable rounded-xl border py-3 font-semibold ${
                  status === s
                    ? STATUS_META[s].className
                    : "border-line bg-card text-muted hover:border-line-strong"
                }`}
              >
                {STATUS_META[s].label}
              </button>
            ))}
          </div>

          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional) — e.g. 'we were in the lab'"
            className="w-full rounded-xl border border-line bg-card-2 px-4 py-3 outline-none transition placeholder:text-muted/70 focus:border-primary"
          />

          <button
            disabled={busy}
            className="pressable hover-lift w-full rounded-xl bg-primary py-3.5 font-semibold text-primary-contrast hover:bg-primary-hover disabled:opacity-50"
          >
            {busy ? "Sending..." : "Send request"}
          </button>
        </form>
      )}

      {error && (
        <p className="mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}

export default function SuggestPage() {
  return (
    <Suspense fallback={<main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>}>
      <SuggestForm />
    </Suspense>
  );
}
