"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { ReminderToggle } from "@/components/ReminderToggle";
import { api, ApiClientError } from "@/lib/api-client";
import { useGroupData } from "@/lib/hooks/useGroupData";
import { useSession } from "@/lib/hooks/useSession";
import type { EditPolicy } from "@/lib/types";

const OPTIONS: { value: EditPolicy; title: string; desc: string }[] = [
  {
    value: "everyone",
    title: "Anyone in the group",
    desc: "Any member can mark my attendance. If I forget, a friend can fill it in.",
  },
  {
    value: "admins",
    title: "Only me + admins",
    desc: "Everyone else can see it but not change it. They can still suggest a correction.",
  },
  {
    value: "only_me",
    title: "Only me",
    desc: "Not even an admin can change it. If someone spots a mistake they can only suggest.",
  },
];

export default function PrivacyPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const { group, students, me, loading, reload } = useGroupData(id, user?.id);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roll, setRoll] = useState<string | null>(null);
  const [savedRoll, setSavedRoll] = useState(false);

  const myStudent = students.find((s) => s.id === me?.student_id);
  // null until the field is touched, so it never fights the loaded value
  const rollValue = roll ?? myStudent?.roll_no ?? "";

  async function saveRoll(e: React.FormEvent) {
    e.preventDefault();
    if (!myStudent) return;
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/api/students/${myStudent.id}`, { rollNo: rollValue.trim() });
      await reload();
      setRoll(null);
      setSavedRoll(true);
      setTimeout(() => setSavedRoll(false), 1600);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save");
    }
    setBusy(false);
  }

  async function setPolicy(policy: EditPolicy) {
    if (!myStudent) return;
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/api/students/${myStudent.id}`, { editPolicy: policy });
      await reload();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save");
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
      <h1 className="mt-1 text-2xl font-bold tracking-tight">My settings</h1>

      {myStudent && (
        <form
          onSubmit={saveRoll}
          className="a-fade-up mt-5 rounded-2xl border border-line bg-card p-4 shadow-card"
        >
          <label
            htmlFor="rollno"
            className="text-xs font-semibold uppercase tracking-wide text-muted"
          >
            My roll number
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="rollno"
              value={rollValue}
              onChange={(e) => setRoll(e.target.value)}
              placeholder="e.g. 12"
              inputMode="numeric"
              className="w-full rounded-xl border border-line bg-card-2 px-4 py-2.5 outline-none transition placeholder:text-muted/70 focus:border-primary"
            />
            <button
              disabled={busy || !rollValue.trim()}
              className="pressable shrink-0 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-contrast hover:bg-primary-hover disabled:opacity-50"
            >
              {savedRoll ? "Saved" : "Save"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Only you can change this. It shows next to your name everywhere.
          </p>
        </form>
      )}

      <ReminderToggle groupId={id} />

      <h2 className="mt-8 text-lg font-semibold tracking-tight">
        Who can change my attendance
      </h2>

      {!myStudent ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">
          You aren&apos;t linked to a name in this group yet. Ask an admin to link you.
        </p>
      ) : (
        <div className="mt-5 space-y-2">
          {OPTIONS.map((opt, i) => {
            const active = myStudent.edit_policy === opt.value;
            return (
              <button
                key={opt.value}
                disabled={busy}
                onClick={() => setPolicy(opt.value)}
                style={{ animationDelay: `${i * 60}ms` }}
                className={`a-fade-up pressable-sm hover-lift w-full rounded-2xl border p-4 text-left disabled:opacity-50 ${
                  active
                    ? "border-primary bg-primary-soft shadow-card"
                    : "border-line bg-card shadow-soft hover:border-line-strong"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                      active ? "border-primary bg-primary" : "border-line-strong"
                    }`}
                  />
                  <span className="font-semibold">{opt.title}</span>
                </div>
                <p className="mt-1 pl-6 text-sm text-muted">{opt.desc}</p>
              </button>
            );
          })}

          <p className="pt-2 text-xs text-muted">
            Whichever you pick — every change is recorded in the history, and a
            mistake can be undone in one tap.
          </p>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl bg-rose-500/12 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </main>
  );
}
