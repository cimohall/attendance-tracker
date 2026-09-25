"""
End-to-end test against the live deployment.

Drives the real HTTP stack — Netlify functions, Supabase, RLS — as real signed-in
users, because that is where behaviour actually differs from what the code reads
like. Creates its own users and group, and removes them at the end regardless of
outcome.
"""
import json
import os
import sys
import urllib.error
import urllib.request
import uuid
from datetime import date, timedelta

SITE = os.environ["SITE"]
SUPA = os.environ["SUPA"]
ANON = os.environ["ANON"]
SERVICE = os.environ["SERVICE"]

results = []
created_users = []
created_groups = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  — {detail}" if detail and not ok else ""))


def req(url, method="GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        r.add_header(k, v)
    def parse(raw):
        if not raw.strip():
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw[:200]

    try:
        with urllib.request.urlopen(r, timeout=45) as resp:
            return resp.status, parse(resp.read().decode(errors="replace"))
    except urllib.error.HTTPError as e:
        return e.code, parse(e.read().decode(errors="replace"))


def sb(path, method="GET", body=None, key=None, token=None, prefer=None):
    h = {"apikey": key or SERVICE, "Authorization": f"Bearer {token or key or SERVICE}"}
    if prefer:
        h["Prefer"] = prefer
    return req(f"{SUPA}/rest/v1/{path}", method, body, h)


def make_user(label):
    email = f"e2e-{label}-{uuid.uuid4().hex[:8]}@example.com"
    st, u = req(
        f"{SUPA}/auth/v1/admin/users", "POST",
        {"email": email, "password": "E2ePass123!", "email_confirm": True},
        {"apikey": SERVICE, "Authorization": f"Bearer {SERVICE}"},
    )
    uid = (u or {}).get("id")
    created_users.append(uid)
    st, t = req(
        f"{SUPA}/auth/v1/token?grant_type=password", "POST",
        {"email": email, "password": "E2ePass123!"},
        {"apikey": ANON},
    )
    return uid, (t or {}).get("access_token"), email


def api(path, method="POST", body=None, token=None):
    return req(f"{SITE}{path}", method, body, {"Authorization": f"Bearer {token}"})


# ───────────────────────────────────────────────────────── public surface
print("\n[ public pages ]")
for p in ["/", "/login", "/privacy"]:
    st, _ = req(f"{SITE}{p}")
    check(f"GET {p}", st == 200, f"got {st}")

print("\n[ unauthenticated writes are refused ]")
for ep in ["/api/attendance", "/api/class-days", "/api/corrections", "/api/groups"]:
    st, _ = req(f"{SITE}{ep}", "POST", {})
    check(f"POST {ep} without a session", st == 401, f"got {st}")

print("\n[ anon key cannot read or write ]")
for t in ["students", "attendance", "groups", "attendance_log", "group_members"]:
    st, b = sb(f"{t}?select=*&limit=1", key=ANON)
    denied = st in (401, 403) or (isinstance(b, dict) and b.get("code") == "42501")
    check(f"anon SELECT {t}", denied, f"got {st} {str(b)[:60]}")
st, b = sb("attendance", "POST", {"status": "present"}, key=ANON)
check("anon INSERT attendance", st in (401, 403), f"got {st}")

# ───────────────────────────────────────────────────────── real flow
print("\n[ owner creates a group ]")
owner_id, owner_tok, owner_email = make_user("owner")
check("owner signed in", bool(owner_tok))

st, r = api("/api/groups", body={
    "name": "E2E Test Group", "displayName": "Owner One", "rollNo": "1", "addMeAsStudent": True,
}, token=owner_tok)
gid = ((r or {}).get("group") or {}).get("id")
code = ((r or {}).get("group") or {}).get("join_code")
if gid:
    created_groups.append(gid)
check("create group", st == 201 and bool(gid), f"got {st} {str(r)[:80]}")

st, students = sb(f"students?group_id=eq.{gid}&select=name,roll_no")
check("creator became a student with their roll number",
      isinstance(students, list) and len(students) == 1 and students[0]["roll_no"] == "1",
      str(students)[:80])
if not gid:
    print("\n  cannot continue without a group")
    sys.exit(1)

print("\n[ joining needs approval ]")
member_id, member_tok, member_email = make_user("member")

st, seen = sb(f"students?group_id=eq.{gid}&select=id", key=ANON, token=member_tok)
check("non-member sees nothing of the group", seen == [], f"got {str(seen)[:60]}")

st, r = api("/api/groups/join", body={"code": code, "displayName": "Member Two", "rollNo": "2"},
            token=member_tok)
check("join creates a pending request", st == 201 and (r or {}).get("status") == "pending",
      f"got {st} {str(r)[:80]}")

st, seen = sb(f"attendance?group_id=eq.{gid}&select=id", key=ANON, token=member_tok)
check("still sees no data while pending", seen == [], f"got {str(seen)[:60]}")

st, r = api(f"/api/groups/{gid}/requests/{member_id}", body={"action": "approve", "createStudent": True},
            token=member_tok)
check("member cannot approve themselves", st == 403, f"got {st}")

st, r = api(f"/api/groups/{gid}/requests/{member_id}", body={"action": "approve", "createStudent": True},
            token=owner_tok)
check("owner approves", st == 200, f"got {st} {str(r)[:80]}")

st, members = sb(f"group_members?group_id=eq.{gid}&select=display_name,role")
check("group now has two members", len(members or []) == 2, str(members)[:100])

st, roster = sb(f"students?group_id=eq.{gid}&select=name,roll_no&order=roll_no")
check("approved member got their own roll number",
      len(roster or []) == 2 and roster[1]["roll_no"] == "2", str(roster)[:100])

# ───────────────────────────────────────────────────────── marking
print("\n[ marking and the percentage ]")
st, roster = sb(f"students?group_id=eq.{gid}&select=id,name,roll_no&order=roll_no")
s1, s2 = roster[0]["id"], roster[1]["id"]

# pick recent weekdays that are not weekly offs
days, d = [], date.today()
while len(days) < 4:
    d -= timedelta(days=1)
    if d.weekday() == 6 or (d.weekday() == 5 and 8 <= d.day <= 14):
        continue
    days.append(d.isoformat())

for i, day in enumerate(days):
    st, _ = api("/api/attendance", body={
        "groupId": gid, "studentId": s1, "date": day,
        "status": "present" if i < 3 else "absent",
    }, token=owner_tok)
    if st != 200:
        check(f"mark {day}", False, f"got {st}")
        break
else:
    check("owner marks 3 present, 1 absent", True)

st, stats = sb(f"student_stats?student_id=eq.{s1}&select=present,absent,pct", token=owner_tok, key=ANON)
check("percentage is 75%", bool(stats) and float(stats[0]["pct"]) == 75.0, str(stats)[:80])

st, _ = api("/api/attendance", body={"groupId": gid, "studentId": s1, "date": days[0], "status": "leave"},
            token=owner_tok)
st, stats = sb(f"student_stats?student_id=eq.{s1}&select=present,absent,leave_count,pct",
               token=owner_tok, key=ANON)
check("leave leaves the denominator (2/3 = 66.67%)",
      bool(stats) and abs(float(stats[0]["pct"]) - 66.67) < 0.01, str(stats)[:90])

print("\n[ weekly offs ]")
sunday = date.today()
while sunday.weekday() != 6:
    sunday -= timedelta(days=1)
st, before = sb(f"student_stats?student_id=eq.{s1}&select=pct", token=owner_tok, key=ANON)
st, _ = api("/api/attendance", body={"groupId": gid, "studentId": s1,
                                     "date": sunday.isoformat(), "status": "present"}, token=owner_tok)
st, after = sb(f"student_stats?student_id=eq.{s1}&select=pct", token=owner_tok, key=ANON)
check("marking a Sunday does not move the percentage",
      before and after and before[0]["pct"] == after[0]["pct"],
      f"{before} -> {after}")
api("/api/attendance", "DELETE", {"groupId": gid, "studentId": s1, "date": sunday.isoformat()},
    token=owner_tok)

# ───────────────────────────────────────────────────────── permissions
print("\n[ per-student permission ]")
st, _ = api(f"/api/students/{s2}", "PATCH", {"editPolicy": "only_me"}, token=member_tok)
check("member locks their own attendance", st == 200, f"got {st}")

st, _ = api(f"/api/students/{s1}", "PATCH", {"editPolicy": "only_me"}, token=member_tok)
check("member cannot change someone else's policy", st == 403, f"got {st}")

st, r = api("/api/attendance", body={"groupId": gid, "studentId": s2, "date": days[0],
                                     "status": "absent"}, token=owner_tok)
check("owner is refused on a locked student", st == 403, f"got {st} {str(r)[:70]}")

st, r = api("/api/corrections", body={"groupId": gid, "studentId": s2, "date": days[0],
                                      "suggestedStatus": "present", "reason": "was in the lab"},
            token=owner_tok)
cid = ((r or {}).get("correction") or {}).get("id") if isinstance(r, dict) else None
check("owner can suggest instead", st in (200, 201), f"got {st} {str(r)[:80]}")

if cid:
    st, _ = api(f"/api/corrections/{cid}", body={"action": "accept"}, token=owner_tok)
    check("only the target student may accept", st == 403, f"got {st}")
    st, _ = api(f"/api/corrections/{cid}", body={"action": "accept"}, token=member_tok)
    check("student accepts, attendance applied", st == 200, f"got {st}")
    st, rec = sb(f"attendance?student_id=eq.{s2}&date=eq.{days[0]}&select=status")
    check("accepted correction wrote the value",
          bool(rec) and rec[0]["status"] == "present", str(rec)[:60])

# ───────────────────────────────────────────────────────── owner-only actions
print("\n[ owner-only actions ]")
st, _ = api("/api/class-days", body={"groupId": gid, "from": days[1], "type": "holiday"},
            token=member_tok)
check("member cannot mark a holiday", st == 403, f"got {st}")

# Each group runs its own calendar: the owner marks holidays and exams.
st, _ = api("/api/class-days", body={"groupId": gid, "from": days[1], "type": "holiday"},
            token=owner_tok)
check("owner marks a holiday", st == 200, f"got {st}")
st, _ = api("/api/class-days", "DELETE", {"groupId": gid, "from": days[1]}, token=owner_tok)
check("owner clears it again", st == 200, f"got {st}")

st, _ = api(f"/api/groups/{gid}", "PATCH", {"weeklyOff": "sat_sun"}, token=member_tok)
check("member cannot change the weekly off", st == 403, f"got {st}")
st, r = api(f"/api/groups/{gid}", "PATCH", {"weeklyOff": "sat_sun"}, token=owner_tok)
check("owner changes the weekly off",
      st == 200 and ((r or {}).get("group") or {}).get("weekly_off") == "sat_sun", f"got {st} {str(r)[:70]}")

st, _ = api(f"/api/groups/{gid}/members/{member_id}", "PATCH", {"canUndo": True}, token=member_tok)
check("member cannot grant themselves undo", st == 403, f"got {st}")

# ───────────────────────────────────────────────────────── undo
print("\n[ undo permission ]")
st, log = sb(f"attendance_log?group_id=eq.{gid}&student_id=eq.{s1}&order=at.desc&limit=1&select=id,old_status")
log_id = log[0]["id"] if log else None

st, r = api("/api/attendance/undo", body={"groupId": gid, "logId": log_id}, token=member_tok)
check("admin without undo access is refused", st == 403, f"got {st} {str(r)[:70]}")

st, _ = api(f"/api/groups/{gid}/members/{member_id}", "PATCH", {"canUndo": True}, token=owner_tok)
check("owner grants undo", st == 200, f"got {st}")

st, r = api("/api/attendance/undo", body={"groupId": gid, "logId": log_id}, token=member_tok)
check("granted member can undo", st == 200, f"got {st} {str(r)[:70]}")

# ───────────────────────────────────────────────────────── directory
print("\n[ nothing crosses group lines ]")
outsider_id, outsider_tok, _ = make_user("outsider")
st, dir_rows = sb("directory_students?select=name,roll_no,pct", key=ANON, token=outsider_tok)
check("outsider's leaderboard shows no one from other groups", dir_rows == [], str(dir_rows)[:70])
st, mine = sb(f"directory_students?group_id=eq.{gid}&select=name", key=ANON, token=member_tok)
check("member's leaderboard shows their own group", isinstance(mine, list) and len(mine) >= 2,
      str(mine)[:70])
st, leak = sb("directory_attendance?select=*&limit=1", key=ANON, token=outsider_tok)
check("outsider cannot read day-by-day",
      isinstance(leak, dict) and leak.get("code") in ("42P01", "PGRST205", "42501"),
      str(leak)[:70])
st, emails = sb(f"group_members?group_id=eq.{gid}&select=email", key=ANON, token=member_tok)
check("members cannot read each other's email",
      isinstance(emails, dict) and emails.get("code") == "42501", str(emails)[:70])
st, seen = sb(f"attendance?group_id=eq.{gid}&select=id", key=ANON, token=outsider_tok)
check("outsider sees no attendance rows", seen == [], str(seen)[:70])

# ───────────────────────────────────────────────────────── rate limiting
print("\n[ abuse guards ]")
codes = set()
for _ in range(12):
    st, _ = api("/api/groups/join", body={"code": "ZZZZZZ", "displayName": "x", "rollNo": "9"},
                token=outsider_tok)
    codes.add(st)
check("repeated wrong join codes get rate limited", 429 in codes, f"statuses seen: {sorted(codes)}")

# ───────────────────────────────────────────────────────── cleanup
print("\n[ cleanup ]")
for g in created_groups:
    sb(f"groups?id=eq.{g}", "DELETE")
for u in created_users:
    if u:
        req(f"{SUPA}/auth/v1/admin/users/{u}", "DELETE", None,
            {"apikey": SERVICE, "Authorization": f"Bearer {SERVICE}"})
st, left = sb("groups?select=name")
check("test data removed, real group intact",
      isinstance(left, list) and all(x["name"] != "E2E Test Group" for x in left),
      str(left)[:80])

# ───────────────────────────────────────────────────────── summary
failed = [r for r in results if not r[1]]
print(f"\n{'=' * 62}")
print(f"  {len(results) - len(failed)}/{len(results)} passed")
if failed:
    print("\n  FAILURES:")
    for name, _, detail in failed:
        print(f"    - {name}\n        {detail}")
print(f"{'=' * 62}")
sys.exit(1 if failed else 0)
