"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { api, ApiClientError } from "@/lib/api-client";
import {
  DAY_TYPE_META,
  STATUS_META,
  WEEKDAY_LABELS,
  WEEKLY_OFF_META,
  buildMonthGrid,
  bunkMath,
  formatLongDate,
  isWeeklyOff,
  monthKey,
  monthLabel,
  shiftMonth,
  todayISO,
  weeklyOffLabel,
} from "@/lib/attendance";
import { useGroupData } from "@/lib/hooks/useGroupData";
import { useMonthData } from "@/lib/hooks/useMonthData";
import { useSession } from "@/lib/hooks/useSession";
import { canEditStudent } from "@/lib/permissions";
import type { AttStatus, DayType, Student } from "@/lib/types";

/**
 * "class" shows the whole roster at once; any other value is a student id and
 * shows just that person. You land on your own — see the effect that sets it.
 */
type View = "class" | string;

type Cell =
  | { kind: "dayType"; type: DayType }
  | { kind: "weeklyOff" }
  | { kind: "counts"; present: number; absent: number; leave: number }
  | { kind: "status"; status: AttStatus }
  | { kind: "unmarked" }
  | { kind: "empty" };

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/* ── icons ─────────────────────────────────────────────────────────────── */
const ico = "h-[18px] w-[18px]";
const IconHistory = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" className={ico} aria-hidden="true">
    <path d="M3.6 8.2A7 7 0 1 1 3 11" />
    <path d="M3.2 4.6v3.6h3.6" />
    <path d="M10 6.6V10l2.4 1.5" />
  </svg>
);
const IconPrivacy = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" className={ico} aria-hidden="true">
    <rect x="4.5" y="8.5" width="11" height="7.5" rx="2" />
    <path d="M7.2 8.5V6.4a2.8 2.8 0 0 1 5.6 0v2.1" />
  </svg>
);
const IconReport = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" className={ico} aria-hidden="true">
    <path d="M5.5 2.8h6l3.5 3.4v10.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V3.3a.5.5 0 0 1 .5-.5z" />
    <path d="M11.2 2.9v3.6h3.6M7.6 10.2h4.8M7.6 13.2h3.2" />
  </svg>
);
const IconAdmin = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" className={ico} aria-hidden="true">
    <path d="M10 3.2l5.5 2.1v4.6c0 3.2-2.2 5.9-5.5 7-3.3-1.1-5.5-3.8-5.5-7V5.3z" />
    <path d="M7.9 10.1l1.5 1.5 2.9-3" />
  </svg>
);

export default function GroupDashboard() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useSession();

  const today = todayISO();
  const [month, setMonth] = useState(() => monthKey(today));
  const [view, setView] = useState<View>("class");
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    group,
    students,
    members,
    me,
    stats,
    corrections,
    isAppAdmin,
    loading,
    reload: reloadGroup,
  } = useGroupData(id, user?.id);
  const { records, byStudentDate, classDays, sessionDays, reload } = useMonthData(id, month);

  /** Requests waiting on ME — nobody else can act on these. */
  const myRequests = me?.student_id
    ? corrections.filter((c) => c.student_id === me.student_id)
    : [];

  async function resolveCorrection(correctionId: string, action: "accept" | "reject") {
    setBusy(correctionId);
    setError(null);
    try {
      await api.post(`/api/corrections/${correctionId}`, { action });
      await Promise.all([reloadGroup(), reload()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not respond");
    }
    setBusy(null);
  }

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  /**
   * Land on your own calendar rather than the whole group.
   *
   * Opening a group, the first thing you want is your own attendance — the
   * roster view answers "who turned up today", which is the second question.
   * Runs once per mount: after that the choice is yours and switching months
   * or marking a day must not yank the view back.
   */
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || loading || !me) return;
    landed.current = true;
    if (me.student_id) setView(me.student_id);
  }, [loading, me]);

  /**
   * A mouse wheel only ever reports vertical movement, so over a horizontal
   * strip it scrolls the page behind it and the strip never moves. Translate it.
   *
   * Depends on `loading` because the strip is not in the DOM during the first
   * render — without that the ref is null, the listener is never attached, and
   * nothing re-runs to fix it.
   */
  const nameStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = nameStrip.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // A trackpad sends real sideways intent as deltaX — leave that alone.
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };

    // Not passive: the whole point is to stop the page scrolling instead.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [loading]);

  const isClass = view === "class";
  const student = isClass ? null : (students.find((s) => s.id === view) ?? null);
  const isOwner = me?.role === "owner";

  const grid = useMemo(() => buildMonthGrid(month), [month]);

  /**
   * Keep the selected month centred in the strip. On a phone the strip is
   * about four months wide, so without this the current month can sit off
   * screen behind Jan–Apr and has to be hunted for.
   *
   * scrollTo on the strip itself rather than scrollIntoView, which would also
   * scroll the page to bring the strip into view — jumping the whole page on
   * load is not what is being asked for here.
   */
  const stripRef = useRef<HTMLDivElement>(null);
  const activeMonthRef = useRef<HTMLButtonElement>(null);
  const stripSettled = useRef(false);

  useEffect(() => {
    // While loading, the component returns early and the strip is not in the
    // DOM at all — so this has to wait for that, or it runs against null refs
    // once and never again, because `month` has not changed by the time the
    // strip finally mounts.
    if (authLoading || loading) return;

    // One frame later, so the measurements come from a laid-out strip rather
    // than one that has just been inserted.
    const frame = requestAnimationFrame(() => {
      const strip = stripRef.current;
      const btn = activeMonthRef.current;
      if (!strip || !btn) return;

      const left = btn.offsetLeft - strip.clientWidth / 2 + btn.clientWidth / 2;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Land in place on first paint; animate only for later month changes, so
      // opening the page does not start with something sliding.
      strip.scrollTo({
        left,
        behavior: stripSettled.current && !reduced ? "smooth" : "auto",
      });
      stripSettled.current = true;
    });

    return () => cancelAnimationFrame(frame);
  }, [month, authLoading, loading]);

  /**
   * Marks applied locally the instant they are tapped, before the server has
   * answered. A write goes to a serverless function and back, which can take a
   * second or more on a cold start — long enough for the app to feel broken.
   *
   * Keyed `${studentId}|${iso}`. Entries are dropped once the reloaded data
   * agrees with them, and rolled back if the write fails.
   */
  const [pending, setPending] = useState<Map<string, AttStatus>>(new Map());

  const statusFor = useCallback(
    (studentId: string, iso: string): AttStatus | undefined =>
      pending.get(`${studentId}|${iso}`) ??
      byStudentDate.get(`${studentId}|${iso}`)?.status,
    [pending, byStudentDate],
  );

  // Once the server data matches an optimistic entry, it has served its
  // purpose — keeping it would mean a stale value survives a later change
  // made on somebody else's device.
  useEffect(() => {
    setPending((prev) => {
      if (prev.size === 0) return prev;
      const next = new Map(prev);
      for (const [key, status] of prev) {
        if (byStudentDate.get(key)?.status === status) next.delete(key);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [byStudentDate]);

  /** date → how many of each status that day, across the whole roster. */
  const perDay = useMemo(() => {
    const m = new Map<string, { present: number; absent: number; leave: number }>();
    const seen = new Set<string>();

    const bump = (date: string, status: AttStatus) => {
      const e = m.get(date) ?? { present: 0, absent: 0, leave: 0 };
      if (status === "present") e.present++;
      else if (status === "absent") e.absent++;
      else e.leave++;
      m.set(date, e);
    };

    // Optimistic entries win, so a tap shows up in the day's bar immediately.
    for (const [key, status] of pending) {
      seen.add(key);
      bump(key.split("|")[1], status);
    }
    for (const r of records) {
      if (seen.has(`${r.student_id}|${r.date}`)) continue;
      bump(r.date, r.status);
    }
    return m;
  }, [records, pending]);

  /**
   * A class-wide day marker outranks everything, then the weekly rule — the
   * same precedence the stats view uses, so a green square can never appear on
   * a day the percentage is ignoring.
   */
  const resolve = useMemo(() => {
    return (iso: string): Cell => {
      const day = classDays.get(iso);
      if (day) return { kind: "dayType", type: day.type };
      if (isWeeklyOff(iso)) return { kind: "weeklyOff" };

      if (isClass) {
        const c = perDay.get(iso);
        return c ? { kind: "counts", ...c } : { kind: "empty" };
      }

      const st = statusFor(view, iso);
      if (st) return { kind: "status", status: st };
      if (sessionDays.has(iso)) return { kind: "unmarked" };
      return { kind: "empty" };
    };
  }, [classDays, perDay, statusFor, sessionDays, view, isClass]);

  const summary = useMemo(() => {
    let present = 0, absent = 0, leave = 0, offDays = 0, unmarked = 0;
    for (const cell of grid) {
      if (!cell.inMonth) continue;
      const r = resolve(cell.iso);
      if (r.kind === "dayType" || r.kind === "weeklyOff") offDays++;
      else if (r.kind === "unmarked") unmarked++;
      else if (r.kind === "status") {
        if (r.status === "present") present++;
        else if (r.status === "absent") absent++;
        else leave++;
      } else if (r.kind === "counts") {
        present += r.present;
        absent += r.absent;
        leave += r.leave;
      }
    }
    return { present, absent, leave, offDays, unmarked };
  }, [grid, resolve]);

  const viewedStat = !isClass ? (stats.find((s) => s.student_id === view) ?? null) : null;
  const bunk = viewedStat && group ? bunkMath(viewedStat, group.target_pct) : null;

  const classAvg = useMemo(() => {
    const withPct = stats.filter((s) => s.pct != null);
    if (!withPct.length || !group) return null;
    const avg = withPct.reduce((t, s) => t + (s.pct ?? 0), 0) / withPct.length;
    const below = withPct.filter((s) => (s.pct ?? 0) < group.target_pct).length;
    return { avg, below, counted: withPct.length };
  }, [stats, group]);

  /**
   * The square changes colour on tap, then the write goes out. Nothing here
   * blocks on the round trip, so marking a whole class stays as fast as you
   * can press — and a failed write puts the old value straight back.
   */
  async function mark(studentId: string, status: AttStatus, confirmBulk = false) {
    if (!openDay) return;
    const key = `${studentId}|${openDay}`;
    const previous = pending.get(key);

    setPending((p) => new Map(p).set(key, status));
    setError(null);

    try {
      await api.post("/api/attendance", {
        groupId: id, studentId, date: openDay, status, confirmBulk,
      });
      // Realtime refreshes everyone else; this keeps totals current here.
      void reload();
    } catch (err) {
      setPending((p) => {
        const next = new Map(p);
        if (previous) next.set(key, previous);
        else next.delete(key);
        return next;
      });

      if (err instanceof ApiClientError && err.code === "confirm_bulk") {
        if (confirm(err.message)) return mark(studentId, status, true);
      } else {
        setError(err instanceof ApiClientError ? err.message : "Could not save");
      }
    }
  }

  async function setDayType(type: DayType) {
    if (!openDay) return;
    setBusy("day");
    setError(null);
    try {
      await api.post("/api/class-days", { groupId: id, from: openDay, type });
      await reload();
      setOpenDay(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save");
    }
    setBusy(null);
  }

  async function clearDayType() {
    if (!openDay) return;
    setBusy("day");
    setError(null);
    try {
      await api.del("/api/class-days", { groupId: id, from: openDay });
      await reload();
      setOpenDay(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not clear");
    }
    setBusy(null);
  }

  if (authLoading || loading) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <span className="a-shimmer text-muted">Loading…</span>
      </main>
    );
  }
  if (!group) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-muted">
            This group doesn&apos;t exist — or you&apos;re not a member yet.
          </p>
          <Link href="/" className="mt-3 inline-block font-medium text-primary">
            Back to groups
          </Link>
        </div>
      </main>
    );
  }

  const openMarker = openDay ? classDays.get(openDay) : null;
  const openIsWeeklyOff = openDay ? isWeeklyOff(openDay) : false;
  const sheetStudents: Student[] = isClass ? students : student ? [student] : [];

  const navLinks = [
    { href: `/g/${id}/history`, label: "History", Icon: IconHistory },
    { href: `/g/${id}/report`, label: "Report", Icon: IconReport },
    { href: `/g/${id}/me`, label: "Settings", Icon: IconPrivacy },
    ...(isOwner ? [{ href: `/g/${id}/admin`, label: "Admin", Icon: IconAdmin }] : []),
  ];

  // Register order — roll number first, names only to break ties.
  const roster = [...students].sort((a, b) => {
    const ra = Number(a.roll_no);
    const rb = Number(b.roll_no);
    const aNum = a.roll_no != null && a.roll_no !== "" && !Number.isNaN(ra);
    const bNum = b.roll_no != null && b.roll_no !== "" && !Number.isNaN(rb);
    if (aNum && bNum && ra !== rb) return ra - rb;
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    return a.name.localeCompare(b.name);
  });
  /**
   * You first, then register order. Yours is the calendar you open most, and
   * the strip is wider than a phone screen — anywhere but first means scrolling
   * to reach yourself every time.
   */
  const calendarPeople = me?.student_id
    ? [
        ...roster.filter((st) => st.id === me.student_id),
        ...roster.filter((st) => st.id !== me.student_id),
      ]
    : roster;

  const statOf = new Map(stats.map((st) => [st.student_id, st]));
  const claimed = new Set(members.map((m) => m.student_id).filter(Boolean) as string[]);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-32 pt-4 sm:px-6 lg:pb-8 lg:pt-5">
      <header className="a-fade-up flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-foreground"
          >
            <span aria-hidden="true">←</span> Groups
          </Link>
          <h1 className="truncate text-2xl font-bold tracking-tight">{group.name}</h1>
        </div>
        <ThemeToggle />
      </header>

      <div className="dash-grid mt-4 grid gap-3 sm:gap-4">
        {/* ── calendar ────────────────────────────────────────────────── */}
        <section className="dash-cal a-fade-up a-d2 rounded-3xl border border-line bg-card p-4 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight">
                {monthLabel(month)}
              </h2>
              {month !== monthKey(today) && (
                <button
                  onClick={() => setMonth(monthKey(today))}
                  className="text-xs font-medium text-primary"
                >
                  Back to this month
                </button>
              )}
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => setMonth(shiftMonth(month, -1))}
                aria-label="Previous month"
                className="pressable hover-tint hover-nudge-l grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-lg font-semibold text-primary hover:bg-primary hover:text-primary-contrast"
              >
                ‹
              </button>
              <button
                onClick={() => setMonth(shiftMonth(month, 1))}
                aria-label="Next month"
                className="pressable hover-tint hover-nudge-r grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-lg font-semibold text-primary hover:bg-primary hover:text-primary-contrast"
              >
                ›
              </button>
            </div>
          </div>

          {/* Whose calendar — all names visible, nothing to open first. */}
          <div
            ref={nameStrip}
            className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1"
          >
            <button
              onClick={() => { setView("class"); setOpenDay(null); }}
              className={`pressable hover-tint shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                isClass
                  ? "bg-primary text-primary-contrast shadow-soft"
                  : "bg-card-2 text-muted"
              }`}
            >
              Whole group
            </button>
            {calendarPeople.map((s) => (
              <button
                key={s.id}
                onClick={() => { setView(s.id); setOpenDay(null); }}
                className={`pressable hover-tint shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  view === s.id
                    ? "bg-primary text-primary-contrast shadow-soft"
                    : "bg-card-2 text-muted"
                }`}
              >
                {s.name.split(" ")[0]}
                {s.id === me?.student_id ? " (you)" : ""}
              </button>
            ))}
          </div>

          <div className="mt-3 h-px bg-line" />

          <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted">
            {WEEKDAY_LABELS.map((d) => (
              <div key={d} className="py-1">
                <span className="sm:hidden">{d.slice(0, 1)}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}
          </div>

          <div className="cal-grid mt-1 grid grid-cols-7 gap-1.5">
            {grid.map((cell, i) => {
              const r = resolve(cell.iso);
              const isToday = cell.iso === today;
              const isOpen = cell.iso === openDay;

              let cls = "text-muted hover:bg-card-2";
              if (!cell.inMonth) cls = "text-muted/35";
              else if (r.kind === "status") cls = `${STATUS_META[r.status].cell} shadow-soft`;
              else if (r.kind === "dayType") cls = DAY_TYPE_META[r.type].cell;
              else if (r.kind === "weeklyOff") cls = WEEKLY_OFF_META.cell;
              else if (r.kind === "unmarked")
                cls = "border border-dashed border-amber-500/70 text-amber-600";
              else if (r.kind === "counts")
                cls = r.absent > 0
                  ? "bg-rose-500/10 text-foreground"
                  : "bg-emerald-500/10 text-foreground";

              const missing =
                r.kind === "counts"
                  ? Math.max(students.length - (r.present + r.absent + r.leave), 0)
                  : 0;

              return (
                <button
                  key={`${month}-${view}-${cell.iso}`}
                  style={{ "--d": `${Math.min(i * 5, 160)}ms` } as React.CSSProperties}
                  onClick={() => setOpenDay(isOpen ? null : cell.iso)}
                  aria-label={formatLongDate(cell.iso)}
                  className={`a-cell tile cal-cell rounded-xl text-sm font-medium ${
                    cell.inMonth ? "" : "tile-dim"
                  } ${cls} ${
                    isOpen ? "ring-2 ring-primary ring-offset-1 ring-offset-[var(--surface)]" : ""
                  } ${isToday && !isOpen ? "ring-2 ring-foreground/25" : ""}`}
                >
                  {cell.day}
                  {cell.inMonth && r.kind === "dayType" && (
                    <span className="absolute inset-x-0 bottom-1 text-[8px] font-bold uppercase opacity-75">
                      {DAY_TYPE_META[r.type].short}
                    </span>
                  )}
                  {/* How much of the class is accounted for — a gap in the bar
                      is somebody nobody has marked yet. */}
                  {cell.inMonth && r.kind === "counts" && (
                    <span className="absolute inset-x-1.5 bottom-1.5 flex h-[3px] overflow-hidden rounded-full bg-foreground/12">
                      {r.present > 0 && <span style={{ flex: r.present }} className="bg-emerald-500" />}
                      {r.absent > 0 && <span style={{ flex: r.absent }} className="bg-rose-500" />}
                      {r.leave > 0 && <span style={{ flex: r.leave }} className="bg-amber-500" />}
                      {missing > 0 && <span style={{ flex: missing }} />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            ref={stripRef}
            className="no-scrollbar -mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-1"
          >
            {MONTHS_SHORT.map((m, i) => {
              const key = `${month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
              const active = key === month;
              return (
                <button
                  key={m}
                  ref={active ? activeMonthRef : undefined}
                  onClick={() => { setMonth(key); setOpenDay(null); }}
                  className={`pressable hover-tint shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    active
                      ? "bg-primary text-primary-contrast shadow-soft"
                      : "text-muted hover:bg-card-2"
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5 border-t border-line pt-3 text-[11px] text-muted">
            {(["present", "absent", "leave"] as AttStatus[]).map((s) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META[s].dot}`} />
                {STATUS_META[s].label}
              </span>
            ))}
            {(["holiday", "exam"] as DayType[]).map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${DAY_TYPE_META[t].dot}`} />
                {DAY_TYPE_META[t].label}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${WEEKLY_OFF_META.dot}`} />
              {WEEKLY_OFF_META.label}
            </span>
            {!isClass && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-dashed border-amber-500" />
                Not marked
              </span>
            )}
          </div>
        </section>

        {/* ── sidebar ─────────────────────────────────────────────────── */}
        <div className="space-y-3">
          {/* Somebody thinks one of your days is wrong. Only you can decide,
              which is why this sits at the top of your own dashboard. */}
          {myRequests.length > 0 && (
            <section className="a-pop rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 shadow-card">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                {myRequests.length} correction {myRequests.length === 1 ? "request" : "requests"}
              </h3>
              <ul className="mt-2.5 space-y-2">
                {myRequests.map((c) => (
                  <li key={c.id} className="rounded-2xl bg-card p-3 shadow-soft">
                    <p className="text-sm">
                      <span className="font-medium">{c.requested_by_name}</span>{" "}
                      <span className="text-muted">says you were</span>{" "}
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_META[c.suggested_status].className}`}
                      >
                        {STATUS_META[c.suggested_status].label}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-muted">{formatLongDate(c.date)}</p>
                    {c.reason && (
                      <p className="mt-1.5 text-xs italic text-muted">&ldquo;{c.reason}&rdquo;</p>
                    )}
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        disabled={busy === c.id}
                        onClick={() => resolveCorrection(c.id, "reject")}
                        className="pressable rounded-xl border border-line py-2 text-xs font-medium disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        disabled={busy === c.id}
                        onClick={() => resolveCorrection(c.id, "accept")}
                        className="pressable rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busy === c.id ? "…" : "Accept"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="a-fade-up a-d1 rounded-3xl border border-line bg-card p-4 shadow-card">
              {isClass ? (
                <>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Group average
                  </h3>
                  <p className="mt-1.5 text-3xl font-bold tabular-nums">
                    {classAvg ? `${classAvg.avg.toFixed(1)}%` : "—"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Target {group.target_pct}%
                    {classAvg && classAvg.counted < students.length && (
                      <> · {students.length - classAvg.counted} with no data yet</>
                    )}
                  </p>
                  {classAvg && classAvg.below > 0 && (
                    <p className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-600">
                      {classAvg.below} below target
                    </p>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="relative shrink-0">
                    <svg viewBox="0 0 36 36" className="h-[68px] w-[68px] -rotate-90">
                      <circle cx="18" cy="18" r="15.915" fill="none" strokeWidth="3.2"
                        className="stroke-[var(--border)]" />
                      {viewedStat?.pct != null && (
                        <circle cx="18" cy="18" r="15.915" fill="none" strokeWidth="3.2"
                          strokeLinecap="round"
                          strokeDasharray={`${Math.min(viewedStat.pct, 100)} 100`}
                          className={`a-ring ${
                            viewedStat.pct >= group.target_pct
                              ? "stroke-emerald-500"
                              : "stroke-rose-500"
                          }`} />
                      )}
                    </svg>
                    <div className="absolute inset-0 grid place-items-center">
                      <span className="text-base font-bold tabular-nums">
                        {viewedStat?.pct == null ? "—" : `${Math.round(viewedStat.pct)}%`}
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{student?.name}</p>
                    <p className="text-xs text-muted">Target {group.target_pct}%</p>
                    {bunk && viewedStat?.pct != null && (
                      <p className={`mt-1 text-xs font-medium ${
                        bunk.onTrack ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {bunk.onTrack
                          ? bunk.canSkip > 0 ? `Can skip ${bunk.canSkip} more` : "On the line"
                          : `Attend ${bunk.mustAttend} in a row`}
                      </p>
                    )}
                    {viewedStat && viewedStat.unmarked > 0 && (
                      <p className="mt-1 text-xs text-amber-600">
                        {viewedStat.unmarked} not marked
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            <section className="a-fade-up a-d3 rounded-3xl border border-line bg-card p-4 shadow-card">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                {monthLabel(month)}
              </h3>
              <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                {[
                  { n: summary.present, label: "Present", c: "text-emerald-600" },
                  { n: summary.absent, label: "Absent", c: "text-rose-600" },
                  { n: summary.leave, label: "Leave", c: "text-amber-600" },
                ].map((x) => (
                  <div key={x.label} className="rounded-xl bg-card-2 py-2.5">
                    <div className={`text-2xl font-bold tabular-nums ${x.c}`}>{x.n}</div>
                    <div className="text-[11px] text-muted">{x.label}</div>
                  </div>
                ))}
              </div>
              {(summary.offDays > 0 || summary.unmarked > 0) && (
                <p className="mt-2.5 text-center text-[11px] text-muted">
                  {summary.offDays > 0 && `${summary.offDays} non-teaching`}
                  {summary.offDays > 0 && summary.unmarked > 0 && " · "}
                  {summary.unmarked > 0 && (
                    <span className="text-amber-600">{summary.unmarked} not marked</span>
                  )}
                </p>
              )}
            </section>
          </div>

          <button
            onClick={() => setOpenDay(today)}
            className="a-fade-up a-d4 pressable-sm hover-lift flex w-full items-center justify-center rounded-2xl bg-primary py-3 font-semibold text-primary-contrast shadow-card hover:bg-primary-hover"
          >
            Mark today&apos;s attendance
          </button>

          {/* The one list of people. Tapping a name points the calendar at
              them, so this doubles as the student switcher. */}
          <section className="a-fade-up a-d4 rounded-2xl border border-line bg-card p-3 shadow-soft">
            <div className="flex items-baseline justify-between px-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Students
              </h3>
              <span className="text-[11px] text-muted">{students.length}</span>
            </div>

            {students.length === 0 ? (
              <p className="px-1 py-3 text-xs text-muted">
                Nobody has joined yet. Share the join code from Admin.
              </p>
            ) : (
              <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                {roster.map((st) => {
                  const stat = statOf.get(st.id);
                  const active = view === st.id;
                  const isMe = st.id === me?.student_id;
                  return (
                    <li key={st.id}>
                      <button
                        onClick={() => { setView(st.id); setOpenDay(null); }}
                        className={`pressable-sm hover-tint flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left ${
                          active ? "bg-primary-soft" : "hover:bg-card-2"
                        }`}
                      >
                        <span
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[11px] font-bold tabular-nums ${
                            st.roll_no ? "bg-card-2 text-muted" : "bg-card-2 text-muted/60"
                          }`}
                        >
                          {st.roll_no || "–"}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {st.name}
                          {isMe && <span className="ml-1.5 text-[10px] text-primary">YOU</span>}
                          {!claimed.has(st.id) && (
                            <span className="ml-1.5 text-[10px] text-muted">not joined</span>
                          )}
                        </span>
                        <span
                          className={`shrink-0 text-xs font-semibold tabular-nums ${
                            stat?.pct == null
                              ? "text-muted"
                              : stat.pct >= group.target_pct
                                ? "text-emerald-600"
                                : "text-rose-600"
                          }`}
                        >
                          {stat?.pct == null ? "—" : `${stat.pct}%`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* One strip rather than separate boxes. */}
          <nav className="a-fade-up a-d4 flex overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
            {navLinks.map(({ href, label, Icon }, i) => (
              <Link
                key={href}
                href={href}
                className={`hover-tint flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-muted hover:bg-card-2 hover:text-foreground ${
                  i > 0 ? "border-l border-line" : ""
                }`}
              >
                <Icon />
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {/* ── day sheet ─────────────────────────────────────────────────── */}
      {openDay && (
        <>
          <div
            onClick={() => setOpenDay(null)}
            className="a-fade-in fixed inset-0 z-20 bg-black/25 lg:bg-transparent"
          />
          <div className="a-sheet fixed inset-x-0 bottom-0 z-30 flex max-h-[85vh] flex-col rounded-t-3xl border-t border-line bg-card p-5 pb-7 shadow-float sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:max-h-[80vh] sm:w-[min(30rem,calc(100vw-3rem))] sm:-translate-x-1/2 sm:rounded-3xl sm:border">
            <div className="flex shrink-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{formatLongDate(openDay)}</p>
                <p className="truncate text-sm text-muted">
                  {isClass ? `${students.length} students` : student?.name}
                </p>
              </div>
              <button
                onClick={() => setOpenDay(null)}
                aria-label="Close"
                className="pressable hover-tint grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xl leading-none text-muted hover:bg-card-2"
              >
                ×
              </button>
            </div>

            {openMarker ? (
              <div className="mt-4">
                <p className="text-sm">
                  Marked as{" "}
                  <span className="font-semibold">{DAY_TYPE_META[openMarker.type].label}</span>
                  {openMarker.label ? ` — ${openMarker.label}` : ""}
                </p>
                <p className="mt-1 text-xs text-muted">
                  Excluded from everyone&apos;s percentage.
                </p>
                {isAppAdmin ? (
                  <button
                    disabled={busy !== null}
                    onClick={clearDayType}
                    className="pressable-sm hover-lift mt-4 w-full rounded-xl border border-line py-2.5 text-sm font-medium hover:border-line-strong disabled:opacity-50"
                  >
                    Remove this marker
                  </button>
                ) : (
                  <p className="mt-3 text-[11px] text-muted">
                    Only the app admins can change this day.
                  </p>
                )}
              </div>
            ) : openIsWeeklyOff ? (
              <div className="mt-4">
                <p className="text-sm">
                  <span className="font-semibold">{weeklyOffLabel(openDay)}</span> — school is
                  closed.
                </p>
                <p className="mt-1 text-xs text-muted">
                  Every Sunday and second Saturday is off automatically, so these days never
                  count towards anyone&apos;s percentage.
                </p>
              </div>
            ) : (
              <>
                <div className="-mx-1 mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1">
                  {sheetStudents.map((s) => {
                    // statusFor, not the raw record, so a tap lights up the
                    // button before the write has come back.
                    const current = statusFor(s.id, openDay);
                    const editable = canEditStudent(me, s, members);
                    const isMe = s.id === me?.student_id;
                    return (
                      <div
                        key={s.id}
                        className={`flex items-center gap-2 rounded-xl border p-2 ${
                          isMe ? "border-primary/40 bg-primary-soft/40" : "border-line bg-card-2"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {s.name}
                          {isMe && <span className="ml-1.5 text-[10px] text-primary">YOU</span>}
                        </span>
                        {editable ? (
                          <div className="flex shrink-0 gap-1">
                            {(["present", "absent", "leave"] as AttStatus[]).map((st) => (
                              <button
                                key={st}
                                onClick={() => mark(s.id, st)}
                                aria-label={`${s.name}: ${STATUS_META[st].label}`}
                                className={`pressable h-9 w-9 rounded-lg border text-xs font-bold ${
                                  current === st
                                    ? STATUS_META[st].className
                                    : "border-line bg-card text-muted"
                                }`}
                              >
                                {STATUS_META[st].short}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {current && (
                              <span className={`rounded-lg px-2 py-1 text-[11px] font-medium ${STATUS_META[current].className}`}>
                                {STATUS_META[current].label}
                              </span>
                            )}
                            <Link
                              href={`/g/${id}/suggest?student=${s.id}&date=${openDay}`}
                              className="rounded-lg border border-line px-2 py-1.5 text-[11px] text-muted"
                            >
                              Suggest
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Marking a day off changes every student's denominator at
                    once, so it sits with app admins rather than with whoever
                    happens to own the group. Group admins still see the
                    control, greyed out, with the reason — hiding it entirely
                    would just look like a missing feature. */}
                {(isAppAdmin || isOwner) && (
                  <div className="mt-3 shrink-0 border-t border-line pt-3">
                    <p className="text-xs text-muted">Mark this day for everyone:</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(["holiday", "exam"] as DayType[]).map((t) => (
                        <button
                          key={t}
                          disabled={!isAppAdmin || busy !== null}
                          onClick={() => setDayType(t)}
                          title={isAppAdmin ? undefined : "Only app admins can set this"}
                          className="pressable hover-lift rounded-xl border border-line py-2 text-xs font-medium hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line"
                        >
                          {DAY_TYPE_META[t].label}
                        </button>
                      ))}
                    </div>
                    {!isAppAdmin && (
                      <p className="mt-2 text-[11px] text-muted">
                        Holidays and exams are set by the app admins, so one group
                        can&apos;t change its own percentages. Ask them to add the day.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {error && (
        <p className="a-fade-up fixed inset-x-4 bottom-5 z-40 mx-auto max-w-md rounded-xl bg-rose-600 px-4 py-3 text-center text-sm text-white shadow-float">
          {error}
        </p>
      )}
    </main>
  );
}
