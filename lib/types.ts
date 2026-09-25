export type AttStatus = "present" | "absent" | "leave";
export type DayType = "holiday" | "vacation" | "exam" | "no_class";
export type EditPolicy = "everyone" | "allowlist" | "admins" | "only_me";
export type MemberRole = "owner" | "admin" | "member";
export type ReqStatus = "pending" | "approved" | "rejected";
export type CorrStatus = "pending" | "accepted" | "rejected";

/** Which weekdays a group never has class. Mirrors is_weekly_off() in migration 0010. */
export type WeeklyOff = "sun" | "sun_2nd_sat" | "sat_sun" | "none";

export type Group = {
  id: string;
  name: string;
  join_code: string;
  target_pct: number;
  leave_rule: "exclude" | "present" | "absent";
  allowed_email_domain: string | null;
  reminder_hour_utc: number | null;
  weekly_off: WeeklyOff;
  created_by: string;
  created_at: string;
};

export type Student = {
  id: string;
  group_id: string;
  name: string;
  roll_no: string | null;
  is_active: boolean;
  edit_policy: EditPolicy;
  created_at: string;
};

export type GroupMember = {
  group_id: string;
  user_id: string;
  display_name: string;
  /** Server only: the browser is not allowed to read this column (migration 0010). */
  email?: string | null;
  student_id: string | null;
  role: MemberRole;
  /** Owner-granted permission to undo from History. Owners always may. */
  can_undo: boolean;
  joined_at: string;
};

/**
 * The group_members columns the browser may read. `select("*")` would fail,
 * because `email` is deliberately not granted to signed-in users.
 */
export const MEMBER_COLUMNS = "group_id, user_id, display_name, student_id, role, joined_at, can_undo";

export type JoinRequest = {
  id: string;
  group_id: string;
  user_id: string;
  email: string;
  display_name: string;
  roll_no: string | null;
  status: ReqStatus;
  note: string | null;
  requested_at: string;
};

export type Attendance = {
  id: string;
  group_id: string;
  student_id: string;
  date: string;
  status: AttStatus;
  note: string | null;
  updated_by: string;
  updated_by_name: string;
  updated_at: string;
};

export type ClassDay = {
  id: string;
  group_id: string;
  date: string;
  type: DayType;
  label: string | null;
  created_by_name: string | null;
};

export type AttendanceLog = {
  id: number;
  group_id: string;
  student_id: string | null;
  student_name: string | null;
  date: string | null;
  old_status: string | null;
  new_status: string | null;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  at: string;
};

export type Correction = {
  id: string;
  group_id: string;
  student_id: string;
  date: string;
  suggested_status: AttStatus;
  reason: string | null;
  requested_by: string;
  requested_by_name: string;
  status: CorrStatus;
  created_at: string;
};

/** `student_stats` view ka shape — % ka single source of truth. */
export type StudentStats = {
  student_id: string;
  group_id: string;
  present: number;
  absent: number;
  leave_count: number;
  effective_total: number;
  unmarked: number;
  pct: number | null;
};

/**
 * `directory_students` view — the leaderboard across the groups you belong to
 * (migration 0010 limited it to those). Only the columns named in that view
 * exist here; emails, join codes and edit history are deliberately not part of it.
 */
export type DirectoryStudent = {
  student_id: string;
  group_id: string;
  group_name: string;
  name: string;
  roll_no: string | null;
  present: number | null;
  absent: number | null;
  leave_count: number | null;
  unmarked: number | null;
  pct: number | null;
};

/** One row of a group's `attendance_log` (its History). */
export type AuditEntry = {
  id: number;
  group_id: string;
  student_id?: string | null;
  student_name: string | null;
  date: string | null;
  old_status: string | null;
  new_status: string | null;
  actor_name: string | null;
  action: string;
  at: string;
};

