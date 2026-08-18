"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/client";
import type {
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
  stats: StudentStats[];
  /** Unresolved correction requests in this group. */
  corrections: Correction[];
  /** App-wide admin: the only people who may mark holidays and exams. */
  isAppAdmin: boolean;
  loading: boolean;
  reload: () => Promise<void>;
};

/**
 * The parts of a group that do not depend on which date you are looking at.
 * Per-day records come from useMonthData, which loads a whole month at once.
 *
 * Reads go straight to Postgres — RLS is what guarantees only an approved
 * member sees anything. No writes happen here.
 */
export function useGroupData(groupId: string, userId?: string): GroupData {
  const [group, setGroup] = useState<Group | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [stats, setStats] = useState<StudentStats[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const supabase = supabaseBrowser();

    const [g, s, m, st, cor, appAdmin] = await Promise.all([
      supabase.from("groups").select("*").eq("id", groupId).maybeSingle(),
      supabase.from("students").select("*").eq("group_id", groupId).order("name"),
      supabase.from("group_members").select("*").eq("group_id", groupId),
      supabase.from("student_stats").select("*").eq("group_id", groupId),
      supabase
        .from("corrections")
        .select("*")
        .eq("group_id", groupId)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
      supabase.rpc("is_app_admin"),
    ]);

    setGroup((g.data as Group) ?? null);
    setStudents((s.data ?? []) as Student[]);
    setMembers((m.data ?? []) as GroupMember[]);
    setStats((st.data ?? []) as StudentStats[]);
    setCorrections((cor.data ?? []) as Correction[]);
    setIsAppAdmin(appAdmin.data === true);
    setLoading(false);
  }, [groupId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /**
   * Marking a class of 30 fires 30 realtime events in a few seconds. Without
   * this, each one would trigger its own full reload. Coalescing them into a
   * single refresh is the difference between the app feeling instant and
   * feeling stuck.
   */
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = supabaseBrowser();
    const queue = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void reload(), 400);
    };

    const channel = supabase
      .channel(`group:${groupId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance", filter: `group_id=eq.${groupId}` },
        queue,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "students", filter: `group_id=eq.${groupId}` },
        queue,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "corrections", filter: `group_id=eq.${groupId}` },
        queue,
      )
      .subscribe();

    return () => {
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [groupId, reload]);

  const me = members.find((m) => m.user_id === userId) ?? null;

  return { group, students, members, me, stats, corrections, isAppAdmin, loading, reload };
}
