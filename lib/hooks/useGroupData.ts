"use client";

import { useCallback, useEffect, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/client";
import type {
  Attendance,
  ClassDay,
  Correction,
  Group,
  GroupMember,
  Student,
  StudentStats,
} from "@/lib/types";

export type GroupData = {
  group: Group | null;
  students: Student[];
  members: GroupMember[];
  me: GroupMember | null;
  attendance: Attendance[];
  classDay: ClassDay | null;
  stats: StudentStats[];
  /** Unresolved correction requests in this group, for anyone to see. */
  corrections: Correction[];
  loading: boolean;
  reload: () => Promise<void>;
};

/**
 * All group data is read straight from the client — RLS is what guarantees
 * only an approved member sees anything. No writes happen here.
 *
 * The realtime subscription is what makes one person's marking show up on
 * everyone else's screen without a refresh.
 */
export function useGroupData(groupId: string, date: string, userId?: string): GroupData {
  const [group, setGroup] = useState<Group | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [classDay, setClassDay] = useState<ClassDay | null>(null);
  const [stats, setStats] = useState<StudentStats[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const supabase = supabaseBrowser();

    const [g, s, m, a, cd, st, cor] = await Promise.all([
      supabase.from("groups").select("*").eq("id", groupId).maybeSingle(),
      supabase.from("students").select("*").eq("group_id", groupId).order("name"),
      supabase.from("group_members").select("*").eq("group_id", groupId),
      supabase.from("attendance").select("*").eq("group_id", groupId).eq("date", date),
      supabase.from("class_days").select("*").eq("group_id", groupId).eq("date", date).maybeSingle(),
      supabase.from("student_stats").select("*").eq("group_id", groupId),
      supabase
        .from("corrections")
        .select("*")
        .eq("group_id", groupId)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

    setGroup((g.data as Group) ?? null);
    setStudents((s.data ?? []) as Student[]);
    setMembers((m.data ?? []) as GroupMember[]);
    setAttendance((a.data ?? []) as Attendance[]);
    setClassDay((cd.data as ClassDay) ?? null);
    setStats((st.data ?? []) as StudentStats[]);
    setCorrections((cor.data ?? []) as Correction[]);
    setLoading(false);
  }, [groupId, date]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel(`group:${groupId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance", filter: `group_id=eq.${groupId}` },
        () => void reload(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "students", filter: `group_id=eq.${groupId}` },
        () => void reload(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "class_days", filter: `group_id=eq.${groupId}` },
        () => void reload(),
      )
      // So a correction request appears for the student without a refresh.
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "corrections", filter: `group_id=eq.${groupId}` },
        () => void reload(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [groupId, reload]);

  const me = members.find((m) => m.user_id === userId) ?? null;

  return {
    group,
    students,
    members,
    me,
    attendance,
    classDay,
    stats,
    corrections,
    loading,
    reload,
  };
}
