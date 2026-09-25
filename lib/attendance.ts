import type { AttStatus, DayType, StudentStats, WeeklyOff } from "./types";

export const STATUS_META: Record<
  AttStatus,
  { label: string; short: string; className: string; dot: string; cell: string }
> = {
  present: {
    label: "Present",
    short: "P",
    className: "bg-emerald-500 text-white border-emerald-500",
    dot: "bg-emerald-500",
    cell: "bg-emerald-500 text-white",
  },
  absent: {
    label: "Absent",
    short: "A",
    className: "bg-rose-500 text-white border-rose-500",
    dot: "bg-rose-500",
    cell: "bg-rose-500 text-white",
  },
  leave: {
    label: "Leave",
    short: "L",
    className: "bg-amber-500 text-white border-amber-500",
    dot: "bg-amber-500",
    cell: "bg-amber-500 text-white",
  },
};

export const DAY_TYPE_META: Record<
  DayType,
  { label: string; short: string; dot: string; cell: string }
> = {
  holiday: {
    label: "Holiday",
    short: "H",
    dot: "bg-violet-500",
    cell: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  },
  vacation: {
    label: "Vacation",
    short: "V",
    dot: "bg-sky-500",
    cell: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  },
  exam: {
    label: "Exam",
    short: "E",
    dot: "bg-fuchsia-500",
    cell: "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300",
  },
  no_class: {
    label: "No class",
    short: "—",
    dot: "bg-slate-400",
    cell: "bg-slate-400/15 text-slate-500",
  },
};

/** Kept as a plain map so older call sites that only need the text still work. */
export const DAY_TYPE_LABEL: Record<string, string> = {
  holiday: DAY_TYPE_META.holiday.label,
  vacation: DAY_TYPE_META.vacation.label,
  exam: DAY_TYPE_META.exam.label,
  no_class: DAY_TYPE_META.no_class.label,
};

/**
 * Bunk calculator.
 *
 *   P = present, T = present + absent (leave stays out of the denominator), t = target
 *
 *   canSkip   : P / (T + k) >= t   →   k <= P/t − T
 *   mustAttend: (P + k) / (T + k) >= t   →   k >= (t·T − P) / (1 − t)
 */
export function bunkMath(stats: Pick<StudentStats, "present" | "absent">, targetPct: number) {
  const t = targetPct / 100;
  const P = stats.present;
  const T = stats.present + stats.absent;

  if (T === 0) return { pct: null, canSkip: 0, mustAttend: 0, onTrack: true };

  const pct = (P / T) * 100;
  const onTrack = pct >= targetPct;

  const canSkip = onTrack ? Math.max(0, Math.floor(P / t - T)) : 0;
  // Divide-by-zero at t === 1: a 100% target means no absence is ever recoverable.
  const mustAttend =
    onTrack || t >= 1 ? 0 : Math.max(0, Math.ceil((t * T - P) / (1 - t)));

  return { pct, canSkip, mustAttend, onTrack };
}

export function todayISO(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatLongDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

// ─────────────────────────────────────────────────────────── calendar helpers

/** "2026-08" for the month that `iso` falls in. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(key: string): string {
  return new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftDay(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + delta);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 10);
}

export function monthRange(key: string): { from: string; to: string } {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${key}-01`, to: `${key}-${String(last).padStart(2, "0")}` };
}

export type CalendarCell = { iso: string; day: number; inMonth: boolean };

/**
 * Builds the 7-column grid for a month, padded with the surrounding days so
 * every row is full. Weeks start on Monday — that's how a school timetable
 * reads, and it keeps Sat/Sun together at the end.
 */
export function buildMonthGrid(key: string): CalendarCell[] {
  const [y, m] = key.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();

  // getDay(): 0=Sun … 6=Sat. Convert to Monday-first offset.
  const lead = (first.getDay() + 6) % 7;

  const cells: CalendarCell[] = [];
  const push = (d: Date, inMonth: boolean) => {
    const off = d.getTimezoneOffset();
    cells.push({
      iso: new Date(d.getTime() - off * 60_000).toISOString().slice(0, 10),
      day: d.getDate(),
      inMonth,
    });
  };

  for (let i = lead; i > 0; i--) push(new Date(y, m - 1, 1 - i), false);
  for (let d = 1; d <= daysInMonth; d++) push(new Date(y, m - 1, d), true);

  // Date() rolls over past the month end on its own, so day N+1, N+2 … just work.
  let trail = 1;
  while (cells.length % 7 !== 0) push(new Date(y, m - 1, daysInMonth + trail++), false);

  return cells;
}

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ──────────────────────────────────────────────────────────────── weekly offs

/** The choices a group owner has, in the order the settings page lists them. */
export const WEEKLY_OFF_OPTIONS: { value: WeeklyOff; label: string }[] = [
  { value: "sun", label: "Sundays" },
  { value: "sun_2nd_sat", label: "Sundays and the second Saturday" },
  { value: "sat_sun", label: "Saturdays and Sundays" },
  { value: "none", label: "No weekly off" },
];

/**
 * Whether the group's weekly rule makes this date a day off.
 *
 * This mirrors `is_weekly_off(rule, d)` in the database exactly (migration
 * 0010). It is a rule rather than stored rows so it covers every past and future
 * date with nothing to maintain — but that also means the two copies must agree,
 * or the calendar and the percentage would tell different stories.
 *
 * getDay(): 0 = Sunday, 6 = Saturday. The Saturdays of a month fall on days
 * 1-7, 8-14, 15-21, 22-28, 29-31, so a Saturday dated 8..14 is the second one.
 */
export function isWeeklyOff(iso: string, rule: WeeklyOff): boolean {
  const d = new Date(`${iso}T00:00:00`);
  const dow = d.getDay();
  switch (rule) {
    case "none":
      return false;
    case "sun":
      return dow === 0;
    case "sat_sun":
      return dow === 0 || dow === 6;
    case "sun_2nd_sat": {
      const dom = d.getDate();
      return dow === 0 || (dow === 6 && dom >= 8 && dom <= 14);
    }
  }
}

export function weeklyOffLabel(iso: string, rule: WeeklyOff): string {
  const dow = new Date(`${iso}T00:00:00`).getDay();
  if (dow === 0) return "Sunday";
  return rule === "sun_2nd_sat" ? "Second Saturday" : "Saturday";
}

/** Muted on purpose — a routine weekly off should not shout like a holiday. */
export const WEEKLY_OFF_META = {
  label: "Weekly off",
  dot: "bg-slate-400",
  cell: "bg-slate-400/12 text-slate-500 dark:text-slate-400",
};
