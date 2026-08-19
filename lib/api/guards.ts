import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import type { GroupMember, Student } from "@/lib/types";
import { forbidden, notFound } from "./http";

/**
 * Approved member of the group, or not. Anyone still sitting in a pending
 * join request fails here — this is where the perimeter gate is actually
 * enforced.
 */
export async function requireMember(
  userId: string,
  groupId: string,
): Promise<GroupMember> {
  const { data, error } = await supabaseAdmin()
    .from("group_members")
    .select("*")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();

  // A query that failed is not a question that was answered. Letting the error
  // fall through would turn a database problem into a confident "you're not a
  // member", which is a much harder thing to debug than a 500.
  if (error) throw error;
  if (!data) throw forbidden("not_member", "You're not a member of this group");
  return data as GroupMember;
}

/**
 * App-wide authority. Checked against app_admins, a table with no RLS policies
 * at all, so the client can neither read who is on it nor add itself — the
 * only way onto the list is a row inserted straight into the database.
 */
export async function requireAppAdmin(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin()
    .from("app_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  // See requireMember. This exact masking hid a missing table grant, which made
  // every app admin — including the only one — look like an ordinary user.
  if (error) throw error;

  if (!data) {
    throw forbidden(
      "not_app_admin",
      "Only an app admin can mark non-teaching days",
    );
  }
}

export async function requireOwner(
  userId: string,
  groupId: string,
): Promise<GroupMember> {
  const m = await requireMember(userId, groupId);
  if (m.role !== "owner") {
    throw forbidden("not_owner", "Only the group owner can do this");
  }
  return m;
}

export async function getStudentInGroup(
  studentId: string,
  groupId: string,
): Promise<Student> {
  const { data } = await supabaseAdmin()
    .from("students")
    .select("*")
    .eq("id", studentId)
    .eq("group_id", groupId)
    .maybeSingle();

  if (!data) throw notFound("Student not found");
  return data as Student;
}

/**
 * The core of the permission model.
 *
 * A student can always edit their own row. After that their chosen
 * edit_policy decides. One exception: a roster entry nobody has claimed is
 * editable by any member whatever the policy says — otherwise nobody could
 * keep that student's attendance up to date at all.
 */
export async function canEditStudent(
  actor: GroupMember,
  student: Student,
): Promise<boolean> {
  if (actor.student_id === student.id) return true;

  const admin = supabaseAdmin();

  const { data: claimer } = await admin
    .from("group_members")
    .select("user_id")
    .eq("group_id", student.group_id)
    .eq("student_id", student.id)
    .maybeSingle();

  if (!claimer) return true; // unclaimed roster entry

  switch (student.edit_policy) {
    case "everyone":
      return true;
    case "admins":
      return actor.role === "owner";
    case "allowlist": {
      const { data } = await admin
        .from("student_editors")
        .select("user_id")
        .eq("student_id", student.id)
        .eq("user_id", actor.user_id)
        .maybeSingle();
      return !!data;
    }
    case "only_me":
      return false;
  }
}

export async function requireCanEdit(
  actor: GroupMember,
  student: Student,
): Promise<void> {
  if (!(await canEditStudent(actor, student))) {
    throw forbidden(
      "no_edit_permission",
      `${student.name} has locked their attendance — send a correction request instead`,
    );
  }
}
