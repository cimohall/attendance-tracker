"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";

import {
  buildMonthGrid,
  isWeeklyOff,
  monthKey,
  monthLabel,
  shiftMonth,
  todayISO,
} from "@/lib/attendance";
import { useGroupData } from "@/lib/hooks/useGroupData";
import { useMonthData } from "@/lib/hooks/useMonthData";
import { useSession } from "@/lib/hooks/useSession";
import type { AttStatus } from "@/lib/types";

/** One letter per day keeps a 31-column table readable on one sheet. */
const MARK: Record<AttStatus, string> = { present: "P", absent: "A", leave: "L" };

/**
 * A printable month sheet. There is no PDF library here on purpose — the
 * browser's own "Save as PDF" produces a better file than anything we would
 * generate, handles paper size and margins, and costs nothing to ship.
 *
 * Everything the reader does not need on paper is marked `no-print`.
 */
export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();

  const today = todayISO();
  const [month, setMonth] = useState(() => monthKey(today));

  const { group, students, stats, loading } = useGroupData(id, user?.id);
  const weeklyOff = group?.weekly_off ?? "sun";
  const { byStudentDate, classDays } = useMonthData(id, month, weeklyOff);

  const days = useMemo(
    () => buildMonthGrid(month).filter((c) => c.inMonth),
    [month],
  );

  const roster = useMemo(() => {
    return [...students].sort((a, b) => {
      const ra = Number(a.roll_no);
      const rb = Number(b.roll_no);
      const aNum = a.roll_no != null && a.roll_no !== "" && !Number.isNaN(ra);
      const bNum = b.roll_no != null && b.roll_no !== "" && !Number.isNaN(rb);
      if (aNum && bNum && ra !== rb) return ra - rb;
      if (aNum && !bNum) return -1;
      if (!aNum && bNum) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [students]);

  const statOf = useMemo(
    () => new Map(stats.map((s) => [s.student_id, s])),
    [stats],
  );

  if (loading || !group) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-5 sm:px-6 print:max-w-none print:px-0 print:pt-0">
      <div className="no-print">
        <Link
          href={`/g/${id}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
        >
          <span aria-hidden="true">←</span> {group.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Report</h1>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMonth(shiftMonth(month, -1))}
            aria-label="Previous month"
            className="pressable hover-lift grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-lg shadow-soft"
          >
            ‹
          </button>
          <span className="min-w-36 text-center font-semibold">{monthLabel(month)}</span>
          <button
            onClick={() => setMonth(shiftMonth(month, 1))}
            aria-label="Next month"
            className="pressable hover-lift grid h-10 w-10 place-items-center rounded-xl border border-line bg-card text-lg shadow-soft"
          >
            ›
          </button>
          <button
            onClick={() => window.print()}
            className="pressable hover-lift ml-auto rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-contrast shadow-card hover:bg-primary-hover"
          >
            Print / Save as PDF
          </button>
        </div>

        {/* The print dialog belongs to the phone, not to us, and on Android it
            opens on a printer picker rather than on a Save button. Saying so
            costs a line and saves everyone the same moment of being stuck. */}
        <div className="mt-3 rounded-xl bg-card-2 px-3 py-2.5 text-xs text-muted">
          <p className="font-medium text-foreground">In the dialog that opens:</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            <li>
              Tap the printer name at the top — it usually says{" "}
              <em>Select a printer</em> first
            </li>
            <li>
              Choose <strong>Save as PDF</strong>
            </li>
            <li>Pick landscape if the table looks squashed, then save</li>
          </ol>
          <p className="mt-1.5">The preview can take a second on a long month.</p>
        </div>
      </div>

      {/* ── the sheet ─────────────────────────────────────────────────── */}
      <section className="mt-6 rounded-2xl border border-line bg-card p-4 shadow-card print:mt-0 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="mb-3 flex items-baseline justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">{group.name}</h2>
            <p className="text-sm text-muted">{monthLabel(month)}</p>
          </div>
          <p className="text-xs text-muted">
            Target {group.target_pct}% · P present · A absent · L leave · — non-teaching
          </p>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border border-line bg-card-2 px-2 py-1 text-left font-semibold">
                  Roll
                </th>
                <th className="sticky left-0 z-10 border border-line bg-card-2 px-2 py-1 text-left font-semibold">
                  Name
                </th>
                {days.map((d) => {
                  const off = classDays.has(d.iso) || isWeeklyOff(d.iso, weeklyOff);
                  return (
                    <th
                      key={d.iso}
                      className={`border border-line px-1 py-1 text-center font-semibold tabular-nums ${
                        off ? "bg-card-2 text-muted" : ""
                      }`}
                    >
                      {d.day}
                    </th>
                  );
                })}
                <th className="border border-line bg-card-2 px-2 py-1 text-center font-semibold">
                  %
                </th>
              </tr>
            </thead>
            <tbody>
              {roster.map((s) => {
                const stat = statOf.get(s.id);
                return (
                  <tr key={s.id}>
                    <td className="border border-line px-2 py-1 tabular-nums">
                      {s.roll_no ?? "–"}
                    </td>
                    <td className="whitespace-nowrap border border-line px-2 py-1">{s.name}</td>
                    {days.map((d) => {
                      const off = classDays.has(d.iso) || isWeeklyOff(d.iso, weeklyOff);
                      const rec = byStudentDate.get(`${s.id}|${d.iso}`);
                      return (
                        <td
                          key={d.iso}
                          className={`border border-line px-1 py-1 text-center font-semibold ${
                            off ? "bg-card-2 text-muted" : ""
                          }`}
                        >
                          {off ? "—" : rec ? MARK[rec.status] : ""}
                        </td>
                      );
                    })}
                    <td className="border border-line px-2 py-1 text-center font-bold tabular-nums">
                      {stat?.pct == null ? "—" : `${stat.pct}%`}
                    </td>
                  </tr>
                );
              })}
              {roster.length === 0 && (
                <tr>
                  <td
                    colSpan={days.length + 3}
                    className="border border-line px-2 py-6 text-center text-muted"
                  >
                    Nobody has joined this group yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-[10px] text-muted">
          Weekly offs, holidays and exams are non-teaching days and are excluded from every
          percentage. Blank cells are days nobody recorded.
        </p>
      </section>
    </main>
  );
}
