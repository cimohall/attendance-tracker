"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isWeeklyOff, monthRange } from "@/lib/attendance";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Attendance, ClassDay, WeeklyOff } from "@/lib/types";

export type MonthData = {
  /** Every record in the month, for building per-day class totals. */
  records: Attendance[];
  /** `${studentId}|${iso}` → record. One flat map keeps cell lookup O(1). */
  byStudentDate: Map<string, Attendance>;
  /** iso → class-wide day marker (holiday / vacation / exam). */
  classDays: Map<string, ClassDay>;
  /** Dates the class actually met — at least one record and no day marker. */
  sessionDays: Set<string>;
  loading: boolean;
  reload: () => Promise<void>;
};

/**
 * Loads a whole month at once so the calendar can paint every cell without a
 * request per day. Reads go straight to Postgres under RLS; writes never
 * happen here.
 */
export function useMonthData(groupId: string, month: string, weeklyOff: WeeklyOff): MonthData {
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [days, setDays] = useState<ClassDay[]>([]);
  // Which month the state currently holds. Deriving `loading` from this
  // instead of a separate flag means switching months never paints last
  // month's squares, and there's no setState in the effect body.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const supabase = supabaseBrowser();
    const { from, to } = monthRange(month);

    const [a, c] = await Promise.all([
      supabase
        .from("attendance")
        .select("*")
        .eq("group_id", groupId)
        .gte("date", from)
        .lte("date", to),
      supabase
        .from("class_days")
        .select("*")
        .eq("group_id", groupId)
        .gte("date", from)
        .lte("date", to),
    ]);

    setAttendance((a.data ?? []) as Attendance[]);
    setDays((c.data ?? []) as ClassDay[]);
    setLoadedFor(month);
  }, [groupId, month]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /**
   * Coalesce bursts of realtime events into one refresh — marking a whole
   * class fires one event per student, and reloading the month for each of
   * them is what makes the app feel stuck.
   */
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = supabaseBrowser();
    const queue = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void reload(), 400);
    };

    const channel = supabase
      .channel(`month:${groupId}:${month}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance", filter: `group_id=eq.${groupId}` },
        queue,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "class_days", filter: `group_id=eq.${groupId}` },
        queue,
      )
      .subscribe();

    return () => {
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [groupId, month, reload]);

  const byStudentDate = useMemo(
    () => new Map(attendance.map((a) => [`${a.student_id}|${a.date}`, a])),
    [attendance],
  );

  const classDays = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);

  /**
   * Mirrors `is_day_off()` in the database: an explicit marker means off, and
   * so does the weekly rule. Keeping the two in step is what stops the
   * calendar and the percentage disagreeing about which days counted.
   */
  const sessionDays = useMemo(() => {
    const s = new Set<string>();
    for (const a of attendance) {
      if (!classDays.has(a.date) && !isWeeklyOff(a.date, weeklyOff)) s.add(a.date);
    }
    return s;
  }, [attendance, classDays, weeklyOff]);

  return {
    records: attendance,
    byStudentDate,
    classDays,
    sessionDays,
    loading: loadedFor !== month,
    reload,
  };
}
