import { z } from "zod";

import { withAuth } from "@/lib/api/auth";
import { bad, json } from "@/lib/api/http";
import { checkRate, recordEvent } from "@/lib/api/rate";
import { generateJoinCode } from "@/lib/code";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  displayName: z.string().trim().min(1).max(60),
  /** The creator's own class roll number. */
  rollNo: z.string().trim().min(1).max(20),
  /** Also add me to the group as a student? */
  addMeAsStudent: z.boolean().default(true),
});

export const POST = withAuth(Body, async ({ user, body }) => {
  await checkRate(user.id, "create_group", 5, 3600, "You can create at most 5 groups an hour");

  const admin = supabaseAdmin();

  // join_code is unique — retry on a collision
  let group = null;
  for (let attempt = 0; attempt < 5 && !group; attempt++) {
    const { data, error } = await admin
      .from("groups")
      .insert({
        name: body.name,
        join_code: generateJoinCode(),
        created_by: user.id,
      })
      .select()
      .single();

    if (!error) group = data;
    else if (error.code !== "23505") throw error; // 23505 = unique violation
  }
  if (!group) throw bad("code_collision", "Could not generate a code — please try again");

  let studentId: string | null = null;
  if (body.addMeAsStudent) {
    const { data: student } = await admin
      .from("students")
      .insert({ group_id: group.id, name: body.displayName, roll_no: body.rollNo })
      .select()
      .single();
    studentId = student?.id ?? null;
  }

  await admin.from("group_members").insert({
    group_id: group.id,
    user_id: user.id,
    display_name: body.displayName,
    email: user.email,
    student_id: studentId,
    role: "owner",
  });

  await admin.from("attendance_log").insert({
    group_id: group.id,
    actor_id: user.id,
    actor_name: body.displayName,
    action: "group_created",
  });

  await recordEvent(user.id, "create_group");

  return json({ group }, 201);
});
